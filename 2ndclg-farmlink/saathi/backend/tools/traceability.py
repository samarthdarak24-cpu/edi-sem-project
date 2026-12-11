from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger
from ._auth import get_user_token


async def get_traceability(batch_id: str | None = None, produce_id: str | None = None, session_id: str = "") -> dict:
    try:
        result = await api_client.get_traceability(batch_id, produce_id, user_token=get_user_token(session_id))
        if not result:
            return {"success": False, "error": "No traceability records found", "ui_action": None}
        return {"success": True, "message": "Traceability record found", "data": result, "ui_action": {"type": "navigate", "target": "traceability"}}
    except FarmilinkAPIError as e:
        logger.error(f"get_traceability failed: {e.message}")
        return {"success": False, "error": "Traceability data unavailable", "ui_action": None}


