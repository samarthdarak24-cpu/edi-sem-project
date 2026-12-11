from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger
from ._auth import get_role, require_auth


async def get_orders(status: str | None = None, limit: int = 10, session_id: str = "") -> dict:
    user_token, error = require_auth(session_id)
    if error:
        return error
    try:
        result = await api_client.get_orders(user_token=user_token, role=get_role(session_id) or "FARMER", status=status, limit=limit)
        orders = result.get("orders", []) if isinstance(result, dict) else []
        return {"success": True, "message": f"Found {len(orders)} orders", "data": result, "ui_action": {"type": "navigate", "target": "orders"}}
    except FarmilinkAPIError as e:
        logger.error(f"get_orders failed: {e.message}")
        return {"success": False, "error": "Orders unavailable or access denied", "ui_action": None}


async def get_order_status(order_id: str, session_id: str = "") -> dict:
    user_token, error = require_auth(session_id)
    if error:
        return error
    try:
        result = await api_client.get_order(order_id, user_token=user_token, role=get_role(session_id) or "FARMER")
        return {
            "success": True,
            "message": f"Order {order_id} status: {result.get('status', 'UNKNOWN')}",
            "data": result,
            "ui_action": None,
        }
    except FarmilinkAPIError as e:
        logger.error(f"get_order_status failed: {e.message}")
        return {"success": False, "error": "Order not found or access denied", "ui_action": None}


async def cancel_order(order_id: str, confirm: bool = False, session_id: str = "") -> dict:
    if not confirm:
        return {
            "success": False,
            "error": "Confirmation required before cancellation",
            "ui_action": {"type": "open_modal", "target": "order-confirm", "order_id": order_id},
        }
    user_token, error = require_auth(session_id)
    if error:
        return error
    try:
        result = await api_client.cancel_order(order_id, user_token=user_token)
        return {"success": True, "message": f"Order {order_id} cancelled successfully", "data": result, "ui_action": None}
    except FarmilinkAPIError as e:
        logger.error(f"cancel_order failed: {e.message}")
        return {"success": False, "error": f"Cancellation failed: {e.message}", "ui_action": None}


async def create_order(produce_id: str, quantity: float, delivery_location: str, delivery_address: str | None = None, notes: str | None = None, confirm: bool = False, session_id: str = "") -> dict:
    if not confirm:
        return {"success": False, "error": "Confirmation required before placing an order", "ui_action": {"type": "open_modal", "target": "order-confirm"}}
    user_token, error = require_auth(session_id)
    if error:
        return error
    if get_role(session_id) != "BUYER":
        return {"success": False, "error": "Only buyers can place orders.", "ui_action": None}
    payload = {
        "produceId": produce_id,
        "quantity": quantity,
        "deliveryLocation": delivery_location,
        "deliveryAddress": delivery_address,
        "notes": notes,
    }
    try:
        result = await api_client.place_order(payload, user_token=user_token)
        return {"success": True, "message": "Order placed successfully", "data": result, "ui_action": {"type": "navigate", "target": "orders"}}
    except FarmilinkAPIError as e:
        logger.error(f"create_order failed: {e.message}")
        return {"success": False, "error": f"Order failed: {e.message}", "ui_action": None}


