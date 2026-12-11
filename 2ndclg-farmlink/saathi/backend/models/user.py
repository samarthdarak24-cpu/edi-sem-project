from pydantic import BaseModel
from typing import Optional


class User(BaseModel):
    id: str
    email: str
    name: str
    role: str
    status: str
    farmer_profile: Optional[dict] = None
    buyer_profile: Optional[dict] = None
    fpo: Optional[dict] = None
