from fastapi.testclient import TestClient
from sqlalchemy import select

from app.clients import ml_client
from app.db import SessionLocal
from app.jobs import ingest_festivals, scheduler as scheduler_module
from app.models import AIDecision, FPO, Listing, Notification, Order, User
from app.modules import assistant as assistant_module
from app.security import phone_lookup

from .test_auth import register
from .test_orders import full_trade, login_token, make_admin


def test_notifications_created_and_mark_read(client: TestClient):
    full_trade(client)
    buyer_token = login_token(client, "9100000002")
    headers = {"Authorization": f"Bearer {buyer_token}"}

    notes = client.get("/api/notifications", headers=headers)
    assert notes.status_code == 200, notes.text
    assert any(note["kind"] == "ORDER_PLACED" for note in notes.json())

    unread = client.get("/api/notifications/unread-count", headers=headers).json()["count"]
    assert unread >= 1
    note_id = notes.json()[0]["id"]
    marked = client.post(f"/api/notifications/{note_id}/read", headers=headers)
    assert marked.status_code == 200
    assert marked.json()["read"] is True


def test_iot_cold_chain_alert_and_token(client: TestClient):
    result = full_trade(client)
    order_id = result["order_id"]
    denied = client.post("/api/iot/readings", json={"order_id": order_id, "temp_c": 10})
    assert denied.status_code == 401

    response = client.post(
        "/api/iot/readings",
        json={"order_id": order_id, "temp_c": 10},
        headers={"X-IOT-Token": "change_me"},
    )
    assert response.status_code == 201, response.text
    assert response.json()["alert"] is True

    buyer_token = login_token(client, "9100000002")
    notes = client.get("/api/notifications", headers={"Authorization": f"Bearer {buyer_token}"}).json()
    assert any(note["kind"] == "COLD_CHAIN_ALERT" for note in notes)


def test_chat_log_requires_consent(client: TestClient):
    register(client, "9200000001", role="FARMER", name="Consent Farmer")
    token = login_token(client, "9200000001")
    headers = {"Authorization": f"Bearer {token}"}
    payload = {"text": "tomato price", "intent": "price_query", "reply": "check mandi"}

    denied = client.post("/api/assistant/log", json=payload, headers=headers)
    assert denied.status_code == 403

    granted = client.post(
        "/api/me/share",
        json={"purpose": "chat_logs", "grant": True, "language": "hi"},
        headers=headers,
    )
    assert granted.status_code == 200
    allowed = client.post("/api/assistant/log", json=payload, headers=headers)
    assert allowed.status_code == 200
    # Mongo may or may not be reachable in a test environment; the consent gate
    # is the contract under test, not the driver availability.
    assert isinstance(allowed.json()["persisted"], bool)


def test_share_consent_is_exported(client: TestClient):
    register(client, "9200000002", role="FARMER", name="Share Farmer")
    token = login_token(client, "9200000002")
    headers = {"Authorization": f"Bearer {token}"}
    client.post("/api/me/share", json={"purpose": "fpo_sharing", "grant": True}, headers=headers)
    exported = client.get("/api/me/data-export", headers=headers).json()
    assert any(item["purpose"] == "fpo_sharing" and item["granted"] is True for item in exported["consents"])


def test_grievance_72_hour_window(client: TestClient):
    from datetime import datetime, timedelta, timezone

    result = full_trade(client)
    order_id = result["order_id"]
    buyer_token = login_token(client, "9100000002")
    headers = {"Authorization": f"Bearer {buyer_token}"}

    fresh = client.post(f"/api/orders/{order_id}/dispute?reason=quality", headers=headers)
    assert fresh.status_code == 201, fresh.text

    with SessionLocal() as db:
        order = db.get(Order, order_id)
        order.delivered_at = datetime.now(timezone.utc) - timedelta(hours=73)
        db.commit()
    late = client.post(f"/api/orders/{order_id}/dispute?reason=late", headers=headers)
    assert late.status_code == 400
    assert "72-hour" in late.json()["detail"]


def test_order_fee_is_stored(client: TestClient):
    """S-01: settle the order and assert the 1.5% fee is stored on it."""
    result = full_trade(client)
    farmer_token = login_token(client, "9100000001")
    settled = client.post(
        f"/api/orders/{result['order_id']}/settle",
        headers={"Authorization": f"Bearer {farmer_token}"},
    )
    assert settled.status_code == 200, settled.text
    assert settled.json()["status"] == "SETTLED"
    assert settled.json()["fee_rate"] == 0.015

    with SessionLocal() as db:
        order = db.get(Order, result["order_id"])
        assert order.status == "SETTLED"
        assert order.fee_inr > 0
        assert round(order.fee_inr, 2) == round(order.quantity_kg * order.price_qtl / 100 * 0.015, 2)


