from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from http.cookies import SimpleCookie
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import delete, select, text

from app.core.config import settings
from app.core.tokens import create_access_token, get_user_id_from_token, hash_refresh_token
from app.db.session import SessionLocal
from app.main import app
from app.models.auth_session import AuthSession
from app.models.user import User
from app.services.auth_sessions import rotate_refresh_session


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


def test_refresh_rotation_preserves_expiry(registered_user):
    client, data, user_id = registered_user

    # Login and obtain an initial refresh token.
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": data["email"],
            "password": data["password"],
        },
    )

    assert response.status_code == 200

    old_token = response.cookies["refresh_token"]

    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None

        original_issued_at = auth_session.issued_at
        original_expires_at = auth_session.expires_at

        # Rotate the refresh token.
        result = rotate_refresh_session(db, old_token)

        assert result is not None

        new_token, rotated_user_id, expires_at = result

        assert new_token != old_token
        assert rotated_user_id == user_id
        assert expires_at == original_expires_at

        db.commit()

    with SessionLocal() as db:
        # The old token must no longer work.
        assert rotate_refresh_session(db, old_token) is None

        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None

        # Only the new token's hash is stored.
        assert auth_session.token_hash == hash_refresh_token(
            new_token
        )

        # Rotation must not extend the 14-day lifetime.
        assert auth_session.issued_at == original_issued_at
        assert auth_session.expires_at == original_expires_at

        # The new refresh token must be valid.
        assert rotate_refresh_session(db, new_token) is not None

        db.rollback()


@pytest.mark.parametrize(
    "state",
    ["expired", "revoked"],
)
def test_refresh_rotation_rejects_inactive_session(
    registered_user,
    state,
):
    client, data, user_id = registered_user

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": data["email"],
            "password": data["password"],
        },
    )

    assert response.status_code == 200

    refresh_token = response.cookies["refresh_token"]

    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None

        if state == "expired":
            auth_session.expires_at = (
                datetime.now(UTC) - timedelta(seconds=1)
            )
        else:
            auth_session.revoked_at = datetime.now(UTC)

        db.commit()

    # Neither expired nor revoked sessions may be rotated.
    with SessionLocal() as db:
        result = rotate_refresh_session(
            db,
            refresh_token,
        )

        assert result is None

        db.rollback()


def login_for_refresh(client: TestClient, data: dict[str, str]) -> str:
    # Выполняем вход и получаем исходный refresh-токен.
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": data["email"],
            "password": data["password"],
        },
    )

    assert response.status_code == 200

    return response.cookies["refresh_token"]


def test_refresh_success_and_replay(registered_user):
    client, data, user_id = registered_user

    old_token = login_for_refresh(client, data)

    # Запоминаем исходный срок окончания сессии.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(AuthSession.user_id == user_id)
        )
        assert auth_session is not None
        original_expiry = auth_session.expires_at

    # Обновляем токены через API.
    response = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://testserver"},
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
    assert get_user_id_from_token(result["access_token"]) == user_id

    new_token = response.cookies["refresh_token"]

    assert new_token != old_token

    # Проверяем параметры обновлённой cookie.
    cookie_header = response.headers["set-cookie"].lower()

    assert "httponly" in cookie_header
    assert "samesite=lax" in cookie_header
    assert "path=/api/v1/auth" in cookie_header

    # Проверяем сохранённый отпечаток нового токена.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(AuthSession.user_id == user_id)
        )

        assert auth_session is not None
        assert auth_session.token_hash == hash_refresh_token(new_token)
        assert auth_session.expires_at == original_expiry

    # Пробуем повторно использовать старый токен.
    with TestClient(app) as replay_client:
        replay = replay_client.post(
            "/api/v1/auth/refresh",
            headers={
                "Origin": "http://testserver",
                "Cookie": f"refresh_token={old_token}",
            },
        )

    assert replay.status_code == 401
    assert replay.json() == {
        "code": "unauthorized",
        "message": "Invalid refresh session",
    }


