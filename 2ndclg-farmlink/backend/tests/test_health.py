from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_api_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert "X-Request-ID" in response.headers


def test_root_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "kisannexus-backend"
