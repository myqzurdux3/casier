"""Import : sélection vide refusée, réglage de visibilité respecté."""

import json

import pytest

from spotify_sort import jobs, service


@pytest.fixture
def lances(monkeypatch):
    appels = []
    monkeypatch.setattr(jobs, "start", lambda name, fn, *args: appels.append(args) or jobs.Job(name))
    return appels


@pytest.fixture
def document():
    service.OUT.mkdir(parents=True, exist_ok=True)
    service.PLAYLISTS.write_text(json.dumps({
        "version": 1, "track_count": 1,
        "tracks": {"a": {"uri": "u", "title": "T", "artists": [], "release_date": "2001"}},
        "playlists": [{"key": "pop", "name": "Pop", "description": "", "track_ids": ["a"]}],
    }))
    yield
    service.PLAYLISTS.unlink(missing_ok=True)


def test_api_sans_public_suit_le_reglage(client, headers, fake_spotify, lances):
    client.post("/api/v1/jobs/import", json={}, headers=headers)
    assert lances == [(None, None)]


def test_api_public_explicite(client, headers, fake_spotify, lances):
    client.post("/api/v1/jobs/import", json={"public": True, "keys": ["pop"]}, headers=headers)
    assert lances == [(["pop"], True)]


@pytest.mark.parametrize("cles", ["pop", [1], {"a": 1}])
def test_api_cles_invalides_donnent_400(client, headers, fake_spotify, lances, cles):
    reponse = client.post("/api/v1/jobs/import", json={"keys": cles}, headers=headers)
    assert reponse.status_code == 400
    assert lances == []
