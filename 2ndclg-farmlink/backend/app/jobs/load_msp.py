"""Load the verified MSP rates CSV into `msp_rates` (P-03 / F-09).

Source of truth is `ml-service/data/msp_rates.csv`, whose every non-empty value
is tied to an official PIB release (see `ml-service/data/MSP_VERIFICATION.md`).
Crops with no statutory MSP (tomato, onion, potato) carry an empty `msp_qtl`
and `source=NO_MSP` in the CSV.

`msp_rates.msp_qtl` is NOT NULL in the schema, so an MSP-less crop is stored as
0.0 AND `year` is suffixed with `:NO_MSP`. That keeps "no MSP" distinguishable
from "MSP of zero rupees" without a migration, and the pricing code only ever
applies a floor when msp_qtl > 0.

Idempotent: rows are upserted on (crop, year); re-running changes nothing.

Usage:
    python -m app.jobs.load_msp [path/to/msp_rates.csv]
"""
import csv
import sys
from pathlib import Path

from ..db import SessionLocal
from ..models import MSPRate

DEFAULT_CSV = Path("/app/data/msp_rates.csv")
NO_MSP = "NO_MSP"


def load(path: Path) -> tuple[int, int, int]:
    """Return (inserted, updated, no_msp_rows)."""
    if not path.exists():
        raise SystemExit(f"MSP CSV not found: {path}")
    inserted = updated = no_msp = 0
    with SessionLocal() as db:
        with path.open(newline="", encoding="utf-8-sig") as handle:
            for record in csv.DictReader(handle):
                crop = (record.get("crop") or "").strip()
                year = (record.get("year") or "").strip()
                raw = (record.get("msp_qtl") or "").strip()
                source = (record.get("source") or "").strip()
                if not crop or not year:
                    continue

                has_msp = raw != "" and source.upper() != NO_MSP
                value = float(raw) if has_msp else 0.0
                if not has_msp:
                    no_msp += 1
                    year_key = f"{year}:{NO_MSP}"
                else:
                    year_key = year

                row = db.get(MSPRate, (crop, year_key))
                if row is None:
                    db.add(MSPRate(crop=crop, year=year_key, msp_qtl=value))
                    inserted += 1
                elif row.msp_qtl != value:
                    row.msp_qtl = value
                    updated += 1
        db.commit()
    return inserted, updated, no_msp


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_CSV
    inserted, updated, no_msp = load(path)
    print(
        f"inserted={inserted} updated={updated} no_msp={no_msp} source={path}"
    )


if __name__ == "__main__":
    main()
