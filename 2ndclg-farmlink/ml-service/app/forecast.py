"""Marketing forecast: XGBoost + optional tuned LSTM ensemble.

The XGB feature vector comes from training/features.py, the same contract used
by training/train_forecast.py. All reported numbers come from SIMULATED weekly
data (the CSV's data_source column); without models the response is explicitly
a rule fallback.
"""
import json
import logging
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from fastapi import APIRouter
from pydantic import BaseModel

from training.features import (
    FEATURE_COLUMNS,
    build_features,
    feature_vector,
    future_weeks,
    last_stl,
    week_of_year,
)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "raw" / "mandi_weekly_SIMULATED.csv"
MODELS = ROOT / "models"
METRICS = ROOT.parent / "reports" / "metrics"

router = APIRouter(prefix="/ml", tags=["forecast"])


class ForecastIn(BaseModel):
    crop: str
    market: str = "Pune"
    weeks: int = 4
    # Optional live mandi rate. Used to project a rule-based band for crops
    # that have no row in the (limited) historical weekly series.
    mandi: float | None = None


def _tuned_weight() -> float:
    """LSTM share tuned on validation by training/train_lstm.py."""
    path = METRICS / "forecast_summary.json"
    if not path.exists():
        return 0.0
    try:
        value = json.loads(path.read_text()).get("ensemble_weight")
        return float(value) if value is not None else 0.0
    except (ValueError, TypeError, OSError):
        return 0.0


def _load_lstm():
    """Return (model, scalers, seq_len) or None when artifacts are absent."""
    artifact_path = MODELS / "lstm_price.pt"
    scaler_path = MODELS / "lstm_scaler.joblib"
    if not (artifact_path.exists() and scaler_path.exists()):
        return None
    try:
        import torch
        import torch.nn as nn

        artifact = torch.load(artifact_path, map_location="cpu", weights_only=True)
        scalers = joblib.load(scaler_path)
        hidden = [int(h) for h in artifact.get("hidden", [128, 64, 32])]
        seq_len = int(artifact.get("seq_len", 52))

        class PriceLSTM(nn.Module):
            def __init__(self):
                super().__init__()
                layers, prev = [], 7
                for width in hidden:
                    layers.append(nn.LSTM(prev, width, batch_first=True))
                    prev = width
                self.layers = nn.ModuleList(layers)
                self.dropout = nn.Dropout(float(artifact.get("dropout", 0.2)))
                self.head = nn.Linear(prev, 1)

            def forward(self, x):
                for i, layer in enumerate(self.layers):
                    x, _ = layer(x)
                    if i < len(self.layers) - 1:
                        x = self.dropout(x)
                return self.head(x[:, -1, :])

        model = PriceLSTM()
        model.load_state_dict(artifact["state_dict"])
        model.eval()
        return model, scalers, seq_len, torch
    except Exception:
        return None


def _lstm_step(loaded, history: list[float], exog: np.ndarray, week_index: int) -> float:
    """One-step LSTM prediction from the last `seq_len` prices and exog.

    `week_index` is the absolute row index of the next target week. Training
    used group.index (0..155) for the week sin/cos phase, so inference must use
    the same phase instead of a relative -52..-1 window.
    """
    model, scalers, seq_len, torch = loaded
    prices = np.array(history[-seq_len:], dtype=float)
    prices = np.pad(prices, (seq_len - len(prices), 0), constant_values=prices[0] if len(prices) else 0.0)
    weeks = np.arange(week_index - len(prices), week_index)
    base = np.tile(np.asarray(exog, dtype=float), (seq_len, 1))
    window = np.column_stack([
        prices,
        base[:, 0], base[:, 1], base[:, 2], base[:, 3],
        np.sin(2 * np.pi * weeks / 52.0),
        np.cos(2 * np.pi * weeks / 52.0),
    ])
    window[:, 0] = scalers["price_scaler"].transform(window[:, 0].reshape(-1, 1)).reshape(-1)
    window[:, 1:] = scalers["exog_scaler"].transform(window[:, 1:])
    with torch.no_grad():
        scaled = model(torch.tensor(window[None, :, :], dtype=torch.float32)).numpy().reshape(-1, 1)
    return float(scalers["price_scaler"].inverse_transform(scaled)[0, 0])


