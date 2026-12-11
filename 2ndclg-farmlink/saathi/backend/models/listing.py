from pydantic import BaseModel, Field
from typing import Optional


class ListingCreate(BaseModel):
    crop: str
    quantity: float
    unit: str = "KG"
    location: str
    availability_date: Optional[str] = None
    quality: Optional[str] = None
    expected_price: Optional[float] = None


class MarketplaceSearch(BaseModel):
    crop: Optional[str] = None
    location: Optional[str] = None
    min_quantity: Optional[float] = None
    max_price: Optional[float] = None
    quality: Optional[str] = None
    page: int = 1
    limit: int = 10


class OrderStatusQuery(BaseModel):
    order_id: str


class CancelOrderRequest(BaseModel):
    order_id: str
    confirm: bool = False


class PriceQuery(BaseModel):
    crop: str
    location: Optional[str] = None


class DemandQuery(BaseModel):
    crop: str
    location: Optional[str] = None
    period: str = "14d"


class QualityCheckRequest(BaseModel):
    produce_id: Optional[str] = None
    image_url: Optional[str] = None


class TraceabilityQuery(BaseModel):
    batch_id: Optional[str] = None
    produce_id: Optional[str] = None


class SchemeQuery(BaseModel):
    crop: Optional[str] = None
    state: Optional[str] = None
    farmer_type: Optional[str] = None
