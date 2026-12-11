"""N-07 advisory RAG tests and Q-06 backend IoT ingestion contract test.

The IoT test runs in a subprocess against the real backend app with an isolated
SQLite database, because the two services both define a package named ``app``.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from app import advisory as advisory_module
from app.main import app

REPO = Path(__file__).resolve().parents[2]
BACKEND = REPO / "backend"
client = TestClient(app)

# A real test module executed from backend/ with DATABASE_URL pointed at SQLite.
# It posts a grade reading with drift 6 and checks the stored row + alert.
BACKEND_IOT_TEST = '''
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import Base, SessionLocal, engine
from app.main import app
from app import models  # register tables
from app.models import FPO, Notification, QualityReading, User


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def _seed_fpo():
    with SessionLocal() as db:
        db.add(FPO(id="fpo-123", name="Demo FPO"))
        db.add(User(id="fpo-user", phone="9000000009", phone_hash="h-fpo",
                    name="FPO staff", password_hash="x", role="FPO", fpo_id="fpo-123"))
        db.commit()


def test_drift_six_percent_creates_notification_and_row():
    _seed_fpo()
    response = TestClient(app).post(
        "/api/iot/grade-readings",
        headers={"X-IOT-Token": "iot-test-token"},
        json={"grade": "A", "confidence": 0.91, "drift_pct": 6.0,
              "device_id": "pi-001", "fpo_id": "fpo-123"},
    )
    assert response.status_code == 201, response.text
    assert response.json()["alert"] is True
    with SessionLocal() as db:
        rows = db.scalars(select(QualityReading)).all()
        assert len(rows) == 1
        assert (rows[0].grade, rows[0].drift_pct, rows[0].device_id) == ("A", 6.0, "pi-001")
        notes = db.scalars(select(Notification)).all()
        assert any(n.kind == "QUALITY_DRIFT_ALERT" for n in notes)


def test_below_threshold_and_invalid_payload():
    _seed_fpo()
    api = TestClient(app)
    ok = api.post(
        "/api/iot/grade-readings",
        headers={"X-IOT-Token": "iot-test-token"},
        json={"grade": "B", "confidence": 0.8, "drift_pct": 4.0,
              "device_id": "pi-002", "fpo_id": "fpo-123", "temp_c": 5.0},
    )
    assert ok.status_code == 201, ok.text
    assert ok.json()["alert"] is False
    bad = api.post(
        "/api/iot/grade-readings",
        headers={"X-IOT-Token": "iot-test-token"},
        json={"grade": "Z", "confidence": 0.8, "drift_pct": 6.0, "device_id": "pi-002"},
    )
    assert bad.status_code == 422
    with SessionLocal() as db:
        assert len(db.scalars(select(QualityReading)).all()) == 1
        assert len(db.scalars(select(Notification)).all()) == 0
'''


def test_backend_iot_drift_alert_uses_sqlite(tmp_path):
    test_file = tmp_path / "test_iot_contract.py"
    test_file.write_text(BACKEND_IOT_TEST, encoding="utf-8")
    database = tmp_path / "iot.db"
    env = dict(os.environ)
    env.update(
        DATABASE_URL=f"sqlite:///{database.as_posix()}",
        IOT_INGEST_TOKEN="iot-test-token",
        PYTHONPATH=str(BACKEND),
        REDIS_URL="redis://127.0.0.1:1/0",
    )
    result = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", str(test_file)],
        cwd=str(BACKEND),
        env=env,
        capture_output=True,
        text=True,
        timeout=180,
    )
    assert result.returncode == 0, f"backend IoT tests failed:\n{result.stdout}\n{result.stderr}"


def test_advisory_endpoint_without_llm_key(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    response = client.post(
        "/ml/advisory",
        json={"question": "टमाटर early blight के लिए mancozeb स्प्रे कैसे करें?", "lang": "hi"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["used_llm"] is False and body["used_llm_key"] is False
    assert body["retrieval"] in {"faiss", "keyword"}
    assert body["sources"], "every answer must carry a source citation"
    assert body["sources"][0]["url"].startswith("https://") or body["sources"][0]["url"].startswith("http://")
    assert body["sources"][0]["url"] in body["answer"]
    assert "early blight" in body["answer"].lower()
    assert "mancozeb" in body["answer"].lower()


def test_keyword_fallback_when_index_missing(monkeypatch):
    monkeypatch.setattr(advisory_module, "INDEX_FILE", Path("/nonexistent/index.faiss"))
    advisory_module.load_store.cache_clear()
    try:
        result = advisory_module.answer_advisory("tomato fruit borer spray", "en")
        assert result["retrieval"] == "keyword"
        assert result["used_llm"] is False
        assert result["sources"]
        assert "fruit borer" in result["answer"].lower()
    finally:
        advisory_module.load_store.cache_clear()
