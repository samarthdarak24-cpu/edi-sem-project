"""Seed demo users, listings, RFQs, quotes and orders into Postgres.

Run inside the backend container: `python seed_demo_data.py`
(or from the host: `python scripts/seed_demo_data.py` while the stack is up).

The four public demo identifiers are farmer@demo.com, buyer@demo.com,
fpo@demo.com and admin@demo.com (password `password123`). FastAPI login is
phone-based, so each demo user also has a seeded phone number; the email is
stored in `users.email`. The script is idempotent: re-running it reuses the
existing rows instead of duplicating them.
"""
from sqlalchemy import select

from app.db import SessionLocal
from app.models import FPO, Listing, Order, Payment, QualityReading, RFQ, Quote, User
from app.security import encrypt_field, hash_password, phone_lookup
from app.services.ledger import append

DEMO_USERS = (
    {"email": "farmer@demo.com", "phone": "9000000101", "name": "Farmer One", "role": "FARMER", "language": "hi"},
    {"email": "buyer@demo.com", "phone": "9000000103", "name": "Buyer One", "role": "BUYER", "language": "hi"},
    {"email": "fpo@demo.com", "phone": "9000000102", "name": "FPO Manager", "role": "FPO", "language": "mr"},
    {"email": "admin@demo.com", "phone": "9000000104", "name": "Admin One", "role": "ADMIN", "language": "en"},
)
DEMO_CROPS = (("Tomato", 3000), ("Wheat", 2450), ("Onion", 2300))


def find_user(db, email: str, phone: str) -> User | None:
    return db.scalar(
        select(User).where((User.email == email) | (User.phone_hash == phone_lookup(phone)))
    )


def main() -> None:
    created_users = created_listings = created_rfqs = created_orders = 0
    with SessionLocal() as db:
        fpo = db.scalar(select(FPO).where(FPO.registration_no == "FPO-DEMO-001"))
        if fpo is None:
            fpo = FPO(name="Pune FPO", registration_no="FPO-DEMO-001", district="Pune")
            db.add(fpo)
            db.flush()

        users: dict[str, User] = {}
        for spec in DEMO_USERS:
            user = find_user(db, spec["email"], spec["phone"])
            if user is None:
                user = User(
                    phone=encrypt_field(spec["phone"]),
                    phone_hash=phone_lookup(spec["phone"]),
                    email=spec["email"],
                    name=spec["name"],
                    password_hash=hash_password("password123"),
                    role=spec["role"],
                    language=spec["language"],
                    district="Pune",
                    land_hectares=1.5 if spec["role"] == "FARMER" else None,
                    fpo_id=fpo.id if spec["role"] == "FPO" else None,
                    is_verified=True,
                )
                db.add(user)
                db.flush()
                created_users += 1
            else:
                # Repair an existing row created by a phone-only registration:
                # the UI logs in by email, so a NULL email makes the seeded
                # demo account unusable even though the seed "succeeded".
                if not user.email:
                    user.email = spec["email"]
                if not user.is_verified:
                    user.is_verified = True
                if user.role != spec["role"]:
                    user.role = spec["role"]
            users[spec["role"]] = user
        db.flush()

        farmer = users["FARMER"]
        farmer_crops = {row[0] for row in db.execute(
            select(Listing.crop).where(Listing.seller_id == farmer.id)
        )}
        for crop, price in DEMO_CROPS:
            if crop in farmer_crops:
                continue
            db.add(
                Listing(
                    seller_id=farmer.id,
                    crop=crop,
                    variety="Hybrid",
                    quantity_kg=500,
                    grade="A",
                    ask_price_qtl=price,
                    fair_price_qtl=round(price * 1.05, 2),
                    fair_reasons=[{"factor": "grade", "impact_pct": 10.0}],
                    state="Maharashtra",
                    district="Pune",
                )
            )
            created_listings += 1
        db.flush()

        buyer = users["BUYER"]
        rfq = db.scalar(
            select(RFQ).where(RFQ.buyer_id == buyer.id, RFQ.crop == "Tomato")
        )
        if rfq is None:
            rfq = RFQ(buyer_id=buyer.id, crop="Tomato", quantity_kg=200, district="Pune")
            db.add(rfq)
            db.flush()
            created_rfqs += 1

        quote = db.scalar(select(Quote).where(Quote.rfq_id == rfq.id))
        if quote is None:
            quote = Quote(rfq_id=rfq.id, seller_id=farmer.id, price_qtl=2950)
            db.add(quote)
            db.flush()

        order = db.scalar(select(Order).where(Order.quote_id == quote.id))
        if order is None:
            order = Order(
                quote_id=quote.id,
                buyer_id=buyer.id,
                seller_id=farmer.id,
                quantity_kg=200,
                price_qtl=2950,
            )
            db.add(order)
            db.flush()
            db.add(
                Payment(
                    order_id=order.id,
                    provider="MockEscrow",
                    reference=f"seed_demo_payment_{order.id}",
                    amount_inr=5900.0,
                    status="HELD",
                )
            )
            created_orders += 1

        # Quality readings back the Certificates tab. Without at least one,
        # /api/quality/scans is empty and there is no certificate to download.
        # Idempotent: one reading per existing listing.
        listing_ids = db.scalars(
            select(Listing.id).where(Listing.seller_id == farmer.id)
        ).all()
        existing_scans = set(
            db.scalars(select(QualityReading.listing_id)).all()
        )
        created_scans = 0
        for index, listing_id in enumerate(listing_ids):
            if listing_id in existing_scans:
                continue
            db.add(
                QualityReading(
                    listing_id=listing_id,
                    device_id="pi-grader-demo",
                    grade=("A+", "A", "B")[index % 3],
                    confidence=(0.96, 0.91, 0.84)[index % 3],
                    drift_pct=1.4,
                )
            )
            created_scans += 1

        if created_users or created_listings or created_rfqs or created_orders or created_scans:
            append(
                db,
                "SEED_DEMO_DATA",
                {
                    "users": created_users,
                    "listings": created_listings,
                    "rfqs": created_rfqs,
                    "orders": created_orders,
                    "quality_scans": created_scans,
                },
            )
        db.commit()

    print(
        f"Seed complete: {created_users} users, {created_listings} listings, "
        f"{created_rfqs} RFQs, {created_orders} orders, "
        f"{created_scans} quality scans created "
        "(existing rows reused). Demo login: password123."
    )


if __name__ == "__main__":
    main()
