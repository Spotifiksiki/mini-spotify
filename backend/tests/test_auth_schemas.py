from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)


def test_valid_registration():
    user = RegisterRequest(
        email="user@example.com",
        login="musicfan",
        password="securepassword123",
    )

    assert user.email == "user@example.com"
    assert user.login == "musicfan"


@pytest.mark.parametrize(
    "invalid_data",
    [
        {"email": "invalid", "login": "musicfan", "password": "password123"},
        {"email": "user@example.com", "login": "", "password": "password123"},
        {"email": "user@example.com", "login": "a" * 51, "password": "password123"},
        {"email": "user@example.com", "login": "musicfan", "password": "123"},
    ],
)
def test_invalid_registration(invalid_data):
    with pytest.raises(ValidationError):
        RegisterRequest(**invalid_data)


def test_valid_login():
    credentials = LoginRequest(
        email="user@example.com",
        password="securepassword123",
    )

    assert credentials.email == "user@example.com"


def test_token_response():
    token = TokenResponse(
        access_token="example-token",
        token_type="bearer",
        expires_in=28800,
    )

    assert token.token_type == "bearer"
    assert token.expires_in == 28800


def test_user_response_excludes_password():
    user = UserResponse(
        id=uuid4(),
        email="user@example.com",
        login="musicfan",
    )

    data = user.model_dump()

    assert "password" not in data
    assert "password_hash" not in data
