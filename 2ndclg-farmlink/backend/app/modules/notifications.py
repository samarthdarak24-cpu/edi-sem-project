"""User-facing notifications and the shared helper used by other modules."""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Notification, User
from ..security import current_user, require

router = APIRouter(prefix="/api", tags=["notifications"])

# E-01: thresholds on forecast rain / district-normal rain over the same window.
DROUGHT_RAIN_RATIO = 0.5
HEAVY_RAIN_RATIO = 2.0
ALERT_ROLES = ("FARMER", "FPO")


class WeatherAlertIn(BaseModel):
    district: str
    forecast_rainfall_mm: float = Field(ge=0)
    normal_rainfall_mm: float = Field(gt=0)
    days: int = Field(default=14, ge=1, le=16)


def notify(db: Session, user_id: str, kind: str, title: str, body: str) -> Notification:
    """Create a notification; caller commits (or rolls back) with its own transaction."""
    note = Notification(user_id=user_id, kind=kind, title=title, body=body)
    db.add(note)
    return note


def create_weather_alerts(
    db: Session,
    district: str,
    forecast_rainfall_mm: float,
    normal_rainfall_mm: float,
    days: int = 14,
) -> dict:
    """Create E-01 alerts from a forecast-vs-normal rainfall comparison.

    Only farmers/FPOs in the named district are alerted. No notification is
    created when rainfall is within [50%, 200%] of normal. The caller commits.
    """
    if normal_rainfall_mm <= 0:
        raise ValueError("normal_rainfall_mm must be positive")
    ratio = forecast_rainfall_mm / normal_rainfall_mm
    if ratio < DROUGHT_RAIN_RATIO:
        kind = "DROUGHT_ALERT"
        title = "Drought risk alert"
        body = (
            f"Only {forecast_rainfall_mm:.1f} mm rain is forecast in {district} over the next "
            f"{days} days ({ratio:.0%} of the {normal_rainfall_mm:.1f} mm normal). "
            "Plan irrigation and choose drought-tolerant crops."
        )
    elif ratio > HEAVY_RAIN_RATIO:
        kind = "HEAVY_RAIN_ALERT"
        title = "Heavy rain alert"
        body = (
            f"{forecast_rainfall_mm:.1f} mm rain is forecast in {district} over the next "
            f"{days} days ({ratio:.0%} of normal). Delay spraying and protect harvested produce."
        )
    else:
        return {"kind": None, "alerts_created": 0, "ratio": round(ratio, 2), "district": district}

    recipients = db.scalars(
        select(User).where(User.district.ilike(district), User.role.in_(ALERT_ROLES))
    ).all()
    for user in recipients:
        notify(db, user.id, kind, title, body)
    return {
        "kind": kind,
        "alerts_created": len(recipients),
        "ratio": round(ratio, 2),
        "district": district,
        "days": days,
    }


def _serialize(note: Notification) -> dict:
    created = note.created_at.isoformat() if isinstance(note.created_at, datetime) else note.created_at
    k = (note.kind or "").upper()
    # The React store-sync layer reads camelCase `type`/`message`/`createdAt`.
    # Emit both snake_case (legacy FastAPI callers) and camelCase (dashboard UI).
    kind_for_ui = k if k in ("ORDER", "PAYMENT", "QUALITY", "MARKET", "AI") else (
        "ORDER" if k.startswith("ORDER") else
        "PAYMENT" if k.startswith("PAYMENT") else
        "QUALITY" if k.startswith("QUALITY") else
        "MARKET" if k.startswith("MARKET") else
        "AI" if k.startswith("AI") else k
    )
    return {
        "id": note.id,
        "user_id": note.user_id,
        "userId": note.user_id,
        "kind": note.kind,
        "type": kind_for_ui,
        "title": note.title,
        "body": note.body,
        "message": note.body or note.title or "",
        "read": note.read,
        "created_at": created,
        "createdAt": str(created)[:10] if created else "",
    }


@router.get("/notifications")
def list_notifications(
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Notification)
        .where(Notification.user_id == user["sub"])
        .order_by(Notification.created_at.desc())
    ).all()
    return [_serialize(row) for row in rows]


@router.get("/notifications/unread-count")
def unread_count(
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    count = db.scalar(
        select(func.count())
        .select_from(Notification)
        .where(Notification.user_id == user["sub"], Notification.read.is_(False))
    )
    return {"count": count or 0}


@router.patch("/notifications/read-all")
def mark_all_read(
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(Notification).where(Notification.user_id == user["sub"], Notification.read.is_(False))
    ).all()
    for row in rows:
        row.read = True
    db.commit()
    return {"updated": len(rows)}


@router.post("/notifications/{notification_id}/read")
@router.patch("/notifications/{notification_id}/read")
def mark_read(
    notification_id: str,
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    note = db.get(Notification, notification_id)
    if note is None or note.user_id != user["sub"]:
        raise HTTPException(404, "Notification not found")
    note.read = True
    db.commit()
    return _serialize(note)


@router.post("/notifications/alerts/weather")
def weather_drought_alert(
    payload: WeatherAlertIn,
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    """Admin-triggered E-01 alert (the nightly job calls the same helper)."""
    result = create_weather_alerts(
        db,
        payload.district,
        payload.forecast_rainfall_mm,
        payload.normal_rainfall_mm,
        payload.days,
    )
    db.commit()
    return result
