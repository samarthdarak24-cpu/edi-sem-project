from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..clients.ml_client import fair_price
from ..db import get_db
from ..models import AIDecision, IdempotencyKey, Listing, Order, Quote, RFQ, User
from ..modules.notifications import notify
from ..security import require
from ..services.ledger import append

router = APIRouter(prefix="/api", tags=["marketplace"])


class ListingIn(BaseModel):
    crop: str
    variety: str = ""
    quantity_kg: float = Field(gt=0)
    grade: str = "B"
    ask_price_qtl: float = Field(gt=0)
    state: str = ""
    district: str = ""


class ListingPatch(BaseModel):
    quantity_kg: float | None = Field(default=None, gt=0)
    ask_price_qtl: float | None = Field(default=None, gt=0)
    status: str | None = None


class RFQIn(BaseModel):
    crop: str
    quantity_kg: float = Field(gt=0)
    district: str = ""


class QuoteIn(BaseModel):
    price_qtl: float = Field(gt=0)


def _latest_mandi(db: Session, crop: str) -> float | None:
    row = db.execute(
        select(Listing.ask_price_qtl)
        .where(Listing.crop.ilike(crop))
        .order_by(Listing.created_at.desc())
        .limit(1)
    ).first()
    return float(row[0]) if row else None


def _fair_label(ask: float, result: dict) -> str:
    if ask < result["band_low"]:
        return "BELOW_FAIR"
    if ask > result["band_high"]:
        return "ABOVE_FAIR"
    return "FAIR"


