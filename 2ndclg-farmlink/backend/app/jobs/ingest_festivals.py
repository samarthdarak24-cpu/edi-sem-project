"""Read and validate the festival calendar used by the forecasting feature.

The calendar is a static CSV (``ml-service/data/festivals.csv``) shared by the
ML feature builder; this job makes its ingestion observable in the scheduler
log and fails loudly on malformed dates instead of silently dropping them.
"""
import csv
import datetime as dt
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
# The CSV lives beside the ML service in the repo, but the backend image is
# built from ./backend and mounts the shared data at /app/data, so a single
# ROOT-relative path is wrong in the container ("/ml-service/data/...").
# Try every layout the code actually runs in and use the first that exists.
_CANDIDATES = (
    ROOT / "ml-service" / "data" / "festivals.csv",
    Path("/app/data/festivals.csv"),
    Path(__file__).resolve().parents[2] / "data" / "festivals.csv",
)


def _default_path() -> Path:
    for candidate in _CANDIDATES:
        if candidate.exists():
            return candidate
    return _CANDIDATES[0]


FESTIVALS_CSV = _default_path()


def load(path: str | Path | None = None) -> list[dict]:
    """Return ``[{"date": "YYYY-MM-DD", "name": ...}, ...]`` sorted by date."""
    source = Path(path) if path is not None else FESTIVALS_CSV
    rows: list[dict] = []
    # utf-8-sig tolerates a BOM, which editors on Windows commonly add.
    with source.open("r", encoding="utf-8-sig", newline="") as handle:
        for line_no, raw in enumerate(csv.DictReader(handle), start=2):
            date_text = (raw.get("date") or "").strip()
            name = (raw.get("name") or "").strip()
            if not date_text or not name:
                raise ValueError(f"{source}:{line_no}: date and name are required")
            try:
                date = dt.date.fromisoformat(date_text)
            except ValueError as exc:
                raise ValueError(f"{source}:{line_no}: invalid ISO date {date_text!r}") from exc
            rows.append({"date": date.isoformat(), "name": name})
    if not rows:
        raise ValueError(f"{source}: festival calendar is empty")
    return sorted(rows, key=lambda item: item["date"])


def run(path: str | Path | None = None) -> dict:
    """Validate the calendar and return a small, loggable summary."""
    rows = load(path)
    return {
        "rows": len(rows),
        "first_date": rows[0]["date"],
        "last_date": rows[-1]["date"],
        "first_name": rows[0]["name"],
        "last_name": rows[-1]["name"],
    }


if __name__ == "__main__":
    print(run())
