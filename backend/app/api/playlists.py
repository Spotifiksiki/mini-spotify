"""Owned/public playlist reads and owner-only transactional mutations."""

from collections import defaultdict
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import CurrentUser, Db, require_track
from app.api.errors import ApiProblem
from app.models.playlist import Playlist
from app.models.playlist_track import PlaylistTrack
from app.models.track import Track
from app.models.user import User
from app.schemas.auth import ApiError
from app.schemas.playlists import (
    PlaylistOrderWrite,
    PlaylistOwner,
    PlaylistPage,
    PlaylistPatch,
    PlaylistResponse,
    PlaylistTrackWrite,
    PlaylistWrite,
)
from app.schemas.track import TrackResponse
from app.services import playlists as service

router = APIRouter(
    prefix="/playlists",
    tags=["Playlists"],
    responses={401: {"model": ApiError}, 422: {"model": ApiError}},
)
READ_ERRORS = {404: {"model": ApiError}}
WRITE_ERRORS = {**READ_ERRORS, 403: {"model": ApiError}}


def owned_playlist(db: Session, playlist_id: UUID, user_id: UUID) -> Playlist:
    # Serialize every mutation, including deletion, against track-order changes.
    playlist = db.scalar(
        select(Playlist).where(Playlist.id == playlist_id).with_for_update()
    )
    if playlist is None or not service.can_view_playlist(playlist, user_id):
        raise ApiProblem(404, "not_found", "Resource not found")
    if not service.can_manage_playlist(playlist, user_id):
        raise ApiProblem(403, "forbidden", "Access denied")
    return playlist


def playlist_responses(
    db: Session, playlists: list[Playlist]
) -> list[PlaylistResponse]:
    if not playlists:
        return []
    owners = {
        user.id: user
        for user in db.scalars(
            select(User).where(User.id.in_({item.owner_id for item in playlists}))
        )
    }
    tracks = defaultdict(list)
    rows = db.execute(
        select(PlaylistTrack.playlist_id, Track)
        .join(Track, Track.id == PlaylistTrack.track_id)
        .where(PlaylistTrack.playlist_id.in_([item.id for item in playlists]))
        .options(selectinload(Track.attribution))
        .order_by(PlaylistTrack.playlist_id, PlaylistTrack.position)
    )
    for playlist_id, track in rows:
        tracks[playlist_id].append(TrackResponse.model_validate(track))
    return [
        PlaylistResponse(
            id=item.id,
            owner_id=item.owner_id,
            owner=PlaylistOwner(id=item.owner_id, login=owners[item.owner_id].login),
            name=item.name,
            visibility=item.visibility,
            cover_url=item.cover_url,
            tracks=tracks[item.id],
        )
        for item in playlists
    ]


def saved_playlist(db: Session, playlist: Playlist) -> PlaylistResponse:
    result = playlist_responses(db, [playlist])[0]
    db.commit()
    return result


@router.get("", response_model=PlaylistPage, operation_id="listPlaylists")
def list_playlists(
    db: Db,
    user: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
):
    items, total = service.list_visible_playlists(db, user.id, page, page_size)
    return PlaylistPage(
        items=playlist_responses(db, items), page=page, page_size=page_size, total=total
    )


@router.post(
    "", response_model=PlaylistResponse, status_code=201, operation_id="createPlaylist"
)
def create_playlist(data: PlaylistWrite, db: Db, user: CurrentUser):
    return saved_playlist(
        db, service.create_playlist(db, user.id, data.name, data.visibility)
    )


@router.get(
    "/{playlistId}",
    response_model=PlaylistResponse,
    operation_id="getPlaylist",
    responses=READ_ERRORS,
)
def get_playlist(playlistId: UUID, db: Db, user: CurrentUser):
    playlist = service.get_visible_playlist(db, playlistId, user.id)
    if playlist is None:
        raise ApiProblem(404, "not_found", "Resource not found")
    return playlist_responses(db, [playlist])[0]


@router.patch(
    "/{playlistId}",
    response_model=PlaylistResponse,
    operation_id="updatePlaylist",
    responses=WRITE_ERRORS,
)
def update_playlist(playlistId: UUID, data: PlaylistPatch, db: Db, user: CurrentUser):
    playlist = owned_playlist(db, playlistId, user.id)
    service.update_playlist(
        db, playlist, user.id, **data.model_dump(exclude_unset=True)
    )
    return saved_playlist(db, playlist)


@router.delete(
    "/{playlistId}",
    status_code=204,
    operation_id="deletePlaylist",
    responses=WRITE_ERRORS,
)
def delete_playlist(playlistId: UUID, db: Db, user: CurrentUser):
    service.delete_playlist(db, owned_playlist(db, playlistId, user.id), user.id)
    db.commit()
    return Response(status_code=204)


@router.post(
    "/{playlistId}/tracks",
    response_model=PlaylistResponse,
    operation_id="addPlaylistTrack",
    responses={**WRITE_ERRORS, 409: {"model": ApiError}},
)
def add_playlist_track(
    playlistId: UUID, data: PlaylistTrackWrite, db: Db, user: CurrentUser
):
    playlist = owned_playlist(db, playlistId, user.id)
    require_track(db, data.track_id)
    try:
        service.add_playlist_track(db, playlist, user.id, data.track_id)
    except service.PlaylistTrackAlreadyExistsError as exc:
        raise ApiProblem(409, "conflict", "Track is already in this playlist") from exc
    return saved_playlist(db, playlist)


@router.put(
    "/{playlistId}/tracks",
    response_model=PlaylistResponse,
    operation_id="reorderPlaylistTracks",
    responses=WRITE_ERRORS,
)
def reorder_playlist_tracks(
    playlistId: UUID, data: PlaylistOrderWrite, db: Db, user: CurrentUser
):
    playlist = owned_playlist(db, playlistId, user.id)
    try:
        service.reorder_playlist_tracks(db, playlist, user.id, data.track_ids)
    except service.PlaylistTrackOrderError as exc:
        raise ApiProblem(422, "validation_error", "Invalid request data") from exc
    return saved_playlist(db, playlist)


@router.delete(
    "/{playlistId}/tracks/{trackId}",
    response_model=PlaylistResponse,
    operation_id="removePlaylistTrack",
    responses=WRITE_ERRORS,
)
def remove_playlist_track(playlistId: UUID, trackId: UUID, db: Db, user: CurrentUser):
    playlist = owned_playlist(db, playlistId, user.id)
    try:
        service.remove_playlist_track(db, playlist, user.id, trackId)
    except service.PlaylistTrackNotFoundError as exc:
        raise ApiProblem(404, "not_found", "Resource not found") from exc
    return saved_playlist(db, playlist)
