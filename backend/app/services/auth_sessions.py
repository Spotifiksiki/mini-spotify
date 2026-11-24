from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.tokens import create_refresh_token, hash_refresh_token
from app.models.auth_session import AuthSession


REFRESH_SESSION_LIFETIME = timedelta(days=14)


def create_refresh_session(
    db: Session,
    user_id: UUID,
) -> tuple[str, AuthSession]:
    now = datetime.now(UTC)
    refresh_token = create_refresh_token()

    auth_session = AuthSession(
        user_id=user_id,
        token_hash=hash_refresh_token(refresh_token),
        issued_at=now,
        expires_at=now + REFRESH_SESSION_LIFETIME,
    )

    db.add(auth_session)

    return refresh_token, auth_session