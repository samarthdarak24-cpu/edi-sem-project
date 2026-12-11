from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..clients.ml_client import _post
from ..clients.mongo_client import delete_chat_logs, insert_chat_log
from ..db import get_db
from ..models import AIDecision, Consent
from ..security import current_user

router = APIRouter(prefix="/api", tags=["assistant"])

CHAT_LOG_PURPOSE = "chat_logs"


def has_consent(db: Session, user_id: str, purpose: str) -> bool:
    """True only when the most recent Consent row for this purpose is granted."""
    granted = db.scalar(
        select(Consent.granted)
        .where(Consent.user_id == user_id, Consent.purpose == purpose)
        .order_by(Consent.at.desc())
        .limit(1)
    )
    return granted is True


class MessageIn(BaseModel):
    text: str
    lang: str = "hi"


class ChatLogIn(BaseModel):
    text: str
    intent: str
    reply: str


@router.post("/assistant/message")
def assistant_message(
    payload: MessageIn,
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    result = _post("/chat", {"text": payload.text, "lang": payload.lang, "user_id": user["sub"]})
    if result is None:
        result = {
            "intent": "unknown",
            "confidence": 0.0,
            "entities": {},
            "reply": "The AI assistant is offline. Please try again shortly.",
            "actions": [],
            "model_version": "offline-fallback-v1",
        }
    db.add(
        AIDecision(
            kind="ASSISTANT_REPLY",
            input={"text": payload.text, "lang": payload.lang},
            output=result,
            model_version=result.get("model_version", "rule-v1"),
            user_id=user["sub"],
        )
    )
    db.commit()
    return result


@router.post("/assistant/log")
def log_chat(
    payload: ChatLogIn,
    user: dict = Depends(current_user),
    db: Session = Depends(get_db),
):
    if not has_consent(db, user["sub"], CHAT_LOG_PURPOSE):
        raise HTTPException(403, "Consent for chat_logs is required")
    persisted = insert_chat_log(
        {
            "user_id": user["sub"],
            "text": payload.text,
            "intent": payload.intent,
            "reply": payload.reply,
            "at": datetime.now(timezone.utc).isoformat(),
        }
    )
    return {"status": "logged", "persisted": persisted}


@router.delete("/assistant/log")
def erase_chat_logs(user: dict = Depends(current_user)):
    deleted = delete_chat_logs(user["sub"])
    return {"status": "erased", "deleted": deleted}
