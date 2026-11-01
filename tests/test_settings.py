"""Réglages : forme validée avant écriture, fichier invalide sans conséquence."""

import json
import os
import subprocess
import sys

import pytest

from spotify_sort import config


@pytest.fixture(autouse=True)
def reglages_propres():
    instantane = config.current_settings()
    # D'autres fichiers de tests laissent le leur : celui-ci teste son absence.
    config.SETTINGS_PATH.unlink(missing_ok=True)
    yield
    config.SETTINGS_PATH.unlink(missing_ok=True)
    config.apply_settings(instantane)


@pytest.mark.parametrize(
    "corps",
    [
        {"categories": "poison"},
        {"categories": {"moods": "poison"}},
        {"categories": {"inconnu": {}}},
        {"categories": {"moods": {"chill": "poison"}}},
        {"categories": {"moods": {"chill": {"name": "Chill", "description": ""}}}},
        {"reference_playlists": ["x"]},
        {"reference_playlists": {"nom": 3}},
        {"playlist_prefix": 3},
        {"playlist_public": "oui"},
        {"tolerance": "moyenne"},
    ],
)
def test_reglage_mal_forme_donne_400_sans_ecriture(client, headers, corps):
    reponse = client.put("/api/v1/settings", json=corps, headers=headers)
    assert reponse.status_code == 400
    assert reponse.get_json()["error"]["code"] == "bad_request"
    assert not config.SETTINGS_PATH.exists()


def test_categories_partielles_gardent_les_autres_groupes(client, headers):
    moods = config.current_settings()["categories"]["moods"]
    client.put("/api/v1/settings", json={"categories": {"moods": moods}}, headers=headers)
    enregistre = json.loads(config.SETTINGS_PATH.read_text())
    assert set(enregistre["categories"]) == {"moods", "genres", "specials"}


@pytest.mark.parametrize("contenu", ['{"categories": "poison"}', "[1, 2]", '{"tolerance": 3}', "{tronqué"])
def test_fichier_invalide_ne_bloque_pas_le_demarrage(contenu):
    config.SETTINGS_PATH.parent.mkdir(parents=True, exist_ok=True)
    config.SETTINGS_PATH.write_text(contenu)
    resultat = subprocess.run(
        [sys.executable, "-c", "import spotify_sort.config as c; print(c.TOLERANCE)"],
        env=os.environ,
        capture_output=True,
        text=True,
    )
    assert resultat.returncode == 0, resultat.stderr
    assert resultat.stdout.strip().endswith("large")


def test_panel_refuse_une_tolerance_invalide(client):
    client.get("/login")
    with client.session_transaction() as session:
        session["auth"] = True
        csrf = session["csrf"]
    reponse = client.post("/settings", data={"csrf": csrf, "tolerance": "moyenne"})
    assert reponse.status_code == 400
    assert not config.SETTINGS_PATH.exists()


@pytest.mark.parametrize("tolerance", [[], {}, 1, None, True])
def test_tolerance_de_mauvais_type_refusee_sans_planter(tolerance):
    with pytest.raises(ValueError):
        config.validate_settings({"tolerance": tolerance})


@pytest.mark.parametrize("tolerance", [[], {}])
def test_fichier_avec_tolerance_de_mauvais_type_ignore(tolerance):
    config.SETTINGS_PATH.write_text(json.dumps({"tolerance": tolerance}))
    config.load_settings()
    assert config.TOLERANCE in {"large", "stricte"}
