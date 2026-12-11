"""Server-side PDF rendering for invoices and quality certificates.

Before this module both documents were dead ends: invoices were served as HTML
with a "Print -> Save as PDF" hint, and the certificate buttons in the UI only
raised a toast ("Preparing N certificate PDFs...") without producing any bytes.
Anything the user clicked therefore never downloaded a file.

Both renderers return raw PDF bytes so the route can set
``Content-Disposition: attachment`` and the browser saves a real .pdf.

Layout notes
  * The backend image is slim and ships no TTF fonts, so the document uses the
    built-in Helvetica family. That family has no rupee glyph, hence "Rs".
  * Page furniture (brand band, certificate border, footer) is painted in the
    onPage callback, so it is drawn once per page and never affects flow.
"""
from __future__ import annotations

from datetime import datetime
from io import BytesIO

from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Circle, Drawing, Line, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

# Palette lifted from the app so the paperwork matches the product.
BRAND = colors.HexColor("#1c3a28")
FRESH = colors.HexColor("#3F6B3F")
LIME = colors.HexColor("#D7F45B")
LEAF = colors.HexColor("#9CCB45")
WASH = colors.HexColor("#F7FAF5")
MUTED = colors.HexColor("#687268")
RULE = colors.HexColor("#d0ddd2")
INK = colors.HexColor("#18221C")

PAGE_W, PAGE_H = A4


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _inr(value: float | None) -> str:
    number = float(value or 0)
    sign = "-" if number < 0 else ""
    whole, frac = f"{abs(number):.2f}".split(".")
    if len(whole) > 3:
        last3, rest = whole[-3:], whole[:-3]
        groups: list[str] = []
        while len(rest) > 2:
            groups.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.insert(0, rest)
        whole = ",".join(groups + [last3])
    return f"{sign}Rs {whole}.{frac}"


def _fmt_dt(value) -> str:
    """Render an ISO timestamp as "30 Nov 2026 · 06:51".

    Raw ISO strings with microseconds and an offset are unreadable on paper and
    were long enough to run past the header band's right edge.
    """
    if not value:
        return "—"
    text = str(value).strip()
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        # A date-only value must not gain a fabricated 00:00 time.
        if "T" not in text and " " not in text:
            return parsed.strftime("%d %b %Y")
        return parsed.strftime("%d %b %Y · %H:%M")
    except ValueError:
        return text.split(".")[0].replace("T", " ")


def _place(party: dict) -> str:
    """'Pune, Maharashtra' — without the dangling comma when state is blank."""
    parts = [str(party.get("district") or "").strip(), str(party.get("state") or "").strip()]
    joined = ", ".join(part for part in parts if part)
    return joined or "—"


def _styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "title", parent=base["Title"], fontName="Helvetica-Bold",
            fontSize=17, leading=20, textColor=BRAND, spaceAfter=1,
        ),
        "sub": ParagraphStyle(
            "sub", parent=base["Normal"], fontSize=8.2, textColor=MUTED, leading=11,
        ),
        "label": ParagraphStyle(
            "label", parent=base["Normal"], fontName="Helvetica-Bold", fontSize=7,
            textColor=MUTED, leading=9,
        ),
        "h3": ParagraphStyle(
            "h3", parent=base["Heading3"], fontName="Helvetica-Bold", fontSize=8,
            textColor=FRESH, spaceBefore=0, spaceAfter=3,
        ),
        "body": ParagraphStyle(
            "body", parent=base["Normal"], fontSize=9, leading=12.5, textColor=INK,
        ),
        "bodySmall": ParagraphStyle(
            "bodySmall", parent=base["Normal"], fontSize=8.2, leading=11.5, textColor=INK,
        ),
        "mono": ParagraphStyle(
            "mono", parent=base["Normal"], fontName="Courier", fontSize=7.6,
            leading=10, textColor=FRESH,
        ),
        "small": ParagraphStyle(
            "small", parent=base["Normal"], fontSize=7.2, textColor=MUTED, leading=9.6,
        ),
        "right": ParagraphStyle(
            "right", parent=base["Normal"], fontSize=9, leading=12.5, alignment=2, textColor=INK,
        ),
    }


