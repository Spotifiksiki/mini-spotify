"""Short-lived, reusable grants scoped to a user and one recording."""
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from jwt.exceptions import InvalidTokenError

from app.core.tokens import JWT_ALGORITHM, get_jwt_secret

AUDIO_LIFETIME_SECONDS = 900
AUDIO_AUDIENCE = "mini-spotify-audio"


def create_audio_token(user_id: UUID, track_id: UUID) -> tuple[str, datetime]:
    now = datetime.now(UTC).replace(microsecond=0)
    expires = now + timedelta(seconds=AUDIO_LIFETIME_SECONDS)
    payload = {"sub": str(user_id), "track_id": str(track_id), "type": "audio",
               "aud": AUDIO_AUDIENCE, "iat": now, "exp": expires}
    token = jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)
    return token, expires


def verify_audio_token(token: str, track_id: UUID) -> UUID:
    payload = jwt.decode(
        token, get_jwt_secret(), algorithms=[JWT_ALGORITHM], audience=AUDIO_AUDIENCE,
        options={"require": ["sub", "track_id", "type", "iat", "exp", "aud"]},
    )
    try:
        user_id = UUID(payload["sub"])
        bound_track = UUID(payload["track_id"])
    except (ValueError, TypeError, AttributeError) as exc:
        raise InvalidTokenError("Invalid audio grant") from exc
    if payload["type"] != "audio" or bound_track != track_id:
        raise InvalidTokenError("Invalid audio grant scope")
    return user_id
