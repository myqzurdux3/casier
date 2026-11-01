"""Tâches métier de spotify-sort, indépendantes de toute façade.

Le panel web (`webapp.py`) et l'API mobile (`api.py`) appellent ces fonctions.
Aucune n'importe Flask : elles impriment leur progression — captée par
`jobs.py` quand elles tournent en arrière-plan — et retournent des données.
"""

import os
import threading
from pathlib import Path

from . import auth, classify, config, export, fichiers, i18n
from . import importer as import_module
from .spotify import Spotify, SpotifyError, ensure_liked, parse_track_id

OUT = Path(os.environ.get("SPOTIFY_SORT_OUT", config.STATE_DIR / "out"))
LIKED = OUT / "liked.json"
PLAYLISTS = OUT / "playlists.json"
REFERENCES = OUT / "references.json"

# Actions déclenchables en arrière-plan. Les libellés vivent dans i18n.py :
# ici on ne garde que les clés, pour que le module reste indépendant de la
# langue du lecteur.
JOB_ACTIONS = ("fetch", "reference", "sort", "import", "sync-likes", "doctor")


def job_label(action: str, langue: str = i18n.DEFAUT) -> str:
    return i18n.t(f"tache.{action}", langue)


def job_labels(langue: str = i18n.DEFAUT) -> dict[str, str]:
    """Action -> libellé, pour peupler un menu côté client."""
    return {action: job_label(action, langue) for action in JOB_ACTIONS}

# Seul `doctor` a un sens sans compte Spotify connecté : il sert justement à
# diagnostiquer pourquoi la connexion ne va pas.
NEEDS_SPOTIFY = set(JOB_ACTIONS) - {"doctor"}


# Retirer un titre relit puis réécrit le document : sans verrou, deux retraits
# simultanés en perdraient un.
_RESULT_LOCK = threading.Lock()


# Dernière lecture de chaque fichier. `liked.json` et `playlists.json` pèsent
# plusieurs mégaoctets et `status` les relit à chaque appel.
_CACHE: dict[Path, tuple[tuple[int, int, int], object]] = {}
_CACHE_LOCK = threading.Lock()


def _signature(path: Path) -> tuple[int, int, int] | None:
    """Empreinte d'un fichier. L'inode change à chaque écriture atomique."""
    try:
        infos = path.stat()
    except OSError:
        return None
    return (infos.st_mtime_ns, infos.st_size, infos.st_ino)


def _playlists_valides(document) -> bool:
    return (
        isinstance(document, dict)
        and isinstance(document.get("track_count", 0), int)
        and isinstance(document.get("tracks", {}), dict)
        and isinstance(document.get("playlists"), list)
        and all(
            isinstance(p, dict)
            and isinstance(p.get("key"), str)
            and isinstance(p.get("name"), str)
            and isinstance(p.get("track_ids"), list)
            for p in document["playlists"]
        )
    )


def _likes_valides(titres) -> bool:
    return isinstance(titres, list) and all(isinstance(t, dict) for t in titres)


def _references_valides(references) -> bool:
    return isinstance(references, dict) and all(
        isinstance(titres, list) for titres in references.values()
    )


_FORMES = {
    PLAYLISTS.name: _playlists_valides,
    LIKED.name: _likes_valides,
    REFERENCES.name: _references_valides,
}


def _lire(path: Path):
    """Contenu de `path`, ou None s'il est absent, illisible ou mal formé."""
    contenu = fichiers.lire_json(path)
    forme = _FORMES.get(path.name)
    return None if contenu is None or (forme and not forme(contenu)) else contenu


def load(path: Path):
    """Lit un fichier JSON, sans le relire s'il n'a pas changé.

    Un fichier de mauvaise forme vaut un fichier absent : l'écran reste utilisable
    et un nouveau tri le remplace.

    Le résultat est partagé entre les appels : le modifier fausserait les
    lectures suivantes. Qui veut le changer travaille sur une copie.
    """
    signature = _signature(path)
    if signature is None:
        return _lire(path)
    with _CACHE_LOCK:
        connu = _CACHE.get(path)
    if connu and connu[0] == signature:
        return connu[1]
    contenu = _lire(path)
    if contenu is not None:
        with _CACHE_LOCK:
            _CACHE[path] = (signature, contenu)
    return contenu


