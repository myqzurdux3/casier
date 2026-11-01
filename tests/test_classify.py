"""Lots Claude : retentatives, titres omis, refus isolés."""

import json
from types import SimpleNamespace

import pytest

from spotify_sort import classify, fichiers, service


def titre(i, annee="2005"):
    return {
        "id": f"t{i}", "uri": f"spotify:track:t{i}", "title": f"Titre {i}", "artists": ["A"],
        "artist_ids": [], "album": "B", "release_date": f"{annee}-01-01", "popularity": 1,
        "added_at": "", "genres": [],
    }


def reponse(indices, stop="end_turn"):
    texte = json.dumps({"results": [{"i": i, "playlists": ["pop"]} for i in indices]})
    return SimpleNamespace(stop_reason=stop, content=[SimpleNamespace(type="text", text=texte)])


class FauxClaude:
    """`repondre(indices, essai)` retourne une réponse ou lève."""

    def __init__(self, repondre):
        self.repondre = repondre
        self.appels = []
        self.messages = self

    def create(self, **kwargs):
        contenu = kwargs["messages"][0]["content"]
        indices = [int(l[1 : l.index("]")]) for l in contenu.splitlines() if l.startswith("[")]
        self.appels.append(indices)
        return self.repondre(indices, self.appels.count(indices))


@pytest.fixture
def claude(monkeypatch):
    monkeypatch.setattr(classify.time, "sleep", lambda _s: None)

    def installer(repondre):
        client = FauxClaude(repondre)
        monkeypatch.setattr(classify, "_client", lambda: client)
        return client

    return installer


def test_erreur_transitoire_puis_succes(claude):
    def repondre(indices, essai):
        if essai == 1:
            raise ConnectionError("coupure")
        return reponse(indices)

    claude(repondre)
    assert "pop" in classify.classify([titre(0)])["t0"]


def test_echec_persistant_leve_apres_trois_essais(claude):
    def repondre(_indices, _essai):
        raise ConnectionError("coupure")

    client = claude(repondre)
    with pytest.raises(classify.ClassificationError):
        classify.classify([titre(0)])
    assert len(client.appels) == 3


def test_tri_echoue_laisse_le_classement_precedent(claude, monkeypatch):
    monkeypatch.setattr(service.config, "REFERENCE_PLAYLISTS", {})

    def repondre(indices, _essai):
        if indices[0] >= 40:
            raise ConnectionError("coupure")
        return reponse(indices)

    claude(repondre)
    fichiers.ecrire_json(service.LIKED, [titre(i) for i in range(50)])
    fichiers.ecrire_json(service.PLAYLISTS, {"version": 1, "playlists": [], "marqueur": True})
    with pytest.raises(classify.ClassificationError):
        service.task_sort()
    conserve = service.load(service.PLAYLISTS)
    service.LIKED.unlink()
    service.PLAYLISTS.unlink()
    assert conserve["marqueur"] is True


def test_titre_omis_est_retente(claude):
    def repondre(indices, essai):
        return reponse(indices[:-1] if essai == 1 else indices)

    client = claude(repondre)
    resultat = classify.classify([titre(0), titre(1)])
    assert "pop" in resultat["t1"]
    assert len(client.appels) == 2


def test_titre_toujours_omis_echoue(claude):
    claude(lambda indices, _essai: reponse(indices[:-1]))
    with pytest.raises(classify.ClassificationError):
        classify.classify([titre(0), titre(1)])


def test_refus_isole_le_titre_fautif(claude, capsys):
    def repondre(indices, _essai):
        return reponse(indices, stop="refusal") if 17 in indices else reponse(indices)

    claude(repondre)
    titres = [titre(i) for i in range(40)]
    resultat = classify.classify(titres)
    assert resultat["t17"] == ["2000s"]
    assert "pop" in resultat["t16"] and "pop" in resultat["t18"]
    assert "Titre 17" in capsys.readouterr().out


def test_titre_refuse_sans_date_va_dans_divers(claude):
    claude(lambda indices, _essai: reponse(indices, stop="refusal"))
    piste = titre(0)
    piste["release_date"] = ""
    assert classify.classify([piste])["t0"] == ["divers"]


def test_titre_unique_playlist_en_erreur_tente_la_suivante(fake_spotify, monkeypatch):
    from spotify_sort.spotify import SpotifyError

    fake_spotify.playlists = {"Pop": "p1", "2000s": "p2"}
    monkeypatch.setattr(service.classify, "classify", lambda *_: {"a" * 22: ["pop", "2000s"]})
    ajouts = fake_spotify.add_tracks

    def add_tracks(playlist_id, uris):
        if playlist_id == "p1":
            raise SpotifyError(SimpleNamespace(status_code=403, text="", headers={}, json=lambda: {}), "url")
        ajouts(playlist_id, uris)

    fake_spotify.add_tracks = add_tracks
    lignes = service.classify_one("a" * 22, True)["rows"]
    etats = {ligne["key"]: ligne["status"] for ligne in lignes}
    assert etats["pop"] == "failed"
    assert etats["2000s"] == "added"
