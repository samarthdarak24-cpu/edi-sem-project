"""Ingest current mandi prices from data.gov.in into Postgres.

Requires DATA_GOV_IN_API_KEY. Run twice to verify idempotency.
"""
import datetime as dt
import json
from pathlib import Path
import sys

import httpx

from ..config import settings
from ..db import SessionLocal
from ..models import MandiPrice

URL = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"


def fetch(state: str = "Maharashtra", limit: int = 1000, offset: int = 0) -> list[dict]:
    if not settings.data_gov_in_api_key:
        sample_path = Path(__file__).resolve().parent / "data" / "mandi_sample.json"
        if sample_path.exists():
            records = json.loads(sample_path.read_text(encoding="utf-8"))
            return [r for r in records if r.get("state", "").lower() == state.lower()]
        raise RuntimeError("DATA_GOV_IN_API_KEY is not set and no fallback sample found")
    params = {
        "api-key": settings.data_gov_in_api_key,
        "format": "json",
        "limit": limit,
        "offset": offset,
        "filters[state]": state,
    }
    response = httpx.get(URL, params=params, timeout=60)
    response.raise_for_status()
    return response.json().get("records", [])


def run(states: tuple[str, ...] = ("Maharashtra", "Karnataka")) -> int:
    inserted = 0
    with SessionLocal() as db:
        for state in states:
            for record in fetch(state):
                raw_date = record.get("arrival_date", "")
                try:
                    date = dt.datetime.strptime(raw_date, "%d/%m/%Y").date().isoformat()
                except ValueError:
                    continue
                key = (date, record.get("market", ""), record.get("commodity", ""), record.get("variety", ""))
                exists = db.query(MandiPrice).filter(
                    MandiPrice.date == key[0],
                    MandiPrice.market == key[1],
                    MandiPrice.commodity == key[2],
                    MandiPrice.variety == key[3],
                ).first()
                if exists:
                    continue
                db.add(
                    MandiPrice(
                        date=key[0],
                        state=record.get("state", state),
                        district=record.get("district", ""),
                        market=key[1],
                        commodity=key[2],
                        variety=key[3],
                        min_price=float(record.get("min_price") or 0),
                        max_price=float(record.get("max_price") or 0),
                        modal_price=float(record.get("modal_price") or 0),
                    )
                )
                inserted += 1
        db.commit()
    return inserted


if __name__ == "__main__":
    try:
        print(f"inserted={run()}")
    except Exception as exc:
        print(f"Mandi ingest unavailable: {exc}", file=sys.stderr)
        raise SystemExit(2)