@router.post("/forecast")
def forecast(payload: ForecastIn):
    model_path = MODELS / f"{payload.crop.lower()}_xgb.joblib"
    if not DATA.exists():
        return {"error": "no training data", "model_version": "none", "data_source": "UNKNOWN"}
    frame = pd.read_csv(DATA)
    data_source = str(frame["data_source"].iloc[0])
    series = frame[(frame["crop"].str.lower() == payload.crop.lower()) & (frame["market"] == payload.market)].sort_values("date")
    if series.empty:
        series = frame[frame["crop"].str.lower() == payload.crop.lower()].sort_values("date")
    if series.empty:
        if payload.mandi and payload.mandi > 0:
            # Several UI crops (e.g. Pomegranate) are absent from the shipped
            # weekly series. Project a flat band from the live mandi rate so
            # the fair-price card still shows something honest and useful.
            preds = [round(float(payload.mandi), 2)] * payload.weeks
            return {
                "crop": payload.crop,
                "market": payload.market,
                "dates": [f"week+{i + 1}" for i in range(payload.weeks)],
                "price_pred": preds,
                "price_low": [round(p * 0.93, 2) for p in preds],
                "price_high": [round(p * 1.07, 2) for p in preds],
                "model_version": "rule-fallback-v1",
                "data_source": "RULE",
                "note": "No historical series for this crop; flat projection from the current mandi rate.",
            }
        return {"error": "unknown crop", "model_version": "none", "data_source": data_source}

    prices = series["modal_price"].to_numpy(dtype=float)
    arrivals = series["arrivals_qtl"].to_numpy(dtype=float)
    last_price = float(prices[-1])
    last_row = series.iloc[-1]
    exog = np.array([
        float(last_row["rainfall_mm"]), float(last_row["temp_mean_c"]),
        float(last_row["festival_wk"]), float(last_row["msp_flag"]),
    ], dtype=float)
    stl = last_stl(build_features(series))
    week_dates = future_weeks(str(last_row["date"]), payload.weeks)

    xgb_model = None
    if model_path.exists():
        try:
            xgb_model = joblib.load(model_path)
        except Exception as exc:  # noqa: BLE001 - artifact may be from another xgboost version
            logging.getLogger(__name__).warning("Could not load %s: %s", model_path.name, exc)
    lstm = _load_lstm()
    weight = _tuned_weight() if (xgb_model is not None and lstm is not None) else 0.0
    if xgb_model is not None and lstm is not None:
        model_version = "ensemble-xgb-lstm-v1"
    elif xgb_model is not None:
        model_version = "xgb-500-v1"
    elif lstm is not None:
        model_version = "lstm-v1"
    else:
        model_version = "rule-fallback-v1"

    history = list(prices[-52:])
    preds = []
    for step, date_iso in enumerate(week_dates):
        xgb_pred = None
        if xgb_model is not None:
            vector = feature_vector(
                history, week_of_year(date_iso), exog[0], exog[1], exog[2], exog[3], stl,
            )
            assert vector.shape == (1, len(FEATURE_COLUMNS))
            xgb_pred = float(xgb_model.predict(vector)[0])
        lstm_pred = _lstm_step(lstm, history, exog, len(series) + step) if lstm is not None else None
        if xgb_pred is not None and lstm_pred is not None:
            pred = weight * lstm_pred + (1 - weight) * xgb_pred
        elif xgb_pred is not None:
            pred = xgb_pred
        elif lstm_pred is not None:
            pred = lstm_pred
        else:
            pred = last_price
        preds.append(pred)
        history.append(pred)

    low = [round(p * 0.93, 2) for p in preds]
    high = [round(p * 1.07, 2) for p in preds]
    arrivals_pred = [round(float(np.mean(arrivals[-4:])), 2)] * payload.weeks
    demand_index = round(
        (preds[-1] / last_price - 1) * 100
        - (arrivals_pred[-1] / max(float(np.mean(arrivals[-4:])), 1) - 1) * 100, 2,
    )
    return {
        "crop": payload.crop,
        "market": payload.market,
        "dates": [f"week+{i + 1}" for i in range(payload.weeks)],
        "date_iso": week_dates,
        # The horizon continues from the last observation, not from today: the
        # shipped series is SIMULATED and ends in the past, so a caller must not
        # read date_iso as "next week from now".
        "anchor_date": str(last_row["date"]),
        "price_pred": [round(p, 2) for p in preds],
        "price_low": low,
        "price_high": high,
        "arrivals_pred": arrivals_pred,
        "demand_index": demand_index,
        "model_version": model_version,
        "data_source": data_source,
        "ensemble_weight": round(float(weight), 2),
    }
