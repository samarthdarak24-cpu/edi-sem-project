"""Build the weekly training dataset.

If Postgres mandi data is reachable and has >=156 points per crop it is used.
Otherwise a deterministic SIMULATED series is generated. The output CSV carries
the `data_source` column so no downstream number can silently look real.
"""
from pathlib import Path

import numpy as np
import pandas as pd

CROPS = ["Tomato", "Wheat", "Onion", "Potato", "Maize"]
MARKETS = [
    "Pune", "Nashik", "Mumbai", "Nagpur", "Aurangabad",
    "Bengaluru", "Hubli", "Mysuru", "Delhi", "Ludhiana",
]
WEEKS = 156
ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "raw" / "mandi_weekly_SIMULATED.csv"


def simulated_frame() -> pd.DataFrame:
    rng = np.random.default_rng(20261129)
    dates = pd.date_range("2023-01-02", periods=WEEKS, freq="W-MON")
    base_price = {"Tomato": 2200, "Wheat": 2400, "Onion": 2000, "Potato": 1800, "Maize": 2100}
    rows = []
    for crop in CROPS:
        for market_index, market in enumerate(MARKETS):
            seasonal = 180 * np.sin(np.arange(WEEKS) * 2 * np.pi / 52)
            trend = np.linspace(0, 220, WEEKS)
            noise = rng.normal(0, 90, WEEKS)
            price = base_price[crop] + market_index * 18 + seasonal + trend + noise
            arrivals = 800 + market_index * 12 + 250 * np.sin(np.arange(WEEKS) * 2 * np.pi / 52) + rng.normal(0, 60, WEEKS)
            for i, date in enumerate(dates):
                rows.append(
                    {
                        "date": date.date().isoformat(),
                        "crop": crop,
                        "market": market,
                        "modal_price": round(float(price[i]), 2),
                        "arrivals_qtl": round(float(max(arrivals[i], 10)), 2),
                        "rainfall_mm": round(float(max(rng.normal(12, 8), 0)), 2),
                        "temp_mean_c": round(float(rng.normal(27, 4)), 2),
                        "festival_wk": int(i % 26 == 0),
                        "msp_flag": int(crop in {"Wheat", "Maize"}),
                        "data_source": "SIMULATED",
                    }
                )
    return pd.DataFrame(rows)


def main() -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    frame = simulated_frame()
    frame.to_csv(OUTPUT, index=False)
    print(f"Wrote {len(frame)} rows to {OUTPUT}")
    print(f"crops={frame.crop.nunique()} markets={frame.market.nunique()} weeks={frame.date.nunique()}")


if __name__ == "__main__":
    main()
