"""Le site : l'interface de l'app servie par Flask, et la liaison Spotify."""

import pytest

from spotify_sort import auth
from tests.conftest import PASSWORD


@pytest.fixture
def site(app, tmp_path):
    (tmp_path / "_expo" / "static" / "js").mkdir(parents=True)
    (tmp_path / "index.html").write_text("<!doctype html><title>Casier</title>")
    (tmp_path / "_expo" / "static" / "js" / "app.js").write_text("console.log(1)")
    app.config["WEB_DIR"] = tmp_path
    return app.test_client()


@pytest.mark.parametrize("chemin", ["/", "/login", "/dashboard", "/casier/chill", "/job"])
def test_les_routes_de_l_interface_rendent_l_application(site, chemin):
    reponse = site.get(chemin)
    assert reponse.status_code == 200
    assert b"<title>Casier" in reponse.data
    assert reponse.headers["Cache-Control"] == "no-cache"


def test_les_fichiers_du_build_sont_servis(site):
    reponse = site.get("/_expo/static/js/app.js")
    assert reponse.status_code == 200
    assert "javascript" in reponse.content_type


def test_la_csp_ferme_tout_sauf_le_site(site):
    csp = site.get("/").headers["Content-Security-Policy"]
    assert "default-src 'none'" in csp
    assert "script-src 'self'" in csp
    assert "connect-src 'self'" in csp
    assert "frame-ancestors 'none'" in csp


def test_une_remontee_de_chemin_ne_sort_pas_du_build(site, tmp_path):
    (tmp_path.parent / "secret.txt").write_text("secret")
    assert b"secret" not in site.get("/..%2Fsecret.txt").data


def test_une_route_api_inconnue_reste_une_erreur_json(site):
    reponse = site.get("/api/v1/inconnue")
    assert reponse.status_code == 404
    assert b"<title>Casier" not in reponse.data


def test_sans_build_le_site_le_dit(app, tmp_path):
    app.config["WEB_DIR"] = tmp_path / "absent"
    assert app.test_client().get("/").status_code == 503


@pytest.mark.parametrize(
    ("methode", "chemin"),
    [("post", "/login"), ("post", "/run/sort"), ("post", "/result/remove"), ("post", "/settings")],
)
def test_l_ancien_panel_a_disparu(site, methode, chemin):
    assert getattr(site, methode)(chemin).status_code == 405


def test_aucun_cookie_n_est_pose(site):
    assert "Set-Cookie" not in site.get("/").headers


def test_le_mot_de_passe_passe_par_l_api(site):
    reponse = site.post("/api/v1/auth/login", json={"password": PASSWORD})
    assert reponse.status_code == 200


# --- Liaison Spotify ----------------------------------------------------------


@pytest.fixture
def client_id(monkeypatch):
    monkeypatch.setattr(auth.config, "SPOTIFY_CLIENT_ID", "client-de-test", raising=False)


def lien(client, headers):
    reponse = client.post("/api/v1/spotify/link", headers=headers)
    assert reponse.status_code == 200
    url = reponse.get_json()["url"]
    assert url.startswith("https://accounts.spotify.com/authorize?")
    return url.split("state=")[1].split("&")[0]


def test_lier_exige_un_jeton(client):
    assert client.post("/api/v1/spotify/link").status_code == 401


def test_delier_exige_un_jeton(client):
    assert client.delete("/api/v1/spotify/link").status_code == 401


def test_retour_de_spotify_sans_cookie(client, headers, client_id, monkeypatch):
    recu = {}
    monkeypatch.setattr(
        auth, "exchange_code", lambda code, verifier, uri: recu.update(code=code, verifier=verifier)
    )
    state = lien(client, headers)
    reponse = client.get(f"/spotify/callback?state={state}&code=abc")
    assert reponse.status_code == 200
    assert recu["code"] == "abc"
    assert recu["verifier"]


def test_state_inconnu_refuse(client, monkeypatch):
    monkeypatch.setattr(auth, "exchange_code", lambda *_: pytest.fail("ne doit pas échanger"))
    assert client.get("/spotify/callback?state=faux&code=abc").status_code == 400


def test_state_a_usage_unique(client, headers, client_id, monkeypatch):
    monkeypatch.setattr(auth, "exchange_code", lambda *_: None)
    state = lien(client, headers)
    assert client.get(f"/spotify/callback?state={state}&code=a").status_code == 200
    assert client.get(f"/spotify/callback?state={state}&code=a").status_code == 400


def test_state_expire(client, headers, client_id, monkeypatch):
    monkeypatch.setattr(auth, "exchange_code", lambda *_: pytest.fail("ne doit pas échanger"))
    state = lien(client, headers)
    monkeypatch.setattr(auth.time, "time", lambda: 10**12)
    assert client.get(f"/spotify/callback?state={state}&code=a").status_code == 400


def test_erreur_de_spotify_echappee(client):
    reponse = client.get("/spotify/callback?error=<script>alert(1)</script>")
    assert reponse.status_code == 400
    assert b"<script>alert" not in reponse.data


def test_erreur_d_echange_affichee_sans_trace(client, headers, client_id, monkeypatch):
    def echoue(*_):
        raise RuntimeError("code expiré")

    monkeypatch.setattr(auth, "exchange_code", echoue)
    state = lien(client, headers)
    reponse = client.get(f"/spotify/callback?state={state}&code=a")
    assert reponse.status_code == 400
    assert "code expiré" in reponse.get_data(as_text=True)


def test_page_de_retour_traduite(client):
    reponse = client.get("/spotify/callback?error=x", headers={"Accept-Language": "en"})
    assert "Spotify" in reponse.get_data(as_text=True)
    assert 'lang="en"' in reponse.get_data(as_text=True)