def result_etag() -> str | None:
    """Étiquette du résultat courant, sans lire son contenu."""
    signature = _signature(PLAYLISTS)
    return "-".join(map(str, signature)) if signature else None


def result_summary() -> dict | None:
    """Le résultat sans ses titres : ce que la grille de casiers affiche."""
    document = load(PLAYLISTS)
    if not document:
        return None
    return {
        "track_count": document.get("track_count", 0),
        "playlists": [
            {"key": p["key"], "name": p["name"], "count": len(p.get("track_ids", []))}
            for p in document.get("playlists", [])
        ],
    }


def error_text(exc: BaseException) -> str:
    """Message lisible pour une exception quelconque.

    `str(exc)` seul est souvent vide (ConnectionError, KeyError…) : sans le nom
    de la classe, l'utilisateur n'a rien pour diagnostiquer.
    """
    message = str(exc).strip()
    if isinstance(exc, SpotifyError):
        return message
    return f"{exc.__class__.__name__} : {message}" if message else exc.__class__.__name__


def anthropic_ready() -> bool:
    return bool(
        os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")
    )


def status() -> dict:
    """Instantané de l'état, sans appel réseau."""
    document = load(PLAYLISTS)
    return {
        "liked_count": len(load(LIKED) or []),
        "spotify_ready": auth.has_token(),
        "anthropic_ready": anthropic_ready(),
        "has_result": document is not None,
        "playlist_count": len(document["playlists"]) if document else 0,
        "references": {k: len(v) for k, v in (load(REFERENCES) or {}).items()},
    }


# --- Tâches longues ---------------------------------------------------------


def _rafraichir_likes(spotify) -> list[dict]:
    print("Récupération des titres likés…")
    tracks = spotify.liked_tracks()
    fichiers.ecrire_json(LIKED, tracks)
    print(f"{len(tracks)} titres récupérés.")
    print("Récupération des genres des artistes…")
    if spotify.attach_artist_genres(tracks):
        fichiers.ecrire_json(LIKED, tracks)
        print("Genres ajoutés.")
    return tracks


def task_fetch():
    return len(_rafraichir_likes(Spotify()))


def task_reference():
    spotify = Spotify()
    references: dict[str, list[dict]] = {}
    for name, key in config.REFERENCE_PLAYLISTS.items():
        playlist = spotify.find_playlist(name)
        if not playlist:
            print(f"  ✗ « {name} » introuvable sur le compte — ignorée.")
            continue
        items = spotify.playlist_items(playlist["id"])
        references.setdefault(key, []).extend(items)
        print(f"  ✓ « {name} » → `{key}` : {len(items)} titres")
    fichiers.ecrire_json(REFERENCES, references)
    return {k: len(v) for k, v in references.items()}


def task_sort(limit: int | None = None):
    if not LIKED.exists():
        task_fetch()
    tracks = load(LIKED) or []
    if limit:
        tracks = tracks[:limit]
        print(f"Limité à {len(tracks)} titres.")

    if config.REFERENCE_PLAYLISTS and not REFERENCES.exists():
        print("Récupération des playlists de référence…")
        task_reference()

    assignments = classify.classify(tracks, load(REFERENCES) or {})
    document = export.build_document(tracks, assignments)
    export.write(document, OUT)
    print("\n" + export.summary(document))
    return {"playlists": len(document["playlists"]), "tracks": document["track_count"]}


def task_import(only: list[str] | None = None, public: bool | None = None):
    import_module.run(PLAYLISTS, only=only, public=public)
    return True


def task_sync_likes():
    """Like tout titre présent dans une playlist mais absent des Titres likés."""
    spotify = Spotify()
    print("Lecture des Titres likés…")
    saved = spotify.saved_track_ids()
    print(f"{len(saved)} déjà likés.")

    playlists = spotify.existing_playlists()
    print(f"Analyse de {len(playlists)} playlists…")

    missing = []
    for name, playlist_id in playlists.items():
        absent = [t["id"] for t in spotify.playlist_items(playlist_id) if t["id"] not in saved]
        if absent:
            missing.extend(absent)
            print(f"  {name} : {len(absent)} hors des likés")

    every = list(dict.fromkeys(missing))
    if not every:
        print("\nRien à faire — toutes les playlists sont couvertes par les likés.")
        return 0

    added = spotify.save_tracks(every)
    print(f"\n{added} titres ajoutés aux Titres likés.")
    if added:
        _rafraichir_likes(spotify)
    return added