def test_refresh_cookie_preserves_remaining_lifetime(registered_user):
    client, data, user_id = registered_user

    login_for_refresh(client, data)

    # Для теста сокращаем оставшийся срок сессии до пяти минут.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(AuthSession.user_id == user_id)
        )

        assert auth_session is not None

        auth_session.expires_at = (
            datetime.now(UTC) + timedelta(minutes=5)
        )

        expected_expiry = auth_session.expires_at
        db.commit()

    response = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://testserver"},
    )

    assert response.status_code == 200

    # Проверяем, что cookie не получила новые 14 дней.
    cookie = SimpleCookie()
    cookie.load(response.headers["set-cookie"])

    max_age = int(cookie["refresh_token"]["max-age"])

    assert 0 < max_age <= 300

    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(AuthSession.user_id == user_id)
        )

        assert auth_session is not None
        assert auth_session.expires_at == expected_expiry


@pytest.mark.parametrize(
    "origin",
    ["https://attacker.example", None],
)
def test_refresh_rejects_untrusted_origin(registered_user, origin):
    client, data, user_id = registered_user

    refresh_token = login_for_refresh(client, data)

    headers = {"Origin": origin} if origin is not None else {}

    response = client.post(
        "/api/v1/auth/refresh",
        headers=headers,
    )

    assert response.status_code == 401

    # Недоверенный запрос не должен изменять сессию в базе.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(AuthSession.user_id == user_id)
        )

        assert auth_session is not None
        assert auth_session.token_hash == hash_refresh_token(
            refresh_token
        )


@pytest.mark.parametrize(
    "state",
    ["expired", "revoked"],
)
def test_refresh_rejects_inactive_session(registered_user, state):
    client, data, user_id = registered_user

    login_for_refresh(client, data)

    # Подготавливаем просроченную или отозванную сессию.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(AuthSession.user_id == user_id)
        )

        assert auth_session is not None

        if state == "expired":
            auth_session.expires_at = (
                datetime.now(UTC) - timedelta(seconds=1)
            )
        else:
            auth_session.revoked_at = datetime.now(UTC)

        db.commit()

    response = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://testserver"},
    )

    assert response.status_code == 401
    assert response.json()["message"] == "Invalid refresh session"


def test_refresh_without_cookie():
    # Проверяем запрос с доверенного адреса, но без cookie.
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/auth/refresh",
            headers={"Origin": "http://testserver"},
        )

    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"


def test_logout_success_and_replay(registered_user):
    client, data, user_id = registered_user

    # Выполняем вход и получаем refresh-токен.
    refresh_token = login_for_refresh(client, data)

    # Выходим из аккаунта.
    response = client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://testserver"},
    )

    assert response.status_code == 204
    assert response.content == b""

    # Проверяем, что сервер отправил команду удаления cookie.
    cookie_header = response.headers["set-cookie"].lower()

    assert "refresh_token=" in cookie_header
    assert "max-age=0" in cookie_header
    assert "path=/api/v1/auth" in cookie_header
    assert "httponly" in cookie_header
    assert "samesite=lax" in cookie_header

    # Проверяем отзыв сессии непосредственно в PostgreSQL.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None
        assert auth_session.revoked_at is not None
        assert auth_session.token_hash == hash_refresh_token(
            refresh_token
        )

    # Пробуем повторно использовать токен после выхода.
    with TestClient(app) as replay_client:
        replay = replay_client.post(
            "/api/v1/auth/refresh",
            headers={
                "Origin": "http://testserver",
                "Cookie": f"refresh_token={refresh_token}",
            },
        )

    assert replay.status_code == 401
    assert replay.json() == {
        "code": "unauthorized",
        "message": "Invalid refresh session",
    }


