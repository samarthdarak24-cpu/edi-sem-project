from typing import Optional

from ..services.session import session_manager, Session


def get_session(session_id: str) -> Optional[Session]:
    if not session_id:
        return None
    return session_manager.get(session_id)


def get_user_token(session_id: str) -> Optional[str]:
    session = get_session(session_id)
    if not session:
        return None
    return session.user_token or session.context.get("user_token")


def get_role(session_id: str) -> Optional[str]:
    session = get_session(session_id)
    return session.role.upper() if session and session.role else None


def require_auth(session_id: str) -> tuple[Optional[str], Optional[dict]]:
    token = get_user_token(session_id)
    if token:
        return token, None
    return None, {
        "success": False,
        "error": "Please log in to continue.",
        "ui_action": {"type": "navigate", "target": "login"},
    }

