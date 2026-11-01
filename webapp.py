"""Serveur de Casier : l'API, le retour OAuth de Spotify et l'interface web.

L'interface est l'app mobile exportée pour le web (voir deploy/README.md). Elle
parle à l'API comme le téléphone : aucune session par cookie côté serveur.

Lancement :
    export WEB_PASSWORD='...'            # obligatoire
    export BASE_URL='https://exemple.fr' # obligatoire (callback OAuth)
    export SPOTIFY_CLIENT_ID='...'
    export ANTHROPIC_API_KEY='sk-ant-...'
    export TRUST_PROXY=1                 # si derrière un reverse proxy
    gunicorn -w 1 -b 127.0.0.1:8000 webapp:app

Exposition directe sur le réseau (sans proxy), LAN ou VPN de confiance :
    export HOST=0.0.0.0 ALLOW_INSECURE=1
    gunicorn -w 1 -b 0.0.0.0:8000 webapp:app
"""

import os
import traceback
from html import escape
from pathlib import Path

from flask import Flask, abort, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import safe_join

from spotify_sort import auth, config, i18n, jobs, service

# Le serveur n'a pas de navigateur : la CLI ne doit pas tenter d'en ouvrir un.
os.environ.setdefault("SPOTIFY_SORT_HEADLESS", "1")
config.HEADLESS = True


# --- Fabrique ---------------------------------------------------------------


def create_app() -> Flask:
    app = Flask(__name__, static_folder=None)
    jobs.install()

    password = os.environ.get("WEB_PASSWORD", "")
    if not password:
        raise RuntimeError(
            "WEB_PASSWORD n'est pas défini. L'interface serait accessible à tous.\n"
            "  export WEB_PASSWORD='une phrase de passe longue'"
        )
    if len(password) < 12:
        raise RuntimeError(
            "WEB_PASSWORD fait moins de 12 caractères. Sur une instance exposée "
            "à Internet, c'est cassable par force brute — allonge-le."
        )
    app.config["PASSWORD"] = password

    # ALLOW_INSECURE=1 uniquement pour un test local en HTTP.
    secure = os.environ.get("ALLOW_INSECURE") != "1"
    app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
    app.config["WEB_DIR"] = Path(os.environ.get("SPOTIFY_SORT_WEB", Path(__file__).parent / "web"))
    # Derrière un reverse proxy : respecter X-Forwarded-Proto pour générer des
    # URL https (sinon le redirect_uri OAuth serait en http et Spotify refuse).
    #
    # Uniquement si TRUST_PROXY=1. Exposé en direct, faire confiance à
    # X-Forwarded-For laisserait n'importe qui forger son IP et contourner la
    # limite de tentatives de connexion.
    if os.environ.get("TRUST_PROXY") == "1":
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    _warn_about_exposure(secure)
    _warn_about_oauth()
    _register(app)

    # Importé ici et non en tête de fichier : api.py n'a pas besoin de webapp,
    # mais l'inverse serait un cycle si l'import se faisait au chargement.
    from api import api as api_blueprint

    app.register_blueprint(api_blueprint)
    return app


def _warn_about_oauth() -> None:
    """Le redirect_uri doit correspondre au caractère près à Spotify."""
    if config.BASE_URL:
        uri = f"{config.BASE_URL}/spotify/callback"
        print(f"\n  Redirect URI OAuth : {uri}")
        print("  Cette URL EXACTE doit figurer dans les Redirect URIs de l'app Spotify.")
        loopback = "127.0.0.1" in config.BASE_URL or "[::1]" in config.BASE_URL
        if not config.BASE_URL.startswith("https://") and not loopback:
            print(
                "\n  Spotify REFUSERA cette URL. HTTP n'est autorisé que pour une\n"
                "  adresse de bouclage littérale (127.0.0.1 ou [::1]) ; « localhost »\n"
                "  est interdit et une IP publique en HTTP aussi.\n"
                "  Deux issues :\n"
                "    - un domaine avec HTTPS (Caddy fait le certificat tout seul) ;\n"
                "    - BASE_URL=http://127.0.0.1:8000 et un tunnel\n"
                "      ssh -L 8000:127.0.0.1:8000 user@vps depuis ta machine.\n"
                "  Détails dans deploy/README.md.\n"
            )
    else:
        print(
            "\n  BASE_URL non défini : le redirect_uri sera déduit de la requête,\n"
            "  ce qui donne « redirect_uri: Not matching configuration » dès que\n"
            "  l'URL vue par le serveur diffère de celle enregistrée chez Spotify.\n"
            "  Définis BASE_URL, ex. export BASE_URL=https://sort.mondomaine.fr\n"
        )


