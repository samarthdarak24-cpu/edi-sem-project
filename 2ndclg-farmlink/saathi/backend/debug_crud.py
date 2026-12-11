import asyncio
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import httpx
from backend.tools.marketplace import create_listing
from backend.services.session import session_manager
from backend.services.farmilink_api import api_client

BASE = "http://localhost:3001/api"


async def main():
    email = f"dbg_{int(time.time())}@example.com"
    async with httpx.AsyncClient(timeout=30, verify=False) as c:
        await c.post(f"{BASE}/auth/register", json={
            "name": "DBG", "email": email, "phone": "9999999999",
            "password": "Testpass123", "role": "FARMER",
            "village": "V", "district": "D", "state": "S"})
        r = await c.post(f"{BASE}/auth/login", json={"email": email, "password": "Testpass123"})
        token = (r.json().get("data") or {}).get("token") or r.json().get("token")
    print("TOKEN", token[:12] if token else None)

    # Patch create_produce to reveal the exact payload sent to the server.
    orig = api_client.create_produce
    async def spy(payload, user_token):
        print("PAYLOAD SENT ->", payload)
        return await orig(payload, user_token)
    api_client.create_produce = spy

    s = session_manager.create(role="FARMER")
    s.user_token = token
    cr = await create_listing(crop="tomato", quantity=500, unit="KG",
                              location="TestVillage", expected_price=2800,
                              confirm=True, session_id=s.id)
    print("CREATE RESULT ->", cr)


asyncio.run(main())
