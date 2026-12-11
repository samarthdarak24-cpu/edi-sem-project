from fastapi import FastAPI

from . import advisory, chat, forecast, fraud, pricing

app = FastAPI(title="KisanNexus ML Service", version="1.0.0")

for module in (forecast, pricing, chat, advisory, fraud):
    app.include_router(module.router)

# Quality grading needs torch/torchvision. Those are optional for local dev
# (and may be unavailable on a machine without the CV stack), so the rest of
# the service — including /price/fair and /ml/forecast — must still boot.
try:
    from . import quality
except Exception as exc:  # noqa: BLE001 - deliberately degrade on missing CV deps
    import logging

    logging.getLogger(__name__).warning("Quality router disabled: %s", exc)
else:
    app.include_router(quality.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "kisannexus-ml-service"}
