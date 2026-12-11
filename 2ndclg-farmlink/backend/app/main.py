import json
import logging
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi import _rate_limit_exceeded_handler

from .config import settings
from .limiting import limiter
from .modules import (
    admin,
    analytics,
    assistant,
    auth,
    compat,
    fpo,
    invoices,
    grievance,
    iot,
    ledger,
    marketplace,
    notifications,
    orders,
    payments,
    profiles,
    quality,
    sms,
    uploads,
    voice,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("kisannexus")

app = FastAPI(title="KisanNexus API", version="1.0.0", docs_url="/api/docs")


@app.on_event("startup")
def ensure_tables():
    """Create any missing tables (e.g. aggregation_batches added after initial DB setup)."""
    from sqlalchemy import inspect, text

    from .db import Base, engine
    from . import models  # noqa: F401 - register all mappers
    Base.metadata.create_all(bind=engine)
    # Lightweight additive migration for columns introduced after the first deploy.
    # create_all() never alters existing tables, so add the optional U-11 column here.
    inspector = inspect(engine)
    if "users" in inspector.get_table_names():
        columns = {column["name"] for column in inspector.get_columns("users")}
        if "is_shg_member" not in columns:
            with engine.begin() as connection:
                connection.execute(
                    text(
                        "ALTER TABLE users ADD COLUMN is_shg_member "
                        "BOOLEAN NOT NULL DEFAULT FALSE"
                    )
                )


app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)


@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    request.state.request_id = request_id
    logger.info(
        json.dumps(
            {
                "event": "request",
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
            }
        )
    )
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    logger.exception(json.dumps({"event": "error", "request_id": getattr(request.state, "request_id", None)}))
    return JSONResponse(
        status_code=500,
        content={"error": "internal_error", "request_id": getattr(request.state, "request_id", None)},
    )


for module in (
    auth,
    compat,
    analytics,
    invoices,
    marketplace,
    orders,
    payments,
    quality,
    fpo,
    ledger,
    grievance,
    assistant,
    admin,
    notifications,
    iot,
    profiles,
    sms,
    uploads,
    voice,
):
    app.include_router(module.router)


@app.get("/health")
@app.get("/api/health")
def health():
    return {"status": "ok", "service": "kisannexus-backend"}
