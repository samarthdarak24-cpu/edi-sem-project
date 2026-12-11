from pydantic import BaseModel
from typing import Optional


class MarketplaceListing(BaseModel):
    id: str
    crop_name: str
    quantity: float
    unit: str
    location: Optional[str] = None
    quality_grade: Optional[str] = None
    expected_price: Optional[float] = None
    farmer_name: Optional[str] = None
    farmer_location: Optional[str] = None
    status: str


class BuyerMatch(BaseModel):
    id: str
    business_name: Optional[str] = None
    required_quantity: float
    location: Optional[str] = None
    requirements: Optional[str] = None


class PriceInfo(BaseModel):
    crop: str
    region: str
    mandi: str
    price: float
    unit: str
    date: str


class DemandForecastInfo(BaseModel):
    crop_name: str
    region: str
    current_demand: int
    predicted_demand: int
    percentage_change: float
    confidence: float
    forecast_period: str


class OrderInfo(BaseModel):
    id: str
    status: str
    total_amount: float
    delivery_location: str
    created_at: str
    items: list[dict] = []
    status_history: list[dict] = []


class QualityResult(BaseModel):
    id: str
    grade: str
    score: int
    color: Optional[str] = None
    size: Optional[str] = None
    defects: Optional[str] = None
    confidence: float
    model_version: str
