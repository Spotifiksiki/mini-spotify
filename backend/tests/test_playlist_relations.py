
from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Integer,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from app.models.favorite import Favorite
from app.models.playlist_track import PlaylistTrack

def test_playlist_track_columns():
    # Проверяем название таблицы и необходимые поля.
    table = PlaylistTrack.__table__

    assert table.name == "playlist_tracks"
    assert set(table.columns.keys()) == {
        "id",
        "playlist_id",
        "track_id",
        "position",
    }

def test_playlist_track_primary_key():
    # Проверяем идентификатор записи.
    table = PlaylistTrack.__table__

    assert table.c.id.primary_key
    assert isinstance(table.c.id.type, PG_UUID)
    assert table.c.id.server_default is not None

def test_playlist_track_foreign_keys():
    # Проверяем связи с плейлистом и каталогом.
    table = PlaylistTrack.__table__

    playlist_fk = next(iter(table.c.playlist_id.foreign_keys))
    track_fk = next(iter(table.c.track_id.foreign_keys))

    assert playlist_fk.target_fullname == "playlists.id"
    assert track_fk.target_fullname == "tracks.id"

    assert playlist_fk.ondelete == "CASCADE"
    assert track_fk.ondelete == "CASCADE"

    assert not table.c.playlist_id.nullable
    assert not table.c.track_id.nullable

def test_playlist_track_unique_constraints():
    # Запрещаем повтор трека и одинаковые позиции.
    table = PlaylistTrack.__table__

    unique_constraints = {
        tuple(column.name for column in constraint.columns)
        for constraint in table.constraints
        if isinstance(constraint, UniqueConstraint)
    }

    assert ("playlist_id", "track_id") in unique_constraints
    assert ("playlist_id", "position") in unique_constraints

def test_playlist_track_position():
    # Позиция должна быть целым неотрицательным числом.
    table = PlaylistTrack.__table__

    assert isinstance(table.c.position.type, Integer)
    assert not table.c.position.nullable

    checks = {
        constraint.name: str(constraint.sqltext)
        for constraint in table.constraints
        if isinstance(constraint, CheckConstraint)
    }

    assert (
        checks["ck_playlist_tracks_position_nonnegative"]
        == "position >= 0"
    )

def test_favorite_columns():
    # Проверяем структуру таблицы избранного.
    table = Favorite.__table__

    assert table.name == "favorites"
    assert set(table.columns.keys()) == {
        "user_id",
        "track_id",
        "added_at",
    }

def test_favorite_primary_key():
    # Пользователь не может добавить трек дважды.
    table = Favorite.__table__

    primary_key = {
        column.name
        for column in table.primary_key.columns
    }

    assert primary_key == {"user_id", "track_id"}

    assert isinstance(table.c.user_id.type, PG_UUID)
    assert isinstance(table.c.track_id.type, PG_UUID)

def test_favorite_foreign_keys():
    # Проверяем ссылки на пользователя и трек.
    table = Favorite.__table__

    user_fk = next(iter(table.c.user_id.foreign_keys))
    track_fk = next(iter(table.c.track_id.foreign_keys))

    assert user_fk.target_fullname == "users.id"
    assert track_fk.target_fullname == "tracks.id"

    assert user_fk.ondelete == "CASCADE"
    assert track_fk.ondelete == "CASCADE"

def test_favorite_added_at():
    # Проверяем автоматическое заполнение даты.
    table = Favorite.__table__

    assert isinstance(table.c.added_at.type, DateTime)
    assert table.c.added_at.type.timezone is True

    assert not table.c.added_at.nullable
    assert table.c.added_at.server_default is not None