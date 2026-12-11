from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger


async def get_market_prices(crop: str, location: str | None = None, state: str | None = None, session_id: str = "") -> dict:
    try:
        result = await api_client.get_market_prices(crop, state=state, market=location)
        prices = result.get("prices", []) if isinstance(result, dict) else []
        if not prices:
            return {"success": False, "error": "No live price data available", "ui_action": None}
        first = prices[0]
        price = first.get("modalPrice") or first.get("price") or first.get("minPrice")
        market = first.get("market") or location or state or "your area"
        return {
            "success": True,
            "message": f"{crop} price in {market} is {price} per quintal",
            "data": result,
            "ui_action": None,
        }
    except FarmilinkAPIError as e:
        logger.error(f"get_market_prices failed: {e.message}")
        return {"success": False, "error": "Price data unavailable right now", "ui_action": None}


async def get_current_price(crop: str, location: str | None = None, session_id: str = "") -> dict:
    return await get_market_prices(crop=crop, location=location, session_id=session_id)


async def get_fair_price_prediction(crop: str, location: str | None = None, quality: str | None = None, session_id: str = "") -> dict:
    try:
        result = await api_client.get_price_prediction(crop, location, quality)
        predicted = result.get("predictedPrice") or result.get("predictedFairPrice")
        current = result.get("currentPrice")
        return {
            "success": True,
            "message": f"Fair price prediction for {crop}: {predicted} (current market: {current})",
            "data": result,
            "ui_action": None,
        }
    except FarmilinkAPIError as e:
        logger.error(f"predict_price failed: {e.message}")
        return {"success": False, "error": "Price prediction unavailable right now", "ui_action": None}


async def predict_price(crop: str, location: str | None = None, quality: str | None = None, session_id: str = "") -> dict:
    return await get_fair_price_prediction(crop=crop, location=location, quality=quality, session_id=session_id)


