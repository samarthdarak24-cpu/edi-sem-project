from ..services.farmilink_api import api_client, FarmilinkAPIError
from ..services.logging import logger
from ._auth import get_role, require_auth


async def search_products(crop: str | None = None, location: str | None = None, min_quantity: float | None = None, max_price: float | None = None, quality: str | None = None, limit: int = 5, session_id: str = "") -> dict:
    query = {"crop": crop, "location": location, "minQty": min_quantity, "maxPrice": max_price, "quality": quality, "limit": limit}
    try:
        result = await api_client.search_marketplace(query)
        listings = result.get("listings", [])
        if not listings:
            return {"success": True, "message": "No matching listings found", "listings": [], "ui_action": None}
        return {"success": True, "message": f"Found {len(listings)} listings", "listings": listings, "ui_action": None}
    except FarmilinkAPIError as e:
        logger.error(f"search_marketplace failed: {e.message}")
        return {"success": False, "error": str(e.message), "listings": [], "ui_action": None}


async def search_marketplace(crop: str | None = None, location: str | None = None, min_quantity: float | None = None, max_price: float | None = None, quality: str | None = None, limit: int = 5, session_id: str = "") -> dict:
    return await search_products(crop, location, min_quantity, max_price, quality, limit, session_id)


async def search_buyers(crop: str | None = None, location: str | None = None, session_id: str = "") -> dict:
    user_token, error = require_auth(session_id)
    if error:
        return error
    if get_role(session_id) != "BUYER":
        return {"success": False, "error": "Buyer search is available from a buyer account.", "ui_action": None}
    try:
        result = await api_client.search_buyers({"crop": crop, "location": location}, user_token=user_token)
        suppliers = result.get("suppliers", []) if isinstance(result, dict) else []
        return {"success": True, "message": f"Found {len(suppliers)} matching suppliers", "data": result, "ui_action": None}
    except FarmilinkAPIError as e:
        logger.error(f"search_buyers failed: {e.message}")
        return {"success": False, "error": e.message, "ui_action": None}


async def search_fpos(state: str | None = None, session_id: str = "") -> dict:
    user_token, error = require_auth(session_id)
    if error:
        return error
    try:
        result = await api_client.search_fpos({"state": state}, user_token=user_token)
        users = result.get("users", []) if isinstance(result, dict) else []
        return {"success": True, "message": f"Found {len(users)} FPOs", "data": result, "ui_action": None}
    except FarmilinkAPIError as e:
        logger.error(f"search_fpos failed: {e.message}")
        return {"success": False, "error": e.message, "ui_action": None}


async def create_listing(crop: str, quantity: float, unit: str = "KG", location: str = "", availability_date: str | None = None, quality: str | None = None, expected_price: float | None = None, confirm: bool = False, session_id: str = "") -> dict:
    if not confirm:
        return {
            "success": False,
            "error": "Confirmation required before creating a listing",
            "ui_action": {"type": "open_modal", "target": "order-confirm"},
        }
    user_token, error = require_auth(session_id)
    if error:
        return error
    payload = {
        "cropName": crop,
        "quantity": quantity,
        "unit": unit,
        "location": location,
        "availableFrom": availability_date,
        "qualityGrade": quality,
        "expectedPrice": expected_price,
        "status": "ACTIVE",
    }
    try:
        result = await api_client.create_produce(payload, user_token=user_token)
        return {"success": True, "message": "Listing created successfully", "data": result, "ui_action": {"type": "navigate", "target": "my-listings"}}
    except FarmilinkAPIError as e:
        logger.error(f"create_listing failed: {e.message}")
        return {"success": False, "error": f"Listing failed: {e.message}", "ui_action": None}


async def create_produce_listing(crop: str, quantity: float, unit: str, location: str, availability_date: str | None = None, quality: str | None = None, expected_price: float | None = None, session_id: str = "") -> dict:
    return await create_listing(crop, quantity, unit, location, availability_date, quality, expected_price, confirm=True, session_id=session_id)


async def update_listing(listing_id: str, expected_price: float | None = None, quantity: float | None = None, location: str | None = None, quality: str | None = None, confirm: bool = False, session_id: str = "") -> dict:
    if not confirm:
        return {"success": False, "error": "Confirmation required before updating a listing", "ui_action": None}
    user_token, error = require_auth(session_id)
    if error:
        return error
    payload = {
        k: v for k, v in {
            "expectedPrice": expected_price,
            "quantity": quantity,
            "location": location,
            "qualityGrade": quality,
        }.items() if v is not None
    }
    try:
        result = await api_client.update_produce(listing_id, payload, user_token=user_token)
        return {"success": True, "message": "Listing updated successfully", "data": result, "ui_action": {"type": "navigate", "target": "my-listings"}}
    except FarmilinkAPIError as e:
        logger.error(f"update_listing failed: {e.message}")
        return {"success": False, "error": f"Listing update failed: {e.message}", "ui_action": None}


async def delete_listing(listing_id: str, confirm: bool = False, session_id: str = "") -> dict:
    """Delete one of the user's own produce listings.

    The caller (LLM) is expected to resolve the listing id first via
    ``search_products`` / ``get_my_produce`` (e.g. "delete my potato listing"
    -> find the potato listing id, then call this with confirm=True).
    """
    if not confirm:
        return {
            "success": False,
            "error": "Confirmation required before deleting a listing",
            "ui_action": {"type": "open_modal", "target": "confirm-delete"},
        }
    user_token, error = require_auth(session_id)
    if error:
        return error
    try:
        await api_client.delete_produce(listing_id, user_token=user_token)
        return {
            "success": True,
            "message": "Listing deleted successfully",
            "ui_action": {"type": "navigate", "target": "my-listings"},
        }
    except FarmilinkAPIError as e:
        logger.error(f"delete_listing failed: {e.message}")
        return {"success": False, "error": f"Listing deletion failed: {e.message}", "ui_action": None}


