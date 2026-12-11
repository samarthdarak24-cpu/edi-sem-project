from pathlib import Path

import joblib
import numpy as np
from fastapi import APIRouter

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "models" / "fraud.joblib"
FEATURES = ["price_dev_vs_fair", "qty_zscore_for_crop", "buyer_orders_24h", "account_age_days", "hour_of_day", "repeat_pair_ratio"]

router = APIRouter(prefix="/fraud", tags=["fraud"])


@router.post("/score")
def score(payload: dict):
    if not MODEL.exists():
        return {"score": 0.0, "model_version": "none", "data_source": "RULE"}
    model = joblib.load(MODEL)
    x = np.array([[float(payload.get(key, 0)) for key in FEATURES]], dtype=float)
    raw = -float(model.score_samples(x)[0])
    value = float(np.clip((raw - 0.4) / 0.3, 0, 1))
    return {"score": round(value, 3), "model_version": "isolation-forest-v1", "data_source": "SYNTHETIC"}
