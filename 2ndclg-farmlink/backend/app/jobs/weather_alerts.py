"""E-01 nightly weather/drought alert job.

Fetches the 14-day rainfall forecast from Open-Meteo (free, no API key),
compares it with a documented district-normal baseline and creates in-app
alerts for farmers/FPOs in that district through the notifications helper.
"""
import httpx

from ..db import SessionLocal
from ..modules.notifications import create_weather_alerts
from .ingest_weather import DISTRICTS

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
# Illustrative 14-day normals, calibrated for the demo districts. Override
# with a district rainfall climatology before production use.
NORMAL_14D_RAINFALL_MM = {"Pune": 100.0, "Nashik": 80.0, "Bengaluru": 120.0}
DEFAULT_NORMAL_14D_RAINFALL_MM = 100.0
DAYS = 14


def forecast_rainfall(district: str, lat: float, lon: float, days: int = DAYS) -> float:
    """Total forecast precipitation (mm) for ``days`` days at a district."""
    response = httpx.get(
        FORECAST_URL,
        params={
            "latitude": lat,
            "longitude": lon,
            "daily": "precipitation_sum",
            "forecast_days": min(days, 16),
            "timezone": "Asia/Kolkata",
        },
        timeout=60,
    )
    response.raise_for_status()
    daily = response.json()["daily"]["precipitation_sum"]
    return float(sum(value or 0.0 for value in daily[:days]))


def run(districts: dict[str, tuple[float, float]] | None = None) -> list[dict]:
    """Create alerts for each district; returns one outcome per district."""
    outcomes: list[dict] = []
    with SessionLocal() as db:
        for district, (lat, lon) in (districts or DISTRICTS).items():
            rainfall = forecast_rainfall(district, lat, lon)
            normal = NORMAL_14D_RAINFALL_MM.get(district, DEFAULT_NORMAL_14D_RAINFALL_MM)
            outcome = create_weather_alerts(db, district, rainfall, normal, DAYS)
            outcomes.append(
                {
                    "district": district,
                    "forecast_mm": round(rainfall, 1),
                    "normal_mm": normal,
                    **outcome,
                }
            )
        db.commit()
    return outcomes


if __name__ == "__main__":
    for outcome in run():
        print(outcome)
