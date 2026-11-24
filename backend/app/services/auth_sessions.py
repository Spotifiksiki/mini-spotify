from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import update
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


def rotate_refresh_session(
    db: Session,
    refresh_token: str,
) -> tuple[str, UUID, datetime] | None:
    now = datetime.now(UTC)
    new_refresh_token = create_refresh_token()

    rotated = db.execute(
        update(AuthSession)
        .where(
            AuthSession.token_hash == hash_refresh_token(refresh_token),
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now,
        )
        .values(
            token_hash=hash_refresh_token(new_refresh_token),
        )
        .returning(
            AuthSession.user_id,
            AuthSession.expires_at,
        )
    ).one_or_none()

    if rotated is None:
        return None

    return (
        new_refresh_token,
        rotated.user_id,
        rotated.expires_at,
    )


def revoke_refresh_session(
    db: Session,
    refresh_token: str,
) -> bool:
    now = datetime.now(UTC)

    # Отзываем только действующую сессию с подходящим токеном.
    revoked_id = db.execute(
        update(AuthSession)
        .where(
            AuthSession.token_hash == hash_refresh_token(refresh_token),
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now,
        )
        .values(revoked_at=now)
        .returning(AuthSession.id)
    ).scalar_one_or_none()

    return revoked_id is not None