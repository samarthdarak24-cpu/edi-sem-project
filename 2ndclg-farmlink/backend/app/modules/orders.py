from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..clients.ml_client import fraud_evaluate
from ..db import get_db
from ..models import AIDecision, Grievance, Listing, Order, Payment, User
from ..modules.notifications import notify
from ..security import require
from ..services.ledger import append
from ..services.order_state import InvalidTransition, transition
from ..services.payments import MockEscrow

router = APIRouter(prefix="/api", tags=["orders"])
provider = MockEscrow()

# S-01: 1.5% platform fee (within the report's 1-2% band), charged on settlement.
FEE_RATE = 0.015


def calculate_fee(quantity_kg: float, price_qtl: float) -> float:
    """Fee in INR for an order worth ``quantity_kg / 100 * price_qtl`` rupees."""
    return round(quantity_kg * price_qtl / 100 * FEE_RATE, 2)


class OrderIn(BaseModel):
    listing_id: str
    quantity_kg: float = Field(gt=0)


@router.post("/orders", status_code=201)
def create_order(
    payload: OrderIn,
    user: dict = Depends(require("BUYER")),
    db: Session = Depends(get_db),
):
    buyer = db.get(User, user["sub"])
    if buyer is None or not buyer.is_verified:
        raise HTTPException(403, "Buyer not verified")
    listing = db.get(Listing, payload.listing_id)
    if listing is None or listing.status != "ACTIVE":
        raise HTTPException(404, "Listing not available")
    if payload.quantity_kg > listing.quantity_kg:
        raise HTTPException(400, "Quantity exceeds listing")

    features = {
        "price_dev_vs_fair": round(float(listing.ask_price_qtl - (listing.fair_price_qtl or listing.ask_price_qtl)), 2),
        "qty_zscore_for_crop": 0.0,
        "buyer_orders_24h": 0,
        "account_age_days": 0,
        "hour_of_day": datetime.now(timezone.utc).hour,
        "repeat_pair_ratio": 0.0,
    }
    fraud = fraud_evaluate(features)
    score = fraud["score"]
    order = Order(
        listing_id=listing.id,
        buyer_id=user["sub"],
        seller_id=listing.seller_id,
        quantity_kg=payload.quantity_kg,
        price_qtl=listing.ask_price_qtl,
        status="UNDER_REVIEW" if score >= 0.7 else "CREATED",
        fraud_score=score,
        fee_inr=calculate_fee(payload.quantity_kg, listing.ask_price_qtl),
    )
    db.add(order)
    db.add(
        AIDecision(
            kind="FRAUD_SCORE",
            input=features,
            output=fraud,
            model_version=fraud["model_version"],
            user_id=user["sub"],
        )
    )
    listing.quantity_kg -= payload.quantity_kg
    if listing.quantity_kg <= 0:
        listing.status = "SOLD"
    db.flush()
    append(db, "ORDER_CREATED", {"order_id": order.id, "listing_id": listing.id, "buyer_id": user["sub"]})
    if order.status == "UNDER_REVIEW":
        notify(
            db,
            user["sub"],
            "ORDER_UNDER_REVIEW",
            "Order under review",
            f"Order {order.id} is awaiting admin approval (fraud score {score:.2f}).",
        )
    else:
        notify(db, user["sub"], "ORDER_PLACED", "Order placed", f"Order {order.id} was placed successfully.")
        notify(
            db,
            listing.seller_id,
            "NEW_ORDER",
            "New order received",
            f"Order {order.id} for {payload.quantity_kg} kg of {listing.crop} was placed.",
        )
    db.commit()
    return {
        "id": order.id,
        "status": order.status,
        "fraud_score": score,
        "fraud_model_version": fraud["model_version"],
        "fee_inr": order.fee_inr,
    }


@router.get("/orders/{order_id}")
def get_order(
    order_id: str,
    user: dict = Depends(require("BUYER", "FARMER", "FPO", "ADMIN")),
    db: Session = Depends(get_db),
):
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    role = user.get("role", "").upper()
    if role != "ADMIN" and user["sub"] not in {order.buyer_id, order.seller_id}:
        raise HTTPException(404, "Order not found")
    return {
        "id": order.id,
        "status": order.status,
        "buyer_id": order.buyer_id,
        "seller_id": order.seller_id,
        "quantity_kg": order.quantity_kg,
        "price_qtl": order.price_qtl,
        "fraud_score": order.fraud_score,
    }


