from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Consent, User
from app.security import hash_password, make_token, phone_lookup

ADMIN_PHONE = "admin-cipher"


def register(client: TestClient, phone: str, role: str = "FARMER", name: str = "Test Farmer"):
    return client.post(
        "/api/auth/register",
        json={
            "phone": phone,
            "name": name,
            "password": "password123",
            "role": role,
            "language": "hi",
            "district": "Pune",
            "land_hectares": 1.5,
            "consents": [
                {"purpose": "marketplace", "granted": True, "language": "hi"},
                {"purpose": "analytics", "granted": False, "language": "hi"},
            ],
        },
    )


def test_register_login_and_consent(client: TestClient):
    response = register(client, "9000000001")
    assert response.status_code == 201, response.text
    assert response.json()["role"] == "FARMER"

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.role == "FARMER"))
        assert user.phone != "9000000001"
        consents = db.scalars(select(Consent).where(Consent.user_id == user.id)).all()
        assert len(consents) == 2

    login = client.post(
        "/api/auth/login", json={"phone": "9000000001", "password": "password123"}
    )
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "FARMER"


def test_register_envelope_and_me_profile(client: TestClient):
    """The UI needs a token plus a persisted profile, not just JWT claims."""
    response = register(client, "9000000009")
    body = response.json()
    assert body["token"] and body["access_token"]
    assert body["user"]["name"] == "Test Farmer"

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200
    profile = me.json()
    assert profile["id"] == body["id"]
    assert profile["name"] == "Test Farmer"
    assert profile["district"] == "Pune"
    assert profile["land_hectares"] == 1.5
    assert profile["role"] == "FARMER"


def test_wrong_role_forbidden(client: TestClient):
    register(client, "9000000002", role="BUYER", name="Buyer")
    with SessionLocal() as db:
        buyer = db.scalar(select(User).where(User.role == "BUYER"))
        buyer.is_verified = True
        db.commit()
    token = client.post(
        "/api/auth/login", json={"phone": "9000000002", "password": "password123"}
    ).json()["access_token"]

    response = client.post(
        "/api/listings",
        json={"crop": "Tomato", "quantity_kg": 100, "grade": "A", "ask_price_qtl": 3000},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 403


def test_data_export_and_erasure(client: TestClient):
    register(client, "9000000003")
    token = client.post(
        "/api/auth/login", json={"phone": "9000000003", "password": "password123"}
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    exported = client.get("/api/me/data-export", headers=headers)
    assert exported.status_code == 200
    assert exported.json()["phone"] == "9000000003"

    erased = client.delete("/api/me", headers=headers)
    assert erased.status_code == 200
    with SessionLocal() as db:
        users = db.scalars(select(User)).all()
        assert users[0].name == "Erased User"
        assert users[0].erased_at is not None


def test_login_rate_limit(client: TestClient):
    for _ in range(5):
        response = client.post(
            "/api/auth/login", json={"phone": "x", "password": "wrong"}
        )
        assert response.status_code == 401
    sixth = client.post("/api/auth/login", json={"phone": "x", "password": "wrong"})
    assert sixth.status_code == 429


def test_admin_token_created_directly():
    with SessionLocal() as db:
        admin = User(
            phone="admin-cipher",
            phone_hash=phone_lookup(ADMIN_PHONE),
            name="Admin",
            password_hash=hash_password("password123"),
            role="ADMIN",
            is_verified=True,
        )
        db.add(admin)
        db.commit()
        assert make_token(admin.id, "ADMIN")
