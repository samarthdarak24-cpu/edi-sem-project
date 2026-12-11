from sqlalchemy import select

from app.db import SessionLocal
from app.models import Order, Payment
from app.services.payments import MockEscrow, RazorpayTest

from .test_orders import full_trade


def test_mock_escrow_hold_and_release(client):
    full_trade(client)
    with SessionLocal() as db:
        payment = db.scalar(select(Payment))
        assert payment.provider == "MockEscrow"
        assert payment.status == "RELEASED"


def test_razorpay_test_adapter(client):
    full_trade(client)
    with SessionLocal() as db:
        order_id = db.scalar(select(Order.id))
        provider = RazorpayTest()
        payment = provider.hold(db, order_id, 1000.0)
        assert provider.name == "RazorpayTest"
        assert payment.reference.startswith("rzp_test_")
        db.rollback()
