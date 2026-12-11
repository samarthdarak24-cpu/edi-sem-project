from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..clients.ml_client import _post_file
from ..db import get_db
from ..models import QualityReading
from ..security import require
from ..services.ledger import append

router = APIRouter(prefix="/api", tags=["quality"])

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_BYTES = 5 * 1024 * 1024


@router.post("/quality/grade-image")
async def grade_image(
    file: UploadFile,
    user: dict = Depends(require("FARMER", "FPO")),
    db: Session = Depends(get_db),
):
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(400, "Only JPEG, PNG or WebP images are accepted")
    content = await file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "Image exceeds 5 MB")
    result = _post_file(
        "/quality/grade",
        filename=file.filename or "photo.jpg",
        content=content,
        content_type=file.content_type,
    )
    if result is None:
        raise HTTPException(503, "Quality model unavailable")
    reading = QualityReading(
        device_id="phone",
        grade=result["grade"],
        confidence=float(result["confidence"]),
        drift_pct=0.0,
    )
    db.add(reading)
    append(db, "QUALITY_GRADED", {"grade": result["grade"], "by": user["sub"]})
    db.commit()
    return result
