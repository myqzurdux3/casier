"""Redirections, secrets non ASCII et en-têtes de réponse."""




def _jeton_csrf(client):
    client.get("/login")
    with client.session_transaction() as session:
        return session["csrf"]


def test_mot_de_passe_accentue_api(client):
    reponse = client.post("/api/v1/auth/login", json={"password": "é"})
    assert reponse.status_code == 401
    assert reponse.get_json()["error"]["code"] == "bad_password"


def test_mot_de_passe_serveur_accentue_utilisable(app):
    app.config["PASSWORD"] = "mot-de-passe-accentué"
    reponse = app.test_client().post(
        "/api/v1/auth/login", json={"password": "mot-de-passe-accentué"}
    )
    assert reponse.status_code == 200


def test_en_tetes_de_securite(client):
    reponse = client.get("/login")
    assert reponse.headers["X-Frame-Options"] == "DENY"
    assert reponse.headers["X-Content-Type-Options"] == "nosniff"
    assert reponse.headers["Referrer-Policy"] == "same-origin"
