from pydantic import BaseModel
from typing import Optional, List


class OrderItem(BaseModel):
    produce_id: str
    crop_name: str
    quantity: float
    price_per_unit: float
    subtotal: float


class ShipmentEvent(BaseModel):
    status: str
    location: Optional[str] = None
    timestamp: str
    notes: Optional[str] = None


class Shipment(BaseModel):
    status: str
    pickup_location: str
    delivery_location: str
    tracking_number: Optional[str] = None
    carrier: Optional[str] = None
    estimated_delivery: Optional[str] = None
    events: List[ShipmentEvent] = []


class Order(BaseModel):
    id: str
    status: str
    total_amount: float
    delivery_location: str
    created_at: str
    items: List[OrderItem] = []
    shipment: Optional[Shipment] = None
