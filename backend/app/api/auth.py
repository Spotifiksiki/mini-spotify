from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.security import hash_password
from app.models.user import User
from app.schemas.auth import RegisterRequest, UserResponse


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