def _spaced(canvas, x: float, y: float, text: str, font: str, size: float,
            color, tracking: float = 1.6, align: str = "left") -> None:
    """Draw text with manual letter-spacing.

    Drawing per character is deliberate: a text object's setCharSpace leaks into
    the canvas state in this reportlab version, which made every later
    drawRightString overflow its anchor by (len-1) * tracking points.
    """
    widths = [canvas.stringWidth(char, font, size) for char in text]
    total = sum(widths) + tracking * max(len(text) - 1, 0)
    if align == "right":
        cursor = x - total
    elif align == "center":
        cursor = x - total / 2
    else:
        cursor = x

    canvas.setFont(font, size)
    canvas.setFillColor(color)
    for char, width in zip(text, widths):
        canvas.drawString(cursor, y, char)
        cursor += width + tracking


def _qr(data: str, size: float) -> Drawing:
    widget = QrCodeWidget(data)
    x0, y0, x1, y1 = widget.getBounds()
    w, h = x1 - x0, y1 - y0
    drawing = Drawing(
        size, size,
        transform=[size / w, 0, 0, size / h, -x0 * size / w, -y0 * size / h],
    )
    drawing.add(widget)
    return drawing


def _seal(grade: str, size: float) -> Drawing:
    """Circular grade seal: double ring, big letter, caption."""
    d = Drawing(size, size)
    c = size / 2
    d.add(Circle(c, c, c - 1, strokeColor=BRAND, strokeWidth=1.8, fillColor=colors.white))
    d.add(Circle(c, c, c - 4.5, strokeColor=LEAF, strokeWidth=0.9, fillColor=None))
    letter_size = 46 if len(str(grade)) == 1 else 36
    d.add(String(c, c + 4, str(grade), fontName="Helvetica-Bold", fontSize=letter_size,
                 fillColor=BRAND, textAnchor="middle"))
    d.add(String(c, c - 15, "QUALITY", fontName="Helvetica-Bold", fontSize=6.4,
                 fillColor=MUTED, textAnchor="middle"))
    d.add(String(c, c - 23, "GRADE", fontName="Helvetica-Bold", fontSize=6.4,
                 fillColor=MUTED, textAnchor="middle"))
    return d


def _status_pill(status: str) -> Table:
    text = (status or "UNKNOWN").upper()
    palette = {
        "SETTLED": ("#E7F5E9", "#1c5c2e"),
        "PAID": ("#E7F5E9", "#1c5c2e"),
        "RELEASED": ("#E7F5E9", "#1c5c2e"),
        "ESCROW": ("#FFF4DB", "#8a5a00"),
        "HELD": ("#FFF4DB", "#8a5a00"),
        "PENDING": ("#FFF4DB", "#8a5a00"),
        "DISPUTED": ("#FDECEC", "#a32020"),
        "FAILED": ("#FDECEC", "#a32020"),
    }
    bg, fg = palette.get(text, ("#EEF0EE", "#3d4a40"))
    cell = Table([[Paragraph(text, ParagraphStyle(
        "pill", fontName="Helvetica-Bold", fontSize=7, textColor=colors.HexColor(fg), leading=8,
    ))]], colWidths=[26 * mm], rowHeights=[6.4 * mm])
    cell.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(bg)),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    return cell


def _kv_table(rows: list[tuple[str, str]], styles: dict, label_w: float = 42 * mm,
              value_w: float = 104 * mm) -> Table:
    data = [[Paragraph(k.upper(), styles["label"]), Paragraph(v, styles["body"])] for k, v in rows]
    table = Table(data, colWidths=[label_w, value_w], hAlign="LEFT")
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LINEBELOW", (0, 0), (-1, -2), 0.4, RULE),
        ("TOPPADDING", (0, 0), (-1, -1), 5.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    return table


# ---------------------------------------------------------------------------
# invoice
# ---------------------------------------------------------------------------
def _invoice_page(canvas, doc, payload: dict) -> None:
    canvas.saveState()
    band_h = 27 * mm
    canvas.setFillColor(BRAND)
    canvas.rect(0, PAGE_H - band_h, PAGE_W, band_h, stroke=0, fill=1)

    # mark: a lime square with an inner cut, echoing the app's logotype
    canvas.setFillColor(LIME)
    canvas.roundRect(18 * mm, PAGE_H - 16.5 * mm, 7 * mm, 7 * mm, 1.4 * mm, stroke=0, fill=1)
    canvas.setFillColor(BRAND)
    canvas.roundRect(20 * mm, PAGE_H - 14.5 * mm, 3 * mm, 3 * mm, 0.8 * mm, stroke=0, fill=1)

    _spaced(canvas, 28 * mm, PAGE_H - 12.6 * mm, "KISANNEXUS", "Helvetica-Bold", 12, colors.white, 2.2)
    _spaced(canvas, 28.2 * mm, PAGE_H - 17.2 * mm, "FARM TO MARKET", "Helvetica", 6, LIME, 2.4)

    _spaced(canvas, PAGE_W - 18 * mm, PAGE_H - 11.6 * mm, "DIGITAL INVOICE",
            "Helvetica-Bold", 10, colors.white, 1.8, align="right")
    canvas.setFont("Helvetica", 7.6)
    canvas.setFillColor(colors.HexColor("#c9d8cc"))
    canvas.drawRightString(PAGE_W - 18 * mm, PAGE_H - 16.6 * mm, payload["invoice_number"])
    canvas.drawRightString(PAGE_W - 18 * mm, PAGE_H - 20.6 * mm, f"Generated {_fmt_dt(payload['generated_at'])}")

    # footer rule + note
    canvas.setStrokeColor(RULE)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 15 * mm, PAGE_W - 18 * mm, 15 * mm)
    canvas.setFont("Helvetica", 6.8)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 11.4 * mm, "KisanNexus · digital invoice · no signature required")
    canvas.drawRightString(PAGE_W - 18 * mm, 11.4 * mm, "Page 1")
    canvas.restoreState()


