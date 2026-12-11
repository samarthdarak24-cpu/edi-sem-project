"""Ingest district weather from Open-Meteo (free, no key)."""
import datetime as dt

import httpx

from ..db import SessionLocal
from ..models import WeatherDaily

DISTRICTS = {"Pune": (18.52, 73.86), "Nashik": (19.06, 73.79), "Bengaluru": (12.97, 77.59)}


def run(days: int = 7) -> int:
    today = dt.date.today()
    inserted = 0
    with SessionLocal() as db:
        for district, (lat, lon) in DISTRICTS.items():
            params = {
                "latitude": lat,
                "longitude": lon,
                "daily": "precipitation_sum,temperature_2m_mean",
                "past_days": days,
                "forecast_days": 1,
                "timezone": "Asia/Kolkata",
            }
            response = httpx.get("https://api.open-meteo.com/v1/forecast", params=params, timeout=60)
            response.raise_for_status()
            daily = response.json()["daily"]
            for date_str, rain, temp in zip(daily["time"], daily["precipitation_sum"], daily["temperature_2m_mean"]):
                exists = db.query(WeatherDaily).filter(WeatherDaily.district == district, WeatherDaily.date == date_str).first()
                if exists:
                    continue
                db.add(
                    WeatherDaily(
                        district=district,
                        date=date_str,
                        rainfall_mm=float(rain or 0),
                        temp_mean_c=float(temp or 0),
                    )
                )
                inserted += 1
        db.commit()
    return inserted


if __name__ == "__main__":
    print(f"inserted={run()}")
