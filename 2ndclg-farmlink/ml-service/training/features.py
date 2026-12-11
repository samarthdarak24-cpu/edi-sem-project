"""The single feature contract shared by training, inference and tests.

Every model row has exactly FEATURE_COLUMNS in this order:

    lag1 .. lag52 | roll4, roll8, roll13 | woy, rainfall_mm, temp_mean_c,
    festival_wk, msp_flag | stl_trend, stl_seasonal, stl_residual

``festival_wk`` comes from ``data/festivals.csv`` (weeks to the next festival,
0 in the festival week, capped at 8); see ``load_festivals`` / ``festival_week``.

Lags and rolling means are computed with ``groupby(...).transform`` (not a
``reset_index`` on a differently-indexed Series, which used to break evaluation).

STL features are CAUSAL: for row i we fit statsmodels ``STL(period=52)`` only on
prices[0..i] (at least 2 full periods = 104 weeks) and take the last fitted
trend/seasonal/residual. Validation/test rows therefore never see future prices.
Fallback: if statsmodels is unavailable or a fit raises, the three STL values
are set to 0.0 and documented as ``stl_fallback: "zero-filled"`` in metrics.
"""
from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import numpy as np
import pandas as pd

# P-05: the festival calendar is a real, version-controlled input, not a dummy
# flag. `festival_wk` is the number of ISO weeks from a row's Monday to the
# Monday of the next festival (0 during the festival week), capped at 8.
FESTIVALS_CSV = Path(__file__).resolve().parents[1] / "data" / "festivals.csv"
FESTIVAL_WINDOW_WEEKS = 8

LAG_COUNT = 52
ROLL_WINDOWS = (4, 8, 13)
STL_PERIOD = 52
EXOG_COLS = ["woy", "rainfall_mm", "temp_mean_c", "festival_wk", "msp_flag"]
STL_COLS = ["stl_trend", "stl_seasonal", "stl_residual"]
FEATURE_COLUMNS = (
    [f"lag{i}" for i in range(1, LAG_COUNT + 1)]
    + [f"roll{w}" for w in ROLL_WINDOWS]
    + EXOG_COLS
    + STL_COLS
)
WARMUP_ROWS = 2 * STL_PERIOD  # first 104 weeks per group are warm-up only
STL_FALLBACK_NOTE = (
    "STL trend/seasonal/residual are causal (expanding window, period=52). "
    "If statsmodels is missing or a fit fails, the three values are zero-filled."
)


def load_festivals(path: str | Path | None = None) -> list[tuple[pd.Timestamp, str]]:
    """Read ``data/festivals.csv`` -> sorted ``(date, name)`` pairs.

    Returns an empty list (rather than raising) when the optional file is
    absent, so training/inference still work in a stripped-down deployment.
    """
    source = Path(path) if path is not None else FESTIVALS_CSV
    if not source.exists():
        return []
    calendar = pd.read_csv(source, parse_dates=["date"])
    return sorted(
        (pd.Timestamp(date), str(name))
        for date, name in calendar[["date", "name"]].itertuples(index=False, name=None)
    )


