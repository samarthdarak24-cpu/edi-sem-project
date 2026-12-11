from __future__ import annotations

import hashlib
import json

import httpx

from ..config import settings

CACHE_TTL_SECONDS = 300


def _cache_key(path: str, payload: dict) -> str:
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()[:24]
    return f"kisannexus:ml:{path}:{digest}"


def _cache_get(path: str, payload: dict) -> dict | None:
    try:
        import redis

        client = redis.from_url(settings.redis_url, socket_timeout=0.5, socket_connect_timeout=0.5)
        raw = client.get(_cache_key(path, payload))
        return json.loads(raw) if raw else None
    except Exception:
        return None


def _cache_set(path: str, payload: dict, result: dict) -> None:
    try:
        import redis

        client = redis.from_url(settings.redis_url, socket_timeout=0.5, socket_connect_timeout=0.5)
        client.setex(_cache_key(path, payload), CACHE_TTL_SECONDS, json.dumps(result))
    except Exception:
        pass

PREMIUM = {"C": -0.15, "B": 0.0, "A": 0.10, "A+": 0.25}
GRADE_NUM = {"C": 0, "B": 1, "A": 2, "A+": 3}


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def rule_fair_price(mandi: float, grade: str, forecast_ratio: float = 1.0, msp: float | None = None) -> dict:
    """Deterministic fallback used when the ML service is unavailable."""
    base = mandi
    adjustment = base * clamp(forecast_ratio - 1.0, -0.15, 0.15) * 0.5
    premium = base * PREMIUM.get(grade.upper(), 0.0)
    price = base + adjustment + premium
    if msp is not None:
        price = max(price, msp)
    return {
        "fair_price_qtl": round(price, 2),
        "band_low": round(price * 0.95, 2),
        "band_high": round(price * 1.05, 2),
        "parts": {
            "mandi": mandi,
            "msp": msp,
            "forecast_adjustment": round(adjustment, 2),
            "quality_premium": round(premium, 2),
        },
        "reasons": [
            {"factor": "grade", "impact_pct": round(PREMIUM.get(grade.upper(), 0.0) * 100, 2)},
            {"factor": "forecast_adjustment", "impact_pct": round((adjustment / base) * 100, 2)},
        ],
        "model_version": "rule-fallback-v1",
        "source": "rule_fallback",
    }


def _post(path: str, payload: dict, timeout: float = 6.0) -> dict | None:
    # D-03: identical ML requests are cached for CACHE_TTL_SECONDS in Redis.
    # A cache miss (or a Redis outage) falls through to the real service.
    hit = _cache_get(path, payload)
    if hit is not None:
        return hit
    url = f"{settings.ml_service_url}{path}"
    for attempt in range(2):
        try:
            with httpx.Client(timeout=timeout) as client:
                response = client.post(url, json=payload, headers={"X-Internal-Token": settings.ml_internal_token})
                response.raise_for_status()
                result = response.json()
                _cache_set(path, payload, result)
                return result
        except Exception:
            if attempt == 1:
                return None
    return None


def _post_file(path: str, filename: str, content: bytes, content_type: str, timeout: float = 20.0) -> dict | None:
    """Multipart POST for endpoints that need the pixels, not just metadata.

    The quality model predicts from the image itself, so forwarding only
    filename/size would make the grade independent of the photo.
    """
    url = f"{settings.ml_service_url}{path}"
    for attempt in range(2):
        try:
            with httpx.Client(timeout=timeout) as client:
                response = client.post(
                    url,
                    files={"file": (filename or "photo.jpg", content, content_type)},
                    headers={"X-Internal-Token": settings.ml_internal_token},
                )
                response.raise_for_status()
                return response.json()
        except Exception:
            if attempt == 1:
                return None
    return None


def fair_price(crop: str, grade: str, mandi: float, msp: float | None = None, district: str = "") -> dict:
    result = _post(
        "/price/fair",
        {"crop": crop, "grade": grade, "mandi": mandi, "msp": msp, "district": district},
    )
    if result is not None:
        result.setdefault("source", "ml-service")
        return result
    return rule_fair_price(mandi, grade, msp=msp)


def forecast(crop: str, market: str = "", weeks: int = 4) -> dict | None:
    return _post("/ml/forecast", {"crop": crop, "market": market, "weeks": weeks})


def fraud_evaluate(features: dict) -> dict:
    """Return a fraud score plus provenance; never fails the caller."""
    result = _post("/fraud/score", features, timeout=3.0)
    if result is None:
        return {"score": 0.0, "model_version": "rule-fallback-v1", "source": "rule_fallback"}
    return {
        "score": float(result.get("score", 0.0)),
        "model_version": result.get("model_version", "ml-service"),
        "source": "ml-service",
    }


def fraud_score(features: dict) -> float:
    return fraud_evaluate(features)["score"]
