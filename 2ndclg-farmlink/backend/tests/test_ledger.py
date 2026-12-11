from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import LedgerEntry
from app.services.ledger import append, verify_chain

from .test_orders import full_trade


def test_tampering_detected(client: TestClient):
    full_trade(client)
    with SessionLocal() as db:
        entries = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq)).all()
        assert len(entries) > 0
        broken_seq = entries[0].seq
        entries[0].payload = {"tampered": True}
        db.commit()
    result = client.get("/api/ledger/verify").json()
    assert result["valid"] is False
    assert result["broken_at"] == broken_seq


def test_empty_chain_valid(client: TestClient):
    assert client.get("/api/ledger/verify").json() == {"valid": True, "entries": 0}
