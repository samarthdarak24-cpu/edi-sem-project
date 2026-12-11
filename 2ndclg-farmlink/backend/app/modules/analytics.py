"""S-03: anonymised aggregate analytics with k-anonymity >= 10.

The main agent must register this router in ``backend/app/main.py``::

    from .modules import analytics  # add to the import tuple
    app.include_router(analytics.router)  # add to the router loop

Only aggregates from the real ``users``, ``orders`` and ``listings`` tables are
returned. Any group with fewer than K rows is dropped entirely and counted only
as a suppression total, so neither the group's value nor its small count is
exposed. No row-level or identifying data (names, phone numbers, user ids) is
returned. Admin-only by design.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Listing, Order, User
from ..security import require

router = APIRouter(prefix="/api", tags=["analytics"])

K = 10
K_ANONYMITY = K


def _aggregate(db: Session, model, column, numeric=None, where_clause=None, numeric_name=None) -> dict:
    """Return only groups with >= K members; silently suppress smaller cells."""
    statement = select(column, func.count())
    if numeric is not None:
        statement = select(column, func.count(), func.avg(numeric))
    statement = statement.select_from(model).group_by(column)
    if where_clause is not None:
        statement = statement.where(where_clause)
    rows = db.execute(statement).all()

    released = {}
    suppressed_cells = 0
    for value, count, average in [(r[0], r[1], r[2] if len(r) > 2 else None) for r in rows]:
        if count is None or count < K:
            suppressed_cells += 1
            continue  # cell suppressed: neither the value nor its count is published
        cell = {"count": int(count)}
        if numeric is not None:
            cell["mean"] = round(float(average or 0.0), 2)
        released[str(value)] = cell

    return {
        "k": K,
        "groups": released,
        "suppressed_cells": suppressed_cells,
        "mean_of": numeric_name if numeric is not None else None,
    }


@router.get("/analytics/anonymised")
def anonymised_analytics(
    user: dict = Depends(require("ADMIN")),
    db: Session = Depends(get_db),
):
    """K-anonymous aggregates over live SQLAlchemy tables (no raw records)."""
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "k_anonymity": K,
        "suppression_rule": (
            f"Groups with fewer than {K} records are omitted entirely; only the "
            "number of suppressed cells is reported."
        ),
        "data_source": "live SQLAlchemy tables: users, orders, listings",
        "note": (
            "Aggregates only. No individual users, order ids or locations of "
            "individual users are exposed. Admin access required."
        ),
        "tables": {
            # Erased accounts are excluded so a deletion is not silently counted.
            "users_by_district": _aggregate(db, User, User.district, where_clause=User.erased_at.is_(None)),
            "users_by_role": _aggregate(db, User, User.role, where_clause=User.erased_at.is_(None)),
            "orders_by_status": _aggregate(
                db, Order, Order.status, Order.quantity_kg, numeric_name="quantity_kg"
            ),
            "listings_by_crop": _aggregate(
                db, Listing, Listing.crop, Listing.ask_price_qtl, numeric_name="ask_price_qtl"
            ),
            "listings_by_district": _aggregate(db, Listing, Listing.district),
        },
    }