@router.post("/listings", status_code=201)
def create_listing(
    payload: ListingIn,
    user: dict = Depends(require("FARMER", "FPO")),
    db: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    scope = f"listing:{user['sub']}"
    if idempotency_key:
        cached = db.get(IdempotencyKey, (idempotency_key, scope))
        if cached:
            return cached.response

    mandi = _latest_mandi(db, payload.crop)
    msp = None
    if payload.crop.lower() in {"wheat", "paddy", "rice"}:
        msp = 2400.0 if payload.crop.lower() != "paddy" else 2300.0
    result = fair_price(payload.crop, payload.grade, mandi or payload.ask_price_qtl, msp, payload.district)

    listing = Listing(
        seller_id=user["sub"],
        crop=payload.crop,
        variety=payload.variety,
        quantity_kg=payload.quantity_kg,
        grade=payload.grade.upper(),
        ask_price_qtl=payload.ask_price_qtl,
        fair_price_qtl=result["fair_price_qtl"],
        fair_reasons=result["reasons"],
        state=payload.state,
        district=payload.district,
    )
    db.add(listing)
    db.flush()
    if result["fair_price_qtl"] < payload.ask_price_qtl:
        notify(
            db,
            user["sub"],
            "FAIR_PRICE_BELOW_ASK",
            "Fair price below your asking price",
            f"Your {payload.crop} ask of {payload.ask_price_qtl} is above the fair price "
            f"of {result['fair_price_qtl']} per quintal.",
        )
    append(db, "LISTING_CREATED", {"listing_id": listing.id, "seller_id": user["sub"], "crop": payload.crop})
    append(
        db,
        "FAIR_PRICE_ISSUED",
        {"listing_id": listing.id, "fair_price": result["fair_price_qtl"], "model_version": result["model_version"]},
    )
    db.add(
        AIDecision(
            kind="FAIR_PRICE",
            input={"crop": payload.crop, "grade": payload.grade, "ask": payload.ask_price_qtl},
            output=result,
            model_version=result["model_version"],
            user_id=user["sub"],
        )
    )
    response = {
        "id": listing.id,
        "crop": listing.crop,
        "grade": listing.grade,
        "ask_price_qtl": listing.ask_price_qtl,
        "fair_price_qtl": listing.fair_price_qtl,
        "band_low": result["band_low"],
        "band_high": result["band_high"],
        "label": _fair_label(listing.ask_price_qtl, result),
        "reasons": result["reasons"],
        "model_version": result["model_version"],
    }
    if idempotency_key:
        db.add(IdempotencyKey(key=idempotency_key, scope=scope, response=response))
    db.commit()
    return response


@router.get("/listings")
def search_listings(
    crop: str | None = None,
    district: str | None = None,
    grade: str | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    q: str | None = None,
    db: Session = Depends(get_db),
):
    stmt = select(Listing).where(Listing.status == "ACTIVE")
    if crop:
        stmt = stmt.where(Listing.crop.ilike(f"%{crop}%"))
    if district:
        stmt = stmt.where(Listing.district.ilike(f"%{district}%"))
    if grade:
        stmt = stmt.where(Listing.grade == grade.upper())
    if min_price is not None:
        stmt = stmt.where(Listing.ask_price_qtl >= min_price)
    if max_price is not None:
        stmt = stmt.where(Listing.ask_price_qtl <= max_price)
    if q:
        stmt = stmt.where(Listing.crop.ilike(f"%{q}%") | Listing.variety.ilike(f"%{q}%"))
    listings = db.scalars(stmt).all()

    seller_ids = {row.seller_id for row in listings}
    small_farmers: set[str] = set()
    if seller_ids:
        rows = db.execute(
            select(User.id).where(User.id.in_(seller_ids), User.land_hectares < 2)
        ).all()
        small_farmers = {row[0] for row in rows}

    ranked = sorted(
        listings,
        key=lambda item: (0 if item.seller_id in small_farmers else 1, item.created_at),
    )
    return [
        {
            "id": item.id,
            "crop": item.crop,
            "variety": item.variety,
            "grade": item.grade,
            "quantity_kg": item.quantity_kg,
            "ask_price_qtl": item.ask_price_qtl,
            "fair_price_qtl": item.fair_price_qtl,
            "district": item.district,
            "small_farmer_boost": item.seller_id in small_farmers,
        }
        for item in ranked
    ]


@router.patch("/listings/{listing_id}")
def edit_listing(
    listing_id: str,
    payload: ListingPatch,
    user: dict = Depends(require("FARMER", "FPO")),
    db: Session = Depends(get_db),
):
    listing = db.get(Listing, listing_id)
    if listing is None:
        raise HTTPException(404, "Listing not found")
    if listing.seller_id != user["sub"]:
        raise HTTPException(403, "Not your listing")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(listing, field, value)
    append(db, "LISTING_UPDATED", {"listing_id": listing_id, "by": user["sub"]})
    db.commit()
    return {"id": listing.id, "status": listing.status, "ask_price_qtl": listing.ask_price_qtl}


@router.post("/listings/{listing_id}/close")
def close_listing(
    listing_id: str,
    user: dict = Depends(require("FARMER", "FPO")),
    db: Session = Depends(get_db),
):
    listing = db.get(Listing, listing_id)
    if listing is None:
        raise HTTPException(404, "Listing not found")
    if listing.seller_id != user["sub"]:
        raise HTTPException(403, "Not your listing")
    listing.status = "CLOSED"
    append(db, "LISTING_CLOSED", {"listing_id": listing_id})
    db.commit()
    return {"id": listing_id, "status": "CLOSED"}


@router.post("/rfqs", status_code=201)
def create_rfq(
    payload: RFQIn,
    user: dict = Depends(require("BUYER")),
    db: Session = Depends(get_db),
):
    buyer = db.get(User, user["sub"])
    if buyer is None or not buyer.is_verified:
        raise HTTPException(403, "Buyer not verified")
    rfq = RFQ(buyer_id=user["sub"], crop=payload.crop, quantity_kg=payload.quantity_kg, district=payload.district)
    db.add(rfq)
    db.flush()
    append(db, "RFQ_CREATED", {"rfq_id": rfq.id, "buyer_id": user["sub"]})
    db.commit()
    return {"id": rfq.id, "status": rfq.status}


@router.post("/rfqs/{rfq_id}/quotes", status_code=201)
def create_quote(
    rfq_id: str,
    payload: QuoteIn,
    user: dict = Depends(require("FARMER", "FPO")),
    db: Session = Depends(get_db),
):
    rfq = db.get(RFQ, rfq_id)
    if rfq is None or rfq.status != "OPEN":
        raise HTTPException(404, "RFQ not open")
    quote = Quote(rfq_id=rfq_id, seller_id=user["sub"], price_qtl=payload.price_qtl)
    db.add(quote)
    db.flush()
    append(db, "QUOTE_SUBMITTED", {"rfq_id": rfq_id, "quote_id": quote.id})
    db.commit()
    return {"id": quote.id, "price_qtl": quote.price_qtl}


@router.post("/rfqs/{rfq_id}/accept", status_code=201)
def accept_quote(
    rfq_id: str,
    quote_id: str = Query(...),
    user: dict = Depends(require("BUYER")),
    db: Session = Depends(get_db),
):
    rfq = db.get(RFQ, rfq_id)
    if rfq is None or rfq.buyer_id != user["sub"]:
        raise HTTPException(403, "Not your RFQ")
    quote = db.get(Quote, quote_id)
    if quote is None or quote.rfq_id != rfq_id:
        raise HTTPException(404, "Quote not found")
    order = Order(
        quote_id=quote.id,
        buyer_id=user["sub"],
        seller_id=quote.seller_id,
        quantity_kg=rfq.quantity_kg,
        price_qtl=quote.price_qtl,
    )
    db.add(order)
    quote.status = "ACCEPTED"
    rfq.status = "CLOSED"
    db.flush()
    append(db, "QUOTE_ACCEPTED", {"rfq_id": rfq_id, "quote_id": quote_id, "order_id": order.id})
    notify(
        db,
        quote.seller_id,
        "QUOTE_ACCEPTED",
        "Your quote was accepted",
        f"Your quote for {rfq.crop} was accepted. Order {order.id} created.",
    )
    notify(
        db,
        user["sub"],
        "ORDER_PLACED",
        "Order placed",
        f"Order {order.id} was created from your accepted quote.",
    )
    db.commit()
    return {"order_id": order.id, "status": order.status}


@router.get("/matches/listings/{listing_id}")
def match_buyers(listing_id: str, db: Session = Depends(get_db)):
    """Rank verified buyers for a listing, same district first (E-03).

    The schema stores district/state, not coordinates, so district is used as
    the transport-distance proxy: a same-district buyer needs the shortest
    haul. The response states the basis instead of inventing a distance.
    """
    listing = db.get(Listing, listing_id)
    if listing is None:
        raise HTTPException(404, "Listing not found")
    buyers = db.scalars(
        select(User).where(User.role == "BUYER", User.is_verified.is_(True)).limit(50)
    ).all()

    def rank(buyer: User) -> tuple:
        same_district = bool(listing.district) and buyer.district.strip().lower() == listing.district.strip().lower()
        same_state = bool(listing.state) and buyer.state.strip().lower() == listing.state.strip().lower()
        return (0 if same_district else 1, 0 if same_state else 1, buyer.name.lower())

    ranked = sorted(buyers, key=rank)[:10]
    return [
        {
            "id": buyer.id,
            "name": buyer.name,
            "district": buyer.district,
            "state": buyer.state,
            "same_district": bool(listing.district)
            and buyer.district.strip().lower() == listing.district.strip().lower(),
            "match_basis": "district",
            "rank": index + 1,
        }
        for index, buyer in enumerate(ranked)
    ]


@router.get("/matches/rfqs/{rfq_id}")
def match_listings(rfq_id: str, db: Session = Depends(get_db)):
    rfq = db.get(RFQ, rfq_id)
    if rfq is None:
        raise HTTPException(404, "RFQ not found")
    listings = db.scalars(
        select(Listing).where(Listing.crop.ilike(f"%{rfq.crop}%"), Listing.status == "ACTIVE").limit(50)
    ).all()
    ranked = sorted(
        listings,
        key=lambda item: (
            0 if rfq.district and item.district.strip().lower() == rfq.district.strip().lower() else 1,
            item.ask_price_qtl,
        ),
    )[:10]
    return [
        {
            "id": item.id,
            "crop": item.crop,
            "ask_price_qtl": item.ask_price_qtl,
            "district": item.district,
            "same_district": bool(rfq.district)
            and item.district.strip().lower() == rfq.district.strip().lower(),
            "match_basis": "district",
            "rank": index + 1,
        }
        for index, item in enumerate(ranked)
    ]
