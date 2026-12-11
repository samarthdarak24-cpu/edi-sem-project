"""Locust scenarios for the KisanNexus/FarmLink FastAPI backend.

Run from repo root (does NOT require docker compose):
    locust -f tests/load/locustfile.py --host http://localhost:8080

Headless example (choose a concurrency your machine can actually sustain):
    locust -f tests/load/locustfile.py --headless -u 100 -r 10 -t 5m \
        --host http://localhost:8080 --csv=reports/load_results

Set DEMO_FARMER_PHONE / DEMO_BUYER_PHONE / DEMO_PASSWORD to match your seeded
demo users (see backend/seed_demo_data.py). This file was not executed when it
was added; any results must be recorded from a real run.
"""
import os

from locust import HttpUser, between, task

FARMER_PHONE = os.getenv("DEMO_FARMER_PHONE", "9000000101")
BUYER_PHONE = os.getenv("DEMO_BUYER_PHONE", "9000000103")
PASSWORD = os.getenv("DEMO_PASSWORD", "password123")
CROP = os.getenv("LOAD_CROP", "Tomato")
DISTRICT = os.getenv("LOAD_DISTRICT", "Pune")


def bearer(response) -> dict:
    token = (response.json() or {}).get("access_token") if response else None
    return {"Authorization": f"Bearer {token}"} if token else {}


class BrowseUser(HttpUser):
    """Unauthenticated read traffic: health, public listing search."""

    wait_time = between(1, 3)
    weight = 3

    @task(3)
    def search_listings(self):
        self.client.get("/api/listings", params={"crop": CROP, "district": DISTRICT}, name="/api/listings?crop,district")

    @task(1)
    def health(self):
        self.client.get("/api/health", name="/api/health")


class FarmerUser(HttpUser):
    """Authenticated farmer: login -> list -> fair price -> quote."""

    wait_time = between(1, 4)
    weight = 2

    def on_start(self):
        response = self.client.post(
            "/api/auth/login",
            json={"phone": FARMER_PHONE, "password": PASSWORD},
            name="/api/auth/login",
        )
        self.headers = bearer(response)

    @task(4)
    def browse(self):
        self.client.get("/api/listings", params={"crop": CROP}, headers=self.headers, name="/api/listings?crop")

    @task(2)
    def fair_price(self):
        # Fair price is computed as part of listing creation in this backend.
        self.client.post(
            "/api/listings",
            json={
                "crop": CROP,
                "quantity_kg": 500,
                "grade": "A",
                "ask_price_qtl": 3000,
                "district": DISTRICT,
            },
            headers=self.headers,
            name="/api/listings (create)",
        )

    @task(1)
    def ask_assistant(self):
        self.client.post(
            "/api/assistant/message",
            json={"text": "टमाटर का भाव", "lang": "hi"},
            headers=self.headers,
            name="/api/assistant/message",
        )


class BuyerUser(HttpUser):
    """Authenticated buyer: login -> search -> RFQ -> quote -> accept order."""

    wait_time = between(2, 5)
    weight = 1

    def on_start(self):
        response = self.client.post(
            "/api/auth/login",
            json={"phone": BUYER_PHONE, "password": PASSWORD},
            name="/api/auth/login",
        )
        self.headers = bearer(response)
        farmer_login = self.client.post(
            "/api/auth/login",
            json={"phone": FARMER_PHONE, "password": PASSWORD},
            name="/api/auth/login (farmer)",
        )
        self.farmer_headers = bearer(farmer_login)

    @task(5)
    def search(self):
        self.client.get("/api/listings", params={"crop": CROP}, headers=self.headers, name="/api/listings?crop")

    @task(2)
    def rfq_to_order(self):
        created = self.client.post(
            "/api/rfqs",
            json={"crop": CROP, "quantity_kg": 200, "district": DISTRICT},
            headers=self.headers,
            name="/api/rfqs (create)",
        )
        if created.status_code != 201:
            return
        rfq_id = created.json().get("id")
        quoted = self.client.post(
            f"/api/rfqs/{rfq_id}/quotes",
            json={"price_qtl": 2950},
            headers=self.farmer_headers,
            name="/api/rfqs/{id}/quotes",
        )
        if quoted.status_code != 201:
            return
        self.client.post(
            f"/api/rfqs/{rfq_id}/accept",
            params={"quote_id": quoted.json().get("id")},
            headers=self.headers,
            name="/api/rfqs/{id}/accept",
        )

    @task(1)
    def verify_ledger(self):
        self.client.get("/api/ledger/verify", headers=self.headers, name="/api/ledger/verify")
