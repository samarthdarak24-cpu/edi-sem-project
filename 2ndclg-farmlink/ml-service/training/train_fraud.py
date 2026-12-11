"""Train and evaluate Isolation Forest on SYNTHETIC normal/anomalous orders."""
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.metrics import precision_score, recall_score

ROOT = Path(__file__).resolve().parents[1]
METRICS = ROOT / "reports" / "metrics"
FEATURES = ["price_dev_vs_fair", "qty_zscore_for_crop", "buyer_orders_24h", "account_age_days", "hour_of_day", "repeat_pair_ratio"]


def main() -> None:
    rng = np.random.default_rng(42)
    normal = np.column_stack([
        rng.normal(0, 80, 900), rng.normal(0, 0.5, 900), rng.integers(0, 3, 900),
        rng.integers(30, 1000, 900), rng.integers(6, 22, 900), rng.random(900) * 0.2,
    ])
    anomalies = np.column_stack([
        rng.normal(1400, 250, 60), rng.normal(4, 1, 60), rng.integers(12, 30, 60),
        rng.integers(0, 10, 60), rng.integers(0, 5, 60), rng.random(60) * 0.9 + 0.1,
    ])
    x = np.vstack([normal, anomalies])
    y = np.array([0] * len(normal) + [1] * len(anomalies))
    model = IsolationForest(n_estimators=200, contamination=0.02, random_state=42).fit(x)
    joblib.dump(model, ROOT / "models" / "fraud.joblib")

    raw = -model.score_samples(x)
    scores = np.clip((raw - 0.4) / 0.3, 0, 1)
    predicted = (scores > 0.5).astype(int)
    METRICS.mkdir(parents=True, exist_ok=True)
    payload = {
        "data_source": "SYNTHETIC",
        "model": "IsolationForest(n_estimators=200, contamination=0.02)",
        "precision": round(float(precision_score(y, predicted, zero_division=0)), 3),
        "recall": round(float(recall_score(y, predicted, zero_division=0)), 3),
        "normal_count": len(normal),
        "synthetic_anomaly_count": len(anomalies),
        "features": FEATURES,
    }
    (METRICS / "fraud.json").write_text(json.dumps(payload, indent=2))
    print(f"fraud.json written (SYNTHETIC), precision={payload['precision']} recall={payload['recall']}")


if __name__ == "__main__":
    main()
