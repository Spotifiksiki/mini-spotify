from unittest.mock import MagicMock
from sqlalchemy.orm import Session

from app.models.playlist_track import PlaylistTrack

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
    add_playlist_track,
    PlaylistTrackAlreadyExistsError,
    remove_playlist_track,
    PlaylistTrackNotFoundError,
    PlaylistTrackOrderError,
    reorder_playlist_tracks,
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

    db.scalar.return_value = 20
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


def test_add_track_to_empty_playlist():
    # Первый трек должен получить позицию 0.
    owner_id = uuid4()
    track_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="My Music",
        visibility="private",
    )

    db = MagicMock(spec=Session)
    db.scalar.side_effect = [None, None]

    result = add_playlist_track(
        db, playlist, owner_id, track_id
    )

    assert isinstance(result, PlaylistTrack)
    assert result.playlist_id == playlist.id
    assert result.track_id == track_id
    assert result.position == 0

    db.add.assert_called_once_with(result)
    db.flush.assert_called_once_with()
    db.commit.assert_not_called()


def test_add_track_uses_row_lock():
    # Проверяем наличие FOR UPDATE в SQL.
    owner_id = uuid4()
    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Music",
        visibility="public",
    )

    db = MagicMock(spec=Session)
    db.scalar.side_effect = [None, None]

    add_playlist_track(db, playlist, owner_id, uuid4())

    query = db.execute.call_args.args[0]
    sql = str(query.compile(dialect=postgresql.dialect()))

    assert "FOR UPDATE" in sql


def test_add_duplicate_track():
    # Повторное добавление должно завершаться ошибкой.
    owner_id = uuid4()
    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Music",
        visibility="private",
    )

    db = MagicMock(spec=Session)
    db.scalar.return_value = uuid4()

    with pytest.raises(PlaylistTrackAlreadyExistsError):
        add_playlist_track(db, playlist, owner_id, uuid4())

    db.add.assert_not_called()
    db.flush.assert_not_called()


@pytest.mark.parametrize("visibility", ["private", "public"])
def test_add_track_forbidden(visibility):
    # Чужой плейлист изменять нельзя.
    owner_id = uuid4()
    other_user_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Music",
        visibility=visibility,
    )

    db = MagicMock(spec=Session)

    with pytest.raises(PermissionError):
        add_playlist_track(
            db, playlist, other_user_id, uuid4()
        )

    db.execute.assert_not_called()
    db.add.assert_not_called()
    db.flush.assert_not_called()


def test_add_track_after_last_position():
    # Новая позиция должна идти после максимальной,
    # даже если в нумерации есть пропуски.
    owner_id = uuid4()
    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Music",
        visibility="private",
    )

    db = MagicMock(spec=Session)
    db.scalar.side_effect = [None, 4]

    result = add_playlist_track(
        db, playlist, owner_id, uuid4()
    )

    assert result.position == 5
    db.flush.assert_called_once_with()



@pytest.mark.parametrize("visibility", ["private", "public"])
def test_remove_playlist_track_by_owner(visibility):
    # Владелец может удалять треки из своего плейлиста.
    owner_id = uuid4()
    track_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="My Music",
        visibility=visibility,
    )

    playlist_track = PlaylistTrack(
        playlist_id=playlist.id,
        track_id=track_id,
        position=0,
    )

    db = MagicMock(spec=Session)
    db.scalar.return_value = playlist_track

    result = remove_playlist_track(
        db, playlist, owner_id, track_id
    )

    assert result is None

    # Удаляется только связь с плейлистом.
    db.delete.assert_called_once_with(playlist_track)
    db.flush.assert_called_once_with()
    db.commit.assert_not_called()

    # Проверяем блокировку перед изменением.
    db.execute.assert_called_once()


@pytest.mark.parametrize("visibility", ["private", "public"])
def test_remove_playlist_track_forbidden(visibility):
    # Другой пользователь не может удалять чужие треки.
    owner_id = uuid4()
    other_user_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Other Music",
        visibility=visibility,
    )

    db = MagicMock(spec=Session)

    with pytest.raises(PermissionError):
        remove_playlist_track(
            db, playlist, other_user_id, uuid4()
        )

    # При отсутствии прав база не должна изменяться.
    db.execute.assert_not_called()
    db.delete.assert_not_called()
    db.flush.assert_not_called()


def test_remove_playlist_track_not_found():
    # Проверяем отсутствие трека в указанном плейлисте.
    owner_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="My Music",
        visibility="private",
    )

    db = MagicMock(spec=Session)
    db.scalar.return_value = None

    with pytest.raises(PlaylistTrackNotFoundError):
        remove_playlist_track(
            db, playlist, owner_id, uuid4()
        )

    db.delete.assert_not_called()
    db.flush.assert_not_called()
    db.commit.assert_not_called()



