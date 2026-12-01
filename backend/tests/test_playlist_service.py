from unittest.mock import MagicMock
from sqlalchemy.orm import Session

from uuid import uuid4

import pytest

from sqlalchemy.dialects import postgresql
from app.models.playlist import Playlist
from app.services.playlists import (
    can_manage_playlist,
    can_view_playlist,
    get_visible_playlist,
    create_playlist,
    update_playlist,
    delete_playlist,
    list_visible_playlists,
)


@pytest.mark.parametrize(
    "visibility,is_owner,expected",
    [
        ("private", True, True),
        ("public", True, True),
        ("private", False, False),
        ("public", False, True),
    ],
)
def test_can_view_playlist(visibility, is_owner, expected):
    # Создаём плейлист без сохранения в БД.
    owner_id = uuid4()
    user_id = owner_id if is_owner else uuid4()

    playlist = Playlist(
        owner_id=owner_id,
        name="My Music",
        visibility=visibility,
    )

    assert can_view_playlist(playlist, user_id) is expected


@pytest.mark.parametrize(
    "visibility,is_owner,expected",
    [
        ("private", True, True),
        ("public", True, True),
        ("private", False, False),
        ("public", False, False),
    ],
)
def test_can_manage_playlist(visibility, is_owner, expected):
    # Только владелец может изменять плейлист.
    owner_id = uuid4()
    user_id = owner_id if is_owner else uuid4()

    playlist = Playlist(
        owner_id=owner_id,
        name="My Music",
        visibility=visibility,
    )

    assert can_manage_playlist(playlist, user_id) is expected



@pytest.mark.parametrize(
    "visibility,is_owner,expected_visible",
    [
        ("private", True, True),
        ("public", True, True),
        ("private", False, False),
        ("public", False, True),
    ],
)
def test_get_visible_playlist(
    visibility,
    is_owner,
    expected_visible,
):
    # Создаём тестовые идентификаторы.
    owner_id = uuid4()
    user_id = owner_id if is_owner else uuid4()
    playlist_id = uuid4()

    # Создаём объект плейлиста без обращения к PostgreSQL.
    playlist = Playlist(
        id=playlist_id,
        owner_id=owner_id,
        name="My Music",
        visibility=visibility,
    )

    # Имитируем сессию базы данных.
    db = MagicMock(spec=Session)
    db.get.return_value = playlist

    result = get_visible_playlist(
        db,
        playlist_id,
        user_id,
    )

    # Проверяем, правильно ли обработаны права доступа.
    if expected_visible:
        assert result is playlist
    else:
        assert result is None

    db.get.assert_called_once_with(Playlist, playlist_id)


def test_get_visible_playlist_not_found():
    # Проверяем ситуацию, когда плейлиста нет в базе.
    db = MagicMock(spec=Session)
    db.get.return_value = None

    playlist_id = uuid4()
    user_id = uuid4()

    result = get_visible_playlist(
        db,
        playlist_id,
        user_id,
    )

    assert result is None
    db.get.assert_called_once_with(Playlist, playlist_id)



@pytest.mark.parametrize(
    "visibility",
    ["private", "public"],
)
def test_create_playlist(visibility):
    # Создаём идентификатор владельца.
    owner_id = uuid4()

    # Имитируем сессию SQLAlchemy.
    db = MagicMock(spec=Session)

    # Вызываем сервис создания плейлиста.
    playlist = create_playlist(
        db=db,
        owner_id=owner_id,
        name="My Playlist",
        visibility=visibility,
    )

    # Проверяем созданный объект.
    assert isinstance(playlist, Playlist)
    assert playlist.owner_id == owner_id
    assert playlist.name == "My Playlist"
    assert playlist.visibility == visibility

    # Проверяем взаимодействие с сессией.
    db.add.assert_called_once_with(playlist)
    db.flush.assert_called_once_with()

    # Сервис не должен самостоятельно фиксировать транзакцию.
    db.commit.assert_not_called()


def test_create_playlist_owner_is_required():
    # Проверяем, что сервис получает владельца явно,
    # а не пытается выбрать его самостоятельно.
    db = MagicMock(spec=Session)
    owner_id = uuid4()

    playlist = create_playlist(
        db=db,
        owner_id=owner_id,
        name="Favorites Mix",
        visibility="private",
    )

    assert playlist.owner_id == owner_id
    assert playlist.cover_url is None



def test_update_playlist_name():
    # Владелец изменяет название плейлиста.
    owner_id = uuid4()
    db = MagicMock(spec=Session)

    playlist = Playlist(
        owner_id=owner_id,
        name="Old Name",
        visibility="private",
    )

    result = update_playlist(
        db,
        playlist,
        owner_id,
        name="New Name",
    )

    assert result is playlist
    assert playlist.name == "New Name"
    assert playlist.visibility == "private"

    db.flush.assert_called_once_with()
    db.commit.assert_not_called()


def test_update_playlist_visibility():
    # Владелец делает приватный плейлист публичным.
    owner_id = uuid4()
    db = MagicMock(spec=Session)

    playlist = Playlist(
        owner_id=owner_id,
        name="My Music",
        visibility="private",
    )

    update_playlist(
        db,
        playlist,
        owner_id,
        visibility="public",
    )

    assert playlist.name == "My Music"
    assert playlist.visibility == "public"
    db.flush.assert_called_once_with()


