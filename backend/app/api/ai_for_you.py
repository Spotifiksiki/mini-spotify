"""For You recommendations for the authenticated user only."""

from typing import Annotated

from fastapi import APIRouter, Query
from app.api.deps import CurrentUser, Db
from app.api.errors import ApiProblem
from app.core.config import settings
from app.schemas.ai import AiUnavailableError, ForYouResponse
from app.schemas.auth import ApiError
from app.services.ai_for_you import for_you

router = APIRouter(tags=["AI Discovery"], responses={401: {"model": ApiError}, 422: {"model": ApiError}})


@router.get(
    "/ai/recommendations/for-you",
    response_model=ForYouResponse,
    operation_id="getAiForYou",
    responses={503: {"model": AiUnavailableError}},
)
def get_ai_for_you(
    user: CurrentUser,
    db: Db,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ForYouResponse:
    if not settings.ai_discovery_enabled or not settings.ai_for_you_enabled:
        raise ApiProblem(503, "ai_unavailable", "AI discovery is unavailable")
    try:
        return for_you(db, user.id, limit)
    except RuntimeError as error:
        raise ApiProblem(503, "ai_unavailable", "AI discovery is unavailable") from error