def festival_week(
    date: str | pd.Timestamp,
    festivals: list[tuple[pd.Timestamp, str]] | None = None,
    window: int = FESTIVAL_WINDOW_WEEKS,
) -> float:
    """Weeks from ``date`` to the next festival, capped at ``window``.

    The comparison is done on ISO-week Mondays: a date in the same week as a
    festival gets 0.0, one week before gets 1.0, and dates farther away than
    ``window`` get ``window`` (the feature stays bounded for the model).
    """
    if festivals is None:
        festivals = load_festivals()
    if not festivals:
        return 0.0
    day = pd.Timestamp(date)
    if pd.isna(day):
        return 0.0
    monday = day.normalize() - timedelta(days=int(day.weekday()))
    next_festival = min(
        (festival for festival, _ in festivals if festival >= monday),
        default=None,
    )
    if next_festival is None:
        # Past the last festival in the calendar: use the annual cycle.
        first = festivals[0][0]
        next_festival = first + pd.Timedelta(weeks=round((monday - first).days / 365.25) * 52)
        if next_festival < monday:
            next_festival = first + pd.Timedelta(weeks=(round((monday - first).days / 365.25) + 1) * 52)
    weeks = int((next_festival - monday).days // 7)
    return float(max(0, min(int(window), weeks)))


def _festival_feature(dates: pd.Series, festivals: list[tuple[pd.Timestamp, str]]) -> pd.Series:
    """Vectorised helper used by ``build_features``; never returns NaN."""
    if not festivals:
        return pd.Series(0.0, index=dates.index)
    return pd.Series(
        [festival_week(date, festivals) if pd.notna(date) else 0.0 for date in dates],
        index=dates.index,
        dtype="float64",
    )


def build_features(frame: pd.DataFrame) -> pd.DataFrame:
    """Return a sorted frame with all FEATURE_COLUMNS, dropping warm-up rows."""
    frame = frame.sort_values(["crop", "market", "date"]).copy()
    grouped = frame.groupby(["crop", "market"], sort=False)["modal_price"]

    for lag in range(1, LAG_COUNT + 1):
        frame[f"lag{lag}"] = grouped.shift(lag)
    for window in ROLL_WINDOWS:
        # transform keeps the original index aligned; no reset_index needed.
        frame[f"roll{window}"] = grouped.transform(
            lambda s: s.shift(1).rolling(window, min_periods=window).mean()
        )

    dates = pd.to_datetime(frame["date"], errors="coerce")
    frame["woy"] = dates.dt.isocalendar().week.astype("int64")

    # P-05: derive the festival feature from the real calendar CSV. An incoming
    # `festival_wk` column (e.g. from a historical export) is intentionally
    # replaced so training and serving use the same versioned source.
    frame["festival_wk"] = _festival_feature(dates, load_festivals())

    # NaN means "no causal STL value yet"; dropna() then removes the 104-week
    # warm-up instead of silently training on zero-filled placeholders.
    for col in STL_COLS:
        frame[col] = np.nan

    try:
        from statsmodels.tsa.seasonal import STL
    except Exception:  # statsmodels not installed - documented zero-filled fallback
        for col in STL_COLS:
            frame[col] = 0.0
        return frame.dropna().reset_index(drop=True)

    positions = {col: frame.columns.get_loc(col) for col in STL_COLS}
    for _, idx in frame.groupby(["crop", "market"], sort=False).indices.items():
        prices = frame.iloc[idx]["modal_price"].to_numpy(dtype=float)
        for end in range(WARMUP_ROWS, len(prices)):
            try:
                fit = STL(prices[: end + 1], period=STL_PERIOD, robust=True).fit()
            except Exception:
                continue  # leave the documented zero-filled fallback in place
            row_pos = idx[end]
            frame.iloc[row_pos, positions["stl_trend"]] = float(fit.trend[-1])
            frame.iloc[row_pos, positions["stl_seasonal"]] = float(fit.seasonal[-1])
            frame.iloc[row_pos, positions["stl_residual"]] = float(fit.resid[-1])
    return frame.dropna().reset_index(drop=True)


def feature_row(
    prices: list[float] | np.ndarray,
    woy: int,
    rainfall: float,
    temp: float,
    festival: float,
    msp_flag: float,
    stl: dict[str, float] | None = None,
) -> dict[str, float]:
    """Build one inference row in exactly the training column order."""
    prices = [float(p) for p in prices]
    if len(prices) < LAG_COUNT:
        prices = [prices[0]] * (LAG_COUNT - len(prices)) + prices
    stl = stl or {col: 0.0 for col in STL_COLS}
    row: dict[str, float] = {}
    for lag in range(1, LAG_COUNT + 1):
        row[f"lag{lag}"] = prices[-lag]
    for window in ROLL_WINDOWS:
        row[f"roll{window}"] = float(np.mean(prices[-window:]))
    row.update(
        woy=float(woy),
        rainfall_mm=float(rainfall),
        temp_mean_c=float(temp),
        festival_wk=float(festival),
        msp_flag=float(msp_flag),
    )
    for col in STL_COLS:
        row[col] = float(stl.get(col, 0.0))
    return {col: row[col] for col in FEATURE_COLUMNS}


def feature_vector(
    prices: list[float] | np.ndarray,
    woy: int,
    rainfall: float,
    temp: float,
    festival: float,
    msp_flag: float,
    stl: dict[str, float] | None = None,
) -> np.ndarray:
    """XGBoost-ready 2-D array with the exact training feature order."""
    row = feature_row(prices, woy, rainfall, temp, festival, msp_flag, stl)
    return np.array([list(row.values())], dtype=float)


def last_stl(frame: pd.DataFrame) -> dict[str, float]:
    """Most recent causal STL values from a feature frame (for forecasting)."""
    if frame.empty or not all(col in frame.columns for col in STL_COLS):
        return {col: 0.0 for col in STL_COLS}
    tail = frame.iloc[-1]
    return {col: float(tail[col]) for col in STL_COLS}


def future_weeks(last_date: str, count: int) -> list[str]:
    """ISO date strings for the `count` Mondays after the last observed week."""
    start = pd.to_datetime(last_date) + timedelta(days=7)
    return [(start + timedelta(weeks=i)).date().isoformat() for i in range(count)]


def week_of_year(date_iso: str) -> int:
    return int(pd.Timestamp(date_iso).isocalendar().week)