def task_doctor():
    spotify = Spotify()
    print("Scopes accordés :")
    granted = auth.granted_scopes()
    for scope in config.SCOPES:
        print(f"  {'✓' if scope in granted else '✗'} {scope}")

    print("\nAccès API :")
    checks = [
        ("profil", lambda: spotify.me()["id"]),
        ("titres likés", lambda: f"{spotify._request('GET', '/me/tracks', params={'limit': 1})['total']} titres"),
        ("playlists", lambda: f"{spotify._request('GET', '/me/playlists', params={'limit': 1})['total']} playlists"),
        ("catalogue", lambda: spotify._request("GET", "/artists/0TnOYISbd1XYRBk9myaseg")["name"]),
    ]
    for label, fn in checks:
        try:
            print(f"  ✓ {label} — {fn()}")
        except Exception as exc:
            print(f"  ✗ {label} — {exc}")

    print("\nÉcriture :")
    try:
        pid = spotify.create_playlist("spotify-sort — test", "Test, supprimé aussitôt.", False)
        print("  ✓ création (POST /me/playlists)")
        spotify.unfollow_playlist(pid)
        print("  ✓ suppression de la playlist de test")
    except Exception as exc:
        # Pas seulement SpotifyError : une coupure réseau ne doit pas faire
        # échouer le diagnostic, dont le rôle est justement de la rapporter.
        print(f"  ✗ {error_text(exc)}")
    return True


def job_for(action: str, params: dict | None = None, langue: str = i18n.DEFAUT):
    """Callable et libellé du job correspondant à une action.

    Centralise la traduction action -> fonction pour que les deux façades ne
    puissent pas diverger sur les noms ou les arguments.

    Le libellé est figé à la création du job, dans la langue de qui le lance :
    un job démarré depuis l'app en anglais gardera son nom anglais, y compris
    vu du panel. Le stocker traduit plutôt que sous forme de clé garde `jobs.py`
    ignorant de toute question de langue.
    """
    params = params or {}
    if action not in JOB_ACTIONS:
        raise ValueError(f"Action inconnue : {action}")
    libelle = job_label(action, langue)
    if action == "sort":
        return libelle, task_sort, (params.get("limit"),)
    if action == "import":
        return libelle, task_import, (params.get("only"), params.get("public"))
    return libelle, globals()[f"task_{action.replace('-', '_')}"], ()


# --- Actions immédiates -----------------------------------------------------


# Clé de traduction du nom des Titres likés. Ce n'est pas une playlist du
# compte : c'est la bibliothèque elle-même, donc un libellé d'interface.
LIKED_SONGS = "@liked_songs"
_CHAMPS_TITRE = (
    "uri", "title", "artists", "album", "release_date", "popularity", "added_at", "genres",
)


def _row(key: str | None, name: str, verdict: str, detail: str | None = None) -> dict:
    """Ligne de verdict.

    `status` est une clé stable (`added`, `proposed`…) et non une phrase : les
    deux façades la traduisent chacune dans la langue de leur lecteur, et l'app
    le fait sans aller-retour réseau.
    """
    return {"key": key, "name": name, "status": verdict, "detail": detail}


def _noter_like(track: dict) -> None:
    """Reporte un titre liké dans `liked.json`, en tête comme le ferait Spotify.

    Sans fichier, rien n'est créé : un seul titre passerait pour toute la
    bibliothèque.
    """
    with _RESULT_LOCK:
        likes = load(LIKED)
        if likes is None or any(t.get("id") == track["id"] for t in likes):
            return
        fichiers.ecrire_json(LIKED, [track, *likes])


