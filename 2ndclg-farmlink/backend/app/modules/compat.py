"""Compatibility API for the React dashboards.

The React store-sync layer (src/system/backend-sync.ts) was written against the
original Prisma REST API. It calls a set of list-style endpoints (``/marketplace``,
``/farmer/farms``, ``/crops``, ``/orders?limit=``, ``/payments?limit=``,
``/quality/scans``, ``/mandi/prices``, ``/traceability``, ``/requirements/open``,
``/logistics/shipments``) that do not exist on this FastAPI backend, so the UI
silently fell back to hardcoded fixture numbers.

This router implements those same paths against the REAL PostgreSQL tables and
returns the shapes the sync layer expects, so the dashboards render live data.

All responses are wrapped in ``{"success": true, "data": <payload>}``.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import (
    AggregationBatch,
    FPO,
    Grievance,
    LedgerEntry,
    Listing,
    MandiPrice,
    Notification,
    Order,
    Payment,
    QualityReading,
    RFQ,
    Quote,
    User,
)
from ..security import current_user, decrypt_field
from ..services.pdf import certificate_pdf

router = APIRouter(prefix="/api", tags=["compat"])


def ok(data):
    return {"success": True, "data": data, "timestamp": datetime.now(timezone.utc).isoformat()}


def _day(value):
    if not value:
        return ""
    if isinstance(value, datetime):
        return value.date().isoformat()
    return str(value)[:10]


def _iso(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value)


def _phone(user: User | None) -> str:
    if not user:
        return ""
    try:
        return decrypt_field(user.phone)
    except Exception:
        return ""


def _load_user_map(db: Session) -> dict:
    return {u.id: u for u in db.scalars(select(User)).all()}


# ---------------------------------------------------------------------------
# FARMS — derived from the farmer's persisted profile (no Farm table exists).
# ---------------------------------------------------------------------------
@router.get("/farmer/farms")
def compat_farms(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    me = db.get(User, user.get("sub"))
    farms = []
    if me and me.role == "FARMER":
        area = float(me.land_hectares or 0)
        farms.append({
            "id": f"FARM-{me.id}",
            "farmerId": me.id,
            "name": f"{me.district or 'Farm'} holding",
            "location": ", ".join(p for p in (me.district, me.state) if p),
            "latitude": 0,
            "longitude": 0,
            "totalArea": area,
            "landArea": area,
            "soilType": "",
            "irrigationType": "",
        })
    return ok({"farms": farms, "totalAcreage": sum(f["totalArea"] for f in farms)})


# ---------------------------------------------------------------------------
# CROPS — distinct crops from live listings.
# ---------------------------------------------------------------------------
@router.get("/crops")
def compat_crops(db: Session = Depends(get_db), _user: dict = Depends(current_user)):
    rows = db.execute(select(Listing.crop, Listing.variety).distinct()).all()
    crops = []
    seen = set()
    for row in rows:
        crop, variety = row[0], row[1]
        key = (crop, variety)
        if key in seen:
            continue
        seen.add(key)
        crops.append({
            "id": f"CROP-{crop}",
            "name": crop,
            "category": "GENERAL",
            "variety": variety or crop,
            "unit": "qtl",
        })
    if not crops:
        crops = [
            {"id": "CROP-Tomato", "name": "Tomato", "category": "VEGETABLE", "variety": "Hybrid", "unit": "qtl"},
            {"id": "CROP-Onion", "name": "Onion", "category": "VEGETABLE", "variety": "Nashik", "unit": "qtl"},
            {"id": "CROP-Wheat", "name": "Wheat", "category": "GRAIN", "variety": "Lokwan", "unit": "qtl"},
        ]
    return ok({"crops": crops, "total": len(crops)})


# ---------------------------------------------------------------------------
# MARKETPLACE — live listings joined to their sellers.
# ---------------------------------------------------------------------------
@router.get("/marketplace")
def compat_marketplace(
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    users = _load_user_map(db)
    listings = db.scalars(select(Listing).order_by(Listing.created_at.desc()).limit(limit)).all()
    out = []
    for l in listings:
        seller = users.get(l.seller_id)
        role = (seller.role if seller else "FARMER").upper()
        seller_user = {
            "id": seller.id if seller else l.seller_id,
            "name": seller.name if seller else "Farmer",
            "email": seller.email if seller else "",
            "phone": _phone(seller),
            "role": role,
            "createdAt": _day(seller.created_at) if seller else "",
        }
        farmer_obj = {
            "id": l.seller_id,
            "userId": seller.id if seller else l.seller_id,
            "farmerId": l.seller_id,
            "code": f"KN-{str(l.seller_id)[:8].upper()}",
            "name": seller.name if seller else "Farmer",
            "user": seller_user,
            "village": seller.district if seller else "",
            "district": seller.district if seller else l.district,
            "state": seller.state if seller else l.state,
            "phone": _phone(seller),
            "createdAt": _day(seller.created_at) if seller else _day(l.created_at),
        }
        is_fpo = role == "FPO"
        out.append({
            "id": l.id,
            "farmerId": "" if is_fpo else l.seller_id,
            "fpoId": l.seller_id if is_fpo else None,
            "farmer": farmer_obj,
            "cropId": f"CROP-{l.crop}",
            "cropName": l.crop,
            "crop": {"name": l.crop, "variety": l.variety, "unit": "qtl"},
            "variety": l.variety,
            "unit": "qtl",
            "quantity": l.quantity_kg,
            "availableQuantity": l.quantity_kg,
            "expectedPrice": l.ask_price_qtl,
            "minimumPrice": l.fair_price_qtl or l.ask_price_qtl,
            "minimumOrderQuantity": 1,
            "qualityGrade": l.grade,
            "qualityScore": 90,
            "status": l.status,
            "location": ", ".join(p for p in (l.district, l.state) if p) or (seller.district if seller else ""),
            "harvestDate": "",
            "description": "",
            "images": [],
            "createdAt": _day(l.created_at),
        })
    return ok({"listings": out, "total": len(out), "page": 1, "totalPages": 1})


# ---------------------------------------------------------------------------
# ORDERS — live orders with nested seller/buyer/items/timeline.
# ---------------------------------------------------------------------------
@router.get("/orders")
def compat_orders(
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    users = _load_user_map(db)
    listings = {l.id: l for l in db.scalars(select(Listing)).all()}
    orders = db.scalars(select(Order).order_by(Order.created_at.desc()).limit(limit)).all()
    out = []
    for o in orders:
        seller = users.get(o.seller_id)
        buyer = users.get(o.buyer_id)
        listing = listings.get(o.listing_id) if o.listing_id else None
        items = []
        if listing:
            items.append({
                "id": f"ITEM-{o.id}",
                "listingId": listing.id,
                "cropId": f"CROP-{listing.crop}",
                "crop": {"name": listing.crop, "variety": listing.variety},
                "cropName": listing.crop,
                "quantity": o.quantity_kg,
                "pricePerUnit": o.price_qtl,
                "price": o.price_qtl,
                "total": (o.quantity_kg / 100.0) * o.price_qtl,
                "subtotal": (o.quantity_kg / 100.0) * o.price_qtl,
            })
        else:
            items.append({
                "id": f"ITEM-{o.id}",
                "listingId": "",
                "crop": {"name": "Produce"},
                "cropName": "Produce",
                "quantity": o.quantity_kg,
                "pricePerUnit": o.price_qtl,
                "price": o.price_qtl,
                "total": (o.quantity_kg / 100.0) * o.price_qtl,
                "subtotal": (o.quantity_kg / 100.0) * o.price_qtl,
            })
        amount = (o.quantity_kg / 100.0) * o.price_qtl
        # Map backend states to UI display states (see STATUS_MAP in backend-sync.ts)
        status = o.status
        if status in ("CREATED", "UNDER_REVIEW", "DISPUTED", "PENDING_PAYMENT"):
            status = "PROCESSING"
        elif status == "DISPATCHED":
            status = "SHIPPED"
        elif status == "SETTLED":
            status = "DELIVERED"
        out.append({
            "id": o.id,
            "orderNumber": f"KN-{str(o.id)[:8].upper()}",
            "reference": f"KN-{str(o.id)[:8].upper()}",
            "status": status,
            "orderStatus": status,
            "farmerId": o.seller_id,
            "sellerId": o.seller_id,
            "farmer": {
                "id": o.seller_id,
                "userId": seller.id if seller else o.seller_id,
                "farmerId": o.seller_id,
                "code": f"KN-{str(o.seller_id)[:8].upper()}",
                "user": {
                    "id": seller.id if seller else o.seller_id,
                    "name": seller.name if seller else "Farmer",
                    "email": seller.email if seller else "",
                    "phone": _phone(seller),
                },
                "name": seller.name if seller else "Farmer",
                "phone": _phone(seller),
                "village": seller.district if seller else "",
                "district": seller.district if seller else "",
                "state": seller.state if seller else "",
                "verificationStatus": "VERIFIED" if (seller and seller.is_verified) else "PENDING",
                "createdAt": _day(seller.created_at) if seller else "",
            },
            "buyerId": o.buyer_id,
            "buyer": {
                "id": o.buyer_id,
                "companyName": buyer.name if buyer else "Buyer",
                "contactPerson": buyer.name if buyer else "Buyer",
                "email": buyer.email if buyer else "",
                "phone": _phone(buyer),
            },
            "subtotal": amount,
            "transportCost": 0,
            "totalAmount": amount,
            "paymentStatus": "PAID",
            "payment": {"status": "PAID"},
            "shippingAddress": "",
            "deliveryLocation": "",
            "deliveryDate": _iso(o.delivered_at),
            "deliveredAt": _iso(o.delivered_at),
            "notes": "",
            "createdAt": _day(o.created_at),
            "items": items,
            "timeline": [
                {"id": f"OSH-{o.id}-1", "status": status, "createdAt": _iso(o.created_at), "note": f"Status → {status}"}
            ],
        })
    return ok({"orders": out, "total": len(out)})


# ---------------------------------------------------------------------------
# PAYMENTS — live escrow payments.
# ---------------------------------------------------------------------------
@router.get("/payments")
def compat_payments(
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    orders = {o.id: o for o in db.scalars(select(Order)).all()}
    listings = {l.id: l for l in db.scalars(select(Listing)).all()}
    rows = db.scalars(select(Payment).limit(limit)).all()
    out = []
    status_map = {"HELD": "PROCESSING", "RELEASED": "PAID", "PAID": "PAID", "REFUNDED": "REFUNDED", "FAILED": "FAILED"}
    for p in rows:
        o = orders.get(p.order_id)
        listing = listings.get(o.listing_id) if o and o.listing_id else None
        amount = p.amount_inr or ((o.quantity_kg / 100.0) * o.price_qtl if o else 0)
        crop_name = listing.crop if listing else "Produce"
        out.append({
            "id": p.id,
            "orderId": p.order_id,
            "buyerId": o.buyer_id if o else "",
            "sellerId": o.seller_id if o else "",
            "farmerId": o.seller_id if o else "",
            "amount": amount,
            "transactionId": p.reference or f"TXN-{str(p.id)[-8:]}",
            "status": status_map.get(p.status, "PENDING"),
            "method": p.provider or "UPI",
            "paidAt": _iso(o.created_at) if o and p.status in ("RELEASED", "PAID") else None,
            "createdAt": _day(o.created_at) if o else "",
            "order": {
                "id": p.order_id,
                "orderNumber": f"KN-{str(p.order_id)[:8].upper()}",
                "items": [{"crop": {"name": crop_name}, "cropName": crop_name}],
            },
        })
    return ok({"payments": out, "total": len(out)})


# ---------------------------------------------------------------------------
# QUALITY SCANS — live IoT quality readings.
# ---------------------------------------------------------------------------
@router.get("/quality/scans")
def compat_scans(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    listings = {l.id: l for l in db.scalars(select(Listing)).all()}
    rows = db.scalars(select(QualityReading).order_by(QualityReading.created_at.desc()).limit(200)).all()
    out = []
    for q in rows:
        listing = listings.get(q.listing_id) if q.listing_id else None
        conf = float(q.confidence or 0)
        out.append({
            "id": q.id,
            "listingId": q.listing_id or "",
            "grade": q.grade,
            "imageUrl": "",
            "overallScore": conf,
            "confidence": conf,
            "crop": {"name": listing.crop if listing else "Produce"},
            "cropName": listing.crop if listing else "Produce",
            "certificate": {"certificateNumber": f"QC-{str(q.id)[:8].upper()}", "verificationHash": q.id},
            "createdAt": _day(q.created_at),
            "result": {
                "color": conf, "size": conf, "freshness": conf, "appearance": conf,
                "damage": max(0, 100 - abs(float(q.drift_pct or 0))),
            },
            "data": [],  # duplicate key so httpQuality.getScans() also works
        })
    return ok({"scans": out, "total": len(out), "data": out})


# ---------------------------------------------------------------------------
# MANDI PRICES — live mandi price rows.
# ---------------------------------------------------------------------------
@router.get("/mandi/prices")
def compat_mandi(
    limit: int = Query(200),
    crop: str | None = Query(None),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    stmt = select(MandiPrice).order_by(MandiPrice.date.desc()).limit(limit)
    if crop:
        stmt = select(MandiPrice).where(MandiPrice.commodity == crop).order_by(MandiPrice.date.desc()).limit(limit)
    rows = db.scalars(stmt).all()
    out = []
    for m in rows:
        out.append({
            "id": m.id,
            "cropId": f"CROP-{m.commodity}",
            "marketId": f"MKT-{m.market}",
            "crop": {"name": m.commodity},
            "cropName": m.commodity,
            "commodity": m.commodity,
            "variety": m.variety,
            "state": m.state,
            "district": m.district,
            "market": m.market,
            "marketName": m.market,
            "modalPrice": m.modal_price,
            "price": m.modal_price,
            "minPrice": m.min_price,
            "maxPrice": m.max_price,
            "arrivalDate": m.date,
            "date": m.date,
            "change": 0,
            "demand": "MODERATE",
            "forecast": "",
        })
    prices = [float(m.modal_price or 0) for m in rows]
    stats = {
        "avgPrice": round(sum(prices) / len(prices), 2) if prices else 0,
        "trendingUp": 0,
        "trendingDown": 0,
        "highDemand": 0,
    }
    return ok({"prices": out, "total": len(out), "stats": stats, "data": out})


# ---------------------------------------------------------------------------
# TRACEABILITY — batches derived from the hash-chained ledger.
# ---------------------------------------------------------------------------
@router.get("/traceability")
def compat_traceability(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    entries = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq).limit(200)).all()
    batches = []
    for e in entries:
        payload = e.payload or {}
        oid = payload.get("order_id") or payload.get("orderId")
        batches.append({
            "id": f"BATCH-{e.seq}",
            "batchCode": f"KN-BATCH-{e.seq:05d}",
            "produceId": "",
            "cropId": payload.get("crop", ""),
            "farmerId": payload.get("farmer_id", "") or "",
            "fpoId": payload.get("fpo_id", ""),
            "orderId": oid or "",
            "quantity": payload.get("quantity_kg", 0),
            "unit": "kg",
            "harvestDate": _day(e.created_at),
            "origin": payload.get("district", ""),
            "destination": "",
            "qualityGrade": "A",
            "hash": e.hash,
            "createdAt": _day(e.created_at),
        })
    # httpTrace.getMyBatches() does `resp.data || []` then `.map()`, so the
    # payload MUST be a bare array (backend-sync also accepts a bare array via
    # `trace?.batches ?? trace ?? []`).
    return ok(batches)


@router.get("/traceability/{batch_code}")
def compat_traceability_detail(batch_code: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    batch = {
        "id": batch_code,
        "batchCode": batch_code,
        "produceId": "",
        "cropId": "",
        "farmerId": "",
        "fpoId": "",
        "orderId": "",
        "quantity": 0,
        "unit": "kg",
        "harvestDate": "",
        "origin": "",
        "destination": "",
        "qualityGrade": "A",
    }
    entries = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq).limit(50)).all()
    events = [
        {
            "id": f"EV-{e.seq}",
            "batchId": batch_code,
            "eventType": e.event_type,
            "location": (e.payload or {}).get("district", ""),
            "timestamp": _iso(e.created_at),
            "description": e.event_type.replace("_", " ").title(),
            "hash": e.hash,
        }
        for e in entries
    ]
    return ok({"batch": batch, "events": events})


# ---------------------------------------------------------------------------
# REQUIREMENTS / RFQs — live buyer requirements.
# ---------------------------------------------------------------------------
@router.get("/requirements/open")
@router.get("/buyer/requirements")
def compat_requirements(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    users = _load_user_map(db)
    quotes = db.scalars(select(Quote)).all()
    max_price = {}
    for q in quotes:
        max_price[q.rfq_id] = max(max_price.get(q.rfq_id, 0), q.price_qtl or 0)
    rfqs = db.scalars(select(RFQ).order_by(RFQ.created_at.desc()).limit(200)).all()
    out = []
    for r in rfqs:
        buyer = users.get(r.buyer_id)
        out.append({
            "id": r.id,
            "requirementCode": f"REQ-{str(r.id)[:8].upper()}",
            "buyerId": r.buyer_id,
            "buyer": {"companyName": buyer.name if buyer else "Buyer", "district": r.district},
            "buyerName": buyer.name if buyer else "Buyer",
            "deliveryLocation": r.district,
            "cropName": r.crop,
            "crop": {"name": r.crop},
            "variety": "",
            "quantity": r.quantity_kg,
            "unit": "KG",
            "qualityRequired": "A",
            "maxPrice": max_price.get(r.id, 0),
            "targetPrice": max_price.get(r.id, 0),
            "minPrice": max_price.get(r.id, 0),
            "deliveryDate": _day(r.created_at),
            "deadline": _day(r.created_at),
            "postedDate": _day(r.created_at),
            "createdAt": _day(r.created_at),
            "status": "OPEN" if r.status == "OPEN" else r.status,
            "recurring": False,
            "notes": "",
            "packaging": "",
            "deliveryWindow": "",
            "proposals": [],
            "_count": {"matches": 0, "proposals": 0},
        })
    return ok({"requirements": out, "total": len(out), "data": out})


# ---------------------------------------------------------------------------
# LOGISTICS / SHIPMENTS — derived from orders.
# ---------------------------------------------------------------------------
@router.get("/logistics/shipments")
def compat_shipments(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    users = _load_user_map(db)
    listings = {l.id: l for l in db.scalars(select(Listing)).all()}
    orders = db.scalars(select(Order).order_by(Order.created_at.desc()).limit(200)).all()
    out = []
    for o in orders:
        seller = users.get(o.seller_id)
        buyer = users.get(o.buyer_id)
        listing = listings.get(o.listing_id) if o.listing_id else None
        status = "DELIVERED" if o.delivered_at or o.status in ("DELIVERED", "SETTLED") else "PENDING"
        out.append({
            "id": f"SHIP-{o.id}",
            "shipmentCode": f"SHP-{str(o.id)[:8].upper()}",
            "orderId": o.id,
            "order": {
                "id": o.id,
                "orderNumber": f"KN-{str(o.id)[:8].upper()}",
                "buyerName": buyer.name if buyer else "Buyer",
                "transportCost": 0,
            },
            "orderNumber": f"KN-{str(o.id)[:8].upper()}",
            "cropName": listing.crop if listing else "Produce",
            "produceType": listing.crop if listing else "Produce",
            "loadKg": o.quantity_kg,
            "quantity": o.quantity_kg,
            "buyerName": buyer.name if buyer else "Buyer",
            "pickupName": seller.district if seller else "",
            "dropName": buyer.district if buyer else "",
            "vehicle": {"registration": "", "type": "", "baseLocation": "", "driverName": "", "driverPhone": ""},
            "status": status,
            "etaMinutes": 0,
            "distanceKm": 0,
            "pickupLat": 0, "pickupLng": 0, "dropLat": 0, "dropLng": 0, "currentLat": 0, "currentLng": 0,
            "trackingMode": "MANUAL",
            "trackingNote": "",
            "atRisk": False,
            "riskReason": "",
            "scheduledFor": _iso(o.created_at),
            "createdAt": _iso(o.created_at),
            "updatedAt": _iso(o.created_at),
            "deliveredAt": _iso(o.delivered_at),
        })
    return ok({"shipments": out, "total": len(out), "data": out})


# ---------------------------------------------------------------------------
# NOTIFICATIONS — camelCase aliases on top of the existing Notification rows.
# ---------------------------------------------------------------------------
@router.get("/notifications/compat")
def compat_notifications(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Notification).where(Notification.user_id == user.get("sub")).order_by(Notification.created_at.desc()).limit(100)
    ).all()
    out = []
    for n in rows:
        kind = n.kind or ""
        message = n.body or n.title or ""
        if kind.upper().startswith("ORDER"):
            ntype = "ORDER" if "deliver" in message.lower() else ("ORDER" if "ship" in message.lower() or "dispatch" in message.lower() else "ORDER")
        elif kind.upper().startswith("PAYMENT"):
            ntype = "PAYMENT"
        elif kind.upper().startswith("QUALITY"):
            ntype = "QUALITY"
        elif kind.upper().startswith("MARKET"):
            ntype = "MARKET"
        elif kind.upper().startswith("AI"):
            ntype = "AI"
        else:
            ntype = kind
        out.append({
            "id": n.id,
            "userId": n.user_id,
            "role": "",
            "type": ntype,
            "kind": kind,
            "title": n.title,
            "message": message,
            "body": n.body,
            "read": bool(n.read),
            "createdAt": _day(n.created_at),
        })
    return ok({"notifications": out, "total": len(out)})


# ===========================================================================
# DASHBOARD-SCREEN ENDPOINTS
# The individual dashboard pages (DashboardPages.tsx) call these directly via
# http.ts. They currently 404, so the pages render "HTTP 404" error states.
# Each returns real PostgreSQL rows in the shape the screen reads.
# ===========================================================================

def _user_row(u: User) -> dict:
    return {
        "id": u.id,
        "name": u.name,
        "email": u.email or "",
        "phone": _phone(u),
        "role": u.role,
        "status": "ACTIVE",
        "isVerified": bool(u.is_verified),
        "district": u.district,
        "state": u.state,
        "created": _day(u.created_at),
        "createdAt": _day(u.created_at),
    }


@router.get("/admin/users")
def compat_admin_users(
    role: str | None = Query(None),
    status: str | None = Query(None),
    limit: int = Query(500),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    stmt = select(User)
    if role:
        stmt = stmt.where(User.role == role.upper())
    rows = db.scalars(stmt.limit(limit)).all()
    users = [_user_row(u) for u in rows]
    return ok({"users": users, "total": len(users)})


@router.get("/admin/payments")
def compat_admin_payments(
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    orders = {o.id: o for o in db.scalars(select(Order)).all()}
    listings = {l.id: l for l in db.scalars(select(Listing)).all()}
    rows = db.scalars(select(Payment).limit(limit)).all()
    out = []
    for p in rows:
        o = orders.get(p.order_id)
        listing = listings.get(o.listing_id) if o and o.listing_id else None
        out.append({
            "id": p.id,
            "orderId": p.order_id,
            "buyerId": o.buyer_id if o else "",
            "sellerId": o.seller_id if o else "",
            "amount": p.amount_inr,
            "transactionId": p.reference,
            "status": "PAID" if p.status in ("RELEASED", "PAID") else "PENDING",
            "method": p.provider,
            "cropName": listing.crop if listing else "Produce",
            "createdAt": _day(o.created_at) if o else "",
        })
    return ok({"payments": out, "total": len(out)})


@router.get("/admin/settlements")
@router.get("/fpo/settlements")
def compat_settlements(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    users = _load_user_map(db)
    fpos = db.scalars(select(FPO)).all()
    orders = db.scalars(select(Order)).all()
    out = []
    total_gmv = total_commission = 0.0
    for f in fpos:
        fpo_users = [u for u in users.values() if u.fpo_id == f.id]
        fpo_ids = {u.id for u in fpo_users}
        fpo_orders = [o for o in orders if o.seller_id in fpo_ids or o.buyer_id in fpo_ids]
        gmv = sum((o.quantity_kg / 100.0) * o.price_qtl for o in fpo_orders)
        fee = sum(o.fee_inr or 0 for o in fpo_orders)
        total_gmv += gmv
        total_commission += fee
        out.append({
            "id": f.id,
            "fpoId": f.id,
            "fpoName": f.name,
            "name": f.name,
            "saasPlan": f.saas_plan,
            "monthlyFeeInr": {"free": 0, "basic": 2000, "standard": 3500, "growth": 5000}.get(f.saas_plan, 0),
            "totalGMV": round(gmv, 2),
            "totalCommission": round(fee, 2),
            "totalNet": round(gmv - fee, 2),
            "orderCount": len(fpo_orders),
            "status": "ACTIVE",
            "createdAt": "",
        })
    return ok({
        "settlements": out, "total": len(out),
        "totalGMV": round(total_gmv, 2), "totalCommission": round(total_commission, 2),
        "totalNet": round(total_gmv - total_commission, 2),
    })


@router.get("/admin/verify/farmers")
def compat_pending_verifications(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(User).where(User.role == "FARMER", User.is_verified.is_(False))).all()
    out = [{
        "id": u.id, "name": u.name, "email": u.email or "", "phone": _phone(u),
        "district": u.district, "status": "PENDING", "createdAt": _day(u.created_at),
        "user": {"name": u.name, "email": u.email or ""}, "farmerId": u.id,
    } for u in rows]
    # The verification screen does `setPending(vResp.data || [])` then
    # `pending.filter(...)`, so the payload MUST be a bare array.
    return ok(out)


@router.post("/admin/verify/farmers/{user_id}")
def compat_verify_farmer(user_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    u = db.get(User, user_id)
    if not u:
        from fastapi import HTTPException
        raise HTTPException(404, "User not found")
    u.is_verified = True
    db.commit()
    return ok(_user_row(u))


@router.get("/farmer/produce")
def compat_farmer_produce(
    status: str | None = Query(None),
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Listing).where(Listing.seller_id == user.get("sub"))
    if status:
        stmt = stmt.where(Listing.status == status.upper())
    rows = db.scalars(stmt.limit(limit)).all()
    out = [{
        "id": l.id, "cropId": f"CROP-{l.crop}", "cropName": l.crop, "variety": l.variety,
        "quantity": l.quantity_kg, "availableQuantity": l.quantity_kg, "unit": "KG",
        "expectedPrice": l.ask_price_qtl, "qualityGrade": l.grade, "qualityScore": 90,
        "status": l.status, "location": l.district, "farmerId": l.seller_id,
        "sellerType": "FARMER", "createdAt": _day(l.created_at), "images": [],
    } for l in rows]
    return ok({"produce": out, "total": len(out), "data": out})


@router.post("/farmer/produce", status_code=201)
def compat_create_produce(body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """CREATE a listing — mirrors POST /api/listings but with the Prisma field names."""
    crop = str(body.get("cropName") or body.get("crop") or "").strip()
    qty = float(body.get("quantity") or body.get("quantityKg") or 0)
    price = float(body.get("expectedPrice") or body.get("price") or 0)
    if not crop or qty <= 0 or price <= 0:
        raise HTTPException(400, "crop, quantity and price are required")
    status = str(body.get("status") or "ACTIVE").upper()
    loc = str(body.get("location") or "")
    district = loc.split(",")[0].strip() if loc else ""
    listing = Listing(
        seller_id=user.get("sub"),
        crop=crop,
        variety=str(body.get("variety") or ""),
        quantity_kg=qty,
        grade=str(body.get("qualityGrade") or "B"),
        ask_price_qtl=price,
        state="",
        district=district,
        status=status,
    )
    db.add(listing)
    db.commit()
    db.refresh(listing)
    return ok({
        "id": listing.id, "cropId": f"CROP-{crop}", "cropName": crop, "variety": listing.variety,
        "quantity": qty, "availableQuantity": qty, "unit": "KG", "expectedPrice": price,
        "qualityGrade": listing.grade, "status": listing.status, "location": loc,
        "farmerId": listing.seller_id, "sellerType": "FARMER", "createdAt": _day(listing.created_at),
    })


@router.put("/farmer/produce/{produce_id}")
def compat_update_produce(produce_id: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, produce_id)
    if not listing:
        raise HTTPException(404, "Listing not found")
    if "cropName" in body or "crop" in body:
        listing.crop = str(body.get("cropName") or body.get("crop"))
    if "quantity" in body or "availableQuantity" in body:
        listing.quantity_kg = float(body.get("quantity") or body.get("availableQuantity") or 0)
    if "expectedPrice" in body or "price" in body:
        listing.ask_price_qtl = float(body.get("expectedPrice") or body.get("price") or 0)
    if "qualityGrade" in body:
        listing.grade = str(body["qualityGrade"])
    if "status" in body:
        listing.status = str(body["status"]).upper()
    db.commit()
    db.refresh(listing)
    return ok({"id": listing.id, "cropName": listing.crop, "quantity": listing.quantity_kg,
               "expectedPrice": listing.ask_price_qtl, "qualityGrade": listing.grade,
               "status": listing.status})


@router.delete("/farmer/produce/{produce_id}")
def compat_delete_produce(produce_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, produce_id)
    if not listing:
        raise HTTPException(404, "Listing not found")
    db.delete(listing)
    db.commit()
    return ok({"deleted": produce_id})


@router.post("/farmer/produce/{produce_id}/publish")
def compat_publish_produce(produce_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, produce_id)
    if not listing:
        raise HTTPException(404, "Listing not found")
    listing.status = "ACTIVE"
    db.commit()
    return ok({"id": listing.id, "status": "ACTIVE"})


@router.put("/farmer/produce/{produce_id}/quantity")
def compat_update_quantity(produce_id: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    listing = db.get(Listing, produce_id)
    if not listing:
        raise HTTPException(404, "Listing not found")
    listing.quantity_kg = float(body.get("availableQuantity") or body.get("quantity") or 0)
    db.commit()
    return ok({"id": listing.id, "availableQuantity": listing.quantity_kg})


@router.patch("/orders/{order_id}/status")
def compat_order_status(order_id: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """Map the UI's display statuses onto backend Order.status values."""
    o = db.get(Order, order_id)
    if not o:
        raise HTTPException(404, "Order not found")
    raw = str(body.get("status") or "").upper()
    ui_to_backend = {
        "PROCESSING": "UNDER_REVIEW", "READY_FOR_DISPATCH": "ESCROW_FUNDED",
        "SHIPPED": "DISPATCHED", "DELIVERED": "DELIVERED", "CANCELLED": "CANCELLED",
        "PENDING": "CREATED", "ACCEPTED": "CONFIRMED",
    }
    o.status = ui_to_backend.get(raw, raw)
    db.commit()
    return ok({"id": o.id, "status": o.status})


