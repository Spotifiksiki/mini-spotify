"""Temporary browser audio URLs and authenticated MP3 byte delivery."""
import os
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from fastapi.security import APIKeyQuery
from fastapi.responses import JSONResponse, Response, StreamingResponse
from jwt.exceptions import InvalidTokenError
from pydantic import BaseModel
from sqlalchemy.orm import Session
from starlette.background import BackgroundTask

from app.api.deps import get_current_user, get_db
from app.core.config import settings
from app.models.track import Track
from app.models.user import User
from app.schemas.auth import ApiError
from app.services.audio_storage import InvalidRange, parse_range, resolve_audio, stream_file
from app.services.audio_tokens import AUDIO_LIFETIME_SECONDS, create_audio_token, verify_audio_token

router = APIRouter(prefix="/tracks", tags=["Audio"],
                   responses={401: {"model": ApiError}, 404: {"model": ApiError}, 422: {"model": ApiError}})


audio_token_scheme = APIKeyQuery(name="token", scheme_name="audioToken", auto_error=False)


class AudioUrl(BaseModel):
    url: str
    expires_at: datetime
    expires_in: Literal[900]


def audio_error(status: int, code: str, message: str, headers=None):
    return JSONResponse(status_code=status, content={"code": code, "message": message},
                        headers={"Cache-Control": "private, no-store", **(headers or {})})


@router.post("/{trackId}/audio-url", response_model=AudioUrl, operation_id="createTrackAudioUrl")
def create_track_audio_url(
    trackId: UUID,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    track = db.get(Track, trackId)
    if track is None:
        return audio_error(404, "not_found", "Track not found")
    try:
        resolve_audio(settings.audio_root, track.audio_key)
    except (OSError, ValueError, RuntimeError):
        return audio_error(404, "not_found", "Audio file not found")
    token, expires = create_audio_token(user.id, trackId)
    return JSONResponse(
        content={"url": f"/api/v1/tracks/{trackId}/audio?token={token}",
                 "expires_at": expires.isoformat(), "expires_in": AUDIO_LIFETIME_SECONDS},
        headers={"Cache-Control": "no-store"},
    )


@router.get(
    "/{trackId}/audio", operation_id="streamTrack", response_class=Response,
    responses={
        200: {"description": "Full MP3", "content": {"audio/mpeg": {"schema": {"type": "string", "format": "binary"}}}},
        206: {"description": "Single byte range", "content": {"audio/mpeg": {"schema": {"type": "string", "format": "binary"}}}},
        416: {"description": "Unsatisfiable byte range", "model": ApiError},
    },
)
def stream_track(
    trackId: UUID,
    db: Annotated[Session, Depends(get_db, scope="function")],
    token: Annotated[str | None, Depends(audio_token_scheme)],
    range_header: Annotated[str | None, Header(alias="Range")] = None,
):
    try:
        if token is None:
            raise InvalidTokenError("Missing audio grant")
        user_id = verify_audio_token(token, trackId)
    except InvalidTokenError:
        return audio_error(401, "audio_url_invalid_or_expired", "Request a new audio URL.")
    if db.get(User, user_id) is None:
        return audio_error(401, "audio_url_invalid_or_expired", "Request a new audio URL.")
    track = db.get(Track, trackId)
    if track is None:
        return audio_error(404, "not_found", "Track not found")
    try:
        path = resolve_audio(settings.audio_root, track.audio_key)
        stream = path.open("rb")
    except (OSError, ValueError, RuntimeError):
        return audio_error(404, "not_found", "Audio file not found")
    try:
        size = os.fstat(stream.fileno()).st_size
        selection = parse_range(range_header, size)
    except InvalidRange:
        stream.close()
        return audio_error(416, "range_not_satisfiable", "Requested range is not satisfiable",
                           {"Accept-Ranges": "bytes", "Content-Range": f"bytes */{size}"})
    except BaseException:
        stream.close()
        raise
    start, end = selection if selection is not None else (0, size - 1)
    length = max(0, end - start + 1)
    headers = {"Accept-Ranges": "bytes", "Content-Length": str(length),
               "Cache-Control": "private, no-store"}
    if selection is not None:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    return StreamingResponse(stream_file(stream, start, length),
                             status_code=206 if selection is not None else 200,
                             media_type="audio/mpeg", headers=headers,
                             background=BackgroundTask(stream.close))
