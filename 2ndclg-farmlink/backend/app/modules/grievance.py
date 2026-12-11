from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Grievance, Order
from ..security import current_user, require
from ..services.ledger import append
from ..services.order_state import transition

router = APIRouter(prefix="/api", tags=["grievance"])

# G-02: a grievance may only be raised inside this window after delivery.
GRIEVANCE_WINDOW_HOURS = 72


class GrievanceIn(BaseModel):
    order_id: str
    reason: str


@router.post("/grievances", status_code=201)
def raise_grievance(
    payload: GrievanceIn,
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    """Raise a grievance within 72 hours of delivery, then freeze the order.

    The window is measured from `Order.delivered_at`, not from order creation,
    so a buyer cannot complain about produce that was never delivered and cannot
    reopen a settled order weeks later.
    """
    order = db.get(Order, payload.order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    if user["sub"] not in (order.buyer_id, getattr(order, "farmer_id", None)):
        raise HTTPException(403, "Not a party to this order")
    if order.delivered_at is None:
        raise HTTPException(400, "Grievance window opens only after delivery")

    delivered = order.delivered_at
    if delivered.tzinfo is None:
        delivered = delivered.replace(tzinfo=timezone.utc)
    age = datetime.now(timezone.utc) - delivered
    if age > timedelta(hours=GRIEVANCE_WINDOW_HOURS):
        raise HTTPException(
            400,
            f"Grievance window closed: {age.total_seconds() / 3600:.1f} h after delivery "
            f"(limit {GRIEVANCE_WINDOW_HOURS} h)",
        )

    grievance = Grievance(
        order_id=order.id,
        raised_by=user["sub"],
        reason=payload.reason.strip() or "No reason given",
        status="OPEN",
    )
    db.add(grievance)
    if order.status == "SETTLED":
        # Funds are already released; a grievance can still be recorded but the
        # order state cannot move (SETTLED -> DISPUTED is not a legal edge).
        pass
    elif order.status == "DELIVERED":
        transition(db, order, "DISPUTED", user["sub"])
    append(
        db,
        "GRIEVANCE_RAISED",
        {"grievance_id": grievance.id, "order_id": order.id, "by": user["sub"]},
    )
    db.commit()
    return {
        "id": grievance.id,
        "order_id": order.id,
        "status": grievance.status,
        "window_hours": GRIEVANCE_WINDOW_HOURS,
        "hours_since_delivery": round(age.total_seconds() / 3600, 2),
    }



@router.get("/grievances")
def list_grievances(
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(Grievance).order_by(Grievance.created_at.desc())).all()
    return [
        {
            "id": row.id,
            "order_id": row.order_id,
            "reason": row.reason,
            "status": row.status,
        }
        for row in rows
    ]


@router.post("/grievances/{grievance_id}/resolve")
def resolve_grievance(
    grievance_id: str,
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    grievance = db.get(Grievance, grievance_id)
    if grievance is None:
        raise HTTPException(404, "Grievance not found")
    grievance.status = "RESOLVED"
    grievance.resolved_at = datetime.now(timezone.utc)
    order = db.get(Order, grievance.order_id)
    if order and order.status == "DISPUTED":
        transition(db, order, "SETTLED", user["sub"])
    append(db, "GRIEVANCE_RESOLVED", {"grievance_id": grievance_id, "by": user["sub"]})
    db.commit()
    return {"id": grievance_id, "status": "RESOLVED"}