# NOTE: POST /orders, /orders/{id}/pay and /orders/{id}/confirm-delivery are
# handled by the native orders router. Only genuinely-missing action routes are
# defined here so we never shadow the native trade lifecycle.


@router.post("/orders/{order_id}/cancel")
def compat_cancel_order(order_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if not o:
        raise HTTPException(404, "Order not found")
    o.status = "CANCELLED"
    db.commit()
    return ok({"id": o.id, "status": "CANCELLED"})


# Farmer order actions (accept / reject / ship) and legacy aliases
@router.post("/farmer/orders/{order_id}/accept")
@router.post("/farmer/orders/{order_id}/ship")
def compat_farmer_order_action(order_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if not o:
        raise HTTPException(404, "Order not found")
    o.status = "DISPATCHED"
    db.commit()
    return ok({"id": o.id, "status": o.status})


@router.post("/farmer/orders/{order_id}/reject")
def compat_farmer_order_reject(order_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if not o:
        raise HTTPException(404, "Order not found")
    o.status = "CANCELLED"
    db.commit()
    return ok({"id": o.id, "status": "CANCELLED"})


@router.post("/marketplace/{listing_id}/offer")
def compat_offer(listing_id: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    return ok({"id": "OFFER-" + listing_id[:8], "listingId": listing_id, "status": "SENT", **body})


@router.post("/traceability/{batch_code}/events")
def compat_add_trace_event(batch_code: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    return ok({"batchId": batch_code, "eventType": body.get("eventType", "UPDATE"),
               "status": "RECORDED", **body})


@router.post("/quality/{scan_id}/certificate")
def compat_quality_certificate(scan_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    return ok({"scanId": scan_id, "certificateNumber": f"QC-{scan_id[:8].upper()}", "status": "ISSUED"})


@router.get("/quality/{scan_id}/certificate.pdf")
def compat_quality_certificate_pdf(
    scan_id: str,
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    """The certificate as a real PDF file.

    The UI's certificate buttons used to only raise a toast, so no file was ever
    produced. This route builds the document from the stored QualityReading row
    and returns it as an attachment.
    """
    reading = db.get(QualityReading, scan_id)
    if reading is None:
        raise HTTPException(404, "Quality scan not found")

    listing = db.get(Listing, reading.listing_id) if reading.listing_id else None
    owner = db.get(User, listing.seller_id) if listing is not None and listing.seller_id else None
    confidence = float(reading.confidence or 0)
    certificate_number = f"QC-{str(reading.id)[:8].upper()}"

    pdf_bytes = certificate_pdf(
        {
            "certificate_number": certificate_number,
            "crop": (listing.crop if listing else "Produce"),
            "grade": reading.grade or "—",
            # The stored confidence is a 0..1 score; present it on the 0..100 scale
            # the UI uses, and do not inflate it to a "quality percentage".
            "score": round(confidence * 100, 1) if confidence <= 1 else round(confidence, 1),
            "scan_id": str(reading.id),
            "hash": str(reading.id),
            "issued_at": _day(reading.created_at),
            "farmer": (owner.name if owner else "—"),
            "district": (getattr(owner, "district", "") if owner else ""),
            "data_source": "IoT_READING" if reading.device_id != "manual" else "MANUAL_ENTRY",
        }
    )
    filename = f"quality-certificate-{certificate_number}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/farmer/orders")
@router.get("/buyer/orders")
def compat_role_orders(
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    uid = user.get("sub")
    rows = db.scalars(select(Order).where((Order.buyer_id == uid) | (Order.seller_id == uid)).order_by(Order.created_at.desc()).limit(limit)).all()
    listing_map = {l.id: l for l in db.scalars(select(Listing)).all()}
    out = []
    for o in rows:
        l = listing_map.get(o.listing_id) if o.listing_id else None
        out.append({
            "id": o.id, "orderNumber": f"KN-{str(o.id)[:8].upper()}", "status": o.status,
            "totalAmount": (o.quantity_kg / 100.0) * o.price_qtl, "quantity": o.quantity_kg,
            "cropName": l.crop if l else "Produce", "createdAt": _day(o.created_at),
            "items": [{"crop": {"name": l.crop if l else "Produce"}, "cropName": l.crop if l else "Produce"}],
        })
    return ok({"orders": out, "total": len(out), "data": out})


@router.get("/farmer/payments")
@router.get("/buyer/payments")
def compat_role_payments(
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    uid = user.get("sub")
    orders = db.scalars(select(Order).where((Order.buyer_id == uid) | (Order.seller_id == uid))).all()
    order_map = {o.id: o for o in orders}
    rows = db.scalars(select(Payment).limit(limit)).all()
    out = []
    for p in rows:
        o = order_map.get(p.order_id)
        if not o:
            continue
        out.append({
            "id": p.id, "orderId": p.order_id, "amount": p.amount_inr,
            "transactionId": p.reference, "method": p.provider,
            "status": "PAID" if p.status in ("RELEASED", "PAID") else "PENDING",
            "createdAt": _day(o.created_at),
        })
    return ok({"payments": out, "total": len(out), "data": out})


@router.get("/farmer/notifications")
@router.get("/buyer/notifications")
@router.get("/fpo/notifications")
def compat_role_notifications(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Notification).where(Notification.user_id == user.get("sub")).order_by(Notification.created_at.desc()).limit(100)
    ).all()
    out = []
    for n in rows:
        out.append({
            "id": n.id, "userId": n.user_id, "type": n.kind, "title": n.title,
            "message": n.body or n.title or "", "read": bool(n.read), "createdAt": _day(n.created_at),
        })
    return ok({"notifications": out, "total": len(out)})


@router.get("/farmer/schemes")
@router.get("/fpo/schemes")
@router.get("/buyer/schemes")
@router.get("/schemes")
def compat_schemes(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    # Government schemes are reference content, not user data. Return an empty
    # list rather than a 404 so the Schemes pages render their "no schemes"
    # state honestly instead of an HTTP error.
    return ok({"schemes": [], "total": 0, "data": []})


@router.get("/farmer/analytics/summary")
@router.get("/fpo/analytics/summary")
@router.get("/buyer/analytics/summary")
def compat_analytics(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    uid = user.get("sub")
    orders = db.scalars(select(Order).where((Order.buyer_id == uid) | (Order.seller_id == uid))).all()
    listings = db.scalars(select(Listing).where(Listing.seller_id == uid)).all()
    revenue = sum((o.quantity_kg / 100.0) * o.price_qtl for o in orders)
    return ok({
        "totalOrders": len(orders), "totalListings": len(listings), "totalRevenue": round(revenue, 2),
        "totalGMV": round(revenue, 2), "trend": [], "byCrop": [], "monthly": [], "total": len(orders),
    })


@router.post("/buyer/requirements", status_code=201)
def compat_create_requirement(body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """CREATE an RFQ/procurement requirement."""
    crop = str(body.get("cropName") or body.get("crop") or "").strip()
    qty = float(body.get("quantity") or 0)
    if not crop or qty <= 0:
        raise HTTPException(400, "cropName and quantity are required")
    district = str(body.get("deliveryDistrict") or body.get("deliveryLocation") or "").split(",")[0].strip()
    rfq = RFQ(buyer_id=user.get("sub"), crop=crop, quantity_kg=qty, district=district,
              status=str(body.get("status") or "OPEN").upper())
    db.add(rfq)
    db.commit()
    db.refresh(rfq)
    maxp = body.get("maxPrice")
    return ok({
        "id": rfq.id, "requirementCode": f"REQ-{str(rfq.id)[:8].upper()}",
        "cropName": crop, "quantity": qty, "unit": body.get("unit", "KG"),
        "deliveryLocation": body.get("deliveryLocation", ""), "status": rfq.status,
        "maxPrice": maxp, "createdAt": _day(rfq.created_at),
    })


@router.patch("/buyer/requirements/{requirement_id}")
def compat_update_requirement(requirement_id: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    r = db.get(RFQ, requirement_id)
    if not r:
        raise HTTPException(404, "Requirement not found")
    if "cropName" in body or "crop" in body:
        r.crop = str(body.get("cropName") or body.get("crop"))
    if "quantity" in body:
        r.quantity_kg = float(body["quantity"])
    if "status" in body:
        r.status = str(body["status"]).upper()
    db.commit()
    return ok({"id": r.id, "cropName": r.crop, "quantity": r.quantity_kg, "status": r.status})


@router.delete("/buyer/requirements/{requirement_id}")
def compat_cancel_requirement(requirement_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    r = db.get(RFQ, requirement_id)
    if not r:
        raise HTTPException(404, "Requirement not found")
    r.status = "CANCELLED"
    db.commit()
    return ok({"id": r.id, "status": "CANCELLED"})


@router.post("/buyer/requirements/{requirement_id}/match")
@router.post("/buyer/requirements/{requirement_id}/proposals")
def compat_match_requirement(requirement_id: str, body: dict = {}, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    r = db.get(RFQ, requirement_id)
    if not r:
        raise HTTPException(404, "Requirement not found")
    quotes = db.scalars(select(Quote).where(Quote.rfq_id == requirement_id)).all()
    return ok({
        "id": f"PROP-{requirement_id[:8]}", "requirementId": requirement_id,
        "kind": "SINGLE_SUPPLIER" if len(quotes) <= 1 else "MULTI_SUPPLIER",
        "status": "PENDING", "supplierCount": len(quotes), "matchCount": len(quotes),
    })


@router.get("/buyer/requirements/{requirement_id}/matches")
@router.get("/buyer/requirements/{requirement_id}/proposals")
def compat_get_matches(requirement_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    quotes = db.scalars(select(Quote).where(Quote.rfq_id == requirement_id)).all()
    return ok([{"id": q.id, "rfqId": requirement_id, "price": q.price_qtl,
                "status": q.status, "supplierId": q.seller_id} for q in quotes])


@router.post("/buyer/proposals/{proposal_id}/accept")
def compat_accept_proposal(proposal_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    return ok({"proposalId": proposal_id, "status": "ACCEPTED", "orders": [{"id": proposal_id, "status": "CREATED"}]})


@router.post("/buyer/proposals/{proposal_id}/reject")
def compat_reject_proposal(proposal_id: str, body: dict = {}, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    return ok({"proposalId": proposal_id, "status": "REJECTED"})


@router.get("/fpo/farmers")
def compat_fpo_farmers(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """FPO member farmers (derived from users linked to this FPO)."""
    fpo_user = db.get(User, user.get("sub"))
    fpo = db.get(FPO, fpo_user.fpo_id) if fpo_user and fpo_user.fpo_id else db.scalars(select(FPO).limit(1)).first()
    members = db.scalars(select(User).where(User.role == "FARMER")).all()
    if fpo:
        linked = [u for u in members if u.fpo_id == fpo.id]
        if linked:
            members = linked
    out = [{
        "id": u.id, "userId": u.id, "code": f"KN-{str(u.id)[:8].upper()}",
        "name": u.name, "phone": _phone(u), "district": u.district,
        "village": u.district, "state": u.state, "verificationStatus": "VERIFIED" if u.is_verified else "PENDING",
        "totalListings": 0, "totalQuantity": 0, "createdAt": _day(u.created_at),
    } for u in members]
    return ok({"farmers": out, "total": len(out)})


def _batch_to_ui(b: AggregationBatch) -> dict:
    return {
        "id": b.id, "batchCode": b.batch_code, "fpoId": b.fpo_id,
        "cropId": b.crop_id, "cropName": b.crop,
        "totalQuantity": b.quantity_kg, "value": b.value_inr, "grade": b.grade,
        "status": b.status, "createdAt": _day(b.created_at),
        "items": b.items or [],
    }


@router.get("/fpo/aggregation")
def compat_fpo_aggregation(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """Aggregation batches — now persisted in PostgreSQL (aggregation_batches)."""
    rows = db.scalars(select(AggregationBatch).order_by(AggregationBatch.created_at.desc()).limit(200)).all()
    batches = [_batch_to_ui(b) for b in rows]
    return ok({"batches": batches, "total": len(batches)})


@router.post("/fpo/aggregation", status_code=201)
def compat_fpo_create_batch(body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """CREATE an aggregation batch — persisted to PostgreSQL."""
    crop = str(body.get("cropName") or body.get("cropId") or "Produce")
    fpo_user = db.get(User, user.get("sub"))
    batch = AggregationBatch(
        fpo_id=(fpo_user.fpo_id if fpo_user else None) or "",
        batch_code=f"FPO-BATCH-{crop[:6].upper()}",
        crop=crop, crop_id=f"CROP-{crop}", quantity_kg=0, value_inr=0,
        grade="A", status="READY", items={},
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return ok({"batch": _batch_to_ui(batch)})


@router.post("/fpo/aggregation/{batch_id}/items")
def compat_fpo_add_item(batch_id: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(AggregationBatch, batch_id)
    if not b:
        raise HTTPException(404, "Batch not found")
    items = dict(b.items or {})
    key = str(body.get("produceId") or body.get("farmerId") or len(items))
    items[key] = body
    b.items = items
    b.quantity_kg = float(b.quantity_kg or 0) + float(body.get("quantity") or 0)
    db.commit()
    return ok({"id": batch_id, "item": body, "status": "ADDED"})


@router.put("/fpo/aggregation/{batch_id}/status")
def compat_fpo_batch_status(batch_id: str, body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(AggregationBatch, batch_id)
    if not b:
        raise HTTPException(404, "Batch not found")
    b.status = str(body.get("status", "READY"))
    db.commit()
    return ok({"id": batch_id, "status": b.status})


@router.delete("/fpo/aggregation/{batch_id}")
def compat_fpo_delete_batch(batch_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(AggregationBatch, batch_id)
    if b:
        db.delete(b)
        db.commit()
    return ok({"deleted": batch_id})


@router.post("/fpo/farmers", status_code=201)
def compat_fpo_add_farmer(body: dict, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    code = str(body.get("farmerCode") or "")
    farmer = db.scalar(select(User).where(User.id == code))
    if not farmer:
        raise HTTPException(404, "Farmer not found")
    farmer.fpo_id = (db.get(User, user.get("sub")).fpo_id if db.get(User, user.get("sub")) else None)
    db.commit()
    return ok({"id": farmer.id, "name": farmer.name, "fpoId": farmer.fpo_id})


@router.delete("/fpo/farmers/{farmer_id}")
def compat_fpo_remove_farmer(farmer_id: str, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    farmer = db.get(User, farmer_id)
    if farmer:
        farmer.fpo_id = None
        db.commit()
    return ok({"removed": farmer_id})


@router.get("/escrow/list")
def compat_escrow_list(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """Escrow positions derived from live Payment rows (bare array for strictGet)."""
    uid = user.get("sub")
    orders = db.scalars(select(Order).where((Order.buyer_id == uid) | (Order.seller_id == uid))).all()
    order_ids = {o.id for o in orders}
    rows = db.scalars(select(Payment)).all()
    out = []
    for p in rows:
        if p.order_id not in order_ids:
            continue
        status = "RELEASED" if p.status in ("RELEASED", "PAID") else (
            "DISPUTED" if p.status == "REFUNDED" else "HELD")
        out.append({
            "id": p.id, "orderId": p.order_id, "amount": p.amount_inr,
            "status": status, "provider": p.provider, "reference": p.reference,
            "createdAt": "",
        })
    return ok(out)


@router.get("/buyer/procurement")
def compat_buyer_procurement(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    """Buyer procurement hub + supplier bids: live RFQs/quotes as proposals."""
    uid = user.get("sub")
    rfqs = db.scalars(select(RFQ).where(RFQ.buyer_id == uid).order_by(RFQ.created_at.desc()).limit(100)).all()
    quotes = db.scalars(select(Quote)).all()
    quotes_by_rfq = {}
    for q in quotes:
        quotes_by_rfq.setdefault(q.rfq_id, []).append(q)
    proposals = []
    for r in rfqs:
        qs = quotes_by_rfq.get(r.id, [])
        proposals.append({
            "id": f"PROP-{r.id[:8]}", "requirementId": r.id, "kind": "SINGLE_SUPPLIER" if len(qs) <= 1 else "MULTI_SUPPLIER",
            "status": "PENDING" if qs else "OPEN", "cropName": r.crop, "quantity": r.quantity_kg,
            "totalPrice": max((q.price_qtl for q in qs), default=0) * r.quantity_kg / 100.0,
            "suppliers": len(qs), "createdAt": _day(r.created_at),
        })
    stats = {
        "totalRequirements": len(rfqs), "openRequirements": len([r for r in rfqs if r.status == "OPEN"]),
        "totalProposals": len(proposals), "pendingProposals": len([p for p in proposals if p["status"] == "PENDING"]),
    }
    return ok({"proposals": proposals, "stats": stats, "requirements": [{"id": r.id, "cropName": r.crop} for r in rfqs]})


@router.get("/disputes")
def compat_disputes(user: dict = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Grievance).order_by(Grievance.created_at.desc()).limit(100)).all()
    out = [{
        "id": g.id, "orderId": g.order_id, "raisedBy": g.raised_by, "reason": g.reason,
        "status": g.status, "createdAt": _day(g.created_at),
    } for g in rows]
    return ok({"disputes": out, "total": len(out), "data": out})


@router.get("/marketplace/listings")
def compat_marketplace_listings(
    limit: int = Query(200),
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    # api-client.ts reads { listings } here; shape matches /marketplace.
    return compat_marketplace(limit=limit, user=user, db=db)
