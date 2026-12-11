import pytest
from fastapi.testclient import TestClient

from app.db import Base, engine
from app.limiting import limiter
from app.main import app
from app import models  # noqa: F401


@pytest.fixture(autouse=True)
def fresh_db():
    limiter.reset()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


@pytest.fixture
def client():
    return TestClient(app)