def test_update_playlist_both_fields():
    # Владелец одновременно меняет название и видимость.
    owner_id = uuid4()
    db = MagicMock(spec=Session)

    playlist = Playlist(
        owner_id=owner_id,
        name="Old Name",
        visibility="private",
    )

    update_playlist(
        db,
        playlist,
        owner_id,
        name="New Name",
        visibility="public",
    )

    assert playlist.name == "New Name"
    assert playlist.visibility == "public"
    db.flush.assert_called_once_with()


def test_update_playlist_forbidden():
    # Другой пользователь не может изменять плейлист.
    owner_id = uuid4()
    other_user_id = uuid4()
    db = MagicMock(spec=Session)

    playlist = Playlist(
        owner_id=owner_id,
        name="Private Music",
        visibility="private",
    )

    with pytest.raises(PermissionError):
        update_playlist(
            db,
            playlist,
            other_user_id,
            name="Hacked Name",
        )

    assert playlist.name == "Private Music"
    db.flush.assert_not_called()


def test_update_playlist_without_changes():
    # Нельзя выполнять обновление без переданных полей.
    owner_id = uuid4()
    db = MagicMock(spec=Session)

    playlist = Playlist(
        owner_id=owner_id,
        name="My Music",
        visibility="private",
    )

    with pytest.raises(ValueError):
        update_playlist(
            db,
            playlist,
            owner_id,
        )

    db.flush.assert_not_called()



@pytest.mark.parametrize("visibility", ["private", "public"])
def test_delete_playlist_by_owner(visibility):
    # Владелец может удалить любой свой плейлист.
    owner_id = uuid4()
    db = MagicMock(spec=Session)

    playlist = Playlist(
        owner_id=owner_id,
        name="My Music",
        visibility=visibility,
    )

    result = delete_playlist(
        db,
        playlist,
        owner_id,
    )

    assert result is None

    # Проверяем, что удаление действительно запрошено.
    db.delete.assert_called_once_with(playlist)
    db.flush.assert_called_once_with()

    # Сервис не должен самостоятельно завершать транзакцию.
    db.commit.assert_not_called()


@pytest.mark.parametrize("visibility", ["private", "public"])
def test_delete_playlist_forbidden(visibility):
    # Другой пользователь не может удалить чужой плейлист.
    owner_id = uuid4()
    other_user_id = uuid4()
    db = MagicMock(spec=Session)

    playlist = Playlist(
        owner_id=owner_id,
        name="Other User Music",
        visibility=visibility,
    )

    with pytest.raises(PermissionError):
        delete_playlist(
            db,
            playlist,
            other_user_id,
        )

    # При отсутствии прав база не должна изменяться.
    db.delete.assert_not_called()
    db.flush.assert_not_called()
    db.commit.assert_not_called()



def test_list_visible_playlists_returns_items():
    # Проверяем возврат списка и общего количества.
    db = MagicMock(spec=Session)
    user_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=user_id,
        name="My Music",
        visibility="private",
    )

    db.scalar.return_value = 3
    db.scalars.return_value.all.return_value = [playlist]

    items, total = list_visible_playlists(db, user_id)

    assert items == [playlist]
    assert total == 3

    db.scalar.assert_called_once()
    db.scalars.assert_called_once()


def test_list_visible_playlists_query():
    # Проверяем фильтрацию, сортировку и пагинацию SQL.
    db = MagicMock(spec=Session)
    user_id = uuid4()

    db.scalar.return_value = 0
    db.scalars.return_value.all.return_value = []

    list_visible_playlists(
        db,
        user_id,
        page=3,
        page_size=5,
    )

    count_query = db.scalar.call_args.args[0]
    items_query = db.scalars.call_args.args[0]

    # Компилируем SQL, но не обращаемся к PostgreSQL.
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

    # Обе выборки должны учитывать права доступа.
    for sql in (count_sql, items_sql):
        assert str(user_id) in sql
        assert "playlists.owner_id" in sql
        assert "OR playlists.visibility = 'public'" in sql

    # Третья страница: пропускаем 10 записей.
    assert "LIMIT 5" in items_sql
    assert "OFFSET 10" in items_sql

    # Стабильный порядок результатов.
    assert (
        "ORDER BY playlists.created_at DESC, "
        "playlists.id DESC"
    ) in items_sql


def test_list_visible_playlists_empty():
    # Проверяем ситуацию без доступных плейлистов.
    db = MagicMock(spec=Session)

    db.scalar.return_value = 0
    db.scalars.return_value.all.return_value = []

    items, total = list_visible_playlists(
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
def test_list_visible_playlists_invalid_pagination(
    page,
    page_size,
):
    # Некорректные параметры должны отклоняться.
    db = MagicMock(spec=Session)

    with pytest.raises(ValueError):
        list_visible_playlists(
            db,
            uuid4(),
            page=page,
            page_size=page_size,
        )

    db.scalar.assert_not_called()
    db.scalars.assert_not_called()
