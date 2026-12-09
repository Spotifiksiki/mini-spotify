"""User-isolated favorite tracks with idempotent writes."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.deps import CurrentUser, Db, require_track
from app.models.track import Track
from app.schemas.auth import ApiError
from app.schemas.track import TrackPage, TrackResponse
from app.services import favorites as service

router = APIRouter(
    prefix="/users/me/favorites",
    tags=["Favorites"],
    responses={401: {"model": ApiError}, 422: {"model": ApiError}},
)


@router.get("", response_model=TrackPage, operation_id="listFavorites")
def list_favorites(
    db: Db,
    user: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
):
    favorites, total = service.list_favorites(db, user.id, page, page_size)
    tracks = (
        {
            track.id: track
            for track in db.scalars(
                select(Track)
                .where(Track.id.in_([item.track_id for item in favorites]))
                .options(selectinload(Track.attribution))
            )
        }
        if favorites
        else {}
    )
    return TrackPage(
        items=[
            TrackResponse.model_validate(tracks[item.track_id]) for item in favorites
        ],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.put(
    "/{trackId}",
    status_code=204,
    operation_id="addFavorite",
    responses={404: {"model": ApiError}},
)
def add_favorite(trackId: UUID, db: Db, user: CurrentUser):
    require_track(db, trackId)
    service.add_favorite(db, user.id, trackId)
    db.commit()
    return Response(status_code=204)


@router.delete(
    "/{trackId}",
    status_code=204,
    operation_id="removeFavorite",
    responses={404: {"model": ApiError}},
)
def remove_favorite(trackId: UUID, db: Db, user: CurrentUser):
    require_track(db, trackId)
    service.remove_favorite(db, user.id, trackId)
    db.commit()
    return Response(status_code=204)
