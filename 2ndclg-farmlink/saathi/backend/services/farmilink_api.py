import httpx
from typing import Optional
from ..config import settings
from ..services.logging import logger


class FarmilinkAPIError(Exception):
    def __init__(self, message: str, status_code: int = 500, error_code: Optional[str] = None):
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        super().__init__(self.message)


class FarmilinkAPIClient:
    """Typed HTTP client for the Farmilink Express backend.

    All methods return the parsed JSON body. Errors are raised as
    ``FarmilinkAPIError`` so tool handlers can convert them into structured
    ``{"success": False, ...}`` results for the LLM.
    """

    def __init__(self, base_url: str, api_key: str):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self._client = httpx.AsyncClient(timeout=30.0)

    def _headers(self, user_token: Optional[str] = None) -> dict:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["X-API-Key"] = self.api_key
        if user_token:
            headers["Authorization"] = f"Bearer {user_token}"
        return headers

    async def close(self):
        await self._client.aclose()

    async def _request(self, method: str, path: str, user_token: Optional[str] = None, **kwargs):
        url = f"{self.base_url}{path}"
        headers = self._headers(user_token)
        try:
            resp = await self._client.request(method, url, headers=headers, **kwargs)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPStatusError as e:
            logger.error(f"Farmilink API error: {e.response.status_code} {e.response.text[:300]}")
            try:
                body = e.response.json()
            except Exception:
                body = {}
            code = body.get("errorCode") or e.response.headers.get("X-Error-Code")
            msg = body.get("message") or f"API error: {e.response.status_code}"
            raise FarmilinkAPIError(message=msg, status_code=e.response.status_code, error_code=code)
        except httpx.RequestError as e:
            logger.error(f"Farmilink API request failed: {e}")
            raise FarmilinkAPIError(message="Farmilink backend unreachable", status_code=502)

    @staticmethod
    def _unwrap(data):
        return data.get("data", data) if isinstance(data, dict) else data

    # ------------------------------------------------------------------ auth
    async def get_user_profile(self, user_token: str) -> dict:
        return self._unwrap(await self._request("GET", "/auth/me", user_token=user_token))

    # ------------------------------------------------------------- market
    async def get_market_prices(
        self, commodity: str, state: Optional[str] = None,
        market: Optional[str] = None, user_token: Optional[str] = None,
    ) -> dict:
        params = {"commodity": commodity}
        if state:
            params["state"] = state
        if market:
            params["market"] = market
        data = await self._request("GET", "/mandi/prices", user_token=user_token, params=params)
        return self._unwrap(data)

    async def get_demand_forecast(
        self, crop: str, region: Optional[str] = None, period: str = "14d",
        user_token: Optional[str] = None,
    ) -> dict:
        payload = {"cropName": crop, "region": region, "period": period}
        data = await self._request("POST", "/ai/demand", user_token=user_token, json=payload)
        return self._unwrap(data)

    async def get_price_prediction(
        self, crop: str, region: Optional[str] = None, quality: Optional[str] = None,
        user_token: Optional[str] = None,
    ) -> dict:
        payload = {"cropName": crop, "region": region, "quality": quality}
        data = await self._request("POST", "/ai/price", user_token=user_token, json=payload)
        return self._unwrap(data)

    # ---------------------------------------------------------- marketplace
    async def search_marketplace(self, query: dict, user_token: Optional[str] = None) -> dict:
        params = {k: v for k, v in query.items() if v is not None}
        data = await self._request("GET", "/marketplace/listings", user_token=user_token, params=params)
        return self._unwrap(data)

    async def get_marketplace_listing(self, listing_id: str, user_token: Optional[str] = None) -> dict:
        data = await self._request("GET", f"/marketplace/listings/{listing_id}", user_token=user_token)
        return self._unwrap(data)

    # ------------------------------------------------------------- directory
    async def search_buyers(self, query: dict, user_token: Optional[str] = None) -> dict:
        params = {k: v for k, v in query.items() if v is not None}
        data = await self._request("GET", "/buyer/suppliers", user_token=user_token, params=params)
        return self._unwrap(data)

    async def search_fpos(self, query: dict, user_token: Optional[str] = None) -> dict:
        profile = await self.get_user_profile(user_token or "")
        role = profile.get("role") if isinstance(profile, dict) else None
        if role != "ADMIN":
            raise FarmilinkAPIError(
                "FPO directory search is restricted until a public FPO endpoint exists",
                status_code=403,
                error_code="FORBIDDEN",
            )
        params = {k: v for k, v in query.items() if v is not None}
        params["role"] = "FPO"
        data = await self._request("GET", "/admin/users", user_token=user_token, params=params)
        return self._unwrap(data)

    # -------------------------------------------------------------- listings
    async def create_produce(self, payload: dict, user_token: str) -> dict:
        data = await self._request("POST", "/farmer/produce", user_token=user_token, json=payload)
        return self._unwrap(data)

    async def update_produce(self, produce_id: str, payload: dict, user_token: str) -> dict:
        data = await self._request("PUT", f"/farmer/produce/{produce_id}", user_token=user_token, json=payload)
        return self._unwrap(data)

    async def delete_produce(self, produce_id: str, user_token: str) -> dict:
        data = await self._request("DELETE", f"/farmer/produce/{produce_id}", user_token=user_token)
        return self._unwrap(data)

    async def publish_produce(self, produce_id: str, user_token: str) -> dict:
        data = await self._request("POST", f"/farmer/produce/{produce_id}/publish", user_token=user_token)
        return self._unwrap(data)

    async def get_my_produce(self, user_token: str) -> dict:
        data = await self._request("GET", "/farmer/produce", user_token=user_token)
        return self._unwrap(data)

    # --------------------------------------------------------------- orders
    async def get_orders(self, user_token: str, role: str = "FARMER", status: Optional[str] = None, limit: int = 10) -> dict:
        path = "/orders"
        params = {"limit": limit}
        if status:
            params["status"] = status
        data = await self._request("GET", path, user_token=user_token, params=params)
        return self._unwrap(data)

    async def get_order(self, order_id: str, user_token: str, role: str = "FARMER") -> dict:
        data = await self._request("GET", f"/orders/{order_id}", user_token=user_token)
        return self._unwrap(data)

    async def place_order(self, payload: dict, user_token: str) -> dict:
        data = await self._request("POST", "/orders", user_token=user_token, json=payload)
        return self._unwrap(data)

    async def cancel_order(self, order_id: str, user_token: str) -> dict:
        data = await self._request("POST", f"/orders/{order_id}/cancel", user_token=user_token)
        return self._unwrap(data)

    # -------------------------------------------------------------- payments
    async def get_payments(self, user_token: str) -> dict:
        data = await self._request("GET", "/payments", user_token=user_token)
        return self._unwrap(data)

    async def get_payment(self, payment_id: str, user_token: str) -> dict:
        data = await self._request("GET", f"/payments/{payment_id}", user_token=user_token)
        return self._unwrap(data)

    async def initiate_payment(self, payment_id: str, user_token: str) -> dict:
        data = await self._request("POST", f"/payments/{payment_id}/initiate", user_token=user_token)
        return self._unwrap(data)

    # --------------------------------------------------------------- schemes
    async def search_schemes(self, query: dict, user_token: Optional[str] = None) -> dict:
        params = {k: v for k, v in query.items() if v is not None}
        data = await self._request("GET", "/schemes", user_token=user_token, params=params)
        return self._unwrap(data)

    # --------------------------------------------------------- notifications
    async def get_notifications(self, user_token: str) -> dict:
        data = await self._request("GET", "/notifications", user_token=user_token)
        return self._unwrap(data)

    # --------------------------------------------------------- traceability
    async def get_traceability(self, batch_id: Optional[str] = None, produce_id: Optional[str] = None,
                               user_token: Optional[str] = None) -> dict:
        if batch_id:
            data = await self._request("GET", f"/traceability/{batch_id}", user_token=user_token)
            return self._unwrap(data)
        params = {}
        if produce_id:
            params["produceId"] = produce_id
        data = await self._request("GET", "/traceability", user_token=user_token, params=params)
        return self._unwrap(data)

    # --------------------------------------------------------------- quality
    async def analyze_quality(self, produce_id: Optional[str] = None, image_url: Optional[str] = None,
                              user_token: Optional[str] = None) -> dict:
        payload = {"produceId": produce_id, "imageUrl": image_url}
        data = await self._request("POST", "/ai/quality", user_token=user_token, json=payload)
        return self._unwrap(data)

    # ---------------------------------------------------------------- health
    async def health_check(self) -> dict:
        return await self._request("GET", "/health")


api_client = FarmilinkAPIClient(
    base_url=settings.farmilink_api_url,
    api_key=settings.farmilink_api_key,
)
