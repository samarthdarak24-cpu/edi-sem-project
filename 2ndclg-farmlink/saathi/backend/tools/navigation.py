from ..services.farmilink_api import FarmilinkAPIError
from ..services.logging import logger
from ..services.session import session_manager


def navigate_to_page(page: str, session_id: str) -> dict:
    valid_pages = [
        "home", "login", "signup", "farmer-dashboard", "fpo-dashboard",
        "buyer-dashboard", "marketplace", "marketplace-search", "create-listing",
        "my-listings", "orders", "demand-insights", "price-insights",
        "quality-check", "traceability", "government-schemes", "profile", "settings",
    ]
    if page not in valid_pages:
        return {"success": False, "error": f"Invalid page: {page}", "ui_action": None}
    return {
        "success": True,
        "message": f"Navigating to {page}",
        "ui_action": {"type": "navigate", "target": page},
    }


def open_marketplace_search(query: str, session_id: str) -> dict:
    return {
        "success": True,
        "message": f"Opening marketplace search for {query}",
        "ui_action": {"type": "open_search", "target": "marketplace", "query": query},
    }


def open_dashboard(session_id: str) -> dict:
    session = session_manager.get(session_id)
    if not session:
        return {"success": False, "error": "Session not found", "ui_action": None}
    role = session.role or "farmer"
    page = f"{role}-dashboard"
    return {
        "success": True,
        "message": f"Opening {role} dashboard",
        "ui_action": {"type": "navigate", "target": page},
    }


def fill_field(field_id: str, value: str, session_id: str) -> dict:
    allowed_fields = ["crop", "quantity", "location", "availabilityDate", "quality", "expectedPrice", "name", "phone", "email"]
    if field_id not in allowed_fields:
        return {"success": False, "error": f"Field {field_id} not allowed", "ui_action": None}
    return {
        "success": True,
        "message": f"Filling {field_id} with {value}",
        "ui_action": {"type": "fill_field", "field": field_id, "value": value},
    }


def open_modal(modal_id: str, session_id: str) -> dict:
    allowed_modals = ["product-detail", "quote-request", "quality-upload", "order-confirm"]
    if modal_id not in allowed_modals:
        return {"success": False, "error": f"Modal {modal_id} not allowed", "ui_action": None}
    return {
        "success": True,
        "message": f"Opening modal {modal_id}",
        "ui_action": {"type": "open_modal", "target": modal_id},
    }


