from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger


async def get_demand_forecast(crop: str, location: str | None = None, period: str = "14d", session_id: str = "") -> dict:
    try:
        result = await api_client.get_demand_forecast(crop, location, period)
        pct = result.get("percentageChange", "N/A")
        return {
            "success": True,
            "message": f"Demand forecast for {crop}: {pct}% change expected in next {period}",
            "data": result,
            "ui_action": None,
        }
    except FarmilinkAPIError as e:
        logger.error(f"get_demand_forecast failed: {e.message}")
        return {"success": False, "error": "Demand forecast unavailable right now", "ui_action": None}


async def get_fair_demand_forecast(crop: str, location: str | None = None, period: str = "14d", session_id: str = "") -> dict:
    return await get_demand_forecast(crop=crop, location=location, period=period, session_id=session_id)


