"""Semantic music search by natural-language description."""

from fastapi import APIRouter

from app.api.deps import CurrentUser, Db
from app.api.errors import ApiProblem
from app.core.config import settings
from app.schemas.ai import AiSearchRequest, AiSearchResponse, AiUnavailableError
from app.schemas.auth import ApiError
from app.services.ai_search import ai_search

router = APIRouter(tags=["AI Discovery"], responses={401: {"model": ApiError}, 422: {"model": ApiError}})


@router.post(
    "/ai/search", response_model=AiSearchResponse, operation_id="searchAiTracks",
    responses={503: {"model": AiUnavailableError}},
)
def search_ai_tracks(_user: CurrentUser, db: Db, request: AiSearchRequest) -> AiSearchResponse:
    if not settings.ai_discovery_enabled or not settings.ai_search_enabled or not settings.ai_text_inference_url:
        raise ApiProblem(503, "ai_unavailable", "AI search is unavailable")
    try:
        return ai_search(db, request.query, request.limit, settings.ai_text_inference_url)
    except RuntimeError as error:
        raise ApiProblem(503, "ai_unavailable", "AI search is unavailable") from error