@router.post("/orders/{order_id}/pay")
def pay_order(
    order_id: str,
    user: dict = Depends(require("BUYER")),
    db: Session = Depends(get_db),
):
    order = db.get(Order, order_id)
    if order is None or order.buyer_id != user["sub"]:
        raise HTTPException(404, "Order not found")
    try:
        transition(db, order, "ESCROW_FUNDED", user["sub"])
    except InvalidTransition as exc:
        raise HTTPException(400, str(exc))
    payment = provider.hold(db, order_id, order.quantity_kg * order.price_qtl / 100)
    append(db, "PAYMENT_HELD", {"order_id": order_id, "reference": payment.reference})
    db.commit()
    return {"order_id": order_id, "status": order.status, "payment_reference": payment.reference}


@router.post("/orders/{order_id}/dispatch")
def dispatch_order(
    order_id: str,
    user: dict = Depends(require("FARMER", "FPO")),
    db: Session = Depends(get_db),
):
    order = db.get(Order, order_id)
    if order is None or order.seller_id != user["sub"]:
        raise HTTPException(404, "Order not found")
    try:
        transition(db, order, "DISPATCHED", user["sub"])
    except InvalidTransition as exc:
        raise HTTPException(400, str(exc))
    db.commit()
    return {"order_id": order_id, "status": order.status}


@router.post("/orders/{order_id}/confirm-delivery")
def confirm_delivery(
    order_id: str,
    user: dict = Depends(require("BUYER")),
    db: Session = Depends(get_db),
):
    order = db.get(Order, order_id)
    if order is None or order.buyer_id != user["sub"]:
        raise HTTPException(404, "Order not found")
    try:
        transition(db, order, "DELIVERED", user["sub"])
    except InvalidTransition as exc:
        raise HTTPException(400, str(exc))
    payment = db.scalar(select(Payment).where(Payment.order_id == order_id))
    if payment:
        provider.release(db, payment)
        append(db, "PAYMENT_RELEASED", {"order_id": order_id, "reference": payment.reference})
    db.commit()
    return {"order_id": order_id, "status": order.status, "escrow": payment.status if payment else None}


@router.post("/orders/{order_id}/settle")
def settle_order(
    order_id: str,
    user: dict = Depends(require("FARMER", "FPO", "ADMIN")),
    db: Session = Depends(get_db),
):
    """S-01: settle a delivered order and store the final 1.5% platform fee."""
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    if user.get("role", "").upper() != "ADMIN" and user["sub"] != order.seller_id:
        raise HTTPException(404, "Order not found")
    try:
        transition(db, order, "SETTLED", user["sub"])
    except InvalidTransition as exc:
        raise HTTPException(400, str(exc))
    order.fee_inr = calculate_fee(order.quantity_kg, order.price_qtl)
    append(
        db,
        "FEE_CHARGED",
        {"order_id": order_id, "fee_inr": order.fee_inr, "rate": FEE_RATE},
    )
    db.commit()
    return {
        "order_id": order_id,
        "status": order.status,
        "fee_inr": order.fee_inr,
        "fee_rate": FEE_RATE,
    }


@router.post("/orders/{order_id}/dispute", status_code=201)
def dispute_order(
    order_id: str,
    reason: str,
    user: dict = Depends(require("BUYER", "FARMER", "FPO")),
    db: Session = Depends(get_db),
):
    order = db.get(Order, order_id)
    if order is None or user["sub"] not in {order.buyer_id, order.seller_id}:
        raise HTTPException(404, "Order not found")
    if order.delivered_at:
        delivered = order.delivered_at if order.delivered_at.tzinfo is not None else order.delivered_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - delivered > timedelta(hours=72):
            raise HTTPException(400, "72-hour grievance window closed")
    try:
        transition(db, order, "DISPUTED", user["sub"])
    except InvalidTransition as exc:
        raise HTTPException(400, str(exc))
    grievance = Grievance(order_id=order_id, raised_by=user["sub"], reason=reason)
    db.add(grievance)
    db.flush()
    append(db, "GRIEVANCE_RAISED", {"grievance_id": grievance.id, "order_id": order_id})
    db.commit()
    return {"grievance_id": grievance.id, "status": "OPEN"}
