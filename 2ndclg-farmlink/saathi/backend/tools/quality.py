from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger
from ._auth import get_user_token


async def analyze_quality(produce_id: str | None = None, image_url: str | None = None, session_id: str = "") -> dict:
    try:
        result = await api_client.analyze_quality(produce_id, image_url, user_token=get_user_token(session_id))
        grade = result.get("grade", "N/A")
        score = result.get("score", 0)
        return {
            "success": True,
            "message": f"Quality assessment: Grade {grade}, score {score}",
            "data": result,
            "ui_action": {"type": "navigate", "target": "quality-check"},
        }
    except FarmilinkAPIError as e:
        logger.error(f"analyze_quality failed: {e.message}")
        return {"success": False, "error": "Quality analysis unavailable right now", "ui_action": None}


