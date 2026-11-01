"""Redirections, secrets non ASCII et en-têtes de réponse."""

import pytest

from tests.conftest import PASSWORD


def _jeton_csrf(client):
    client.get("/login")
    with client.session_transaction() as session:
        return session["csrf"]


@pytest.mark.parametrize(
    "cible",
    ["//evil.example/x", "/\\evil.example", "https://evil.example", "/%5Cevil", "/\t/evil.example"],
)
def test_next_externe_renvoie_a_laccueil(client, cible):
    csrf = _jeton_csrf(client)
    reponse = client.post(
        "/login", query_string={"next": cible}, data={"password": PASSWORD, "csrf": csrf}
    )
    assert reponse.status_code == 302
    assert reponse.headers["Location"] == "/"


def test_next_local_est_conserve(client):
    csrf = _jeton_csrf(client)
    reponse = client.post(
        "/login", query_string={"next": "/settings"}, data={"password": PASSWORD, "csrf": csrf}
    )
    assert reponse.headers["Location"] == "/settings"


def test_mot_de_passe_accentue_api(client):
    reponse = client.post("/api/v1/auth/login", json={"password": "é"})
    assert reponse.status_code == 401
    assert reponse.get_json()["error"]["code"] == "bad_password"


def test_mot_de_passe_accentue_panel(client):
    csrf = _jeton_csrf(client)
    reponse = client.post("/login", data={"password": "é", "csrf": csrf})
    assert reponse.status_code == 200


def test_mot_de_passe_serveur_accentue_utilisable(app):
    app.config["PASSWORD"] = "mot-de-passe-accentué"
    reponse = app.test_client().post(
        "/api/v1/auth/login", json={"password": "mot-de-passe-accentué"}
    )
    assert reponse.status_code == 200


def test_csrf_non_ascii_donne_400(client):
    _jeton_csrf(client)
    reponse = client.post("/login", data={"password": "x", "csrf": "é"})
    assert reponse.status_code == 400


def test_en_tetes_de_securite(client):
    reponse = client.get("/login")
    assert reponse.headers["X-Frame-Options"] == "DENY"
    assert reponse.headers["X-Content-Type-Options"] == "nosniff"
    assert reponse.headers["Referrer-Policy"] == "same-origin"
