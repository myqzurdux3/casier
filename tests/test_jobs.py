"""Journal des jobs et démarrage exclusif."""

import threading

import pytest

from spotify_sort import jobs


def test_ligne_partielle_non_publiee_deux_fois():
    job = jobs.Job("x")
    job.append("debut")
    premier = job.snapshot(0)
    job.append(" fin\nsuite\n")
    second = job.snapshot(premier["next"])
    assert premier["lines"] == []
    assert second["lines"] == ["debut fin", "suite"]


def test_curseur_suit_les_lignes_publiees():
    job = jobs.Job("x")
    job.append("a\nb\n")
    instantane = job.snapshot(1)
    assert instantane["lines"] == ["b"]
    assert instantane["next"] == 2


def test_tampon_final_publie_a_la_fin():
    fin = threading.Event()
    jobs.install()
    job = jobs.start("x", lambda: print("sans fin de ligne", end=""))
    while job.status == "running":
        fin.wait(0.01)
    assert job.snapshot(0)["lines"] == ["sans fin de ligne"]


def test_un_seul_job_demarre_en_parallele():
    relache = threading.Event()
    depart = threading.Barrier(20)
    resultats = []

    def tente():
        depart.wait()
        try:
            resultats.append(jobs.start("x", relache.wait))
        except jobs.Busy as exc:
            resultats.append(exc)

    fils = [threading.Thread(target=tente) for _ in range(20)]
    [f.start() for f in fils]
    [f.join() for f in fils]
    relache.set()
    assert sum(isinstance(r, jobs.Job) for r in resultats) == 1
    occupes = [r for r in resultats if isinstance(r, jobs.Busy)]
    assert len(occupes) == 19 and occupes[0].job.status in {"running", "done"}


def test_api_job_deja_en_cours_donne_409(client, headers, fake_spotify):
    relache = threading.Event()
    job = jobs.start("x", relache.wait)
    reponse = client.post("/api/v1/jobs/fetch", json={}, headers=headers)
    relache.set()
    assert reponse.status_code == 409
    assert reponse.get_json()["error"]["job_id"] == job.id
