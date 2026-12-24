"""Authenticated AI Similar endpoint, independent of classic Similar."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.api.errors import ApiProblem
from app.core.config import settings
from app.schemas.ai import AiCapabilities, AiSimilarResponse, AiUnavailableError
from app.schemas.auth import ApiError
from app.services.ai_similarity import ai_similar_tracks

router = APIRouter(
    tags=["AI Discovery"],
    dependencies=[Depends(get_current_user)],
    responses={401: {"model": ApiError}, 422: {"model": ApiError}},
)


@router.get("/ai/capabilities", response_model=AiCapabilities, operation_id="getAiCapabilities")
def get_ai_capabilities() -> AiCapabilities:
    enabled = settings.ai_discovery_enabled
    return AiCapabilities(
        similarity=enabled,
        search=enabled and settings.ai_search_enabled and bool(settings.ai_text_inference_url),
        for_you=enabled and settings.ai_for_you_enabled,
    )


@router.get(
    "/ai/tracks/{trackId}/similar",
    response_model=AiSimilarResponse,
    operation_id="getAiSimilarTracks",
    responses={404: {"model": ApiError}, 503: {"model": AiUnavailableError}},
)
def get_ai_similar_tracks(
    trackId: UUID,
    db: Annotated[Session, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> AiSimilarResponse:
    if not settings.ai_discovery_enabled:
        raise ApiProblem(503, "ai_unavailable", "AI discovery is unavailable")
    try:
        result = ai_similar_tracks(db, trackId, limit)
    except RuntimeError as error:
        raise ApiProblem(503, "ai_unavailable", "AI discovery is unavailable") from error
    if result is None:
        raise ApiProblem(404, "not_found", "Track not found")
    return result
