"""Load the SIMULATED weekly price history CSV into `mandi_prices`.

P-02 asks for >= 3 years of weekly history for >= 5 crops x >= 10 markets.
The only series available in this repo is the deterministic SIMULATED frame
written by `ml-service/training/build_dataset.py`; no data.gov.in history was
downloaded. Every row is therefore stamped with `variety="SIMULATED"` and
`state="SIMULATED"` so it can never be mistaken for an observed price.

Idempotent: re-running inserts nothing (verified by running it twice).

Usage:
    python -m app.jobs.load_history [path/to/mandi_weekly_SIMULATED.csv]
"""
import csv
import sys
from pathlib import Path

from ..db import SessionLocal
from ..models import MandiPrice

DEFAULT_CSV = Path("/app/data/raw/mandi_weekly_SIMULATED.csv")
LABEL = "SIMULATED"


def load(path: Path) -> tuple[int, int]:
    """Return (inserted, skipped)."""
    if not path.exists():
        raise SystemExit(f"history CSV not found: {path}")
    inserted = skipped = 0
    with SessionLocal() as db:
        existing = {
            (row.date, row.market, row.commodity)
            for row in db.query(MandiPrice).filter(MandiPrice.variety == LABEL).all()
        }
        with path.open(newline="", encoding="utf-8") as handle:
            for record in csv.DictReader(handle):
                key = (record["date"], record["market"], record["crop"])
                if key in existing:
                    skipped += 1
                    continue
                price = float(record["modal_price"])
                db.add(
                    MandiPrice(
                        date=record["date"],
                        state=LABEL,
                        district=record["market"],
                        market=record["market"],
                        commodity=record["crop"],
                        variety=LABEL,
                        min_price=round(price * 0.95, 2),
                        max_price=round(price * 1.05, 2),
                        modal_price=price,
                        arrivals_qtl=float(record["arrivals_qtl"]),
                    )
                )
                existing.add(key)
                inserted += 1
        db.commit()
    return inserted, skipped


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_CSV
    inserted, skipped = load(path)
    print(f"inserted={inserted} skipped={skipped} source={path} label={LABEL}")


if __name__ == "__main__":
    main()