def invoice_pdf(payload: dict) -> bytes:
    """Render the invoice payload (see invoices.build_invoice_payload) as a PDF."""
    styles = _styles()
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=34 * mm,
        bottomMargin=20 * mm,
        title=f"Invoice {payload['invoice_number']}",
        author="KisanNexus",
        subject="Digital invoice",
    )

    buyer, seller = payload["buyer"], payload["seller"]
    order, totals = payload["order"], payload["totals"]
    payment = payload["payment"]

    story: list = []

    # --- parties as two cards -------------------------------------------------
    def party_card(heading: str, party: dict) -> Table:
        inner = [
            [Paragraph(heading.upper(), styles["label"])],
            [Paragraph(f"<b>{party['name']}</b>", styles["body"])],
            [Paragraph(_place(party), styles["bodySmall"])],
        ]
        card = Table(inner, colWidths=[76 * mm])
        card.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), WASH),
            ("BOX", (0, 0), (-1, -1), 0.5, RULE),
            ("LINEBEFORE", (0, 0), (0, -1), 2.2, LEAF),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 9),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]))
        return card

    story.append(Table(
        [[party_card("Billed to · buyer", buyer), "", party_card("Supplied by · seller", seller)]],
        colWidths=[80 * mm, 6 * mm, 80 * mm],
        style=TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ]),
    ))

    story.append(Spacer(1, 10))

    # --- order meta -----------------------------------------------------------
    meta = Table(
        [[
            Paragraph("<b>Order</b>", styles["label"]),
            Paragraph(f"<b>{order['id']}</b>", styles["mono"]),
            Paragraph("<b>Status</b>", styles["label"]),
            _status_pill(order["status"]),
            Paragraph("<b>Placed</b>", styles["label"]),
            Paragraph(_fmt_dt(order["placed_at"]), styles["bodySmall"]),
        ]],
        colWidths=[14 * mm, 62 * mm, 14 * mm, 28 * mm, 14 * mm, 30 * mm],
        hAlign="LEFT",
    )
    meta.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(meta)
    story.append(Spacer(1, 12))

    # --- line items -----------------------------------------------------------
    rows = [["ITEM", "QUANTITY", "RATE / QTL", "AMOUNT"]]
    for item in payload["line_items"]:
        rows.append([
            Paragraph(str(item["description"]), styles["body"]),
            Paragraph(f"{item['quantity_kg']} kg", styles["right"]),
            Paragraph(_inr(item["price_per_qtl_inr"]), styles["right"]),
            Paragraph(_inr(item["amount_inr"]), styles["right"]),
        ])
    items = Table(rows, colWidths=[78 * mm, 30 * mm, 32 * mm, 30 * mm], hAlign="LEFT")
    item_style = [
        ("BACKGROUND", (0, 0), (-1, 0), BRAND),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 7),
        ("TOPPADDING", (0, 0), (-1, 0), 6),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 1), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 1), (-1, -1), 7),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("LINEBELOW", (0, 1), (-1, -1), 0.4, RULE),
    ]
    for index in range(1, len(rows)):
        if index % 2 == 0:
            item_style.append(("BACKGROUND", (0, index), (-1, index), WASH))
    items.setStyle(TableStyle(item_style))
    story.append(items)
    story.append(Spacer(1, 10))

    # --- totals ---------------------------------------------------------------
    totals_rows = [
        [Paragraph("Goods value", styles["bodySmall"]), Paragraph(_inr(totals["goods_value_inr"]), styles["right"])],
        [Paragraph("Platform fee", styles["bodySmall"]), Paragraph(_inr(totals["platform_fee_inr"]), styles["right"])],
        [Paragraph("<b>Total payable</b>", styles["body"]), Paragraph(f"<b>{_inr(totals['total_inr'])}</b>", styles["right"])],
    ]
    totals_table = Table(totals_rows, colWidths=[46 * mm, 34 * mm], hAlign="RIGHT")
    totals_table.setStyle(TableStyle([
        ("LINEABOVE", (0, 0), (-1, 0), 0.5, RULE),
        ("LINEBELOW", (0, 1), (-1, 1), 0.4, RULE),
        ("BACKGROUND", (0, 2), (-1, 2), LIME),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(totals_table)
    story.append(Spacer(1, 14))

    # --- payment --------------------------------------------------------------
    if payment:
        pay_line = Table(
            [[
                Paragraph("PAYMENT", styles["label"]),
                Paragraph(f"{payment['provider']} · {payment['status']} · ref {payment['reference']}", styles["bodySmall"]),
            ]],
            colWidths=[20 * mm, 140 * mm],
        )
        pay_line.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ]))
        story.append(pay_line)
    else:
        story.append(Paragraph("PAYMENT &nbsp;&nbsp;<font color='#687268'>No payment record found for this order.</font>",
                               styles["bodySmall"]))

    story.append(Spacer(1, 8))
    story.append(Paragraph(totals["fee_note"], styles["small"]))
    story.append(Spacer(1, 2))
    story.append(Paragraph(payload["tax"]["note"], styles["small"]))
    story.append(Spacer(1, 18))
    story.append(Paragraph(
        "Thank you for trading on KisanNexus. Keep this invoice for your records; "
        "the order and its payment reference above are the authoritative trail.",
        styles["small"],
    ))

    doc.build(story, onFirstPage=lambda c, d: _invoice_page(c, d, payload))
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# certificate
# ---------------------------------------------------------------------------
def _certificate_page(canvas, doc, data: dict) -> None:
    canvas.saveState()

    # double frame
    canvas.setStrokeColor(BRAND)
    canvas.setLineWidth(2)
    canvas.rect(9 * mm, 9 * mm, PAGE_W - 18 * mm, PAGE_H - 18 * mm, stroke=1, fill=0)
    canvas.setStrokeColor(LEAF)
    canvas.setLineWidth(0.7)
    canvas.rect(11.6 * mm, 11.6 * mm, PAGE_W - 23.2 * mm, PAGE_H - 23.2 * mm, stroke=1, fill=0)

    # corner ticks in lime for a certificate feel
    canvas.setStrokeColor(LIME)
    canvas.setLineWidth(3)
    tick = 9 * mm
    for cx, cy, dx, dy in (
        (11.6 * mm, 11.6 * mm, 1, 1),
        (PAGE_W - 11.6 * mm, 11.6 * mm, -1, 1),
        (11.6 * mm, PAGE_H - 11.6 * mm, 1, -1),
        (PAGE_W - 11.6 * mm, PAGE_H - 11.6 * mm, -1, -1),
    ):
        canvas.line(cx, cy, cx + dx * tick, cy)
        canvas.line(cx, cy, cx, cy + dy * tick)

    # brand line at the top
    canvas.setFillColor(BRAND)
    canvas.roundRect(18 * mm, PAGE_H - 22 * mm, 6 * mm, 6 * mm, 1.2 * mm, stroke=0, fill=1)
    canvas.setFillColor(LIME)
    canvas.roundRect(19.6 * mm, PAGE_H - 20.4 * mm, 2.8 * mm, 2.8 * mm, 0.7 * mm, stroke=0, fill=1)
    _spaced(canvas, 26.5 * mm, PAGE_H - 18.6 * mm, "KISANNEXUS", "Helvetica-Bold", 9.5, BRAND, 2.4)
    canvas.setFont("Helvetica", 6.6)
    canvas.setFillColor(MUTED)
    canvas.drawString(26.8 * mm, PAGE_H - 21.6 * mm, "QUALITY ASSURANCE")

    canvas.setFont("Helvetica-Bold", 8)
    canvas.setFillColor(BRAND)
    canvas.drawRightString(PAGE_W - 18 * mm, PAGE_H - 17 * mm, data["certificate_number"])
    canvas.setFont("Helvetica", 6.8)
    canvas.setFillColor(MUTED)
    canvas.drawRightString(PAGE_W - 18 * mm, PAGE_H - 20.6 * mm, f"issued {_fmt_dt(data['issued_at'])}")

    # footer
    canvas.setStrokeColor(RULE)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 26 * mm, PAGE_W - 18 * mm, 26 * mm)
    canvas.setFont("Helvetica", 6.4)
    canvas.setFillColor(MUTED)
    canvas.drawString(
        18 * mm, 22 * mm,
        "Automated grading is advisory, not a laboratory result.",
    )
    canvas.drawRightString(PAGE_W - 18 * mm, 22 * mm, "KisanNexus · verified record")
    canvas.restoreState()


