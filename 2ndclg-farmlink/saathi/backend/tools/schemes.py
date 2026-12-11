from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger
from ._auth import get_user_token


async def search_schemes(crop: str | None = None, state: str | None = None, farmer_type: str | None = None, session_id: str = "") -> dict:
    user_token = get_user_token(session_id)
    try:
        result = await api_client.search_schemes({"crop": crop, "state": state, "farmerType": farmer_type}, user_token=user_token)
        schemes = result if isinstance(result, list) else result.get("schemes", [])
        if not schemes:
            return {"success": True, "message": "No matching schemes found", "schemes": [], "ui_action": None}
        return {
            "success": True,
            "message": f"Found {len(schemes)} schemes",
            "schemes": schemes,
            "ui_action": {"type": "navigate", "target": "government-schemes"},
        }
    except FarmilinkAPIError as e:
        logger.error(f"search_schemes failed: {e.message}")
        return {"success": False, "error": "Scheme data unavailable right now", "ui_action": None}


