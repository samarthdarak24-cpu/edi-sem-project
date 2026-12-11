"""Fair-price rule with a bounded GBR correction and local SHAP explanations.

Factor names are translated for hi/mr/kn/te/ta/pa/en. Grade premiums and the
MSP floor are preserved and the floor is re-applied after the model correction.
"""
import datetime
import hashlib
from pathlib import Path

import joblib
import numpy as np
from fastapi import APIRouter
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "models"
MSP_CSV = ROOT / "data" / "msp_rates.csv"
PREMIUM = {"C": -0.15, "B": 0.0, "A": 0.10, "A+": 0.25}
COLS = ["mandi", "forecast_ratio", "grade_num", "month", "arrivals_ratio", "district_code"]


def _load_msp_table() -> dict[str, float]:
    """Crop -> MSP (Rs/quintal) from the verified CSV; MSP-less crops omitted.

    The CSV is the same file `backend/app/jobs/load_msp.py` seeds into
    `msp_rates`, so the API and the DB agree. Crops without a statutory MSP
    (tomato, onion, potato) carry an empty `msp_qtl` and are deliberately left
    out of the table, so no floor can ever be applied to them.
    """
    table: dict[str, float] = {}
    if not MSP_CSV.exists():
        return table
    import csv

    with MSP_CSV.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle):
            crop = (row.get("crop") or "").strip().lower()
            raw = (row.get("msp_qtl") or "").strip()
            if crop and raw:
                try:
                    table[crop] = float(raw)
                except ValueError:
                    continue
    return table


MSP_TABLE = _load_msp_table()

# Human-readable, translated factor labels. These are UI labels only; the
# underlying SHAP values are computed on the exact training columns.
FACTOR_LABELS = {
    "en": {"mandi": "Mandi price", "forecast_ratio": "Forecast ratio", "grade_num": "Grade",
           "month": "Month", "arrivals_ratio": "Arrivals ratio", "district_code": "District code",
           "grade": "Grade", "msp": "MSP", "quality_premium": "Quality premium"},
    "hi": {"mandi": "मंडी भाव", "forecast_ratio": "पूर्वानुमान अनुपात", "grade_num": "ग्रेड",
           "month": "महीना", "arrivals_ratio": "आवक अनुपात", "district_code": "जिला कोड",
           "grade": "ग्रेड", "msp": "एमएसपी", "quality_premium": "गुणवत्ता प्रीमियम"},
    "mr": {"mandi": "मंडी भाव", "forecast_ratio": "पूर्वानुमान गुणोत्तर", "grade_num": "ग्रेड",
           "month": "महिना", "arrivals_ratio": "आवक गुणोत्तर", "district_code": "जिल्हा कोड",
           "grade": "ग्रेड", "msp": "एमएसपी", "quality_premium": "गुणवत्ता प्रीमियम"},
    "kn": {"mandi": "ಮಂಡಿ ಬೆಲೆ", "forecast_ratio": "ಮುನ್ಸೂಚನೆ ಅನುಪಾತ", "grade_num": "ದರ್ಜೆ",
           "month": "ತಿಂಗಳು", "arrivals_ratio": "ಆಗಮನ ಅನುಪಾತ", "district_code": "ಜಿಲ್ಲೆ ಕೋಡ್",
           "grade": "ದರ್ಜೆ", "msp": "ಎಂಎಸ್\u200cಪಿ", "quality_premium": "ಗುಣಮಟ್ಟ ಪ್ರೀಮಿಯಂ"},
    "te": {"mandi": "మండి ధర", "forecast_ratio": "సూచన నిష్పత్తి", "grade_num": "గ్రేడ్",
           "month": "నెల", "arrivals_ratio": "రాక నిష్పత్తి", "district_code": "జిల్లా కోడ్",
           "grade": "గ్రేడ్", "msp": "ఎంఎస్\u200cపి", "quality_premium": "నాణ్యత ప్రీమియం"},
    "ta": {"mandi": "மண்டி விலை", "forecast_ratio": "முன்னறிவிப்பு விகிதம்", "grade_num": "தரம்",
           "month": "மாதம்", "arrivals_ratio": "வருகை விகிதம்", "district_code": "மாவட்டக் குறியீடு",
           "grade": "தரம்", "msp": "எம்எஸ்பி", "quality_premium": "தரப் பிரீமியம்"},
    "pa": {"mandi": "ਮੰਡੀ ਭਾਅ", "forecast_ratio": "ਪੂਰਵ-ਅਨੁਮਾਨ ਅਨੁਪਾਤ", "grade_num": "ਗ੍ਰੇਡ",
           "month": "ਮਹੀਨਾ", "arrivals_ratio": "ਆਮਦ ਅਨੁਪਾਤ", "district_code": "ਜ਼ਿਲ੍ਹਾ ਕੋਡ",
           "grade": "ਗ੍ਰੇਡ", "msp": "ਐਮਐਸਪੀ", "quality_premium": "ਗੁਣਵੱਤਾ ਪ੍ਰੀਮੀਅਮ"},
}

router = APIRouter(prefix="/price", tags=["pricing"])


class FairIn(BaseModel):
    crop: str
    grade: str = "B"
    mandi: float
    msp: float | None = None
    district: str = ""
    lang: str = "hi"