def test_fraud_review_transition(client: TestClient, monkeypatch):
    from app.modules import orders as orders_module

    monkeypatch.setattr(
        orders_module,
        "fraud_evaluate",
        lambda features: {"score": 0.92, "model_version": "test-model", "source": "test"},
    )
    admin_token = make_admin()
    register(client, "9300000001", name="Review Farmer")
    register(client, "9300000002", role="BUYER", name="Review Buyer")
    with SessionLocal() as db:
        buyer = db.scalar(select(User).where(User.role == "BUYER"))
        buyer.is_verified = True
        db.commit()
    farmer_token = login_token(client, "9300000001")
    buyer_token = login_token(client, "9300000002")
    listing = client.post(
        "/api/listings",
        json={"crop": "Maize", "quantity_kg": 100, "grade": "B", "ask_price_qtl": 2200},
        headers={"Authorization": f"Bearer {farmer_token}"},
    ).json()
    order = client.post(
        "/api/orders",
        json={"listing_id": listing["id"], "quantity_kg": 10},
        headers={"Authorization": f"Bearer {buyer_token}"},
    )
    assert order.status_code == 201, order.text
    assert order.json()["status"] == "UNDER_REVIEW"

    reviewed = client.post(
        f"/api/admin/orders/{order.json()['id']}/review",
        json={"decision": "APPROVE", "reason": "checked"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert reviewed.status_code == 200, reviewed.text
    assert reviewed.json()["status"] == "CREATED"
    with SessionLocal() as db:
        assert db.get(Order, order.json()["id"]).status == "CREATED"
        assert db.scalar(select(Notification).where(Notification.kind == "ORDER_REVIEW_APPROVE"))


def test_grievance_inside_window_and_after_72h(client: TestClient):
    """G-02: raise within 72 h of delivery; reject once the window has closed."""
    from datetime import datetime, timedelta, timezone

    result = full_trade(client)
    order_id = result["order_id"]
    buyer_token = login_token(client, "9100000002")
    headers = {"Authorization": f"Bearer {buyer_token}"}

    # Inside the window: delivered just now.
    ok = client.post(
        "/api/grievances",
        json={"order_id": order_id, "reason": "Weight short by 8 kg"},
        headers=headers,
    )
    assert ok.status_code == 201, ok.text
    assert ok.json()["status"] == "OPEN"
    assert ok.json()["window_hours"] == 72

    # Push delivery 73 h into the past and try again on the same order.
    with SessionLocal() as db:
        row = db.get(Order, order_id)
        row.delivered_at = datetime.now(timezone.utc) - timedelta(hours=73)
        db.commit()

    late = client.post(
        "/api/grievances",
        json={"order_id": order_id, "reason": "Late complaint"},
        headers=headers,
    )
    assert late.status_code == 400, late.text
    assert "window closed" in late.text.lower()


def test_weather_drought_alert_from_forecast(client: TestClient):
    """E-01: a 14-day rainfall forecast below 50% of normal alerts Pune farmers."""
    admin_token = make_admin()
    register(client, "9400000001", name="Alert Farmer")  # district=Pune via helper
    headers = {"Authorization": f"Bearer {admin_token}"}

    drought = client.post(
        "/api/notifications/alerts/weather",
        json={
            "district": "Pune",
            "forecast_rainfall_mm": 10.0,
            "normal_rainfall_mm": 100.0,
            "days": 14,
        },
        headers=headers,
    )
    assert drought.status_code == 200, drought.text
    body = drought.json()
    assert body["kind"] == "DROUGHT_ALERT"
    assert body["alerts_created"] >= 1
    assert body["ratio"] == 0.1

    with SessionLocal() as db:
        notes = db.scalars(select(Notification).where(Notification.kind == "DROUGHT_ALERT")).all()
        assert notes
        assert all("14 days" in note.body for note in notes)

    normal = client.post(
        "/api/notifications/alerts/weather",
        json={"district": "Pune", "forecast_rainfall_mm": 95, "normal_rainfall_mm": 100},
        headers=headers,
    )
    assert normal.json()["alerts_created"] == 0
    with SessionLocal() as db:
        assert len(db.scalars(select(Notification).where(Notification.kind == "DROUGHT_ALERT")).all()) == 1


def test_admin_can_view_and_set_fpo_saas_plan(client: TestClient):
    """S-02: the FPO SaaS plan flag is visible and editable in admin."""
    with SessionLocal() as db:
        fpo = FPO(name="Audit FPO", registration_no="FPO-01", district="Pune", saas_plan="free")
        db.add(fpo)
        db.commit()
        fpo_id = fpo.id

    headers = {"Authorization": f"Bearer {make_admin()}"}
    listed = client.get("/api/admin/fpos", headers=headers)
    assert listed.status_code == 200, listed.text
    row = next(item for item in listed.json() if item["id"] == fpo_id)
    assert row["saas_plan"] == "free"
    assert row["monthly_fee_inr"] == 0

    changed = client.patch(
        f"/api/admin/fpos/{fpo_id}/saas-plan", json={"plan": "growth"}, headers=headers
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["saas_plan"] == "growth"
    assert changed.json()["monthly_fee_inr"] == 5000
    with SessionLocal() as db:
        assert db.get(FPO, fpo_id).saas_plan == "growth"

    invalid = client.patch(
        f"/api/admin/fpos/{fpo_id}/saas-plan", json={"plan": "unknown"}, headers=headers
    )
    assert invalid.status_code == 400


def test_chat_log_can_be_deleted_by_owner(client: TestClient):
    """N-08: after consent, the user can erase their stored chat logs."""
    register(client, "9410000001", name="Delete Farmer")
    headers = {"Authorization": f"Bearer {login_token(client, '9410000001')}"}
    client.post(
        "/api/me/share",
        json={"purpose": "chat_logs", "grant": True, "language": "hi"},
        headers=headers,
    )
    logged = client.post(
        "/api/assistant/log",
        json={"text": "price?", "intent": "price_query", "reply": "check mandi"},
        headers=headers,
    )
    assert logged.status_code == 200, logged.text

    erased = client.delete("/api/assistant/log", headers=headers)
    assert erased.status_code == 200, erased.text
    assert isinstance(erased.json()["deleted"], int)

    # Revoking consent closes the write path again.
    client.post(
        "/api/me/share", json={"purpose": "chat_logs", "grant": False}, headers=headers
    )
    denied = client.post(
        "/api/assistant/log",
        json={"text": "price?", "intent": "price_query", "reply": "check mandi"},
        headers=headers,
    )
    assert denied.status_code == 403


def test_model_version_in_every_ai_response_and_ai_decisions(client: TestClient, monkeypatch):
    """F-13: user-facing AI responses carry model_version and DB rows store it."""

    def fake_post(path, payload, timeout=6.0):
        if path == "/chat":
            return {
                "intent": "price_query",
                "confidence": 0.9,
                "entities": {},
                "reply": "Check the mandi price.",
                "actions": [],
                "model_version": "chat-test-v1",
            }
        if path == "/price/fair":
            return {
                "fair_price_qtl": 3300.0,
                "band_low": 3135.0,
                "band_high": 3465.0,
                "parts": {},
                "reasons": [{"factor": "grade", "impact_pct": 10.0}],
                "model_version": "pricing-test-v1",
                "source": "test",
            }
        if path == "/fraud/score":
            return {"score": 0.0, "model_version": "fraud-test-v1"}
        return {"model_version": "test-v1"}

    monkeypatch.setattr(ml_client, "_post", fake_post)
    monkeypatch.setattr(assistant_module, "_post", fake_post)

    register(client, "9420000001", name="Version Farmer")
    headers = {"Authorization": f"Bearer {login_token(client, '9420000001')}"}
    listing = client.post(
        "/api/listings",
        json={"crop": "Tomato", "quantity_kg": 100, "grade": "A", "ask_price_qtl": 3000},
        headers=headers,
    )
    assert listing.status_code == 201, listing.text
    assert listing.json()["model_version"] == "pricing-test-v1"

    chat = client.post(
        "/api/assistant/message", json={"text": "tomato price", "lang": "hi"}, headers=headers
    )
    assert chat.status_code == 200, chat.text
    assert chat.json()["model_version"] == "chat-test-v1"

    register(client, "9420000002", role="BUYER", name="Version Buyer")
    with SessionLocal() as db:
        buyer = db.scalar(select(User).where(User.phone_hash == phone_lookup("9420000002")))
        buyer.is_verified = True
        db.commit()
    order = client.post(
        "/api/orders",
        json={"listing_id": listing.json()["id"], "quantity_kg": 10},
        headers={"Authorization": f"Bearer {login_token(client, '9420000002')}"},
    )
    assert order.status_code == 201, order.text
    assert order.json()["fraud_model_version"] == "fraud-test-v1"

    with SessionLocal() as db:
        versions = {row.kind: row.model_version for row in db.scalars(select(AIDecision)).all()}
        assert versions["FAIR_PRICE"] == "pricing-test-v1"
        assert versions["ASSISTANT_REPLY"] == "chat-test-v1"
        assert versions["FRAUD_SCORE"] == "fraud-test-v1"
        assert all(version for version in versions.values())


def test_equal_quality_advisory_regardless_of_transaction_volume(client: TestClient, monkeypatch):
    """G-05: identical advisory inputs yield identical advice for small and large farmers."""
    # Force the deterministic rule path: no network, no model artifact required.
    monkeypatch.setattr(ml_client, "_post", lambda *args, **kwargs: None)

    register(client, "9430000001", name="Small Farmer")  # 1.5 ha from helper
    register(client, "9430000002", name="Large Farmer")
    with SessionLocal() as db:
        large = db.scalar(select(User).where(User.phone_hash == phone_lookup("9430000002")))
        large.land_hectares = 250.0
        for _ in range(12):
            db.add(
                Order(
                    buyer_id=large.id,
                    seller_id=large.id,
                    quantity_kg=100,
                    price_qtl=3000,
                    status="SETTLED",
                    fee_inr=45.0,
                )
            )
        db.commit()

    small_headers = {"Authorization": f"Bearer {login_token(client, '9430000001')}"}
    large_headers = {"Authorization": f"Bearer {login_token(client, '9430000002')}"}
    payload = {
        "crop": "Tomato",
        "quantity_kg": 100,
        "grade": "A",
        "ask_price_qtl": 3000,
        "district": "Pune",
    }
    small = client.post("/api/listings", json=payload, headers=small_headers)
    large = client.post("/api/listings", json=payload, headers=large_headers)
    assert small.status_code == 201, small.text
    assert large.status_code == 201, large.text

    first, second = small.json(), large.json()
    for field in ("fair_price_qtl", "band_low", "band_high", "label", "reasons", "model_version"):
        assert first[field] == second[field], field

    with SessionLocal() as db:
        small_row = db.get(Listing, first["id"])
        large_row = db.get(Listing, second["id"])
        assert small_row.fair_price_qtl == large_row.fair_price_qtl
        assert small_row.fair_reasons == large_row.fair_reasons


def test_festival_calendar_and_scheduler_jobs(monkeypatch, tmp_path):
    """P-05/P-06: real calendar rows and three startable APScheduler cron jobs."""
    summary = ingest_festivals.run()
    assert summary["rows"] >= 24
    assert summary["first_date"] == "2024-01-26"
    assert summary["last_date"] == "2027-12-25"

    scheduler = scheduler_module.create_scheduler()
    jobs = {job.id: job for job in scheduler.get_jobs()}
    assert {"mandi", "weather", "forecast"}.issubset(jobs)
    assert "hour='20'" in str(jobs["mandi"].trigger)
    assert "hour='6'" in str(jobs["weather"].trigger)
    assert "hour='2'" in str(jobs["forecast"].trigger)
    # The scheduler is deliberately left unstarted in the test (no worker threads).
    assert scheduler.state == 0  # STATE_STOPPED

    log_path = tmp_path / "jobs.log"
    monkeypatch.setattr(scheduler_module, "LOG_PATH", log_path)
    fake_jobs = tuple(
        (name, lambda name=name: f"test-{name}", hour, minute)
        for name, _func, hour, minute in scheduler_module.JOBS
    )
    monkeypatch.setattr(scheduler_module, "JOBS", fake_jobs)
    scheduler_module.run_once()
    lines = log_path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == len(fake_jobs)
    assert all(" ok " in line for line in lines)
    assert any("festivals" in line for line in lines)

    def boom():
        raise RuntimeError("offline")

    monkeypatch.setattr(scheduler_module, "JOBS", (("mandi", boom, 20, 0),))
    scheduler_module.run_once()  # failed jobs must not escape and kill the scheduler
    assert "failed RuntimeError" in log_path.read_text(encoding="utf-8")
