"""Distributional fairness audit of the SIMULATED mandi dataset.

These are NOT fairness metrics for real users or real platform decisions. The
dataset has no farm-size or gender fields, so those two dimensions use
deterministic SYNTHETIC proxies that are labelled as such in every section.
No claim is made about real farmers.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "raw" / "mandi_weekly_SIMULATED.csv"
METRICS = ROOT / "reports" / "metrics"
PROXY_SEED = 20261129


def summarise(frame: pd.DataFrame, column: str) -> dict:
    overall_price = float(frame["modal_price"].mean())
    overall_arrivals = float(frame["arrivals_qtl"].mean())
    groups = {}
    for value, group in frame.groupby(column, sort=True):
        mean_price = float(group["modal_price"].mean())
        mean_arrivals = float(group["arrivals_qtl"].mean())
        groups[str(value)] = {
            "rows": int(len(group)),
            "mean_price_qtl": round(mean_price, 2),
            "price_index_vs_overall": round(mean_price / max(overall_price, 1e-6), 3),
            "mean_arrivals_qtl": round(mean_arrivals, 2),
            "arrivals_index_vs_overall": round(mean_arrivals / max(overall_arrivals, 1e-6), 3),
        }
    ratios = [g["price_index_vs_overall"] for g in groups.values()]
    return {
        "groups": groups,
        "max_min_price_index_ratio": round(max(ratios) / max(min(ratios), 1e-6), 3) if ratios else None,
        "note": "Distributional proxy only: no real farmer outcomes or allocation decisions are measured.",
    }


def main() -> None:
    METRICS.mkdir(parents=True, exist_ok=True)
    frame = pd.read_csv(DATA)
    data_source = str(frame["data_source"].iloc[0])
    rng = np.random.default_rng(PROXY_SEED)

    if "land_hectares" in frame.columns:
        frame["farm_size_proxy"] = frame["land_hectares"].astype(float).round(1)
        farm_label = "OBSERVED_COLUMN land_hectares (source still SIMULATED)"
    else:
        # Clearly labelled synthetic proxy; never presented as real farm data.
        frame["farm_size_proxy"] = np.round(rng.uniform(0.5, 8.0, len(frame)), 1)
        farm_label = "SYNTHETIC_PROXY_NO_REAL_FARMERS (uniform 0.5-8.0 hectares)"
    frame["farm_size_band"] = pd.cut(
        frame["farm_size_proxy"], bins=[0, 2, 5, 100],
        labels=["small<2ha", "medium2-5ha", "large>=5ha"],
    ).astype(str)

    frame["gender_proxy"] = rng.choice(["F", "M"], size=len(frame), p=[0.4, 0.6])
    gender_label = "SYNTHETIC_PROXY_NO_REAL_USERS (random 40/60 F/M label)"

    payload = {
        "data_source": data_source,
        "scope": "Distributional audit of SIMULATED weekly mandi prices and arrivals only.",
        "by_crop": summarise(frame, "crop"),
        "by_market": summarise(frame, "market"),
        "by_farm_size_proxy": summarise(frame, "farm_size_band"),
        "farm_size_proxy_label": farm_label,
        "by_gender_proxy": summarise(frame, "gender_proxy"),
        "gender_proxy_label": gender_label,
        "gender_note": "No real user gender data exists. The gender column is a random synthetic proxy and MUST NOT be read as a finding about real people.",
    }
    (METRICS / "fairness.json").write_text(json.dumps(payload, indent=2))
    print(f"fairness.json written ({data_source}) with labelled synthetic proxies")


if __name__ == "__main__":
    main()
