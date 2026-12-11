"""Train per-crop XGBoost forecasts on the SIMULATED weekly series.

Features come from the shared contract in training/features.py, so inference
uses exactly the same columns in the same order. The split is time-based; STL
features are causal. Baselines: seasonal naive (per crop) and ARIMA(1,0,0) on
one representative crop/market. The LSTM/ensemble weight is filled in later by
training/train_lstm.py.
"""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import mean_squared_error

from features import FEATURE_COLUMNS, STL_FALLBACK_NOTE, build_features

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "raw" / "mandi_weekly_SIMULATED.csv"
MODELS = ROOT / "models"
METRICS = ROOT / "reports" / "metrics"


def mape(y: np.ndarray, pred: np.ndarray) -> float:
    return float(np.mean(np.abs((y - pred) / np.clip(y, 1e-6, None))) * 100)


def arima_baseline(frame: pd.DataFrame, crop: str, market: str) -> dict:
    """One representative ARIMA(1,0,0) fit; never abort the whole evaluation."""
    series = frame[(frame["crop"] == crop) & (frame["market"] == market)].sort_values("date")
    prices = series["modal_price"].to_numpy(dtype=float)
    if len(prices) < 130:
        return {"status": "NOT_TRAINED", "reason": "fewer than 130 weekly points"}
    train_end = int(len(prices) * 0.7)
    try:
        from statsmodels.tsa.arima.model import ARIMA

        model = ARIMA(prices[:train_end], order=(1, 0, 0), trend="n").fit()
        forecast = np.asarray(model.forecast(steps=len(prices) - train_end), dtype=float)
        actual = prices[train_end:]
        return {
            "status": "TRAINED",
            "crop": crop,
            "market": market,
            "order": "ARIMA(1,0,0)",
            "mape_arima": round(mape(actual, forecast), 2),
            "rmse_arima": round(float(np.sqrt(mean_squared_error(actual, forecast))), 2),
            "test_rows": len(actual),
            "note": "Single representative crop/market to bound runtime; recursive multi-step forecast.",
        }
    except Exception as exc:
        return {"status": "NOT_TRAINED", "reason": f"{type(exc).__name__}: {exc}"[:200]}


def main() -> None:
    MODELS.mkdir(parents=True, exist_ok=True)
    METRICS.mkdir(parents=True, exist_ok=True)
    frame = pd.read_csv(DATA)
    data_source = str(frame["data_source"].iloc[0])
    feature_frame = build_features(frame)
    feature_cols = FEATURE_COLUMNS  # single source of truth (63 columns)

    summary = []
    for crop, group in feature_frame.groupby("crop", sort=True):
        group = group.sort_values("date")
        n = len(group)
        train_end, val_end = int(n * 0.7), int(n * 0.85)
        x_train = group[feature_cols].iloc[:train_end]
        y_train = group["modal_price"].iloc[:train_end]
        x_val = group[feature_cols].iloc[train_end:val_end]
        y_val = group["modal_price"].iloc[train_end:val_end]
        x_test = group[feature_cols].iloc[val_end:]
        y_test = group["modal_price"].iloc[val_end:]

        model = xgb.XGBRegressor(
            n_estimators=500, max_depth=6, learning_rate=0.05,
            subsample=0.8, colsample_bytree=0.8, n_jobs=-1,
        )
        model.fit(x_train, y_train, eval_set=[(x_val, y_val)], verbose=False)
        joblib.dump(model, MODELS / f"{crop.lower()}_xgb.joblib")

        pred = model.predict(x_test)
        seasonal_naive = (
            group["modal_price"].shift(52).iloc[val_end:]
            .fillna(group["modal_price"].iloc[val_end:]).to_numpy()
        )
        metrics = {
            "crop": crop,
            "data_source": data_source,
            "model": "XGBRegressor(n_estimators=500,max_depth=6,lr=0.05)",
            "n_features": len(feature_cols),
            "mape_xgb": round(mape(y_test.to_numpy(), pred), 2),
            "rmse_xgb": round(float(np.sqrt(mean_squared_error(y_test, pred))), 2),
            "accuracy_xgb": round(100 - mape(y_test.to_numpy(), pred), 2),
            "mape_seasonal_naive": round(mape(y_test.to_numpy(), seasonal_naive), 2),
            "train_rows": train_end,
            "validation_rows": val_end - train_end,
            "test_rows": n - val_end,
            "split": "time-based; no random shuffle; causal STL features",
            "stl": STL_FALLBACK_NOTE,
        }
        (METRICS / f"forecast_{crop.lower()}.json").write_text(json.dumps(metrics, indent=2))
        summary.append(metrics)
        print(f"{crop}: MAPE {metrics['mape_xgb']}% accuracy {metrics['accuracy_xgb']}% ({data_source} data)")

    representative = arima_baseline(frame, "Wheat", "Pune")
    overall = {
        "data_source": data_source,
        "crops": summary,
        "feature_columns": feature_cols,
        "n_features": len(feature_cols),
        "mean_mape_xgb": round(float(np.mean([m["mape_xgb"] for m in summary])), 2),
        "mean_accuracy_xgb": round(float(np.mean([m["accuracy_xgb"] for m in summary])), 2),
        "mean_mape_seasonal_naive": round(float(np.mean([m["mape_seasonal_naive"] for m in summary])), 2),
        "arima_baseline": representative,
        "ensemble_note": "Ensemble weight is tuned on validation by training/train_lstm.py.",
        "ensemble_weight": None,
    }
    (METRICS / "forecast_summary.json").write_text(json.dumps(overall, indent=2))


if __name__ == "__main__":
    main()
