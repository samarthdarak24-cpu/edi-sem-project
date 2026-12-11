"""Produce quality grading from a phone photo.

Model: ResNet-50 fine-tuned on the SYNTHETIC dataset in `data/quality`
(see `training/train_quality.py`). The response is always tagged
`"data_source": "SYNTHETIC"` because the model has never seen a real
photograph — its accuracy figure describes generated images only.

If the artifact is missing the endpoint returns 503 rather than inventing a
grade, so a caller can never mistake a fallback for a prediction.
"""
import io
from pathlib import Path

import torch
import torch.nn as nn
from fastapi import APIRouter, File, HTTPException, UploadFile
from PIL import Image
from torchvision import transforms
from torchvision.models import resnet50

ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT / "models" / "quality_resnet50.pt"

router = APIRouter(prefix="/quality", tags=["quality"])

_state: dict = {"model": None, "classes": None, "size": 160}


def _load():
    if _state["model"] is not None:
        return _state["model"], _state["classes"], _state["size"]
    if not MODEL_PATH.exists():
        return None
    ckpt = torch.load(MODEL_PATH, map_location="cpu", weights_only=False)
    classes = ckpt["classes"]
    size = int(ckpt.get("size", 160))
    model = resnet50(weights=None)
    model.fc = nn.Linear(model.fc.in_features, len(classes))
    model.load_state_dict(ckpt["state_dict"])
    model.eval()
    _state.update({"model": model, "classes": classes, "size": size})
    return model, classes, size


@router.post("/grade")
async def grade(file: UploadFile = File(...)):
    loaded = _load()
    if loaded is None:
        raise HTTPException(503, "Quality model not trained; run training/train_quality.py")
    model, classes, size = loaded

    raw = await file.read()
    if not raw:
        raise HTTPException(400, "Empty upload")
    try:
        image = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception:
        raise HTTPException(400, "Upload is not a decodable image")

    tensor = transforms.Compose(
        [
            transforms.Resize((size, size)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ]
    )(image).unsqueeze(0)

    with torch.no_grad():
        probs = torch.softmax(model(tensor), dim=1)[0]
    index = int(probs.argmax())
    return {
        "grade": classes[index],
        "confidence": round(float(probs[index]), 3),
        "probabilities": {grade: round(float(p), 4) for grade, p in zip(classes, probs)},
        "model_version": "quality-resnet50-v1",
        "data_source": "SYNTHETIC",
        "note": "Model trained on procedurally generated images; not validated on real photographs.",
    }
