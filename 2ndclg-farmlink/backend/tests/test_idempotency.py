from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Listing, User

from .test_auth import register
from .test_orders import login_token


def test_duplicate_create_with_same_key(client: TestClient):
    register(client, "9200000001", name="Farmer")
    token = login_token(client, "9200000001")
    payload = {"crop": "Onion", "quantity_kg": 200, "grade": "B", "ask_price_qtl": 2500}
    headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": "same-key"}
    first = client.post("/api/listings", json=payload, headers=headers)
    second = client.post("/api/listings", json=payload, headers=headers)
    assert first.status_code == 201
    assert second.status_code in (200, 201)
    assert first.json()["id"] == second.json()["id"]
    with SessionLocal() as db:
        rows = db.scalars(select(Listing)).all()
        assert len(rows) == 1


def test_ranking_boosts_small_farmer(client: TestClient):
    register(client, "9200000002", name="Small")
    register(client, "9200000003", name="Large")
    with SessionLocal() as db:
        small = db.scalar(select(User).where(User.name == "Small"))
        large = db.scalar(select(User).where(User.name == "Large"))
        small.land_hectares = 1.0
        large.land_hectares = 10.0
        db.commit()
    small_token = login_token(client, "9200000002")
    large_token = login_token(client, "9200000003")
    payload = {"crop": "Wheat", "quantity_kg": 100, "grade": "B", "ask_price_qtl": 2400}
    client.post("/api/listings", json=payload, headers={"Authorization": f"Bearer {large_token}"})
    client.post("/api/listings", json=payload, headers={"Authorization": f"Bearer {small_token}"})
    results = client.get("/api/listings?crop=Wheat").json()
    assert results[0]["small_farmer_boost"] is True
