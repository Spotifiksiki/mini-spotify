from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.models.user import User
from app.schemas.auth import UserResponse, ApiError


router = APIRouter(prefix="/users", tags=["Auth"])


@router.get(
    "/me",
    response_model=UserResponse,
    operation_id="getCurrentUser",
    responses={
    401: {
        "model": ApiError,
        "description": "Authentication required",
    },
},
)
def get_current_user_profile(
    current_user: User = Depends(get_current_user),
) -> UserResponse:
    # Возвращаем только разрешённые публичные поля пользователя.
    return UserResponse.model_validate(current_user)