from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Order, User

from .test_auth import register
from .test_orders import login_token, make_admin


def test_listing_edit_close_and_fair_label(client: TestClient):
    register(client, "9300000001", name="Farmer")
    token = login_token(client, "9300000001")
    headers = {"Authorization": f"Bearer {token}"}
    created = client.post(
        "/api/listings",
        json={"crop": "Tomato", "quantity_kg": 200, "grade": "A", "ask_price_qtl": 3000},
        headers=headers,
    ).json()
    assert created["label"] in {"BELOW_FAIR", "FAIR", "ABOVE_FAIR"}
    # F-10: with a trained GBR the endpoint returns SHAP top-3. Without the
    # artifact it returns the rule engine's own contributions, which can be
    # fewer than three because zero-impact factors are not invented.
    assert len(created["reasons"]) >= 1
    if "shap" in created.get("model_version", ""):
        assert len(created["reasons"]) == 3

    patched = client.patch(
        f"/api/listings/{created['id']}",
        json={"ask_price_qtl": 3200},
        headers=headers,
    )
    assert patched.status_code == 200
    closed = client.post(f"/api/listings/{created['id']}/close", headers=headers)
    assert closed.json()["status"] == "CLOSED"


def test_rfq_quote_accept_flow(client: TestClient):
    make_admin()
    register(client, "9300000002", role="BUYER", name="Buyer")
    register(client, "9300000003", name="Farmer")
    with SessionLocal() as db:
        buyer = db.scalar(select(User).where(User.role == "BUYER"))
        buyer.is_verified = True
        db.commit()
    buyer_token = login_token(client, "9300000002")
    farmer_token = login_token(client, "9300000003")

    rfq = client.post(
        "/api/rfqs",
        json={"crop": "Onion", "quantity_kg": 500, "district": "Pune"},
        headers={"Authorization": f"Bearer {buyer_token}"},
    )
    assert rfq.status_code == 201
    rfq_id = rfq.json()["id"]

    quote = client.post(
        f"/api/rfqs/{rfq_id}/quotes",
        json={"price_qtl": 2600},
        headers={"Authorization": f"Bearer {farmer_token}"},
    )
    assert quote.status_code == 201

    accepted = client.post(
        f"/api/rfqs/{rfq_id}/accept?quote_id={quote.json()['id']}",
        headers={"Authorization": f"Bearer {buyer_token}"},
    )
    assert accepted.status_code == 201
    with SessionLocal() as db:
        assert len(db.scalars(select(Order)).all()) == 1


def test_match_endpoints(client: TestClient):
    make_admin()
    for i in range(3):
        register(client, f"930000001{i}", role="BUYER", name=f"Buyer {i}")
    with SessionLocal() as db:
        for buyer in db.scalars(select(User).where(User.role == "BUYER")):
            buyer.is_verified = True
        db.commit()
    register(client, "9300000020", name="Farmer")
    farmer_token = login_token(client, "9300000020")
    buyer_token = login_token(client, "9300000010")
    listing = client.post(
        "/api/listings",
        json={"crop": "Wheat", "quantity_kg": 100, "grade": "B", "ask_price_qtl": 2400},
        headers={"Authorization": f"Bearer {farmer_token}"},
    ).json()
    buyers = client.get(f"/api/matches/listings/{listing['id']}").json()
    assert len(buyers) >= 3
    rfq = client.post(
        "/api/rfqs",
        json={"crop": "Wheat", "quantity_kg": 100},
        headers={"Authorization": f"Bearer {buyer_token}"},
    ).json()
    listings = client.get(f"/api/matches/rfqs/{rfq['id']}").json()
    assert len(listings) >= 1
