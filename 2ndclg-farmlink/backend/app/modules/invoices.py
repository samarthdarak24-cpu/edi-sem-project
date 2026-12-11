"""O-08: paperless, printable digital invoice for an order.

This module owns only the new router. The main agent must register it in
``backend/app/main.py``::

    from .modules import invoices  # add to the import tuple
    app.include_router(invoices.router)  # add to the router loop

All values come from real SQLAlchemy rows (Order / User / Listing / Payment).
No tax number or GST configuration exists in this deployment, so the invoice
states that explicitly rather than inventing one. It is a demo invoice, not a
statutory tax invoice.
"""
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from html import escape

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import HTMLResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Listing, Order, Payment, User
from ..security import require
from ..services.pdf import invoice_pdf

router = APIRouter(prefix="/api", tags=["invoices"])


def _money(value: float | None) -> float:
    """Round rupee amounts to 2 decimals without binary-float surprises."""
    amount = Decimal(str(value or 0.0))
    return float(amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _party(user: User | None) -> dict:
    if user is None:
        return {"name": "Unknown", "state": "", "district": ""}
    return {
        "name": user.name or "",
        "state": user.state or "",
        "district": user.district or "",
    }


def build_invoice_payload(db: Session, order: Order) -> dict:
    """Build the structured invoice payload from persisted rows only."""
    buyer = db.get(User, order.buyer_id)
    seller = db.get(User, order.seller_id)
    listing = db.get(Listing, order.listing_id) if order.listing_id else None
    payment = db.scalars(
        select(Payment).where(Payment.order_id == order.id).order_by(Payment.id)
    ).first()

    goods_value = _money(order.quantity_kg * order.price_qtl / 100.0)
    fee = _money(order.fee_inr)
    placed = order.created_at.isoformat() if isinstance(order.created_at, datetime) else str(order.created_at)
    delivered = order.delivered_at.isoformat() if isinstance(order.delivered_at, datetime) else None

    return {
        "invoice_number": f"INV-{order.id[:8].upper()}",
        "invoice_type": "DEMO_INVOICE_NOT_STATUTORY_TAX_INVOICE",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "currency": "INR",
        "order": {
            "id": order.id,
            "status": order.status,
            "placed_at": placed,
            "delivered_at": delivered,
        },
        "buyer": _party(buyer),
        "seller": _party(seller),
        "line_items": [
            {
                "description": (
                    f"{listing.crop} ({listing.variety}, grade {listing.grade})"
                    if listing else "Produce order"
                ),
                "quantity_kg": order.quantity_kg,
                "price_per_qtl_inr": _money(order.price_qtl),
                "amount_inr": goods_value,
            }
        ],
        "totals": {
            "goods_value_inr": goods_value,
            "platform_fee_inr": fee,
            "total_inr": _money(goods_value + fee),
            "fee_note": "Platform fee is calculated on settlement at 1.5% of goods value.",
        },
        "payment": (
            {
                "reference": payment.reference,
                "provider": payment.provider,
                "status": payment.status,
                "amount_inr": _money(payment.amount_inr),
            }
            if payment else None
        ),
        "tax": {
            "gstin": None,
            "note": "No GST/tax registration is configured in this deployment; no tax is charged.",
        },
    }


def render_invoice_html(payload: dict) -> str:
    """Minimal standalone HTML invoice; the browser's Print -> Save as PDF works."""
    e = escape
    buyer, seller = payload["buyer"], payload["seller"]
    order, totals = payload["order"], payload["totals"]
    payment = payload["payment"]

    rows = "".join(
        "<tr><td>{}</td><td class='num'>{} kg</td><td class='num'>₹{}</td><td class='num'>₹{}</td></tr>".format(
            e(str(item["description"])),
            e(str(item["quantity_kg"])),
            e(str(item["price_per_qtl_inr"])),
            e(str(item["amount_inr"])),
        )
        for item in payload["line_items"]
    )
    payment_line = (
        f"<p><strong>Payment:</strong> {e(str(payment['provider']))} — "
        f"{e(str(payment['status']))} — ref {e(str(payment['reference']))}</p>"
        if payment else "<p><strong>Payment:</strong> No payment record found for this order.</p>"
    )

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Invoice {e(payload['invoice_number'])}</title>
<style>
  body {{ font-family: Arial, sans-serif; color: #1a1a1a; margin: 32px; }}
  h1 {{ font-size: 20px; margin-bottom: 4px; }}
  .muted {{ color: #666; font-size: 12px; }}
  section {{ margin-top: 20px; }}
  table {{ border-collapse: collapse; width: 100%; }}
  th, td {{ border: 1px solid #ccc; padding: 8px; text-align: left; }}
  .num {{ text-align: right; }}
  .parties {{ display: flex; gap: 40px; }}
  .parties > div {{ flex: 1; }}
  .total {{ font-weight: bold; }}
  button {{ margin-bottom: 16px; padding: 8px 14px; }}
  @media print {{ button {{ display: none; }} body {{ margin: 0; }} }}
</style>
</head>
<body>
<button type="button" onclick="window.print()">Print / Save as PDF</button>
<h1>KisanNexus — Digital Invoice</h1>
<p class="muted">{e(payload['invoice_number'])} · Generated {e(payload['generated_at'])} · {e(payload['invoice_type'])}</p>

<section class="parties">
  <div><h3>Billed to (buyer)</h3><p>{e(buyer['name'])}<br>{e(buyer['district'])}, {e(buyer['state'])}</p></div>
  <div><h3>Supplied by (seller)</h3><p>{e(seller['name'])}<br>{e(seller['district'])}, {e(seller['state'])}</p></div>
</section>

<section>
  <p><strong>Order:</strong> {e(order['id'])} · status {e(order['status'])} · placed {e(order['placed_at'])}</p>
  <table>
    <thead><tr><th>Item</th><th class="num">Quantity</th><th class="num">Rate / qtl</th><th class="num">Amount</th></tr></thead>
    <tbody>{rows}</tbody>
  </table>
</section>

<section>
  <table>
    <tr><td>Goods value</td><td class="num">₹{e(str(totals['goods_value_inr']))}</td></tr>
    <tr><td>Platform fee</td><td class="num">₹{e(str(totals['platform_fee_inr']))}</td></tr>
    <tr class="total"><td>Total</td><td class="num">₹{e(str(totals['total_inr']))}</td></tr>
  </table>
  {payment_line}
  <p class="muted">{e(totals['fee_note'])}</p>
  <p class="muted">{e(payload['tax']['note'])}</p>
</section>
</body>
</html>
"""


def _load_order_for_user(order_id: str, user: dict, db: Session) -> Order:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    role = user.get("role", "").upper()
    if role != "ADMIN" and user["sub"] not in {order.buyer_id, order.seller_id}:
        raise HTTPException(404, "Order not found")
    return order


@router.get("/orders/{order_id}/invoice", response_class=HTMLResponse)
def order_invoice_html(
    order_id: str,
    user: dict = Depends(require("BUYER", "FARMER", "FPO", "ADMIN")),
    db: Session = Depends(get_db),
):
    """Printable HTML invoice (use browser Print -> Save as PDF)."""
    payload = build_invoice_payload(db, _load_order_for_user(order_id, user, db))
    return HTMLResponse(render_invoice_html(payload))


@router.get("/orders/{order_id}/invoice.pdf")
def order_invoice_pdf(
    order_id: str,
    user: dict = Depends(require("BUYER", "FARMER", "FPO", "ADMIN")),
    db: Session = Depends(get_db),
):
    """The invoice as a real PDF file (Content-Disposition: attachment).

    The HTML route below needs a manual "Print -> Save as PDF" step, which is
    not a download; this one returns bytes the browser saves directly.
    """
    payload = build_invoice_payload(db, _load_order_for_user(order_id, user, db))
    pdf_bytes = invoice_pdf(payload)
    filename = f"invoice-{payload['invoice_number']}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/orders/{order_id}/invoice.json")
def order_invoice_json(
    order_id: str,
    user: dict = Depends(require("BUYER", "FARMER", "FPO", "ADMIN")),
    db: Session = Depends(get_db),
):
    """Same invoice as a structured JSON payload (no HTML)."""
    return build_invoice_payload(db, _load_order_for_user(order_id, user, db))
