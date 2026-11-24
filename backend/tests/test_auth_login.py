from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import delete, select, text

from app.core.config import settings
from app.core.tokens import get_user_id_from_token, hash_refresh_token
from app.db.session import SessionLocal
from app.main import app
from app.models.auth_session import AuthSession
from app.models.user import User


pytestmark = pytest.mark.skipif(
    settings.postgres_db != "mini_spotify_test",
    reason="Requires POSTGRES_DB=mini_spotify_test",
)


@pytest.fixture
def registered_user(monkeypatch):
    # Use a separate JWT secret for automated tests.
    monkeypatch.setattr(
        settings,
        "jwt_secret_key",
        SecretStr("test-only-jwt-secret-key-long-enough-for-hs256"),
    )

    # Never modify the working database.
    with SessionLocal() as db:
        database = db.scalar(text("SELECT current_database()"))
        assert database == "mini_spotify_test"

    suffix = uuid4().hex[:12]

    data = {
        "email": f"login-{suffix}@example.com",
        "login": f"login_{suffix}",
        "password": "securepassword123",
    }

    with TestClient(app) as client:
        response = client.post(
            "/api/v1/auth/register",
            json=data,
        )

        assert response.status_code == 201

        user_id = UUID(response.json()["id"])

        yield client, data, user_id

    # Delete the test account and its refresh sessions.
    with SessionLocal() as db:
        db.execute(
            delete(User).where(User.id == user_id)
        )
        db.commit()


def test_login_success(registered_user):
    client, data, user_id = registered_user

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": data["email"],
            "password": data["password"],
        },
    )

    assert response.status_code == 200

    result = response.json()

    assert set(result) == {
        "access_token",
        "token_type",
        "expires_in",
    }

    assert result["token_type"] == "bearer"
    assert result["expires_in"] == 28800

    # Verify the JWT.
    decoded_user_id = get_user_id_from_token(
        result["access_token"]
    )

    assert decoded_user_id == user_id

    # Verify the refresh cookie.
    refresh_token = response.cookies.get("refresh_token")

    assert refresh_token is not None

    cookie_header = response.headers["set-cookie"].lower()

    assert "httponly" in cookie_header
    assert "samesite=lax" in cookie_header
    assert "path=/api/v1/auth" in cookie_header
    assert "max-age=1209600" in cookie_header

    # Verify that the session was saved in PostgreSQL.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None
        assert auth_session.token_hash == hash_refresh_token(
            refresh_token
        )
        assert auth_session.token_hash != refresh_token
        assert auth_session.revoked_at is None

        lifetime = (
            auth_session.expires_at - auth_session.issued_at
        )

        assert lifetime.total_seconds() == 14 * 24 * 60 * 60


def test_login_wrong_password(registered_user):
    client, data, user_id = registered_user

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": data["email"],
            "password": "wrong_password",
        },
    )

    assert response.status_code == 401
    assert response.json() == {
        "code": "unauthorized",
        "message": "Invalid email or password",
    }

    assert "refresh_token" not in response.cookies

    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is None


def test_login_unknown_email():
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/auth/login",
            json={
                "email": f"missing-{uuid4().hex}@example.com",
                "password": "securepassword123",
            },
        )

    assert response.status_code == 401
    assert response.json() == {
        "code": "unauthorized",
        "message": "Invalid email or password",
    }


def test_login_invalid_email():
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/auth/login",
            json={
                "email": "invalid-email",
                "password": "securepassword123",
            },
        )

    assert response.status_code == 422
    assert response.json() == {
        "code": "validation_error",
        "message": "Invalid request data",
    }