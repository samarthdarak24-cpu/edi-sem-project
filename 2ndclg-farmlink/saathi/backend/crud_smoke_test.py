import asyncio
import json
import os
import sys
import time

# Make `backend` importable while keeping cwd=saathi/backend so .env loads.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import httpx
from backend.tools.marketplace import create_listing, search_products, update_listing, delete_listing
from backend.services.session import session_manager
from backend.services.farmilink_api import api_client

BASE = "http://localhost:3001/api"


def extract_id(obj):
    if isinstance(obj, dict):
        for key in ("id", "produceId", "listingId"):
            if obj.get(key):
                return obj[key]
        if isinstance(obj.get("data"), dict):
            return extract_id(obj["data"])
    return None


async def main():
    email = f"crudtest_{int(time.time())}@example.com"
    pw = "Testpass123"

    async with httpx.AsyncClient(timeout=30, verify=False) as c:
        r = await c.post(f"{BASE}/auth/register", json={
            "name": "CRUD Test Farmer", "email": email, "phone": "9999999999",
            "password": pw, "role": "FARMER",
            "village": "TestVillage", "district": "TestDist", "state": "TestState",
        })
        print(f"[register] {r.status_code} {r.text[:160]}")
        # Login (register may already exist across runs; login either way)
        r = await c.post(f"{BASE}/auth/login", json={"email": email, "password": pw})
        print(f"[login]    {r.status_code} {r.text[:160]}")
        body = r.json()
        token = (body.get("data") or {}).get("token") or body.get("token")
    if not token:
        print("NO TOKEN -> abort"); return

    s = session_manager.create(role="FARMER")
    s.user_token = token
    sid = s.id
    print(f"[session]  {sid}")

    # CREATE
    cr = await create_listing(crop="tomato", quantity=500, unit="KG",
                              location="TestVillage", expected_price=2800,
                              confirm=True, session_id=sid)
    print(f"[CREATE]   {json.dumps(cr, default=str)[:300]}")
    lid = extract_id(cr.get("data")) if cr.get("success") else None
    if not lid:
        # try nested
        lid = extract_id(cr)

    # READ
    sr = await search_products(crop="tomato", session_id=sid)
    print(f"[READ-s]   {json.dumps(sr, default=str)[:200]}")
    me = await api_client.get_my_produce(user_token=token)
    print(f"[READ-me]  {json.dumps(me, default=str)[:200]}")

    # UPDATE
    if lid:
        ur = await update_listing(listing_id=lid, expected_price=3000,
                                  quantity=600, confirm=True, session_id=sid)
        print(f"[UPDATE]   {json.dumps(ur, default=str)[:300]}")
    else:
        print("[UPDATE]   skipped (no listing id)")

    # DELETE via the voice tool (delete_listing) — the path the LLM would use
    if lid:
        dr = await delete_listing(listing_id=lid, confirm=True, session_id=sid)
        print(f"[DELETE]   {json.dumps(dr, default=str)[:300]}")
    else:
        print("[DELETE]   skipped (no listing id)")

    await api_client.close()
    session_manager.remove(sid)
    print("DONE")


if __name__ == "__main__":
    asyncio.run(main())
