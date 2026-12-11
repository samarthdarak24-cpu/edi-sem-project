"""APScheduler jobs (P-06): mandi daily, weather daily, forecast nightly.

Two extra housekeeping jobs validate the festival calendar and emit the
weather/drought alerts from E-01. ``python -m app.jobs.scheduler --once`` runs
every job once and appends the outcome to ``settings.jobs_log_path`` (default
``reports/jobs.log``); this is the command used for the P-06 evidence.
"""
import argparse
import datetime as dt
import time
from pathlib import Path

import httpx
from apscheduler.schedulers.background import BackgroundScheduler

from ..config import settings
from .ingest_festivals import run as ingest_festivals
from .ingest_mandi import run as ingest_mandi
from .ingest_weather import run as ingest_weather
from .weather_alerts import run as weather_alerts

LOG_PATH = (
    Path(settings.jobs_log_path)
    if settings.jobs_log_path
    else Path(__file__).resolve().parents[3] / "reports" / "jobs.log"
)


def _log(name: str, outcome: str) -> None:
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now(dt.timezone.utc).isoformat()
    with LOG_PATH.open("a", encoding="utf-8") as handle:
        handle.write(f"{stamp} {name} {outcome}\n")


def safe_call(name: str, func) -> None:
    """Run one job, log its outcome and never let a failed job kill the scheduler."""
    try:
        result = func()
        message = f"ok {result}"
        print(f"{name}: {result}")
    except Exception as exc:
        message = f"failed {type(exc).__name__}: {exc}"
        print(f"{name} failed: {exc}")
    _log(name, message[:500])


def refresh_forecast() -> str:
    """Nightly forecast refresh: warm the ML cache for the demo crops."""
    results = []
    for crop in ("Tomato", "Wheat", "Onion", "Potato", "Maize"):
        response = httpx.post(
            f"{settings.ml_service_url}/ml/forecast",
            json={"crop": crop, "market": "Pune", "weeks": 4},
            timeout=30,
        )
        results.append(f"{crop}:{response.status_code}")
    return ",".join(results)


JOBS = (
    ("mandi", ingest_mandi, 20, 0),          # daily 20:00
    ("weather", ingest_weather, 6, 0),       # daily 06:00
    ("forecast", refresh_forecast, 2, 0),    # nightly 02:00
    ("festivals", ingest_festivals, 23, 30), # daily calendar validation
    ("weather_alerts", weather_alerts, 3, 0),# nightly E-01 alerts
)


def run_once() -> None:
    for name, func, _hour, _minute in JOBS:
        safe_call(name, func)


def create_scheduler() -> BackgroundScheduler:
    """Build (but do not start) the APScheduler instance used by ``main``."""
    scheduler = BackgroundScheduler()
    for name, func, hour, minute in JOBS:
        scheduler.add_job(safe_call, "cron", hour=hour, minute=minute, args=[name, func], id=name)
    return scheduler


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true", help="run all jobs once and exit")
    args = parser.parse_args()
    if args.once:
        run_once()
        return

    scheduler = create_scheduler()
    scheduler.start()
    print("scheduler started: mandi 20:00, weather 06:00, forecast 02:00, "
          "festivals 23:30, weather_alerts 03:00")
    try:
        while True:
            time.sleep(60)
    except KeyboardInterrupt:
        scheduler.shutdown()


if __name__ == "__main__":
    main()
