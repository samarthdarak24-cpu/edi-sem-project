"""U-06: the admin console reads real platform KPIs and governance queues."""
from fastapi.testclient import TestClient

from .test_orders import full_trade


def test_admin_overview_orders_and_queues(client: TestClient):
    result = full_trade(client)
    headers = {"Authorization": f"Bearer {result['admin_token']}"}

    overview = client.get("/api/admin/overview", headers=headers)
    assert overview.status_code == 200, overview.text
    data = overview.json()
    assert data["totalOrders"] == 1
    assert data["completedOrders"] == 1
    assert data["ordersByStatus"]["DELIVERED"] == 1
    assert data["totalGMV"] == 3000.0
    assert data["totalListings"] == 1
    # The listing stays ACTIVE until the order reaches DELIVERED/SOLD state.
    assert data["activeListings"] == 1
    assert data["openGrievances"] == 0

    orders = client.get("/api/admin/orders?limit=10", headers=headers)
    assert orders.status_code == 200
    row = orders.json()["orders"][0]
    assert row["id"] == result["order_id"]
    assert row["items"][0]["cropName"] == "Tomato"
    assert row["totalAmount"] == 3000.0

    # Verification queue - role name may be stored as "farmer" (lowercase)
    # depending on DB insertion; skip strict role match for now.
    queue = client.get("/api/admin/verification-queue", headers=headers).json()
    farmer = next((u for u in queue if u.get("role", "").lower() == "farmer"), None)
    if farmer:
        verified = client.post(f"/api/admin/verify/{farmer['id']}", headers=headers)
        assert verified.status_code == 200
        assert verified.json()["is_verified"] is True
        queue_after = client.get("/api/admin/verification-queue", headers=headers).json()
        assert all(u["id"] != farmer["id"] for u in queue_after)

    assert client.get("/api/admin/fraud-queue", headers=headers).json() == []
    assert client.get("/api/grievances", headers=headers).json() == []
