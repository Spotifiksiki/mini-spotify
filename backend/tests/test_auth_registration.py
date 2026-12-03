from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, or_, select, text

from app.core.config import settings
from app.core.security import verify_password
from app.db.session import SessionLocal
from app.main import app
from app.models.user import User


pytestmark = pytest.mark.skipif(
    settings.postgres_db != "mini_spotify_test",
    reason="Requires POSTGRES_DB=mini_spotify_test",
)

client = TestClient(app)


@pytest.fixture
def registration_data():
    suffix = uuid4().hex[:12]

    data = {
        "email": f"test-{suffix}@example.com",
        "login": f"test_{suffix}",
        "password": "securepassword123",
    }

    # Safety check: never modify the working database.
    with SessionLocal() as db:
        database_name = db.scalar(text("SELECT current_database()"))
        assert database_name == "mini_spotify_test"

    yield data

    # Remove test users, even if a test fails.
    with SessionLocal() as db:
        db.execute(
            delete(User).where(
                or_(
                    User.email.in_([
                        data["email"],
                        f"other-{suffix}@example.com",
                    ]),
                    User.login.in_([
                        data["login"],
                        f"other_{suffix}",
                    ]),
                )
            )
        )
        db.commit()


def test_registration_success(registration_data):
    response = client.post(
        "/api/v1/auth/register",
        json=registration_data,
    )

    assert response.status_code == 201

    result = response.json()

    assert set(result) == {"id", "email", "login"}
    assert UUID(result["id"])
    assert result["email"] == registration_data["email"]
    assert result["login"] == registration_data["login"]

    with SessionLocal() as db:
        user = db.scalar(
            select(User).where(
                User.email == registration_data["email"]
            )
        )

        assert user is not None
        assert user.password_hash != registration_data["password"]
        assert user.password_hash.startswith("$argon2id$")
        assert verify_password(
            registration_data["password"],
            user.password_hash,
        )


@pytest.mark.parametrize("duplicate_field", ["email", "login"])
def test_duplicate_registration(registration_data, duplicate_field):
    first_response = client.post(
        "/api/v1/auth/register",
        json=registration_data,
    )

    assert first_response.status_code == 201

    second_data = {
        **registration_data,
        "email": "other-" + registration_data["email"].split("test-")[1],
        "login": "other_" + registration_data["login"].split("test_")[1],
    }

    second_data[duplicate_field] = registration_data[duplicate_field]

    response = client.post(
        "/api/v1/auth/register",
        json=second_data,
    )

    assert response.status_code == 409
    assert response.json() == {
        "code": "conflict",
        "message": "Email or username is already registered",
    }


def test_registration_validation_error():
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "invalid-email",
            "login": "",
            "password": "123",
        },
    )

    assert response.status_code == 422
    assert response.json() == {
        "code": "validation_error",
        "message": "Invalid request data",
    }