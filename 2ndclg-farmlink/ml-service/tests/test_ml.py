"""Offline ML contract tests: no network, no docker, no trained model required."""
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app import chat as chat_module
from app import forecast as forecast_module
from app import pricing as pricing_module
from app.chat import ChatIn, chat
from app.main import app
from app.pricing import PREMIUM, rule_price, translate_factor
from training.features import FEATURE_COLUMNS, build_features, feature_vector

client = TestClient(app)


def sample_frame(weeks: int = 130) -> pd.DataFrame:
    dates = pd.date_range("2023-01-02", periods=weeks, freq="W-MON")
    base = 2000 + 100 * np.sin(np.arange(weeks) * 2 * np.pi / 52)
    return pd.DataFrame({
        "date": [d.date().isoformat() for d in dates],
        "crop": ["Wheat"] * weeks,
        "market": ["Pune"] * weeks,
        "modal_price": base,
        "arrivals_qtl": np.full(weeks, 500.0),
        "rainfall_mm": np.full(weeks, 12.0),
        "temp_mean_c": np.full(weeks, 27.0),
        "festival_wk": np.zeros(weeks, dtype=int),
        "msp_flag": np.ones(weeks, dtype=int),
        "data_source": ["SIMULATED"] * weeks,
    })


def test_feature_frame_shape_columns():
    features = build_features(sample_frame())
    assert list(features.columns).count("lag1") == 1
    assert all(col in features.columns for col in FEATURE_COLUMNS)
    assert len(FEATURE_COLUMNS) == 63
    assert list(features[FEATURE_COLUMNS].columns) == FEATURE_COLUMNS
    assert len(features) == 130 - 52  # 52-week lag warm-up is causal
    assert not features[FEATURE_COLUMNS].isna().any().any()
    vector = feature_vector([2000.0] * 52, 26, 12.0, 27.0, 0, 1)
    assert vector.shape == (1, 63)


def test_monotonic_grade_premiums():
    assert PREMIUM["C"] < PREMIUM["B"] < PREMIUM["A"] < PREMIUM["A+"]
    prices = [rule_price(2000, grade, msp=None)[0] for grade in ("C", "B", "A", "A+")]
    assert prices == sorted(prices)


def test_msp_floor_wheat_and_not_tomato(tmp_path, monkeypatch):
    monkeypatch.setattr(pricing_module, "MODELS", tmp_path)  # no GBR artifact
    wheat_price, parts = rule_price(1500.0, "B", msp=2425.0)
    assert wheat_price >= 2425.0
    assert parts["msp"] == 2425.0
    # Tomato has no MSP in msp_rates.csv; no floor is passed, so none applies.
    tomato_price, tomato_parts = rule_price(1500.0, "B", msp=None)
    assert tomato_parts["msp"] is None
    assert tomato_price < 2425.0
    # The API also keeps the floor after any model correction.
    response = client.post("/price/fair", json={"crop": "wheat", "mandi": 1500.0, "msp": 2425.0, "lang": "hi"})
    assert response.status_code == 200
    assert response.json()["fair_price_qtl"] >= 2425.0
    tomato_response = client.post("/price/fair", json={"crop": "tomato", "mandi": 1500.0, "lang": "hi"})
    assert tomato_response.json()["fair_price_qtl"] < 2425.0


def test_factor_translation():
    for lang in ("hi", "mr", "kn", "te", "ta", "pa", "en"):
        assert translate_factor("mandi", lang) != "mandi"
    assert translate_factor("mandi", "hi") == "मंडी भाव"


def test_forecast_four_point_output(tmp_path, monkeypatch):
    csv = tmp_path / "mandi.csv"
    sample_frame().to_csv(csv, index=False)
    monkeypatch.setattr(forecast_module, "DATA", csv)
    monkeypatch.setattr(forecast_module, "MODELS", tmp_path)  # no saved models
    response = client.post("/ml/forecast", json={"crop": "Wheat", "market": "Pune", "weeks": 4})
    assert response.status_code == 200
    body = response.json()
    assert body["model_version"] == "rule-fallback-v1"
    assert len(body["price_pred"]) == 4
    assert len(body["price_low"]) == 4
    assert len(body["price_high"]) == 4
    assert len(body["arrivals_pred"]) == 4
    assert isinstance(body["demand_index"], (int, float))
    assert body["model_version"]
    assert body["data_source"] in {"SIMULATED", "UNKNOWN"}
    assert "ensemble_weight" in body


@pytest.mark.parametrize("text,lang", [
    ("टमाटर का भाव क्या है", "hi"),
    ("टोमॅटो चा भाव काय आहे", "mr"),
    ("தக்காளி விலை என்ன", "ta"),
])
def test_chat_entity_extraction_indic(text, lang, monkeypatch):
    monkeypatch.setattr(chat_module, "MODEL", None)  # deterministic entity test
    result = chat(ChatIn(text=text, lang=lang))
    assert result["entities"].get("crop") == "tomato"


@pytest.mark.parametrize("text,lang,expected", [
    ("पुणे में गेहूँ का भाव", "hi", "price_query"),
    ("आज मौसम कैसा है", "hi", "weather_advisory"),
    ("पीएम किसान योजना", "hi", "scheme_info"),
    ("ನನ್ನ ಖರೀದಿದಾರರು ಯಾರು", "kn", "market_linkage"),
    ("எனது ஆர்டர் எங்கே", "ta", "navigation"),
    ("ਮੇਰੀ ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ", "pa", "complaint"),
])
def test_six_intents_without_model(text, lang, expected, monkeypatch):
    monkeypatch.setattr(chat_module, "MODEL", None)
    result = chat(ChatIn(text=text, lang=lang))
    assert result["intent"] == expected
    assert result["reply"]
    assert result["model_version"]


def test_district_entity_extraction(monkeypatch):
    monkeypatch.setattr(chat_module, "MODEL", None)
    result = chat(ChatIn(text="पुणे में टमाटर का भाव", lang="hi"))
    assert result["entities"].get("district") == "pune"


def test_fraud_score_shape():
    response = client.post("/fraud/score", json={
        "price_dev_vs_fair": 0, "qty_zscore_for_crop": 0, "buyer_orders_24h": 1,
        "account_age_days": 100, "hour_of_day": 12, "repeat_pair_ratio": 0.1,
    })
    assert response.status_code == 200
    body = response.json()
    assert set(["score", "model_version", "data_source"]).issubset(body)
    assert 0.0 <= float(body["score"]) <= 1.0
