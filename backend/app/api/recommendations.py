"""Authenticated recommendation routes."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.schemas.auth import ApiError
from app.schemas.track import TrackPage
from app.services.recommendations import popular_tracks, similar_tracks

router = APIRouter(
    tags=["Recommendations"],
    dependencies=[Depends(get_current_user)],
    responses={401: {"model": ApiError}, 422: {"model": ApiError}},
)


@router.get("/recommendations/popular", operation_id="getPopularTracks")
def get_popular_tracks(
    db: Annotated[Session, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> TrackPage:
    return popular_tracks(db, page, page_size)


@router.get(
    "/tracks/{trackId}/similar",
    response_model=TrackPage,
    operation_id="getSimilarTracks",
    responses={404: {"model": ApiError}},
)
def get_similar_tracks(
    trackId: UUID,
    db: Annotated[Session, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> TrackPage | JSONResponse:
    result = similar_tracks(db, trackId, page, page_size)
    if result is None:
        return JSONResponse(status_code=404, content={"code": "not_found", "message": "Track not found"})
    return result
