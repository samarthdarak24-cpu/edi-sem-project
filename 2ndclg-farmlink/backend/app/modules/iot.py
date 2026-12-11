"""IoT ingestion: HTTP endpoints and the MQTT grade listener share this logic.

The MQTT listener subscribes to ``kisannexus/+/+/grade``, validates each JSON
payload, stores a ``QualityReading``, publishes the event to Redis for the FPO
dashboard, and creates a notification when ``abs(drift_pct) > 5`` or when a
cold-chain temperature is outside 2-8 C.
"""
from __future__ import annotations

import hmac
import json
import logging
import os
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import SessionLocal, get_db
from ..models import ColdChainReading, Order, QualityReading, User
from ..modules.notifications import notify
from ..services.ledger import append

logger = logging.getLogger("kisannexus.iot")

router = APIRouter(prefix="/api", tags=["iot"])

ALERT_LOW_C = 2.0
ALERT_HIGH_C = 8.0
DRIFT_LIMIT_PCT = 5.0
GRADE_TOPIC = "kisannexus/{fpo}/{device}/grade"
GRADE_TOPIC_FILTER = "kisannexus/+/+/grade"
REDIS_GRADE_CHANNEL = "kisannexus/grades"


class ReadingIn(BaseModel):
    order_id: str
    temp_c: float = Field(ge=-50, le=100)


class GradeReadingIn(BaseModel):
    """Payload published by iot/pi_grader.py (and accepted over HTTP for tests)."""

    model_config = ConfigDict(allow_inf_nan=False)

    grade: Literal["A+", "A", "B", "C"]
    confidence: float = Field(ge=0, le=1)
    drift_pct: float = Field(ge=-100, le=100)
    ts: float | None = Field(default=None, ge=0)
    device_id: str = Field(min_length=1, max_length=128)
    fpo_id: str | None = Field(default=None, max_length=128)
    temp_c: float | None = Field(default=None, ge=-50, le=100)


def _authorize(token: str | None) -> None:
    if token is None or not hmac.compare_digest(token, settings.iot_ingest_token):
        raise HTTPException(401, "Invalid IoT ingest token")


def _publish_grade_event(event: dict) -> None:
    """Best-effort Redis pub/sub; a missing Redis must not drop the DB row."""
    try:
        import redis

        client = redis.from_url(settings.redis_url, socket_timeout=0.5, socket_connect_timeout=0.5)
        client.publish(REDIS_GRADE_CHANNEL, json.dumps(event))
    except Exception as exc:
        logger.warning("redis publish failed: %s", exc)


def store_reading(db: Session, order_id: str, temp_c: float) -> dict:
    """Persist one reading and alert both parties when the cold chain breaks."""
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    reading = ColdChainReading(
        order_id=order_id,
        temp_c=temp_c,
        at=datetime.now(timezone.utc),
    )
    db.add(reading)
    alert = temp_c < ALERT_LOW_C or temp_c > ALERT_HIGH_C
    if alert:
        body = f"Cold-chain reading {temp_c} C for order {order_id} is outside {ALERT_LOW_C}-{ALERT_HIGH_C} C"
        for recipient in {order.buyer_id, order.seller_id}:
            notify(db, recipient, "COLD_CHAIN_ALERT", "Cold-chain alert", body)
    append(
        db,
        "COLD_CHAIN_READING",
        {"order_id": order_id, "temp_c": temp_c, "alert": alert},
    )
    db.commit()
    return {"id": reading.id, "order_id": order_id, "temp_c": temp_c, "alert": alert}