def certificate_pdf(data: dict) -> bytes:
    """Render a quality certificate.

    ``data`` keys: certificate_number, crop, grade, score, scan_id, hash,
    issued_at, farmer, district, data_source.
    """
    styles = _styles()
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=22 * mm,
        rightMargin=22 * mm,
        topMargin=34 * mm,
        bottomMargin=32 * mm,
        title=f"Quality Certificate {data['certificate_number']}",
        author="KisanNexus",
        subject="Quality certificate",
    )

    story: list = [
        Spacer(1, 2),
        Paragraph(
            '<font color="#687268" size="7">CERTIFICATE OF</font><br/>QUALITY',
            ParagraphStyle("certTitle", fontName="Helvetica-Bold", fontSize=24, leading=28,
                           textColor=BRAND, alignment=1),
        ),
        Spacer(1, 3),
        Paragraph(
            "This certifies the automated quality assessment recorded for the produce below.",
            ParagraphStyle("certSub", fontName="Helvetica", fontSize=8.4, leading=11,
                           textColor=MUTED, alignment=1),
        ),
        Spacer(1, 14),
        # Flowables sit on the left edge by default; the seal belongs on the axis.
        Table([[_seal(str(data.get("grade") or "—"), 40 * mm)]],
              colWidths=[PAGE_W - 44 * mm], hAlign="CENTER",
              style=TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER"),
                                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                                ("RIGHTPADDING", (0, 0), (-1, -1), 0)])),
        Spacer(1, 14),
    ]

    details = _kv_table(
        [
            ("Crop", str(data.get("crop") or "Produce")),
            ("Produce owner", str(data.get("farmer") or "—")),
            ("Location", str(data.get("district") or "—")),
            ("Quality score", f"{data.get('score', 0)} / 100"),
            ("Assessment source", str(data.get("data_source") or "MODEL")),
        ],
        styles,
    )
    story.append(details)
    story.append(Spacer(1, 12))

    # verification block: QR + hash, side by side
    verify = Table(
        [[
            _qr(f"kisannexus:cert:{data['certificate_number']}:{data.get('hash') or ''}", 26 * mm),
            [
                Paragraph("VERIFICATION", styles["label"]),
                Spacer(1, 3),
                Paragraph("Scan to re-check this certificate against the platform record.", styles["bodySmall"]),
                Spacer(1, 5),
                Paragraph(str(data.get("hash") or "—"), styles["mono"]),
                Spacer(1, 2),
                Paragraph(f"scan reference {data.get('scan_id') or '—'}", styles["small"]),
            ],
        ]],
        colWidths=[30 * mm, 116 * mm],
        hAlign="LEFT",
    )
    verify.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (0, 0), 0),
        ("LEFTPADDING", (1, 0), (1, 0), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(verify)

    story.append(Spacer(1, 26 * mm))
    signature = Table(
        [[
            Paragraph("____________________________", styles["body"]),
            "",
            Paragraph("____________________________", styles["body"]),
        ],
        [
            Paragraph("Authorised by · KisanNexus Quality Desk", styles["small"]),
            "",
            Paragraph("Date of issue · " + _fmt_dt(data["issued_at"]), styles["small"]),
        ]],
        colWidths=[70 * mm, 16 * mm, 70 * mm],
        hAlign="LEFT",
    )
    signature.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 1), (-1, 1), 3),
    ]))
    story.append(KeepTogether(signature))

    doc.build(story, onFirstPage=lambda c, d: _certificate_page(c, d, data))
    return buffer.getvalue()
