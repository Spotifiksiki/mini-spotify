from collections.abc import Generator

from fastapi import Depends
from fastapi.security import (
    HTTPAuthorizationCredentials,
    HTTPBearer,
)
from jwt.exceptions import InvalidTokenError
from sqlalchemy.orm import Session

from app.core.tokens import get_user_id_from_token
from app.db.session import SessionLocal
from app.models.user import User


bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="bearerAuth",
)


class AuthenticationRequired(Exception):
    """Ошибка отсутствующей или недействительной авторизации."""


def get_db() -> Generator[Session, None, None]:
    with SessionLocal() as session:
        yield session


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(
        bearer_scheme
    ),
    db: Session = Depends(get_db),
) -> User:
    # Проверяем наличие заголовка Authorization: Bearer <token>.
    if credentials is None:
        raise AuthenticationRequired()

    # Проверяем подпись, тип и срок действия JWT.
    try:
        user_id = get_user_id_from_token(
            credentials.credentials
        )
    except InvalidTokenError as exc:
        raise AuthenticationRequired() from exc

    # Находим пользователя, которому принадлежит JWT.
    user = db.get(User, user_id)

    if user is None:
        raise AuthenticationRequired()

    return user