def store_grade_reading(db: Session, payload: GradeReadingIn, fpo_id: str | None = None) -> dict:
    """Store one MQTT/HTTP grade reading and raise alerts when thresholds break."""
    resolved_fpo = fpo_id or payload.fpo_id or ""
    created_at = (
        datetime.fromtimestamp(payload.ts, timezone.utc)
        if payload.ts is not None
        else datetime.now(timezone.utc)
    )
    reading = QualityReading(
        device_id=payload.device_id,
        grade=payload.grade,
        confidence=payload.confidence,
        drift_pct=payload.drift_pct,
        created_at=created_at,
    )
    db.add(reading)

    reasons: list[str] = []
    if abs(payload.drift_pct) > DRIFT_LIMIT_PCT:
        reasons.append(
            f"Grade drift {payload.drift_pct:+.1f}% exceeds +/-{DRIFT_LIMIT_PCT:.0f}% "
            f"on device {payload.device_id} (grade {payload.grade})"
        )
    if payload.temp_c is not None and (payload.temp_c < ALERT_LOW_C or payload.temp_c > ALERT_HIGH_C):
        reasons.append(
            f"Cold-chain temperature {payload.temp_c} C is outside {ALERT_LOW_C}-{ALERT_HIGH_C} C "
            f"on device {payload.device_id}"
        )

    # Notify FPO staff for this FPO plus platform admins. Notify() only stages
    # rows; the single commit below covers reading + notifications.
    if reasons:
        fpo_filter = User.role == "FPO"
        if resolved_fpo:
            fpo_filter = fpo_filter & (User.fpo_id == resolved_fpo)
        recipients = set(db.scalars(select(User.id).where(fpo_filter)).all())
        recipients.update(db.scalars(select(User.id).where(User.role == "ADMIN")).all())
        kind = "QUALITY_DRIFT_ALERT" if any("drift" in r.lower() for r in reasons) else "COLD_CHAIN_ALERT"
        for user_id in recipients:
            notify(db, user_id, kind, "IoT grade alert", " ".join(reasons))
    db.commit()

    event = {
        "id": reading.id,
        "fpo_id": resolved_fpo,
        "device_id": payload.device_id,
        "grade": payload.grade,
        "confidence": payload.confidence,
        "drift_pct": payload.drift_pct,
        "temp_c": payload.temp_c,
        "ts": created_at.timestamp(),
        "alert": bool(reasons),
        "reasons": reasons,
    }
    _publish_grade_event(event)
    return event


def parse_grade_topic(topic: str) -> tuple[str, str]:
    parts = topic.split("/")
    if len(parts) != 4 or parts[0] != "kisannexus" or parts[3] != "grade" or not parts[1] or not parts[2]:
        raise ValueError(f"Unexpected grade topic: {topic}")
    return parts[1], parts[2]  # fpo_id, device_id


@router.post("/iot/readings", status_code=201)
def post_reading(
    payload: ReadingIn,
    db: Session = Depends(get_db),
    x_iot_token: str | None = Header(default=None, alias="X-IOT-Token"),
):
    _authorize(x_iot_token)
    return store_reading(db, payload.order_id, payload.temp_c)


@router.post("/iot/grade-readings", status_code=201)
def post_grade_reading(
    payload: GradeReadingIn,
    db: Session = Depends(get_db),
    x_iot_token: str | None = Header(default=None, alias="X-IOT-Token"),
):
    """HTTP mirror of the MQTT path (also used by the offline tests)."""
    _authorize(x_iot_token)
    return store_grade_reading(db, payload)


def on_grade_message(client, userdata, message) -> None:
    """paho callback: parse topic, validate JSON, persist, alert."""
    try:
        fpo_id, device_id = parse_grade_topic(message.topic)
        payload = GradeReadingIn.model_validate_json(message.payload)
        if payload.device_id != device_id:
            raise ValueError(f"device_id {payload.device_id} does not match topic {device_id}")
        with SessionLocal() as db:
            result = store_grade_reading(db, payload, fpo_id=fpo_id)
        logger.info("stored MQTT grade reading %s", result["id"])
    except (ValidationError, ValueError, UnicodeDecodeError) as exc:
        logger.warning("dropped invalid MQTT grade message on %s: %s", message.topic, exc)


def run_mqtt_listener() -> None:
    """Run the backend subscriber. TLS client certs are used when configured."""
    import paho.mqtt.client as mqtt

    if not settings.mqtt_host:
        raise SystemExit("MQTT_HOST is not configured; refusing to start the listener")
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="kisannexus-backend-listener")
    if settings.mqtt_tls_ca:
        cert = os.getenv("MQTT_CLIENT_CERT", "")
        key = os.getenv("MQTT_CLIENT_KEY", "")
        client.tls_set(
            ca_certs=settings.mqtt_tls_ca,
            certfile=cert or None,
            keyfile=key or None,
        )
    if settings.mqtt_user:
        client.username_pw_set(settings.mqtt_user, settings.mqtt_password)
    client.on_message = on_grade_message
    client.connect(settings.mqtt_host, settings.mqtt_port, keepalive=60)
    client.subscribe(GRADE_TOPIC_FILTER, qos=1)
    logger.info("subscribed to %s on %s:%s", GRADE_TOPIC_FILTER, settings.mqtt_host, settings.mqtt_port)
    client.loop_forever()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run_mqtt_listener()