def translate_factor(factor: str, lang: str) -> str:
    labels = FACTOR_LABELS.get(lang, FACTOR_LABELS["hi"])
    return labels.get(factor, labels.get("grade", factor))


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def rule_price(mandi: float, grade: str, forecast_ratio: float = 1.0, msp: float | None = None) -> tuple[float, dict]:
    a, b = (0.25, 0.75) if msp else (0.0, 1.0)
    base = a * (msp or 0) + b * mandi
    adj = base * clamp(forecast_ratio - 1.0, -0.15, 0.15) * 0.5
    prem = mandi * PREMIUM.get(grade.upper(), 0.0)
    price = base + adj + prem
    if msp is not None:
        price = max(price, msp)
    return round(price, 2), {"msp": msp, "mandi": mandi, "forecast_adjustment": round(adj, 2), "quality_premium": round(prem, 2)}


def _model_row(payload: FairIn) -> np.ndarray:
    district_code = int.from_bytes(hashlib.md5(payload.district.encode("utf-8")).digest()[:2], "big") % 10
    return np.array([[
        payload.mandi, 1.0, {"C": 0, "B": 1, "A": 2, "A+": 3}.get(payload.grade.upper(), 1),
        datetime.date.today().month, 1.0, district_code,
    ]], dtype=float)


def _local_reasons(model, row: np.ndarray, lang: str) -> tuple[list, str]:
    """Top-3 local SHAP reasons; deterministic fallback when SHAP unavailable."""
    try:
        import shap

        explainer = shap.TreeExplainer(model)
        values = np.asarray(explainer.shap_values(row)).reshape(-1)
        if values.shape[0] != len(COLS):
            raise ValueError("unexpected SHAP shape")
        order = np.argsort(-np.abs(values))[:3]
        reasons = [
            {"factor": translate_factor(COLS[int(i)], lang), "impact_pct": round(float(values[i]) * 100, 2)}
            for i in order
        ]
        return reasons, "shap-tree-explainer-v1"
    except Exception:
        importances = getattr(model, "feature_importances_", np.zeros(len(COLS)))
        order = np.argsort(-np.abs(importances))[:3]
        return [
            {"factor": translate_factor(COLS[int(i)], lang), "impact_pct": round(float(importances[i]) * 100, 2)}
            for i in order
        ], "feature-importance-fallback-v1"


def _rule_reasons(parts: dict, payload: FairIn, price: float) -> list:
    """Rule contributions used when no trained model exists.

    These are NOT SHAP values: they are the exact rupee contributions the rule
    engine applied, expressed as a percentage of the final price. The response
    keeps `model_version` as `rule-v1` so a caller can never mistake them for
    model explanations.
    """
    msp_effect = 0.25 * (payload.msp - payload.mandi) if payload.msp else 0.0
    contributions = {
        "quality_premium": parts.get("quality_premium", 0.0),
        "forecast_ratio": parts.get("forecast_adjustment", 0.0),
        "msp": msp_effect,
    }
    ordered = sorted(contributions.items(), key=lambda kv: -abs(kv[1]))
    reasons = [
        {"factor": translate_factor(name, payload.lang), "impact_pct": round(value / price * 100, 2)}
        for name, value in ordered
        if abs(value) > 0
    ]
    if not reasons:  # every contribution is zero (e.g. grade B, no MSP, flat forecast)
        reasons = [{"factor": translate_factor("grade", payload.lang), "impact_pct": 0.0}]
    return reasons[:3]


@router.post("/fair")
def fair_price(payload: FairIn):
    # An explicit msp from the caller wins; otherwise look the crop up in the
    # verified table. MSP-less crops are absent from MSP_TABLE, so they get no
    # floor at all (F-09: floor applies only to MSP crops).
    msp = payload.msp
    from_request = msp is not None
    if msp is None:
        msp = MSP_TABLE.get(payload.crop.strip().lower())
    # Downstream helpers (including _model_row's msp_effect feature) read
    # payload.msp, so the resolved value is written back once here.
    payload.msp = msp
    price, parts = rule_price(payload.mandi, payload.grade, msp=msp)
    model_path = MODELS / "pricing_gbr.joblib"
    model_version = "rule-v1"
    if model_path.exists():
        model = joblib.load(model_path)
        residual = float(model.predict(_model_row(payload))[0])
        price = round(price * (1 + clamp(residual, -0.10, 0.10)), 2)
        if msp is not None:
            price = max(price, msp)  # keep the MSP floor after correction
        model_version = "gbr-shap-v1"
        reasons, explainer_version = _local_reasons(model, _model_row(payload), payload.lang)
        model_version = f"{model_version}+{explainer_version}"
    else:
        reasons = _rule_reasons(parts, payload, price)
    return {
        "fair_price_qtl": price,
        "band_low": round(price * 0.95, 2),
        "band_high": round(price * 1.05, 2),
        "parts": parts,
        "reasons": reasons,
        "model_version": model_version,
        "lang": payload.lang,
        "msp_source": "request" if from_request else ("msp_rates.csv" if msp is not None else "NO_MSP"),
        "data_source": "SIMULATED" if model_path.exists() else "RULE",
    }
