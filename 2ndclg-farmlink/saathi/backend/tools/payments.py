from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger
from ._auth import require_auth


async def get_payment_status(payment_id: str | None = None, order_id: str | None = None, session_id: str = "") -> dict:
    user_token, error = require_auth(session_id)
    if error:
        return error
    try:
        if payment_id:
            result = await api_client.get_payment(payment_id, user_token=user_token)
            return {
                "success": True,
                "message": f"Payment {payment_id} status: {result.get('status', 'UNKNOWN')}",
                "data": result,
                "ui_action": None,
            }
        result = await api_client.get_payments(user_token=user_token)
        payments = result.get("payments", []) if isinstance(result, dict) else []
        if order_id:
            payments = [p for p in payments if p.get("orderId") == order_id]
        return {
            "success": True,
            "message": f"Found {len(payments)} payment records",
            "data": {"payments": payments},
            "ui_action": None,
        }
    except FarmilinkAPIError as e:
        logger.error(f"get_payment_status failed: {e.message}")
        return {"success": False, "error": "Payment status unavailable or access denied", "ui_action": None}

