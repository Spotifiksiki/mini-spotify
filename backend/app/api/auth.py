from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.security import hash_password, verify_password
from app.core.tokens import create_access_token
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services.auth_sessions import (
    REFRESH_SESSION_LIFETIME,
    create_refresh_session,
)


router = APIRouter(prefix="/auth", tags=["Auth"])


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
        secure=request.url.scheme == "https",
        samesite="lax",
        path="/api/v1/auth",
        max_age=int(REFRESH_SESSION_LIFETIME.total_seconds()),
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=28800,
    )