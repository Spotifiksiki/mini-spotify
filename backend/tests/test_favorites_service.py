from app.services.favorites import add_favorite, remove_favorite
from unittest.mock import MagicMock
from uuid import uuid4

from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session

from app.services.favorites import add_favorite, list_favorites

import pytest

from app.models.favorite import Favorite


def test_add_favorite():
    # Проверяем формирование запроса добавления.
    db = MagicMock(spec=Session)
    user_id = uuid4()
    track_id = uuid4()

    result = add_favorite(
        db,
        user_id,
        track_id,
    )

    assert result is None

    # Запрос должен быть выполнен ровно один раз.
    db.execute.assert_called_once()

    statement = db.execute.call_args.args[0]

    # Получаем SQL для PostgreSQL.
    sql = str(
        statement.compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )

    assert "INSERT INTO favorites" in sql
    assert str(user_id) in sql
    assert str(track_id) in sql

    # Повторное добавление не должно вызывать ошибку.
    assert "ON CONFLICT (user_id, track_id) DO NOTHING" in sql

    # Транзакцией управляет вызывающий код.
    db.commit.assert_not_called()


def test_add_favorite_isolated_by_user():
    # Один и тот же трек может быть избранным
    # у разных пользователей.
    track_id = uuid4()
    first_user_id = uuid4()
    second_user_id = uuid4()

    first_db = MagicMock(spec=Session)
    second_db = MagicMock(spec=Session)

    add_favorite(first_db, first_user_id, track_id)
    add_favorite(second_db, second_user_id, track_id)

    first_statement = first_db.execute.call_args.args[0]
    second_statement = second_db.execute.call_args.args[0]

    options = {"literal_binds": True}

    first_sql = str(
        first_statement.compile(
            dialect=postgresql.dialect(),
            compile_kwargs=options,
        )
    )

    second_sql = str(
        second_statement.compile(
            dialect=postgresql.dialect(),
            compile_kwargs=options,
        )
    )

    assert str(first_user_id) in first_sql
    assert str(second_user_id) in second_sql

    # Трек одинаковый, пользователи разные.
    assert str(track_id) in first_sql
    assert str(track_id) in second_sql


def test_remove_favorite():
    # Проверяем SQL-запрос удаления из избранного.
    db = MagicMock(spec=Session)
    user_id = uuid4()
    track_id = uuid4()

    result = remove_favorite(
        db,
        user_id,
        track_id,
    )

    assert result is None

    db.execute.assert_called_once()

    statement = db.execute.call_args.args[0]

    sql = str(
        statement.compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )

    assert "DELETE FROM favorites" in sql
    assert "WHERE favorites.user_id =" in sql
    assert "AND favorites.track_id =" in sql

    assert str(user_id) in sql
    assert str(track_id) in sql

    # Сервис не завершает транзакцию самостоятельно.
    db.commit.assert_not_called()


def test_remove_favorite_repeated_request():
    # Повторное удаление не должно вызывать ошибку
    # на уровне сервисной функции.
    db = MagicMock(spec=Session)
    user_id = uuid4()
    track_id = uuid4()

    remove_favorite(db, user_id, track_id)
    remove_favorite(db, user_id, track_id)

    # Оба запроса выполняются без исключений.
    assert db.execute.call_count == 2
    db.commit.assert_not_called()


def test_remove_favorite_isolated_by_user():
    # Проверяем, что запрос ограничен владельцем избранного.
    db = MagicMock(spec=Session)

    user_id = uuid4()
    other_user_id = uuid4()
    track_id = uuid4()

    remove_favorite(db, user_id, track_id)

    statement = db.execute.call_args.args[0]

    sql = str(
        statement.compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )

    # Запрос относится только к текущему пользователю.
    assert str(user_id) in sql
    assert str(other_user_id) not in sql
    assert str(track_id) in sql



def test_list_favorites_returns_items():
    # Проверяем получение записей и общего количества.
    db = MagicMock(spec=Session)
    user_id = uuid4()
    track_id = uuid4()

    favorite = Favorite(
        user_id=user_id,
        track_id=track_id,
    )

    db.scalar.return_value = 3
    db.scalars.return_value.all.return_value = [favorite]

    items, total = list_favorites(db, user_id)

    assert items == [favorite]
    assert total == 3

    db.scalar.assert_called_once()
    db.scalars.assert_called_once()


def test_list_favorites_query():
    # Проверяем фильтрацию, сортировку и пагинацию SQL.
    db = MagicMock(spec=Session)
    user_id = uuid4()

    db.scalar.return_value = 0
    db.scalars.return_value.all.return_value = []

    # Вторая страница по 7 записей.
    list_favorites(
        db,
        user_id,
        page=2,
        page_size=7,
    )

    count_query = db.scalar.call_args.args[0]
    items_query = db.scalars.call_args.args[0]

    options = {"literal_binds": True}

    count_sql = str(
        count_query.compile(
            dialect=postgresql.dialect(),
            compile_kwargs=options,
        )
    )

    items_sql = str(
        items_query.compile(
            dialect=postgresql.dialect(),
            compile_kwargs=options,
        )
    )

    # Оба запроса ограничены текущим пользователем.
    for sql in (count_sql, items_sql):
        assert "favorites.user_id =" in sql
        assert str(user_id) in sql

    # Вторая страница: пропускаем первые 7 записей.
    assert "LIMIT 7" in items_sql
    assert "OFFSET 7" in items_sql

    # Проверяем порядок сортировки.
    assert (
        "ORDER BY favorites.added_at DESC, "
        "favorites.track_id ASC"
    ) in items_sql


def test_list_favorites_empty():
    # Проверяем пользователя без избранных композиций.
    db = MagicMock(spec=Session)

    db.scalar.return_value = 0
    db.scalars.return_value.all.return_value = []

    items, total = list_favorites(
        db,
        uuid4(),
    )

    assert items == []
    assert total == 0


@pytest.mark.parametrize(
    "page,page_size",
    [
        (0, 20),
        (-1, 20),
        (1, 0),
        (1, 101),
    ],
)
def test_list_favorites_invalid_pagination(
    page,
    page_size,
):
    # Некорректные параметры пагинации отклоняются.
    db = MagicMock(spec=Session)

    with pytest.raises(ValueError):
        list_favorites(
            db,
            uuid4(),
            page=page,
            page_size=page_size,
        )

    # При ошибке запросы в базу не выполняются.
    db.scalar.assert_not_called()
    db.scalars.assert_not_called()