def _noter_dans_casier(track: dict, key: str) -> None:
    """Reporte un titre rangé dans le classement, pour le voir dans son casier."""
    with _RESULT_LOCK:
        document = load(PLAYLISTS)
        if document is None or not any(p["key"] == key for p in document["playlists"]):
            return
        playlists = [
            {**p, "track_ids": [*p["track_ids"], track["id"]]}
            if p["key"] == key and track["id"] not in p["track_ids"]
            else p
            for p in document["playlists"]
        ]
        tracks = {
            **document.get("tracks", {}),
            track["id"]: {champ: track.get(champ) for champ in _CHAMPS_TITRE},
        }
        fichiers.ecrire_json(
            PLAYLISTS, {**document, "playlists": playlists, "tracks": tracks, "track_count": len(tracks)}
        )


def classify_one(link: str, add: bool) -> dict:
    """Classe un titre unique. Retourne {track, rows}.

    Avec `add`, le titre est ajouté aux playlists existantes ET aux Titres
    likés — une chanson rangée quelque part doit être dans la bibliothèque.
    """
    # Lien analysé avant d'ouvrir la session : un lien fautif ne doit pas coûter
    # un rafraîchissement de token ni voir son erreur masquée par l'auth.
    track_id = parse_track_id(link)
    spotify = Spotify()
    track = spotify.track(track_id)
    spotify.attach_artist_genres([track])
    assignments = classify.classify([track], load(REFERENCES) or {})

    existing = spotify.existing_playlists() if add else {}
    rows = []

    # « Titres likés » n'est pas un casier : `key` reste nul, et son nom est le
    # seul libellé d'interface produit ici — d'où la clé de traduction à part.
    if add:
        try:
            liked = ensure_liked(spotify, [track["id"]])
            _noter_like(track)
            rows.append(_row(None, LIKED_SONGS,
                             "added" if liked else "already_present"))
        except SpotifyError as exc:
            rows.append(_row(None, LIKED_SONGS, "failed",
                             detail=str(exc.detail or exc.status)))

    for key in assignments[track["id"]]:
        name = config.display_name(key)
        verdict = "proposed"
        if add:
            playlist_id = existing.get(name)
            if not playlist_id:
                verdict = "playlist_missing"
            else:
                # Une playlist refusée ne doit pas priver les suivantes du titre.
                try:
                    if track["id"] in spotify.playlist_track_ids(playlist_id):
                        verdict = "already_present"
                    else:
                        spotify.add_tracks(playlist_id, [track["uri"]])
                        verdict = "added"
                except SpotifyError as exc:
                    rows.append(_row(key, name, "failed", detail=str(exc.detail or exc.status)))
                    continue
        # `key` en plus du nom affiché : c'est la clé, et elle seule, qui
        # détermine la teinte du casier — le nom, lui, peut être renommé.
        if verdict in {"added", "already_present"}:
            _noter_dans_casier(track, key)
        rows.append(_row(key, name, verdict))

    return {"track": track, "rows": rows}


def remove_from_result(key: str, track_id: str) -> dict:
    """Retire un titre d'une playlist du document de résultat. Retourne le document."""
    with _RESULT_LOCK:
        lu = load(PLAYLISTS)
        if not lu:
            raise FileNotFoundError("Aucun classement enregistré.")
        playlists = [
            {**p, "track_ids": [t for t in p["track_ids"] if t != track_id]}
            if p["key"] == key
            else p
            for p in lu["playlists"]
        ]
        document = {**lu, "playlists": [p for p in playlists if p["track_ids"]]}
        fichiers.ecrire_json(PLAYLISTS, document)
        return document


# --- Réglages ---------------------------------------------------------------


def update_settings(data: dict) -> dict:
    """Enregistre les réglages fournis, en conservant ce qui n'est pas transmis.

    Lève ValueError, sans rien écrire, si leur forme est invalide.
    """
    config.validate_settings(data)
    current = config.current_settings()
    for field in ("tolerance", "playlist_prefix", "playlist_public",
                  "reference_playlists"):
        if field in data:
            current[field] = data[field]
    # Fusion par groupe : un groupe non transmis ne doit pas disparaître du fichier.
    current["categories"].update(data.get("categories", {}))
    config.save_settings(current)
    return config.current_settings()
