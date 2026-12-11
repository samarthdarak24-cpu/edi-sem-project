from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import AIDecision, FPO, Grievance, Listing, Order, Payment, User
from ..modules.notifications import notify
from ..security import require
from ..services.ledger import append
from ..services.order_state import transition

router = APIRouter(prefix="/api", tags=["admin"])


class ReviewIn(BaseModel):
    decision: str
    reason: str = ""


# S-02: SaaS plans and their monthly price in INR (report §7 revenue model).
SAAS_PLAN_FEES_INR = {"free": 0, "basic": 2000, "standard": 3500, "growth": 5000}


class SaaSPlanIn(BaseModel):
    plan: str


def _fpo_view(row: FPO) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "district": row.district,
        "saas_plan": row.saas_plan,
        "monthly_fee_inr": SAAS_PLAN_FEES_INR.get(row.saas_plan, 0),
    }


# Order lifecycle buckets used by the platform KPI cards. Terminal states settle
# the transaction; everything else is still moving. These mirror the Express
# admin route so the React dashboard reads the same fields from either API.
COMPLETED_STATES = {"SETTLED", "DELIVERED", "COMPLETED", "PAYMENT_RELEASED"}
CLOSED_STATES = {"CANCELLED", "REFUNDED", "DISPUTED"}


@router.get("/admin/overview")
def overview(
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    """Platform-wide KPIs from PostgreSQL (the React admin dashboard calls this)."""
    users = db.scalars(select(User)).all()
    listings = db.scalars(select(Listing)).all()
    orders = db.scalars(select(Order)).all()
    payments = db.scalars(select(Payment)).all()

    orders_by_status: dict[str, int] = {}
    for order in orders:
        orders_by_status[order.status] = orders_by_status.get(order.status, 0) + 1
    completed = sum(count for status, count in orders_by_status.items() if status in COMPLETED_STATES)
    closed = sum(count for status, count in orders_by_status.items() if status in CLOSED_STATES)

    return {
        "totalUsers": len(users),
        "totalFarmers": sum(1 for row in users if row.role == "FARMER"),
        "totalFpos": sum(1 for row in users if row.role == "FPO"),
        "totalBuyers": sum(1 for row in users if row.role == "BUYER"),
        "totalOrders": len(orders),
        "completedOrders": completed,
        "pendingOrders": len(orders) - completed - closed,
        "closedOrders": closed,
        "ordersByStatus": orders_by_status,
        "totalGMV": round(sum(p.amount_inr for p in payments if p.status == "RELEASED"), 2),
        "pendingPayments": sum(1 for p in payments if p.status == "HELD"),
        "activeListings": sum(1 for row in listings if row.status == "ACTIVE"),
        "totalListings": len(listings),
        "soldOut": sum(1 for row in listings if row.status == "SOLD"),
        # Listing quantities are stored in kg.
        "totalQuantity": round(sum(row.quantity_kg for row in listings), 2),
        "totalQuantityKg": round(sum(row.quantity_kg for row in listings), 2),
        "openGrievances": len(
            db.scalars(select(Grievance).where(Grievance.status == "OPEN")).all()
        ),
    }


@router.get("/admin/orders")
def admin_orders(
    status: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    """Order list for the admin dashboard; joins the listing crop name."""
    query = select(Order).order_by(Order.created_at.desc()).limit(limit)
    if status:
        query = query.where(Order.status == status.upper())
    rows = db.scalars(query).all()
    listing_ids = {row.listing_id for row in rows if row.listing_id}
    listings = (
        {row.id: row for row in db.scalars(select(Listing).where(Listing.id.in_(listing_ids))).all()}
        if listing_ids
        else {}
    )
    payload = []
    for row in rows:
        listing = listings.get(row.listing_id or "")
        payload.append(
            {
                "id": row.id,
                "orderNumber": row.id[:8].upper(),
                "status": row.status,
                "quantity_kg": row.quantity_kg,
                "price_qtl": row.price_qtl,
                "totalAmount": round(row.quantity_kg * row.price_qtl / 100, 2),
                "fee_inr": row.fee_inr,
                "items": [
                    {
                        "cropName": listing.crop if listing else "Produce",
                        "quantity": row.quantity_kg,
                    }
                ],
                "createdAt": row.created_at.isoformat() if row.created_at else None,
            }
        )
    return {"orders": payload, "total": len(payload)}


@router.get("/admin/verification-queue")
def verification_queue(
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(User).where(User.is_verified.is_(False))).all()
    return [{"id": row.id, "name": row.name, "role": row.role} for row in rows]


@router.post("/admin/verify/{user_id}")
def verify_user(
    user_id: str,
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(404, "User not found")
    target.is_verified = True
    append(db, "USER_VERIFIED", {"user_id": user_id, "by": user["sub"]})
    db.commit()
    return {"id": user_id, "is_verified": True}


@router.get("/admin/fraud-queue")
def fraud_queue(
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(Order).where(Order.status == "UNDER_REVIEW")).all()
    return [{"id": row.id, "fraud_score": row.fraud_score, "status": row.status} for row in rows]


@router.post("/admin/orders/{order_id}/review")
def review_order(
    order_id: str,
    payload: ReviewIn,
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    decision = payload.decision.upper()
    if decision not in {"APPROVE", "REJECT"}:
        raise HTTPException(400, "Decision must be APPROVE or REJECT")
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    if order.status != "UNDER_REVIEW":
        raise HTTPException(400, "Order is not under review")
    new_status = "CREATED" if decision == "APPROVE" else "CANCELLED"
    transition(db, order, new_status, user["sub"])
    append(
        db,
        "ORDER_REVIEWED",
        {
            "order_id": order_id,
            "decision": decision,
            "reason": payload.reason,
            "by": user["sub"],
        },
    )
    for recipient in (order.buyer_id, order.seller_id):
        notify(
            db,
            recipient,
            "ORDER_REVIEW_" + decision,
            "Order review completed",
            f"Order {order_id} was {decision.lower()}d. {payload.reason}".strip(),
        )
    db.commit()
    return {"order_id": order_id, "status": order.status, "decision": decision}


@router.get("/admin/fpos")
def saas_fpos_list(
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    """S-02: every FPO's SaaS plan flag is visible to admins."""
    return [_fpo_view(row) for row in db.scalars(select(FPO)).all()]


@router.patch("/admin/fpos/{fpo_id}/saas-plan")
def set_saas_plan(
    fpo_id: str,
    payload: SaaSPlanIn,
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    """Set an FPO's SaaS plan; Rs. 2,000-5,000/month for paid plans."""
    plan = payload.plan.strip().lower()
    if plan not in SAAS_PLAN_FEES_INR:
        raise HTTPException(400, f"Unknown SaaS plan; choose from {sorted(SAAS_PLAN_FEES_INR)}")
    fpo = db.get(FPO, fpo_id)
    if fpo is None:
        raise HTTPException(404, "FPO not found")
    old_plan = fpo.saas_plan
    fpo.saas_plan = plan
    append(db, "FPO_SAAS_PLAN_CHANGED", {"fpo_id": fpo_id, "from": old_plan, "to": plan, "by": user["sub"]})
    db.commit()
    return _fpo_view(fpo)


@router.get("/admin/model-versions")
def model_versions(
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(AIDecision)).all()
    versions: dict[str, int] = {}
    for row in rows:
        versions[row.model_version] = versions.get(row.model_version, 0) + 1
    return [{"model_version": key, "decisions": value} for key, value in sorted(versions.items())]