@pytest.mark.parametrize(
    "origin",
    ["https://attacker.example", None],
)
def test_logout_rejects_untrusted_origin(registered_user, origin):
    client, data, user_id = registered_user

    refresh_token = login_for_refresh(client, data)

    headers = {"Origin": origin} if origin is not None else {}

    # Пытаемся выйти с недоверенного адреса.
    response = client.post(
        "/api/v1/auth/logout",
        headers=headers,
    )

    assert response.status_code == 401
    assert response.json() == {
        "code": "unauthorized",
        "message": "Invalid refresh session",
    }

    # Недоверенный запрос не должен отзывать сессию.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None
        assert auth_session.revoked_at is None
        assert auth_session.token_hash == hash_refresh_token(
            refresh_token
        )


def test_logout_rejects_expired_session(registered_user):
    client, data, user_id = registered_user

    login_for_refresh(client, data)

    # Искусственно делаем сессию просроченной.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None

        auth_session.expires_at = (
            datetime.now(UTC) - timedelta(seconds=1)
        )

        db.commit()

    # Просроченная сессия не позволяет выполнить выход.
    response = client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://testserver"},
    )

    assert response.status_code == 401
    assert response.json() == {
        "code": "unauthorized",
        "message": "Invalid refresh session",
    }


def assert_profile_unauthorized(response):
    # Проверяем единый формат ошибки авторизации.
    assert response.status_code == 401
    assert response.json() == {
        "code": "unauthorized",
        "message": "Authentication required",
    }
    assert response.headers["www-authenticate"] == "Bearer"


def test_profile_success(registered_user):
    client, data, user_id = registered_user

    # Выполняем вход и получаем access JWT.
    login_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": data["email"],
            "password": data["password"],
        },
    )

    assert login_response.status_code == 200

    access_token = login_response.json()["access_token"]

    # Запрашиваем профиль с действительным JWT.
    response = client.get(
        "/api/v1/users/me",
        headers={
            "Authorization": f"Bearer {access_token}",
        },
    )

    assert response.status_code == 200

    assert response.json() == {
        "id": str(user_id),
        "email": data["email"],
        "login": data["login"],
    }

    # Убеждаемся, что пароль и его хеш не раскрываются.
    assert "password" not in response.json()
    assert "password_hash" not in response.json()


def test_profile_without_token():
    # Запрашиваем профиль без заголовка Authorization.
    with TestClient(app) as client:
        response = client.get("/api/v1/users/me")

    assert_profile_unauthorized(response)


def test_profile_invalid_signature(registered_user):
    client, _, user_id = registered_user

    now = datetime.now(UTC)

    # Создаём JWT с правильными данными, но чужой подписью.
    invalid_token = jwt.encode(
        {
            "sub": str(user_id),
            "type": "access",
            "iat": now,
            "exp": now + timedelta(hours=8),
        },
        "incorrect-test-secret-for-jwt-verification-12345",
        algorithm="HS256",
    )

    response = client.get(
        "/api/v1/users/me",
        headers={
            "Authorization": f"Bearer {invalid_token}",
        },
    )

    assert_profile_unauthorized(response)


def test_profile_expired_token(registered_user):
    client, _, user_id = registered_user

    now = datetime.now(UTC)

    # Создаём корректно подписанный, но просроченный JWT.
    assert settings.jwt_secret_key is not None

    expired_token = jwt.encode(
        {
            "sub": str(user_id),
            "type": "access",
            "iat": now - timedelta(hours=10),
            "exp": now - timedelta(hours=9),
        },
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )

    response = client.get(
        "/api/v1/users/me",
        headers={
            "Authorization": f"Bearer {expired_token}",
        },
    )

    assert_profile_unauthorized(response)


def test_profile_unknown_user(registered_user):
    client, _, _ = registered_user

    # Подписываем JWT для пользователя, которого нет в базе.
    unknown_user_id = uuid4()
    access_token = create_access_token(unknown_user_id)

    response = client.get(
        "/api/v1/users/me",
        headers={
            "Authorization": f"Bearer {access_token}",
        },
    )

    assert_profile_unauthorized(response)


