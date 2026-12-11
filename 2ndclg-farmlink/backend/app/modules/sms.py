"""I-03: SMS fallback in explicit TEST mode.

No SMS gateway, credentials or API keys are configured in this repository.
Every "send" is appended to a local log file and is NEVER delivered to a real
handset. Phone numbers are masked in the log (last 4 digits only) to avoid
creating a second copy of personal data.

The main agent must register this router in ``backend/app/main.py``::

    from .modules import sms  # add to the import tuple
    app.include_router(sms.router)  # add to the router loop
"""
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..security import require

router = APIRouter(prefix="/api", tags=["notifications"])

# Project root is parents[3]: modules -> app -> backend -> repo root.
DEFAULT_LOG_PATH = Path(__file__).resolve().parents[3] / "reports" / "sms-test.log"
LOG_PATH = Path(os.getenv("SMS_TEST_LOG_PATH", str(DEFAULT_LOG_PATH)))
MAX_LOG_LINES = 500


class SmsTestIn(BaseModel):
    phone: str = Field(min_length=6, max_length=20)
    message: str = Field(min_length=1, max_length=480)


def mask_phone(phone: str) -> str:
    """Keep only the last 4 digits; never persist the full number."""
    digits = "".join(ch for ch in phone if ch.isdigit())
    return f"****{digits[-4:]}" if digits else "****"


def send_test_sms(phone: str, message: str) -> dict:
    """Append a simulated send to the local log. No gateway call is made."""
    record = {
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "mode": "TEST_NO_GATEWAY",
        "phone_masked": mask_phone(phone),
        "message": message,
        "delivered": False,
        "note": "Simulated SMS fallback. No real gateway configured; nothing was sent.",
    }
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LOG_PATH.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(record, ensure_ascii=False) + "\n")
    return {
        "mode": record["mode"],
        "phone_masked": record["phone_masked"],
        "logged": True,
        "delivered": False,
        "log_path": str(LOG_PATH),
        "note": record["note"],
    }


@router.post("/notifications/sms/test")
def sms_test(
    payload: SmsTestIn,
    user: dict = Depends(require("ADMIN", "FPO")),
):
    """Log a test SMS instead of sending it through any gateway."""
    return send_test_sms(payload.phone, payload.message)


@router.get("/notifications/sms/test/log")
def sms_test_log(
    user: dict = Depends(require("ADMIN")),
):
    """Read back the last simulated sends (admin only)."""
    if not LOG_PATH.exists():
        return {"entries": [], "log_path": str(LOG_PATH)}
    lines = LOG_PATH.read_text(encoding="utf-8").splitlines()[-MAX_LOG_LINES:]
    entries = []
    for line in lines:
        try:
            entries.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    if not entries:
        raise HTTPException(500, "SMS test log is not valid JSONL")
    return {"entries": entries, "log_path": str(LOG_PATH), "mode": "TEST_NO_GATEWAY"}
