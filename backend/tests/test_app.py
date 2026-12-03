from fastapi.testclient import TestClient
from pydantic import SecretStr
import pytest

from app.core.config import settings
from app.main import app


def test_app_startup():
    with TestClient(app) as client:
        response = client.get("/openapi.json")

    assert response.status_code == 200
    assert response.json()["info"]["title"] == "Mini-Spotify API"


def test_app_rejects_missing_or_short_jwt_secret(monkeypatch):
    for secret in (None, SecretStr("change-me")):
        monkeypatch.setattr(settings, "jwt_secret_key", secret)
        with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
            with TestClient(app):
                pass


def test_app_rejects_untrusted_host():
    with TestClient(app) as client:
        response = client.get("/health", headers={"Host": "attacker.example"})

    assert response.status_code == 400