def _warn_about_exposure(secure: bool) -> None:
    host = os.environ.get("HOST", "127.0.0.1")
    exposed = host not in {"127.0.0.1", "localhost", "::1"}
    trusted_proxy = os.environ.get("TRUST_PROXY") == "1"

    if exposed and not secure and not trusted_proxy:
        print(
            "\n  ATTENTION — écoute sur "
            f"{host} en HTTP sans reverse proxy.\n"
            "  Le mot de passe et le jeton circulent en clair sur le réseau.\n"
            "  Quiconque écoute le trafic peut prendre la main sur ton compte Spotify.\n"
            "  Acceptable sur un LAN de confiance ou un VPN ; jamais sur Internet.\n"
        )


# --- Pages ---------------------------------------------------------------------

# react-native-web injecte ses styles dans une balise <style>.
CSP = "; ".join(
    [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ]
)

PAGE_RETOUR = """<!doctype html>
<html lang="{langue}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Casier</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#171513;
color:#f4efe8;font:17px/1.5 system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box">
<div style="max-width:32em">
<p>{message}</p>
<p><a href="/" style="color:#d9e63a">Casier</a></p>
</div>
</body>
</html>
"""


def _redirect_uri() -> str:
    base = config.BASE_URL or request.url_root.rstrip("/")
    return f"{base}/spotify/callback"


def _page_retour(langue: str, cle: str, statut: int, **params) -> tuple[str, int]:
    """Page vue dans le navigateur à la fin de la liaison, avant de revenir à l'app."""
    message = escape(i18n.t(cle, langue, **params))
    return PAGE_RETOUR.format(langue=langue, message=message), statut


def _register(app: Flask) -> None:
    @app.errorhandler(Exception)
    def _unhandled(exc):
        """Trace complète dans `journalctl -u spotify-sort`, rien côté client."""
        if isinstance(exc, HTTPException):
            return exc
        app.logger.error(
            "Erreur non gérée sur %s %s\n%s",
            request.method,
            request.path,
            traceback.format_exc(),
        )
        return service.error_text(exc), 500, {"Content-Type": "text/plain; charset=utf-8"}

    @app.after_request
    def _en_tetes(response):
        response.headers.setdefault("Content-Security-Policy", CSP)
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        return response

    @app.get("/spotify/callback")
    def spotify_callback():
        """Retour de Spotify. Le `state` prouve que la liaison vient d'un jeton valide."""
        langue = i18n.resolve(request.headers.get("Accept-Language"))
        if request.args.get("error"):
            return _page_retour(langue, "flash.spotify_refuse", 400, detail=request.args["error"])
        try:
            auth.terminer_liaison(
                request.args.get("state", ""), request.args.get("code", ""), _redirect_uri()
            )
        except auth.LiaisonInvalide:
            return _page_retour(langue, "flash.state_invalide", 400)
        except Exception as exc:
            return _page_retour(langue, "flash.echange_echoue", 400, detail=str(exc))
        return _page_retour(langue, "flash.spotify_connecte", 200)

    @app.get("/")
    @app.get("/<path:chemin>")
    def interface(chemin=""):
        """L'interface exportée. Une route inconnue rend `index.html` : c'est une SPA."""
        if chemin == "api" or chemin.startswith("api/"):
            abort(404)
        racine = Path(app.config["WEB_DIR"])
        if not (racine / "index.html").is_file():
            return "Interface non construite : voir deploy/README.md.", 503
        if chemin and safe_join(str(racine), chemin) and (racine / chemin).is_file():
            return send_from_directory(racine, chemin)
        reponse = send_from_directory(racine, "index.html")
        reponse.headers["Cache-Control"] = "no-cache"
        return reponse


app = create_app()

if __name__ == "__main__":
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "8000")),
        debug=False,
    )
