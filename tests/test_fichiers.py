"""Écritures atomiques et lectures tolérantes."""

import json
import threading

import pytest

from spotify_sort import auth, fichiers, service


def test_ecriture_interrompue_garde_lancien_fichier(tmp_path, monkeypatch):
    cible = tmp_path / "a.json"
    cible.write_text('{"v": 1}')
    monkeypatch.setattr(fichiers.os, "replace", lambda *_: (_ for _ in ()).throw(OSError("plein")))
    with pytest.raises(OSError):
        fichiers.ecrire_json(cible, {"v": 2})
    assert json.loads(cible.read_text()) == {"v": 1}
    assert [f.name for f in tmp_path.iterdir()] == ["a.json"]


def test_lire_json_absent_ou_tronque(tmp_path):
    cible = tmp_path / "a.json"
    assert fichiers.lire_json(cible) is None
    cible.write_text('{"tronqu')
    assert fichiers.lire_json(cible) is None


def test_mode_applique_avant_publication(tmp_path):
    cible = tmp_path / "secret"
    fichiers.ecrire_texte(cible, "x", mode=0o600)
    assert cible.stat().st_mode & 0o777 == 0o600


@pytest.fixture
def document():
    service.OUT.mkdir(parents=True, exist_ok=True)
    service.PLAYLISTS.write_text(json.dumps({
        "version": 1, "track_count": 2, "tracks": {},
        "playlists": [{"key": "pop", "name": "Pop", "description": "", "track_ids": ["a", "b", "c"]}],
    }))
    yield
    service.PLAYLISTS.unlink(missing_ok=True)


def test_status_survit_a_un_fichier_tronque(client, headers):
    service.OUT.mkdir(parents=True, exist_ok=True)
    service.PLAYLISTS.write_text('{"tronqu')
    service.LIKED.write_text("[")
    reponse = client.get("/api/v1/status", headers=headers)
    service.PLAYLISTS.unlink()
    service.LIKED.unlink()
    assert reponse.status_code == 200
    assert reponse.get_json()["has_result"] is False


def test_retraits_concurrents_gardent_les_deux(document):
    depart = threading.Barrier(2)

    def retire(track):
        depart.wait()
        service.remove_from_result("pop", track)

    fils = [threading.Thread(target=retire, args=(t,)) for t in ("a", "b")]
    [f.start() for f in fils]
    [f.join() for f in fils]
    assert service.load(service.PLAYLISTS)["playlists"][0]["track_ids"] == ["c"]


def test_refresh_concurrents_nappellent_spotify_quune_fois(monkeypatch):
    auth.TOKEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    auth.TOKEN_PATH.write_text(json.dumps({
        "access_token": "vieux", "refresh_token": "r", "expires_at": 0,
        "scope": " ".join(auth.config.SCOPES),
    }))
    appels = []
    barriere = threading.Barrier(2)

    class Reponse:
        status_code = 200

        def json(self):
            return {"access_token": "neuf", "expires_in": 3600, "scope": " ".join(auth.config.SCOPES)}

    def post(*_args, **_kwargs):
        appels.append(1)
        return Reponse()

    monkeypatch.setattr(auth.requests, "post", post)
    resultats = []

    def lit():
        barriere.wait()
        resultats.append(auth.get_access_token())

    fils = [threading.Thread(target=lit) for _ in range(2)]
    [f.start() for f in fils]
    [f.join() for f in fils]
    auth.TOKEN_PATH.unlink()
    assert resultats == ["neuf", "neuf"]
    assert len(appels) == 1
