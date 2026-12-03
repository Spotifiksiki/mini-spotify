from fastapi.security import APIKeyCookie
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.api.deps import get_db
from app.core.security import hash_password, verify_password
from app.core.tokens import create_access_token
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
    ApiError,
)
from app.services.auth_sessions import (
    REFRESH_SESSION_LIFETIME,
    create_refresh_session,
    revoke_refresh_session,
    rotate_refresh_session,
)


router = APIRouter(prefix="/auth", tags=["Auth"])

# Описание cookie, выдаваемой при входе и обновлении токенов.
REFRESH_COOKIE_HEADERS = {
    "Set-Cookie": {
        "description": (
            "HttpOnly refresh cookie; SameSite=Lax; "
            "Path=/api/v1/auth; Secure on HTTPS."
        ),
        "schema": {"type": "string"},
    },
}


# Описание заголовка, удаляющего refresh-cookie.
CLEAR_REFRESH_COOKIE_HEADERS = {
    "Set-Cookie": {
        "description": (
            "Clears refresh cookie using Max-Age=0 "
            "and Path=/api/v1/auth."
        ),
        "schema": {"type": "string"},
    },
}

refresh_cookie_scheme = APIKeyCookie(
    name="refresh_token",
    scheme_name="refreshCookie",
    auto_error=False,
)


def is_trusted_origin(request: Request) -> bool:
    origin = request.headers.get("origin")

    if origin is None:
        return False

    # Разрешаем запросы с того же адреса, что и Backend.
    backend_origin = f"{request.url.scheme}://{request.url.netloc}"
    allowed_origins = {backend_origin}

    # Дополнительно разрешаем настроенный адрес Frontend.
    if settings.frontend_origin:
        allowed_origins.add(settings.frontend_origin.rstrip("/"))

    return origin in allowed_origins


def use_secure_refresh_cookie(request: Request) -> bool:
    # TLS can terminate at the reverse proxy, leaving an HTTP request to Backend.
    return request.url.scheme == "https" or (settings.frontend_origin or "").startswith("https://")


def invalid_refresh_session(request: Request) -> JSONResponse:
    response = JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={
            "code": "unauthorized",
            "message": "Invalid refresh session",
        },
    )

    # Удаляем cookie с недействительным refresh-токеном.
    response.delete_cookie(
        key="refresh_token",
        path="/api/v1/auth",
        secure=use_secure_refresh_cookie(request),
        httponly=True,
        samesite="lax",
    )

    return response


def registration_conflict() -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "code": "conflict",
            "message": "Email or username is already registered",
        },
    )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="registerUser",
    responses={
        409: {
            "model": ApiError,
            "description": "Email or username is already registered",
        },
        422: {
            "model": ApiError,
            "description": "Invalid request data",
        },
    },
)
def register_user(
    data: RegisterRequest,
    db: Session = Depends(get_db),
) -> UserResponse | JSONResponse:
    email = str(data.email)

    existing_user = db.scalar(
        select(User.id).where(
            or_(
                User.email == email,
                User.login == data.login,
            )
        )
    )

    if existing_user is not None:
        return registration_conflict()

    user = User(
        email=email,
        login=data.login,
        password_hash=hash_password(data.password),
    )

    db.add(user)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return registration_conflict()

    db.refresh(user)

    return UserResponse.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    operation_id="loginUser",
    responses={
        200: {
            "headers": REFRESH_COOKIE_HEADERS,
        },
        401: {
            "model": ApiError,
            "description": "Invalid email or password",
        },
        422: {
            "model": ApiError,
            "description": "Invalid request data",
        },
    },
)
def login_user(
    data: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse | JSONResponse:
    user = db.scalar(
        select(User).where(User.email == str(data.email))
    )

    if user is None or not verify_password(
        data.password,
        user.password_hash,
    ):
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={
                "code": "unauthorized",
                "message": "Invalid email or password",
            },
        )

    # Create an access JWT.
    access_token = create_access_token(user.id)

    # Prepare a refresh session.
    refresh_token, _ = create_refresh_session(
        db,
        user.id,
    )

    # Save the refresh session to PostgreSQL.
    db.commit()

    # Send the refresh token in an HttpOnly cookie.
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=use_secure_refresh_cookie(request),
        samesite="lax",
        path="/api/v1/auth",
        max_age=int(REFRESH_SESSION_LIFETIME.total_seconds()),
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=28800,
    )


@router.post(
    "/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    operation_id="refreshAccessToken",
    responses={
        200: {
            "headers": REFRESH_COOKIE_HEADERS,
        },
        401: {
            "model": ApiError,
            "description": "Invalid refresh session",
            "headers": CLEAR_REFRESH_COOKIE_HEADERS,
        },
    },
)
def refresh_access_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    refresh_token: str | None = Depends(refresh_cookie_scheme),
) -> TokenResponse | JSONResponse:
    # Проверяем источник запроса до обращения к сессии.
    if not is_trusted_origin(request):
        return invalid_refresh_session(request)

    if not refresh_token:
        return invalid_refresh_session(request)

    # Атомарно заменяем старый refresh-токен новым.
    rotated = rotate_refresh_session(db, refresh_token)

    if rotated is None:
        return invalid_refresh_session(request)

    new_refresh_token, user_id, expires_at = rotated

    # Cookie не должна жить дольше исходной сессии.
    remaining_seconds = int(
        (expires_at - datetime.now(UTC)).total_seconds()
    )

    if remaining_seconds <= 0:
        db.rollback()
        return invalid_refresh_session(request)

    # Создаём новый access JWT и сохраняем ротацию.
    access_token = create_access_token(user_id)

    db.commit()

    # Передаём новый refresh-токен только через cookie.
    response.set_cookie(
        key="refresh_token",
        value=new_refresh_token,
        httponly=True,
        secure=use_secure_refresh_cookie(request),
        samesite="lax",
        path="/api/v1/auth",
        max_age=remaining_seconds,
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=28800,
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="logoutUser",
    responses={
        204: {
            "headers": CLEAR_REFRESH_COOKIE_HEADERS,
        },
        401: {
            "model": ApiError,
            "description": "Invalid refresh session",
            "headers": CLEAR_REFRESH_COOKIE_HEADERS,
        },
    },
)
def logout_user(
    request: Request,
    db: Session = Depends(get_db),
    refresh_token: str | None = Depends(refresh_cookie_scheme),
) -> Response:
    # Проверяем источник запроса для защиты от CSRF.
    if not is_trusted_origin(request):
        return invalid_refresh_session(request)

    if not refresh_token:
        return invalid_refresh_session(request)

    # Отзываем текущую refresh-сессию.
    if not revoke_refresh_session(db, refresh_token):
        db.rollback()
        return invalid_refresh_session(request)

    db.commit()

    # Возвращаем пустой ответ и удаляем refresh-cookie.
    response = Response(
        status_code=status.HTTP_204_NO_CONTENT,
    )

    response.delete_cookie(
        key="refresh_token",
        path="/api/v1/auth",
        secure=use_secure_refresh_cookie(request),
        httponly=True,
        samesite="lax",
    )

    return response
