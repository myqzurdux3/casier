"""Un fichier de sortie valide en JSON mais de mauvaise forme vaut un fichier absent."""

import json

import pytest

from spotify_sort import service
from tests.conftest import PASSWORD


@pytest.fixture
def jeton_client(client):
    token = client.post("/api/v1/auth/login", json={"password": PASSWORD}).get_json()["token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=True)
def fichiers_propres():
    yield
    for chemin in (service.PLAYLISTS, service.LIKED, service.REFERENCES):
        chemin.unlink(missing_ok=True)


def ecrire(chemin, contenu):
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_text(json.dumps(contenu))


@pytest.mark.parametrize(
    "contenu",
    [
        [1],
        1,
        "x",
        True,
        {"x": 1},
        {"playlists": None},
        {"playlists": [{}]},
        {"playlists": [1]},
        {"playlists": [{"key": "a", "name": "A", "track_ids": 1}]},
    ],
)
def test_playlists_de_mauvaise_forme(client, jeton_client, contenu):
    ecrire(service.PLAYLISTS, contenu)
    for route in ("/api/v1/status", "/api/v1/result/summary"):
        assert client.get(route, headers=jeton_client).status_code in {200, 404}
    assert service.status()["has_result"] is False


@pytest.mark.parametrize("contenu", [1, True, {"a": 1}, [1]])
def test_likes_de_mauvaise_forme(client, jeton_client, contenu):
    ecrire(service.LIKED, contenu)
    assert client.get("/api/v1/status", headers=jeton_client).status_code == 200
    assert service.status()["liked_count"] == 0


@pytest.mark.parametrize("contenu", [[1], 1, "x", {"a": 1}])
def test_references_de_mauvaise_forme(client, jeton_client, contenu):
    ecrire(service.REFERENCES, contenu)
    assert client.get("/api/v1/status", headers=jeton_client).status_code == 200
    assert service.status()["references"] == {}


def test_document_valide_toujours_lu():
    ecrire(
        service.PLAYLISTS,
        {"track_count": 1, "playlists": [{"key": "a", "name": "A", "track_ids": ["t"]}]},
    )
    assert service.status()["playlist_count"] == 1
