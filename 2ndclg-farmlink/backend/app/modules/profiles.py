"""DB-backed farmer/buyer/FPO profiles and dashboard (no demo fallback).

The React client asks for `/farmer/profile`, `/fpo/profile` and `/dashboard`.
Without these routes every request fell through to `fallbackDispatcher`, so a
freshly registered user saw demo data. These endpoints read the real rows.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import FPO, Listing, MandiPrice, Notification, Order, Payment, User
from ..security import decrypt_field, require

router = APIRouter(prefix="/api", tags=["profiles"])

GRADE_HEALTH = {"A+": 96, "A": 90, "B": 80, "C": 66}
OPEN_ORDER_STATES = {"CREATED", "PAID", "DISPATCHED"}


class ProfilePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    language: str | None = None
    state: str | None = None
    district: str | None = None
    gender: str | None = None
    shg_member: bool | None = None
    land_hectares: float | None = Field(default=None, ge=0, le=1000)


def _user_payload(user: User) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email or "",
        "phone": decrypt_field(user.phone),
        "role": user.role,
        "language": user.language,
        "state": user.state,
        "district": user.district,
        "gender": user.gender,
        "shgMember": bool(user.is_shg_member),
        "landHectares": user.land_hectares,
        "isVerified": user.is_verified,
        "avatar": "",
        "createdAt": user.created_at.isoformat() if user.created_at else None,
    }


def _profile(user: User, **extra) -> dict:
    return {
        "id": user.id,
        "userId": user.id,
        "code": f"KN-{user.id[:8].upper()}",
        "village": user.district,
        "district": user.district,
        "state": user.state,
        "landArea": user.land_hectares or 0,
        "totalLandArea": user.land_hectares or 0,
        "user": _user_payload(user),
        **extra,
    }


@router.get("/farmer/profile")
def farmer_profile(user: dict = Depends(require("FARMER", "FPO")), db: Session = Depends(get_db)):
    record = db.get(User, user["sub"])
    if record is None:
        raise HTTPException(404, "User not found")
    return {"profile": _profile(record, farmerId=f"KN-{record.id[:8].upper()}")}


@router.patch("/farmer/profile")
def update_farmer_profile(
    payload: ProfilePatch,
    user: dict = Depends(require("FARMER", "FPO")),
    db: Session = Depends(get_db),
):
    record = db.get(User, user["sub"])
    if record is None:
        raise HTTPException(404, "User not found")
    data = payload.model_dump(exclude_none=True)
    if "shg_member" in data:
        record.is_shg_member = bool(data.pop("shg_member"))
    for field, value in data.items():
        setattr(record, field, value)
    db.commit()
    db.refresh(record)
    return {"profile": _profile(record, farmerId=f"KN-{record.id[:8].upper()}")}


@router.get("/buyer/profile")
def buyer_profile(user: dict = Depends(require("BUYER")), db: Session = Depends(get_db)):
    record = db.get(User, user["sub"])
    if record is None:
        raise HTTPException(404, "User not found")
    return {"profile": _profile(record, businessName=record.name, businessType="")}


@router.get("/fpo/profile")
def fpo_profile(user: dict = Depends(require("FPO", "ADMIN")), db: Session = Depends(get_db)):
    record = db.get(User, user["sub"])
    if record is None:
        raise HTTPException(404, "User not found")
    fpo = db.get(FPO, record.fpo_id) if record.fpo_id else None
    if fpo is None:
        return {
            "profile": _profile(
                record,
                name=record.name,
                registrationNo="",
                saasPlan="free",
                monthlyFeeInr=0,
            )
        }
    return {
        "profile": _profile(
            record,
            name=fpo.name,
            registrationNo=fpo.registration_no,
            saasPlan=fpo.saas_plan,
            monthlyFeeInr=getattr(fpo, "monthly_fee_inr", 0),
            fpoId=fpo.id,
        )
    }


def _order_amount(order: Order) -> float:
    return round(order.quantity_kg * order.price_qtl / 100, 2)


@router.get("/dashboard")
def dashboard(user: dict = Depends(require("FARMER", "FPO", "BUYER")), db: Session = Depends(get_db)):
    record = db.get(User, user["sub"])
    if record is None:
        raise HTTPException(404, "User not found")

    listings = db.scalars(
        select(Listing).where(Listing.seller_id == record.id).order_by(Listing.created_at.desc())
    ).all()
    if record.role == "BUYER":
        orders = db.scalars(
            select(Order).where(Order.buyer_id == record.id).order_by(Order.created_at.desc())
        ).all()
    else:
        orders = db.scalars(
            select(Order).where(Order.seller_id == record.id).order_by(Order.created_at.desc())
        ).all()

    order_ids = [order.id for order in orders]
    payments = (
        db.scalars(select(Payment).where(Payment.order_id.in_(order_ids))).all() if order_ids else []
    )
    paid = sum(p.amount_inr for p in payments if p.status == "RELEASED")
    pending = sum(p.amount_inr for p in payments if p.status == "HELD")

    crop_totals: dict[str, float] = {}
    for listing in listings:
        crop_totals[listing.crop] = crop_totals.get(listing.crop, 0) + listing.quantity_kg
    crop_distribution = [{"name": name, "value": value} for name, value in crop_totals.items()]

    grade_by_crop = {listing.crop: listing.grade for listing in listings}
    crop_health = [
        {
            "crop": item["name"],
            "health": GRADE_HEALTH.get(grade_by_crop.get(item["name"], "B"), 80),
            "status": (
                "Healthy"
                if GRADE_HEALTH.get(grade_by_crop.get(item["name"], "B"), 80) >= 90
                else "Attention"
            ),
        }
        for item in crop_distribution[:6]
    ]

    listing_by_id = {listing.id: listing for listing in listings}
    recent_orders = []
    for order in orders[:5]:
        listing = listing_by_id.get(order.listing_id or "")
        recent_orders.append(
            {
                "id": order.id,
                "status": order.status,
                "totalAmount": _order_amount(order),
                "createdAt": order.created_at.isoformat() if order.created_at else None,
                "crop": listing.crop if listing else "Produce",
                "quantity": order.quantity_kg,
            }
        )

    active_listings = [
        {
            "id": listing.id,
            "cropName": listing.crop,
            "quantity": listing.quantity_kg,
            "price": listing.ask_price_qtl,
            "qualityGrade": listing.grade,
        }
        for listing in listings
        if listing.status == "ACTIVE"
    ]

    latest_prices = db.scalars(
        select(MandiPrice).order_by(MandiPrice.date.desc()).limit(8)
    ).all()
    market_snapshot = [
        {"crop": row.commodity, "price": row.modal_price, "market": row.market, "change": 0}
        for row in latest_prices
    ]

    unread = db.scalar(
        select(Notification.id).where(Notification.user_id == record.id, Notification.read.is_(False)).limit(1)
    )

    return {
        "user": {"name": record.name, "email": record.email or "", "role": record.role, "avatar": ""},
        "location": {
            "city": record.district,
            "district": record.district,
            "state": record.state,
            "village": record.district,
        },
        "stats": {
            "totalLandArea": record.land_hectares or 0,
            "totalProduction": round(sum(listing.quantity_kg for listing in listings), 2),
            "totalRevenue": round(paid, 2),
            "pendingRevenue": round(pending, 2),
            "activeListings": len(active_listings),
            "pendingOrders": sum(1 for order in orders if order.status in OPEN_ORDER_STATES),
            "confirmedOrders": sum(1 for order in orders if order.status in {"CONFIRMED", "SETTLED"}),
            "totalOrders": len(orders),
            "unreadNotifications": 1 if unread else 0,
        },
        "cropDistribution": crop_distribution,
        "production": {
            "total": round(sum(crop_totals.values()), 2),
            "breakdown": crop_distribution,
        },
        "recentOrders": recent_orders,
        "activeListings": active_listings,
        "cropHealth": crop_health,
        # Empty rather than invented: there is no 6-month yield history table.
        "yieldHistory": [],
        "marketSnapshot": market_snapshot,
        # No confidence number is fabricated when there is no model call.
        "aiInsights": [],
        "landAreaChange": 0,
        "revenueChange": 0,
    }