def test_reorder_playlist_tracks():
    # Проверяем два этапа изменения позиций.
    owner_id = uuid4()
    playlist_id = uuid4()

    playlist = Playlist(
        id=playlist_id,
        owner_id=owner_id,
        name="My Music",
        visibility="private",
    )

    track_ids = [uuid4(), uuid4(), uuid4()]

    rows = [
        PlaylistTrack(
            playlist_id=playlist_id,
            track_id=track_id,
            position=index,
        )
        for index, track_id in enumerate(track_ids)
    ]

    db = MagicMock(spec=Session)
    db.scalars.return_value.all.return_value = rows

    # Сохраняем позиции на каждом этапе flush.
    snapshots = []

    def capture_positions():
        snapshots.append([row.position for row in rows])

    db.flush.side_effect = capture_positions

    # Новый порядок: C, A, B.
    reorder_playlist_tracks(
        db,
        playlist,
        owner_id,
        [track_ids[2], track_ids[0], track_ids[1]],
    )

    assert snapshots == [
        [3, 4, 5],  # Временные позиции
        [1, 2, 0],  # Окончательные позиции
    ]

    assert db.flush.call_count == 2
    db.commit.assert_not_called()


def test_reorder_playlist_tracks_duplicate():
    # Запрещаем повторяющиеся идентификаторы.
    owner_id = uuid4()
    track_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Music",
        visibility="private",
    )

    db = MagicMock(spec=Session)

    with pytest.raises(PlaylistTrackOrderError):
        reorder_playlist_tracks(
            db, playlist, owner_id, [track_id, track_id]
        )

    db.execute.assert_not_called()
    db.flush.assert_not_called()


@pytest.mark.parametrize("case", ["missing", "unknown"])
def test_reorder_playlist_tracks_invalid_set(case):
    # Нельзя пропускать существующие или добавлять новые треки.
    owner_id = uuid4()
    playlist_id = uuid4()
    first_id = uuid4()
    second_id = uuid4()

    playlist = Playlist(
        id=playlist_id,
        owner_id=owner_id,
        name="Music",
        visibility="private",
    )

    rows = [
        PlaylistTrack(
            playlist_id=playlist_id,
            track_id=first_id,
            position=0,
        ),
        PlaylistTrack(
            playlist_id=playlist_id,
            track_id=second_id,
            position=1,
        ),
    ]

    db = MagicMock(spec=Session)
    db.scalars.return_value.all.return_value = rows

    new_order = (
        [first_id]
        if case == "missing"
        else [first_id, uuid4()]
    )

    with pytest.raises(PlaylistTrackOrderError):
        reorder_playlist_tracks(
            db, playlist, owner_id, new_order
        )

    db.flush.assert_not_called()


def test_reorder_playlist_tracks_forbidden():
    # Чужой пользователь не может менять порядок.
    owner_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Music",
        visibility="public",
    )

    db = MagicMock(spec=Session)

    with pytest.raises(PermissionError):
        reorder_playlist_tracks(
            db, playlist, uuid4(), []
        )

    db.execute.assert_not_called()
    db.flush.assert_not_called()


def test_reorder_empty_playlist():
    # Пустой список допустим для пустого плейлиста.
    owner_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Empty Music",
        visibility="private",
    )

    db = MagicMock(spec=Session)
    db.scalars.return_value.all.return_value = []

    reorder_playlist_tracks(
        db, playlist, owner_id, []
    )

    db.flush.assert_not_called()



def test_reorder_playlist_tracks_with_gaps():
    # Проверяем перестановку, если после удаления трека
    # в нумерации остались пропуски.
    owner_id = uuid4()
    playlist_id = uuid4()
    track_ids = [uuid4(), uuid4(), uuid4()]

    playlist = Playlist(
        id=playlist_id,
        owner_id=owner_id,
        name="My Music",
        visibility="private",
    )

    rows = [
        PlaylistTrack(
            playlist_id=playlist_id,
            track_id=track_id,
            position=position,
        )
        for track_id, position in zip(
            track_ids, [0, 2, 5]
        )
    ]

    db = MagicMock(spec=Session)
    db.scalars.return_value.all.return_value = rows

    reorder_playlist_tracks(
        db,
        playlist,
        owner_id,
        [track_ids[2], track_ids[0], track_ids[1]],
    )

    # После перестановки позиции снова идут подряд.
    assert [row.position for row in rows] == [1, 2, 0]
    db.flush.assert_called()
    db.commit.assert_not_called()


def test_reorder_playlist_tracks_same_order():
    # Если порядок уже правильный, ничего менять не нужно.
    owner_id = uuid4()
    playlist_id = uuid4()
    track_ids = [uuid4(), uuid4()]

    playlist = Playlist(
        id=playlist_id,
        owner_id=owner_id,
        name="My Music",
        visibility="private",
    )

    rows = [
        PlaylistTrack(
            playlist_id=playlist_id,
            track_id=track_id,
            position=index,
        )
        for index, track_id in enumerate(track_ids)
    ]

    db = MagicMock(spec=Session)
    db.scalars.return_value.all.return_value = rows

    reorder_playlist_tracks(
        db,
        playlist,
        owner_id,
        track_ids,
    )

    # Не выполняем лишних обновлений.
    db.flush.assert_not_called()


def test_reorder_empty_playlist_with_unknown_track():
    # Нельзя добавить новый трек через операцию перестановки.
    owner_id = uuid4()

    playlist = Playlist(
        id=uuid4(),
        owner_id=owner_id,
        name="Empty Music",
        visibility="private",
    )

    db = MagicMock(spec=Session)
    db.scalars.return_value.all.return_value = []

    with pytest.raises(PlaylistTrackOrderError):
        reorder_playlist_tracks(
            db,
            playlist,
            owner_id,
            [uuid4()],
        )

    db.flush.assert_not_called()
