from __future__ import annotations

import uuid
from typing import Protocol

from sqlalchemy.orm import Session

from ..models import Payment


class PaymentProvider(Protocol):
    name: str

    def hold(self, db: Session, order_id: str, amount: float) -> Payment: ...
    def release(self, db: Session, payment: Payment) -> None: ...
    def refund(self, db: Session, payment: Payment) -> None: ...


class MockEscrow:
    name = "MockEscrow"

    def _get(self, db: Session, order_id: str) -> Payment | None:
        return db.query(Payment).filter(Payment.order_id == order_id).first()

    def hold(self, db: Session, order_id: str, amount: float) -> Payment:
        existing = self._get(db, order_id)
        if existing:
            return existing
        payment = Payment(
            order_id=order_id,
            provider=self.name,
            reference=f"mock_{uuid.uuid4().hex[:12]}",
            amount_inr=amount,
            status="HELD",
        )
        db.add(payment)
        db.flush()
        return payment

    def release(self, db: Session, payment: Payment) -> None:
        payment.status = "RELEASED"

    def refund(self, db: Session, payment: Payment) -> None:
        payment.status = "REFUNDED"


class RazorpayTest(MockEscrow):
    """Test-mode adapter. Never contacts Razorpay without live test keys."""

    name = "RazorpayTest"

    def hold(self, db: Session, order_id: str, amount: float) -> Payment:
        payment = super().hold(db, order_id, amount)
        payment.provider = self.name
        payment.reference = f"rzp_test_{uuid.uuid4().hex[:10]}"
        return payment
