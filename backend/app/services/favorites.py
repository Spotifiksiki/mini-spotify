from sqlalchemy import delete
from uuid import UUID
from sqlalchemy import func, select

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.favorite import Favorite


def add_favorite(
    db: Session,
    user_id: UUID,
    track_id: UUID,
) -> None:
    # Формируем запрос на добавление трека в избранное.
    statement = (
        insert(Favorite)
        .values(
            user_id=user_id,
            track_id=track_id,
        )
        .on_conflict_do_nothing(
            index_elements=[
                Favorite.user_id,
                Favorite.track_id,
            ]
        )
    )

    # Выполняем запрос внутри текущей транзакции.
    db.execute(statement)



def remove_favorite(
    db: Session,
    user_id: UUID,
    track_id: UUID,
) -> None:
    # Формируем запрос на удаление трека из избранного.
    statement = (
        delete(Favorite)
        .where(
            Favorite.user_id == user_id,
            Favorite.track_id == track_id,
        )
    )

    # Удаляем запись только для текущего пользователя.
    db.execute(statement)



def list_favorites(
    db: Session,
    user_id: UUID,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[Favorite], int]:
    # Проверяем корректность номера страницы.
    if page < 1:
        raise ValueError("Номер страницы должен быть не меньше 1")

    # Проверяем допустимый размер страницы.
    if not 1 <= page_size <= 100:
        raise ValueError("Размер страницы должен быть от 1 до 100")

    # Подсчитываем избранные треки только текущего пользователя.
    total_query = (
        select(func.count())
        .select_from(Favorite)
        .where(Favorite.user_id == user_id)
    )

    total = db.scalar(total_query)

    # Вычисляем количество записей для пропуска.
    offset = (page - 1) * page_size

    if offset >= (total or 0):
        return [], int(total or 0)

    # Получаем записи избранного текущего пользователя.
    favorites_query = (
        select(Favorite)
        .where(Favorite.user_id == user_id)
        .order_by(
            Favorite.added_at.desc(),
            Favorite.track_id.asc(),
        )
        .limit(page_size)
        .offset(offset)
    )

    favorites = db.scalars(favorites_query).all()

    return list(favorites), int(total or 0)
