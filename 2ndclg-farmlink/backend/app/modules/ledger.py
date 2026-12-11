from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import LedgerEntry
from ..services.ledger import verify_chain

router = APIRouter(prefix="/api", tags=["ledger"])


@router.get("/ledger/verify")
def ledger_verify(db: Session = Depends(get_db)):
    return verify_chain(db)


@router.get("/ledger/order/{order_id}")
def ledger_order(order_id: str, db: Session = Depends(get_db)):
    entries = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq)).all()
    return [
        {
            "seq": entry.seq,
            "event_type": entry.event_type,
            "payload": entry.payload,
            "hash": entry.hash,
        }
        for entry in entries
        if entry.payload.get("order_id") == order_id
    ]
