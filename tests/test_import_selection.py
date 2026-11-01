"""Import : sélection vide refusée, réglage de visibilité respecté."""

import json

import pytest

from spotify_sort import config, jobs, service


@pytest.fixture
def lances(monkeypatch):
    appels = []
    monkeypatch.setattr(jobs, "start", lambda name, fn, *args: appels.append(args) or jobs.Job(name))
    return appels


@pytest.fixture
def panel(client, fake_spotify):
    client.get("/login")
    with client.session_transaction() as session:
        session["auth"] = True
    return client


@pytest.fixture
def csrf(panel):
    with panel.session_transaction() as session:
        return session["csrf"]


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


def test_panel_sans_case_cochee_ne_lance_rien(panel, csrf, lances, document):
    reponse = panel.post("/run/import", data={"csrf": csrf, "public_present": "1"})
    assert reponse.status_code == 302
    assert lances == []


def test_panel_case_decochee_force_prive(panel, csrf, lances, document):
    panel.post("/run/import", data={"csrf": csrf, "keys": "pop", "public_present": "1"})
    assert lances == [(["pop"], False)]


def test_panel_case_cochee_force_public(panel, csrf, lances, document):
    panel.post("/run/import", data={"csrf": csrf, "keys": "pop", "public_present": "1", "public": "1"})
    assert lances == [(["pop"], True)]


def test_case_publique_suit_le_reglage(panel, document, monkeypatch):
    monkeypatch.setattr(config, "PLAYLIST_PUBLIC", True)
    page = panel.get("/result").get_data(as_text=True)
    assert 'name="public" value="1" checked' in page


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
