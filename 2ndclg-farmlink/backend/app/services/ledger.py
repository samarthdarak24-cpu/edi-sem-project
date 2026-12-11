import hashlib
import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import LedgerEntry

GENESIS = "0" * 64


def _hash(prev_hash: str, event_type: str, payload: dict) -> str:
    body = json.dumps(
        {"p": prev_hash, "e": event_type, "d": payload},
        sort_keys=True,
        default=str,
    )
    return hashlib.sha256(body.encode()).hexdigest()


def append(db: Session, event_type: str, payload: dict) -> LedgerEntry:
    """Append an entry in the caller's transaction (no commit here)."""
    last = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(1)).first()
    prev_hash = last.hash if last else GENESIS
    entry = LedgerEntry(
        event_type=event_type,
        payload=payload,
        prev_hash=prev_hash,
        hash=_hash(prev_hash, event_type, payload),
    )
    db.add(entry)
    db.flush()
    return entry


def verify_chain(db: Session) -> dict:
    expected_prev = GENESIS
    entries = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq)).all()
    for entry in entries:
        if entry.prev_hash != expected_prev or entry.hash != _hash(expected_prev, entry.event_type, entry.payload):
            return {"valid": False, "broken_at": entry.seq, "entries": len(entries)}
        expected_prev = entry.hash
    return {"valid": True, "entries": len(entries)}
