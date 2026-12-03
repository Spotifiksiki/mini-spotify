from app.core.tokens import (
    create_access_token,
    create_refresh_token,
    get_user_id_from_token,
    hash_refresh_token,
)

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.core.tokens import (
    create_access_token,
    get_user_id_from_token,
)


TEST_SECRET = "unit-test-only-secret-key-0123456789abcdef"


@pytest.fixture(autouse=True)
def configure_test_secret(monkeypatch):
    monkeypatch.setattr(
        settings,
        "jwt_secret_key",
        SecretStr(TEST_SECRET),
    )


def test_create_and_decode_access_token():
    user_id = uuid4()

    token = create_access_token(user_id)
    decoded_user_id = get_user_id_from_token(token)

    assert decoded_user_id == user_id

    payload = jwt.decode(
        token,
        TEST_SECRET,
        algorithms=["HS256"],
    )

    assert payload["type"] == "access"
    assert payload["exp"] - payload["iat"] == 28800


def test_expired_token_is_rejected():
    now = datetime.now(UTC)

    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "type": "access",
            "iat": now - timedelta(hours=9),
            "exp": now - timedelta(hours=1),
        },
        TEST_SECRET,
        algorithm="HS256",
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        get_user_id_from_token(token)


def test_invalid_signature_is_rejected():
    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "type": "access",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(hours=8),
        },
        "another-secret-key-that-is-long-enough-for-hs256",
        algorithm="HS256",
    )

    with pytest.raises(jwt.InvalidTokenError):
        get_user_id_from_token(token)


def test_wrong_token_type_is_rejected():
    now = datetime.now(UTC)

    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "type": "other",
            "iat": now,
            "exp": now + timedelta(hours=8),
        },
        TEST_SECRET,
        algorithm="HS256",
    )

    with pytest.raises(jwt.InvalidTokenError):
        get_user_id_from_token(token)


def test_token_without_expiration_is_rejected():
    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "type": "access",
            "iat": datetime.now(UTC),
        },
        TEST_SECRET,
        algorithm="HS256",
    )

    with pytest.raises(jwt.InvalidTokenError):
        get_user_id_from_token(token)


def test_missing_secret_is_rejected(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", None)

    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        create_access_token(uuid4())


def test_short_secret_is_rejected(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("short-secret"))

    with pytest.raises(RuntimeError, match="at least 32 bytes"):
        create_access_token(uuid4())


def test_refresh_tokens_are_random():
    first_token = create_refresh_token()
    second_token = create_refresh_token()

    assert first_token != second_token


def test_refresh_token_has_sufficient_length():
    token = create_refresh_token()

    assert len(token) >= 64


def test_refresh_token_hash_is_stable():
    token = create_refresh_token()

    first_hash = hash_refresh_token(token)
    second_hash = hash_refresh_token(token)

    assert first_hash == second_hash
    assert first_hash != token
    assert len(first_hash) == 64


def test_different_refresh_tokens_have_different_hashes():
    first_token = create_refresh_token()
    second_token = create_refresh_token()

    assert hash_refresh_token(first_token) != hash_refresh_token(second_token)
