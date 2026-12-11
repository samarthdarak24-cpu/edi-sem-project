"""Produce photo and document uploads backed by MinIO/S3 (D-04)."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel

from ..clients.storage import presigned_url, put_object
from ..security import require

router = APIRouter(prefix="/api", tags=["uploads"])

MAX_BYTES = 5 * 1024 * 1024
ALLOWED = {
    "image/jpeg": (".jpg", (b"\xff\xd8\xff",)),
    "image/png": (".png", (b"\x89PNG\r\n\x1a\n",)),
    "image/webp": (".webp", (b"RIFF",)),
    "application/pdf": (".pdf", (b"%PDF",)),
}
PURPOSES = {"produce", "document"}


class UploadOut(BaseModel):
    object_key: str
    url: str
    expires_in: int
    content_type: str
    size: int


@router.post("/uploads", response_model=UploadOut, status_code=201)
async def upload(
    file: UploadFile = File(...),
    purpose: str = "produce",
    user: dict = Depends(require("FARMER", "FPO", "BUYER", "ADMIN")),
):
    if purpose not in PURPOSES:
        raise HTTPException(status_code=422, detail=f"purpose must be one of {sorted(PURPOSES)}")
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED:
        raise HTTPException(status_code=415, detail=f"unsupported content type: {content_type or 'unknown'}")
    suffix, magic = ALLOWED[content_type]
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail=f"file exceeds {MAX_BYTES} bytes")
    if not data:
        raise HTTPException(status_code=422, detail="empty file")
    if not any(data.startswith(prefix) for prefix in magic):
        # Do not trust the client-supplied content type alone.
        raise HTTPException(status_code=415, detail="file signature does not match content type")

    key = f"{purpose}/{user['sub']}/{uuid.uuid4().hex}{suffix}"
    try:
        put_object(key, data, content_type)
        url = presigned_url(key)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return UploadOut(
        object_key=key,
        url=url,
        expires_in=3600,
        content_type=content_type,
        size=len(data),
    )
