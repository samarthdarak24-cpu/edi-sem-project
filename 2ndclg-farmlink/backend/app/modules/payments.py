from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Payment
from ..security import require

router = APIRouter(prefix="/api", tags=["payments"])


@router.get("/payments/{order_id}")
def payment_for_order(
    order_id: str,
    user: dict = Depends(require("BUYER", "FARMER", "FPO", "ADMIN")),
    db: Session = Depends(get_db),
):
    payment = db.scalar(select(Payment).where(Payment.order_id == order_id))
    if payment is None:
        raise HTTPException(404, "Payment not found")
    return {
        "id": payment.id,
        "order_id": payment.order_id,
        "provider": payment.provider,
        "reference": payment.reference,
        "status": payment.status,
    }