def test_profile_wrong_token_type(registered_user):
    client, _, user_id = registered_user

    now = datetime.now(UTC)

    # Проверяем, что JWT другого типа нельзя использовать для доступа.
    assert settings.jwt_secret_key is not None

    wrong_type_token = jwt.encode(
        {
            "sub": str(user_id),
            "type": "refresh",
            "iat": now,
            "exp": now + timedelta(hours=1),
        },
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )

    response = client.get(
        "/api/v1/users/me",
        headers={
            "Authorization": f"Bearer {wrong_type_token}",
        },
    )

    assert_profile_unauthorized(response)


def test_concurrent_refresh_rotation(registered_user):
    client, data, user_id = registered_user

    # Получаем один refresh-токен для двух параллельных запросов.
    old_token = login_for_refresh(client, data)

    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None
        original_expiry = auth_session.expires_at

    # Барьер позволяет двум потокам начать ротацию одновременно.
    barrier = Barrier(2)

    def attempt_rotation(_index: int):
        # Каждый поток работает со своей сессией SQLAlchemy.
        with SessionLocal() as db:
            database = db.scalar(
                text("SELECT current_database()")
            )
            assert database == "mini_spotify_test"

            barrier.wait(timeout=20)

            result = rotate_refresh_session(
                db,
                old_token,
            )

            if result is not None:
                db.commit()
            else:
                db.rollback()

            return result

    # Одновременно пытаемся использовать один и тот же токен.
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(
            executor.map(attempt_rotation, range(2))
        )

    successful = [
        result
        for result in results
        if result is not None
    ]

    failed = [
        result
        for result in results
        if result is None
    ]

    # Только один запрос должен успешно обновить токен.
    assert len(successful) == 1
    assert len(failed) == 1

    new_token, rotated_user_id, expires_at = successful[0]

    assert new_token != old_token
    assert rotated_user_id == user_id
    assert expires_at == original_expiry

    # Проверяем конечное состояние PostgreSQL.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None

        # В базе хранится только отпечаток победившего токена.
        assert auth_session.token_hash == hash_refresh_token(
            new_token
        )

        # Абсолютный срок сессии не изменился.
        assert auth_session.expires_at == original_expiry

        # Старый токен больше не принимается.
        assert rotate_refresh_session(db, old_token) is None

        db.rollback()


def test_concurrent_refresh_rotation(registered_user):
    client, data, user_id = registered_user

    # Получаем один refresh-токен для двух параллельных запросов.
    old_token = login_for_refresh(client, data)

    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None
        original_expiry = auth_session.expires_at

    # Барьер позволяет двум потокам начать ротацию одновременно.
    barrier = Barrier(2)

    def attempt_rotation(_index: int):
        # Каждый поток работает со своей сессией SQLAlchemy.
        with SessionLocal() as db:
            database = db.scalar(
                text("SELECT current_database()")
            )
            assert database == "mini_spotify_test"

            barrier.wait(timeout=20)

            result = rotate_refresh_session(
                db,
                old_token,
            )

            if result is not None:
                db.commit()
            else:
                db.rollback()

            return result

    # Одновременно пытаемся использовать один и тот же токен.
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(
            executor.map(attempt_rotation, range(2))
        )

    successful = [
        result
        for result in results
        if result is not None
    ]

    failed = [
        result
        for result in results
        if result is None
    ]

    # Только один запрос должен успешно обновить токен.
    assert len(successful) == 1
    assert len(failed) == 1

    new_token, rotated_user_id, expires_at = successful[0]

    assert new_token != old_token
    assert rotated_user_id == user_id
    assert expires_at == original_expiry

    # Проверяем конечное состояние PostgreSQL.
    with SessionLocal() as db:
        auth_session = db.scalar(
            select(AuthSession).where(
                AuthSession.user_id == user_id
            )
        )

        assert auth_session is not None

        # В базе хранится только отпечаток победившего токена.
        assert auth_session.token_hash == hash_refresh_token(
            new_token
        )

        # Абсолютный срок сессии не изменился.
        assert auth_session.expires_at == original_expiry

        # Старый токен больше не принимается.
        assert rotate_refresh_session(db, old_token) is None

        db.rollback()


