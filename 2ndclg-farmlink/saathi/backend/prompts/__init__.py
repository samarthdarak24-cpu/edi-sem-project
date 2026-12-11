from ..services.logging import logger
from ..services.session import session_manager
from .system_prompt import FARMER_SYSTEM_PROMPT
from .farmer_prompt import FARMER_PROMPT
from .buyer_prompt import BUYER_PROMPT
from .fpo_prompt import FPO_PROMPT


def get_system_prompt(role: str | None = None) -> str:
    if role == "FARMER":
        return f"{FARMER_SYSTEM_PROMPT}\n\n{FARMER_PROMPT}"
    if role == "BUYER":
        return f"{FARMER_SYSTEM_PROMPT}\n\n{BUYER_PROMPT}"
    if role == "FPO":
        return f"{FARMER_SYSTEM_PROMPT}\n\n{FPO_PROMPT}"
    return FARMER_SYSTEM_PROMPT


def get_role_prompt(role: str | None) -> str | None:
    if role == "FARMER":
        return FARMER_PROMPT
    if role == "BUYER":
        return BUYER_PROMPT
    if role == "FPO":
        return FPO_PROMPT
    return None


def build_context_messages(session_id: str) -> list[dict]:
    session = session_manager.get(session_id)
    if not session:
        return []
    return [{"role": m["role"], "content": m["content"]} for m in session.history[-20:]]


