"""E-03: matching prefers the nearest buyer/listing by district."""
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import User
from app.security import phone_lookup

from .test_auth import register
from .test_orders import login_token


def _set_buyer(phone: str, district: str, state: str = "Maharashtra") -> None:
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.phone_hash == phone_lookup(phone)))
        assert user is not None
        user.district = district
        user.state = state
        user.is_verified = True
        db.commit()


def test_match_buyers_prefers_same_district(client: TestClient):
    register(client, "9300000101", name="Farmer")
    farmer = {"Authorization": f"Bearer {login_token(client, '9300000101')}"}
    listing = client.post(
        "/api/listings",
        json={
            "crop": "Tomato",
            "quantity_kg": 300,
            "grade": "A",
            "ask_price_qtl": 2500,
            "district": "Pune",
            "state": "Maharashtra",
        },
        headers=farmer,
    ).json()

    register(client, "9300000102", role="BUYER", name="Pune Buyer")
    register(client, "9300000103", role="BUYER", name="Nashik Buyer")
    _set_buyer("9300000102", "Pune")
    _set_buyer("9300000103", "Nashik")

    rows = client.get(f"/api/matches/listings/{listing['id']}").json()
    assert rows[0]["name"] == "Pune Buyer"
    assert rows[0]["same_district"] is True
    assert rows[0]["rank"] == 1
    assert rows[0]["match_basis"] == "district"
    assert rows[1]["name"] == "Nashik Buyer"
    assert rows[1]["same_district"] is False


def test_match_listings_prefers_same_district(client: TestClient):
    register(client, "9300000201", name="Pune Farmer")
    register(client, "9300000202", name="Nashik Farmer")
    pune_token = {"Authorization": f"Bearer {login_token(client, '9300000201')}"}
    nashik_token = {"Authorization": f"Bearer {login_token(client, '9300000202')}"}
    pune_listing = client.post(
        "/api/listings",
        json={
            "crop": "Onion",
            "quantity_kg": 200,
            "grade": "B",
            "ask_price_qtl": 1800,
            "district": "Pune",
        },
        headers=pune_token,
    ).json()
    client.post(
        "/api/listings",
        json={
            "crop": "Onion",
            "quantity_kg": 200,
            "grade": "B",
            "ask_price_qtl": 1500,
            "district": "Nashik",
        },
        headers=nashik_token,
    )

    register(client, "9300000203", role="BUYER", name="Pune Buyer")
    _set_buyer("9300000203", "Pune")
    buyer = {"Authorization": f"Bearer {login_token(client, '9300000203')}"}
    rfq = client.post(
        "/api/rfqs",
        json={"crop": "Onion", "quantity_kg": 100, "district": "Pune"},
        headers=buyer,
    ).json()

    rows = client.get(f"/api/matches/rfqs/{rfq['id']}").json()
    assert rows[0]["id"] == pune_listing["id"]
    assert rows[0]["same_district"] is True
    assert rows[0]["rank"] == 1