def test_https_auth_cookies_are_secure(registered_user):
    _, data, _ = registered_user

    # Имитируем подключение к Backend по HTTPS.
    with TestClient(app, base_url="https://testserver") as client:
        login_response = client.post(
            "/api/v1/auth/login",
            json={
                "email": data["email"],
                "password": data["password"],
            },
        )

        assert login_response.status_code == 200

        # Обновляем токен по HTTPS.
        refresh_response = client.post(
            "/api/v1/auth/refresh",
            headers={"Origin": "https://testserver"},
        )

        assert refresh_response.status_code == 200

        # Завершаем сессию по HTTPS.
        logout_response = client.post(
            "/api/v1/auth/logout",
            headers={"Origin": "https://testserver"},
        )

        assert logout_response.status_code == 204

    # Проверяем атрибуты cookie при каждом действии.
    for response in (
        login_response,
        refresh_response,
        logout_response,
    ):
        cookie = SimpleCookie()
        cookie.load(response.headers["set-cookie"])

        assert "refresh_token" in cookie

        refresh_cookie = cookie["refresh_token"]

        assert refresh_cookie["secure"]
        assert refresh_cookie["httponly"]
        assert refresh_cookie["samesite"].lower() == "lax"
        assert refresh_cookie["path"] == "/api/v1/auth"

    # При выходе cookie должна удаляться.
    logout_cookie = SimpleCookie()
    logout_cookie.load(logout_response.headers["set-cookie"])

    assert logout_cookie["refresh_token"]["max-age"] == "0"


def test_configured_frontend_origin_is_allowed(
    registered_user,
    monkeypatch,
):
    client, data, _ = registered_user

    # Разрешаем адрес локального Frontend только на время теста.
    monkeypatch.setattr(
        settings,
        "frontend_origin",
        "http://localhost:5173",
    )

    # Выполняем обычный вход.
    login_for_refresh(client, data)

    # Проверяем запрос обновления с разрешённого Origin.
    refresh_response = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://localhost:5173"},
    )

    assert refresh_response.status_code == 200
    assert refresh_response.json()["token_type"] == "bearer"

    # Проверяем выход с того же разрешённого Origin.
    logout_response = client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://localhost:5173"},
    )

    assert logout_response.status_code == 204


def test_complete_auth_flow(registered_user):
    client, data, user_id = registered_user

    # Входим в аккаунт.
    login = client.post(
        "/api/v1/auth/login",
        json={
            "email": data["email"],
            "password": data["password"],
        },
    )
    assert login.status_code == 200

    access_token = login.json()["access_token"]
    old_refresh_token = login.cookies["refresh_token"]

    # Получаем профиль пользователя.
    profile = client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert profile.status_code == 200
    assert profile.json()["id"] == str(user_id)

    # Обновляем access JWT и refresh-cookie.
    refresh = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://testserver"},
    )
    assert refresh.status_code == 200
    assert refresh.cookies["refresh_token"] != old_refresh_token

    new_access_token = refresh.json()["access_token"]

    # Проверяем доступ с обновлённым JWT.
    profile = client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {new_access_token}"},
    )
    assert profile.status_code == 200

    # Выходим из аккаунта.
    logout = client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://testserver"},
    )
    assert logout.status_code == 204

    # После выхода refresh-сессия больше не действует.
    refresh_after_logout = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://testserver"},
    )
    assert refresh_after_logout.status_code == 401

    # Уже выданный access JWT действует до своего истечения.
    profile_after_logout = client.get(
        "/api/v1/users/me",
        headers={"Authorization": f"Bearer {new_access_token}"},
    )
    assert profile_after_logout.status_code == 200