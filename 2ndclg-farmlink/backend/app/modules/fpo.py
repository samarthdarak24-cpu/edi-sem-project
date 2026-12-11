import math
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Listing, User
from ..modules.notifications import notify
from ..security import require
from ..services.ledger import append

router = APIRouter(prefix="/api", tags=["fpo"])


class LogisticsIn(BaseModel):
    origin_lat: float
    origin_lon: float
    buyer_lat: float
    buyer_lon: float
    crop: str


class ColdChainIn(BaseModel):
    listing_id: str
    temperature_c: float = Field(ge=-50, le=100)


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


@router.get("/fpo/inventory")
def inventory(
    user: dict = Depends(require("FPO")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Listing).where(Listing.seller_id == user["sub"], Listing.status == "ACTIVE")
    ).all()
    return [
        {
            "id": row.id,
            "crop": row.crop,
            "grade": row.grade,
            "quantity_kg": row.quantity_kg,
            "district": row.district,
        }
        for row in rows
    ]


@router.post("/fpo/lots/aggregate")
def aggregate_lots(
    user: dict = Depends(require("FPO")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Listing).where(Listing.seller_id == user["sub"], Listing.status == "ACTIVE")
    ).all()
    totals: dict[str, float] = {}
    for row in rows:
        totals[row.crop] = totals.get(row.crop, 0.0) + row.quantity_kg
    append(db, "FPO_LOTS_AGGREGATED", {"fpo_id": user["sub"], "crops": totals})
    db.commit()
    return {"fpo_id": user["sub"], "totals_kg": totals}


@router.get("/fpo/analytics")
def fpo_analytics(
    user: dict = Depends(require("FPO")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Listing).where(Listing.seller_id == user["sub"], Listing.status == "ACTIVE")
    ).all()
    volume = sum(row.quantity_kg for row in rows)
    realised = sum(row.ask_price_qtl * row.quantity_kg / 100 for row in rows)
    mandi = sum((row.fair_price_qtl or row.ask_price_qtl) * row.quantity_kg / 100 for row in rows)
    bargaining = round((realised - mandi) / mandi * 100, 2) if mandi else 0.0
    by_crop: dict[str, float] = {}
    for row in rows:
        by_crop[row.crop] = by_crop.get(row.crop, 0.0) + row.quantity_kg
    return {
        "volume_kg": round(volume, 2),
        "realised_inr": round(realised, 2),
        "mandi_inr": round(mandi, 2),
        "bargaining_index_pct": bargaining,
        "volume_by_crop_kg": by_crop,
        "participation_count": len(rows),
    }


@router.post("/fpo/logistics/requests")
def logistics_request(
    payload: LogisticsIn,
    user: dict = Depends(require("FPO")),
    db: Session = Depends(get_db),
):
    distance = haversine(
        payload.origin_lat, payload.origin_lon, payload.buyer_lat, payload.buyer_lon
    )
    append(
        db,
        "LOGISTICS_REQUESTED",
        {"fpo_id": user["sub"], "crop": payload.crop, "distance_km": round(distance, 2)},
    )
    db.commit()
    return {"distance_km": round(distance, 2), "unit": "km"}


@router.post("/fpo/coldchain/readings")
def coldchain_reading(
    payload: ColdChainIn,
    user: dict = Depends(require("FPO")),
    db: Session = Depends(get_db),
):
    alert = not (2.0 <= payload.temperature_c <= 8.0)
    if alert:
        notify(
            db,
            user["sub"],
            "COLD_CHAIN_ALERT",
            "Cold-chain alert",
            f"Cold-chain temperature {payload.temperature_c} C outside 2-8 C",
        )
    append(
        db,
        "COLD_CHAIN_READING",
        {"listing_id": payload.listing_id, "temperature_c": payload.temperature_c, "alert": alert},
    )
    db.commit()
    return {"alert": alert, "temperature_c": payload.temperature_c}
