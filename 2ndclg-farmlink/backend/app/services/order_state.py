from datetime import datetime, timezone

from sqlalchemy.orm import Session

from ..models import Order
from .ledger import append

ALLOWED = {
    "CREATED": {"ESCROW_FUNDED", "CANCELLED"},
    "ESCROW_FUNDED": {"DISPATCHED", "REFUNDED"},
    "DISPATCHED": {"DELIVERED", "DISPUTED"},
    "DELIVERED": {"SETTLED", "DISPUTED"},
    "DISPUTED": {"SETTLED", "REFUNDED"},
    "UNDER_REVIEW": {"CREATED", "CANCELLED"},
}


class InvalidTransition(ValueError):
    pass


def transition(db: Session, order: Order, new_status: str, actor_id: str) -> Order:
    if new_status not in ALLOWED.get(order.status, set()):
        raise InvalidTransition(f"{order.status} -> {new_status} not allowed")
    old_status = order.status
    order.status = new_status
    if new_status == "DELIVERED":
        order.delivered_at = datetime.now(timezone.utc)
    append(
        db,
        "ORDER_STATUS",
        {"order_id": order.id, "from": old_status, "to": new_status, "by": actor_id},
    )
    db.flush()
    return order
