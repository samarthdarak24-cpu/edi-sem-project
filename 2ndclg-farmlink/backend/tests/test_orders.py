from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Order, Payment, User
from app.security import hash_password, make_token, phone_lookup

from .test_auth import register

ADMIN_PHONE = "admin-cipher"


def make_admin() -> str:
    with SessionLocal() as db:
        admin = User(
            phone=ADMIN_PHONE,
            phone_hash=phone_lookup(ADMIN_PHONE),
            name="Admin",
            password_hash=hash_password("password123"),
            role="ADMIN",
            is_verified=True,
        )
        db.add(admin)
        db.commit()
        return make_token(admin.id, "ADMIN")


def login_token(client: TestClient, phone: str) -> str:
    return client.post(
        "/api/auth/login", json={"phone": phone, "password": "password123"}
    ).json()["access_token"]


def full_trade(client: TestClient):
    admin_token = make_admin()
    register(client, "9100000001", name="Farmer")
    register(client, "9100000002", role="BUYER", name="Buyer")
    with SessionLocal() as db:
        buyer = db.scalar(select(User).where(User.role == "BUYER"))
        buyer.is_verified = True
        db.commit()

    farmer_token = login_token(client, "9100000001")
    buyer_token = login_token(client, "9100000002")

    listing = client.post(
        "/api/listings",
        json={"crop": "Tomato", "quantity_kg": 500, "grade": "A", "ask_price_qtl": 3000, "district": "Pune"},
        headers={"Authorization": f"Bearer {farmer_token}"},
    ).json()
    order = client.post(
        "/api/orders",
        json={"listing_id": listing["id"], "quantity_kg": 100},
        headers={"Authorization": f"Bearer {buyer_token}"},
    )
    assert order.status_code == 201, order.text
    order_id = order.json()["id"]

    invalid = client.post(
        f"/api/orders/{order_id}/dispatch",
        headers={"Authorization": f"Bearer {farmer_token}"},
    )
    assert invalid.status_code == 400

    paid = client.post(
        f"/api/orders/{order_id}/pay",
        headers={"Authorization": f"Bearer {buyer_token}"},
    )
    assert paid.status_code == 200, paid.text
    dispatched = client.post(
        f"/api/orders/{order_id}/dispatch",
        headers={"Authorization": f"Bearer {farmer_token}"},
    )
    assert dispatched.status_code == 200, dispatched.text
    confirmed = client.post(
        f"/api/orders/{order_id}/confirm-delivery",
        headers={"Authorization": f"Bearer {buyer_token}"},
    )
    assert confirmed.status_code == 200, confirmed.text

    with SessionLocal() as db:
        current = db.get(Order, order_id)
        assert current.status == "DELIVERED"
        payment = db.scalar(select(Payment).where(Payment.order_id == order_id))
        assert payment.status == "RELEASED"

    verified = client.get("/api/ledger/verify")
    assert verified.json()["valid"] is True
    return {"admin_token": admin_token, "order_id": order_id}


def test_full_trade_flow_and_ledger(client: TestClient):
    result = full_trade(client)
    assert result["order_id"]


def test_unverified_buyer_cannot_order(client: TestClient):
    admin_token = make_admin()
    register(client, "9100000011", name="Farmer")
    register(client, "9100000012", role="BUYER", name="Unverified Buyer")
    farmer_token = login_token(client, "9100000011")
    buyer_token = login_token(client, "9100000012")
    listing = client.post(
        "/api/listings",
        json={"crop": "Onion", "quantity_kg": 50, "grade": "B", "ask_price_qtl": 2500},
        headers={"Authorization": f"Bearer {farmer_token}"},
    ).json()
    response = client.post(
        "/api/orders",
        json={"listing_id": listing["id"], "quantity_kg": 10},
        headers={"Authorization": f"Bearer {buyer_token}"},
    )
    assert response.status_code == 403
    assert admin_token


def test_buyer_cannot_read_another_buyers_order(client: TestClient):
    full_trade(client)
    register(client, "9100000003", role="BUYER", name="Other Buyer")
    other_token = login_token(client, "9100000003")
    with SessionLocal() as db:
        order = db.scalar(select(Order))
        other_id = order.id
    response = client.get(
        f"/api/orders/{other_id}",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert response.status_code == 404
