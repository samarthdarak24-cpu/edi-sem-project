import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def uid() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    phone: Mapped[str] = mapped_column(String)
    phone_hash: Mapped[str] = mapped_column(String, unique=True, index=True)
    email: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    name: Mapped[str] = mapped_column(String)
    password_hash: Mapped[str] = mapped_column(String)
    role: Mapped[str] = mapped_column(String, index=True)
    language: Mapped[str] = mapped_column(String, default="hi")
    state: Mapped[str] = mapped_column(String, default="")
    district: Mapped[str] = mapped_column(String, default="")
    gender: Mapped[str | None] = mapped_column(String, nullable=True)
    # Optional SHG / women-farmer group tag (U-11). Never required for onboarding.
    is_shg_member: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    land_hectares: Mapped[float | None] = mapped_column(Float, nullable=True)
    fpo_id: Mapped[str | None] = mapped_column(ForeignKey("fpos.id"), nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    erased_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FPO(Base):
    __tablename__ = "fpos"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String)
    registration_no: Mapped[str] = mapped_column(String, default="")
    district: Mapped[str] = mapped_column(String, default="")
    saas_plan: Mapped[str] = mapped_column(String, default="free")


class Consent(Base):
    __tablename__ = "consents"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    purpose: Mapped[str] = mapped_column(String)
    language: Mapped[str] = mapped_column(String, default="hi")
    granted: Mapped[bool] = mapped_column(Boolean, default=False)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Listing(Base):
    __tablename__ = "listings"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    seller_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    crop: Mapped[str] = mapped_column(String, index=True)
    variety: Mapped[str] = mapped_column(String, default="")
    quantity_kg: Mapped[float] = mapped_column(Float)
    grade: Mapped[str] = mapped_column(String, default="B")
    ask_price_qtl: Mapped[float] = mapped_column(Float)
    fair_price_qtl: Mapped[float | None] = mapped_column(Float, nullable=True)
    fair_reasons: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    state: Mapped[str] = mapped_column(String, default="")
    district: Mapped[str] = mapped_column(String, default="", index=True)
    status: Mapped[str] = mapped_column(String, default="ACTIVE")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RFQ(Base):
    __tablename__ = "rfqs"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    buyer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    crop: Mapped[str] = mapped_column(String)
    quantity_kg: Mapped[float] = mapped_column(Float)
    district: Mapped[str] = mapped_column(String, default="")
    status: Mapped[str] = mapped_column(String, default="OPEN")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Quote(Base):
    __tablename__ = "quotes"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    rfq_id: Mapped[str] = mapped_column(ForeignKey("rfqs.id"), index=True)
    seller_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    price_qtl: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String, default="PENDING")


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    listing_id: Mapped[str | None] = mapped_column(ForeignKey("listings.id"), nullable=True)
    quote_id: Mapped[str | None] = mapped_column(ForeignKey("quotes.id"), nullable=True)
    buyer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    seller_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    quantity_kg: Mapped[float] = mapped_column(Float)
    price_qtl: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String, default="CREATED", index=True)
    fraud_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    fee_inr: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    provider: Mapped[str] = mapped_column(String, default="MockEscrow")
    reference: Mapped[str] = mapped_column(String)
    amount_inr: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String, default="HELD")


class LedgerEntry(Base):
    __tablename__ = "ledger_entries"
    seq: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_type: Mapped[str] = mapped_column(String, index=True)
    payload: Mapped[dict] = mapped_column(JSON)
    prev_hash: Mapped[str] = mapped_column(String)
    hash: Mapped[str] = mapped_column(String, unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class MandiPrice(Base):
    __tablename__ = "mandi_prices"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    date: Mapped[str] = mapped_column(String, index=True)
    state: Mapped[str] = mapped_column(String, index=True)
    district: Mapped[str] = mapped_column(String, index=True)
    market: Mapped[str] = mapped_column(String, index=True)
    commodity: Mapped[str] = mapped_column(String, index=True)
    variety: Mapped[str] = mapped_column(String, default="")
    min_price: Mapped[float] = mapped_column(Float, default=0)
    max_price: Mapped[float] = mapped_column(Float, default=0)
    modal_price: Mapped[float] = mapped_column(Float, default=0)
    arrivals_qtl: Mapped[float] = mapped_column(Float, default=0)


class MSPRate(Base):
    __tablename__ = "msp_rates"
    crop: Mapped[str] = mapped_column(String, primary_key=True)
    year: Mapped[str] = mapped_column(String, primary_key=True)
    msp_qtl: Mapped[float] = mapped_column(Float)


class WeatherDaily(Base):
    __tablename__ = "weather_daily"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    district: Mapped[str] = mapped_column(String, index=True)
    date: Mapped[str] = mapped_column(String, index=True)
    rainfall_mm: Mapped[float] = mapped_column(Float, default=0)
    temp_mean_c: Mapped[float] = mapped_column(Float, default=0)


class Grievance(Base):
    __tablename__ = "grievances"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    raised_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String, default="OPEN")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class QualityReading(Base):
    __tablename__ = "quality_readings"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    listing_id: Mapped[str | None] = mapped_column(ForeignKey("listings.id"), nullable=True)
    device_id: Mapped[str] = mapped_column(String, default="manual")
    grade: Mapped[str] = mapped_column(String)
    confidence: Mapped[float] = mapped_column(Float, default=0)
    drift_pct: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String)
    title: Mapped[str] = mapped_column(String, default="")
    body: Mapped[str] = mapped_column(Text)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ColdChainReading(Base):
    __tablename__ = "cold_chain_readings"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    temp_c: Mapped[float] = mapped_column(Float)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AIDecision(Base):
    __tablename__ = "ai_decisions"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    kind: Mapped[str] = mapped_column(String, index=True)
    input: Mapped[dict] = mapped_column(JSON)
    output: Mapped[dict] = mapped_column(JSON)
    model_version: Mapped[str] = mapped_column(String, default="rule-v1")
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class IdempotencyKey(Base):
    __tablename__ = "idempotency_keys"
    key: Mapped[str] = mapped_column(String, primary_key=True)
    scope: Mapped[str] = mapped_column(String, primary_key=True)
    response: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AggregationBatch(Base):
    """FPO-pooled produce batch. Persisted in PostgreSQL (session-only before this)."""
    __tablename__ = "aggregation_batches"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    fpo_id: Mapped[str] = mapped_column(String, index=True)
    batch_code: Mapped[str] = mapped_column(String, default="")
    crop: Mapped[str] = mapped_column(String, default="Produce")
    crop_id: Mapped[str] = mapped_column(String, default="")
    quantity_kg: Mapped[float] = mapped_column(Float, default=0)
    value_inr: Mapped[float] = mapped_column(Float, default=0)
    grade: Mapped[str] = mapped_column(String, default="A")
    status: Mapped[str] = mapped_column(String, default="READY")
    items: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
