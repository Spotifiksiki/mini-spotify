"""Authenticated music catalog endpoints."""
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, get_db
from app.models.track import Track
from app.schemas.track import TrackPage, TrackResponse
from app.schemas.auth import ApiError

router = APIRouter(prefix="/tracks", tags=["Catalog"], dependencies=[Depends(get_current_user)],
                   responses={401: {"model": ApiError}, 422: {"model": ApiError}})


@router.get("", response_model=TrackPage, operation_id="listTracks")
def list_tracks(
    db: Annotated[Session, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    q: Annotated[str | None, Query(min_length=1)] = None,
    genre: Annotated[str | None, Query(min_length=1)] = None,
):
    conditions = []
    if q is not None:
        # Escape SQL wildcard characters so search means a literal substring.
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        conditions.append(or_(Track.title.ilike(pattern, escape="\\"), Track.artist.ilike(pattern, escape="\\")))
    if genre is not None:
        conditions.append(Track.genre == genre)
    total = db.scalar(select(func.count()).select_from(Track).where(*conditions))
    offset = (page - 1) * page_size
    tracks = []
    if offset < total:
        tracks = db.scalars(
            select(Track).where(*conditions).options(selectinload(Track.attribution))
            .order_by(Track.id).offset(offset).limit(page_size)
        ).all()
    return TrackPage(items=[TrackResponse.model_validate(track) for track in tracks],
                     page=page, page_size=page_size, total=total)


@router.get("/{trackId}", response_model=TrackResponse, operation_id="getTrack",
            responses={404: {"model": ApiError}})
def get_track(trackId: UUID, db: Annotated[Session, Depends(get_db)]):
    track = db.scalar(select(Track).where(Track.id == trackId).options(selectinload(Track.attribution)))
    if track is None:
        return JSONResponse(status_code=404, content={"code": "not_found", "message": "Track not found"})
    return TrackResponse.model_validate(track)
