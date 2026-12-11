"""Profiles and dashboard read persisted rows instead of demo fallbacks."""
from fastapi.testclient import TestClient

from .test_auth import register
from .test_orders import login_token


def test_farmer_profile_and_dashboard_are_real(client: TestClient):
    register(client, "9300000301", name="Real Farmer")
    headers = {"Authorization": f"Bearer {login_token(client, '9300000301')}"}

    profile = client.get("/api/farmer/profile", headers=headers)
    assert profile.status_code == 200
    body = profile.json()["profile"]
    assert body["user"]["name"] == "Real Farmer"
    assert body["district"] == "Pune"
    assert body["landArea"] == 1.5

    patched = client.patch(
        "/api/farmer/profile",
        headers=headers,
        json={"gender": "Female", "land_hectares": 2.25, "district": "Nashik"},
    )
    assert patched.status_code == 200
    assert patched.json()["profile"]["user"]["gender"] == "Female"
    assert patched.json()["profile"]["landArea"] == 2.25

    before = client.get("/api/dashboard", headers=headers).json()
    assert before["stats"]["activeListings"] == 0
    assert before["stats"]["totalLandArea"] == 2.25
    assert before["cropDistribution"] == []

    listing = client.post(
        "/api/listings",
        headers=headers,
        json={
            "crop": "Tomato",
            "quantity_kg": 400,
            "grade": "A",
            "ask_price_qtl": 2400,
            "district": "Nashik",
        },
    )
    assert listing.status_code == 201

    after = client.get("/api/dashboard", headers=headers).json()
    assert after["stats"]["activeListings"] == 1
    assert after["stats"]["totalProduction"] == 400
    assert after["cropDistribution"] == [{"name": "Tomato", "value": 400}]
    assert after["activeListings"][0]["cropName"] == "Tomato"
    assert after["yieldHistory"] == []
    assert after["aiInsights"] == []


def test_buyer_and_fpo_profile(client: TestClient):
    register(client, "9300000302", role="BUYER", name="Real Buyer")
    buyer = {"Authorization": f"Bearer {login_token(client, '9300000302')}"}
    response = client.get("/api/buyer/profile", headers=buyer)
    assert response.status_code == 200
    assert response.json()["profile"]["user"]["name"] == "Real Buyer"

    register(client, "9300000303", role="FPO", name="Real FPO")
    fpo = {"Authorization": f"Bearer {login_token(client, '9300000303')}"}
    response = client.get("/api/fpo/profile", headers=fpo)
    assert response.status_code == 200
    assert response.json()["profile"]["saasPlan"] == "free"
