
import pytest
from sqlalchemy import CheckConstraint, String, Text
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import DBAPIError
from sqlalchemy.schema import CreateTable
from sqlalchemy import text

from app.core.config import settings
from app.db.session import engine
from app.models.user import User
from app.models.playlist import Playlist


def test_playlist_table_name():
    # Проверяем название таблицы в PostgreSQL.
    assert Playlist.__tablename__ == "playlists"


def test_playlist_columns():
    # Проверяем наличие всех необходимых полей.
    expected_columns = {
        "id",
        "owner_id",
        "name",
        "visibility",
        "cover_url",
        "created_at",
    }

    actual_columns = set(Playlist.__table__.columns.keys())

    assert actual_columns == expected_columns


def test_playlist_column_constraints():
    # Проверяем типы, обязательность и длину полей.
    table = Playlist.__table__

    assert table.c.id.primary_key
    assert not table.c.owner_id.nullable

    assert isinstance(table.c.name.type, String)
    assert table.c.name.type.length == 100
    assert not table.c.name.nullable

    assert isinstance(table.c.visibility.type, String)
    assert table.c.visibility.type.length == 7
    assert not table.c.visibility.nullable

    assert isinstance(table.c.cover_url.type, Text)
    assert table.c.cover_url.nullable

    assert not table.c.created_at.nullable


def test_playlist_owner_foreign_key():
    # Проверяем связь плейлиста с пользователем.
    owner_column = Playlist.__table__.c.owner_id

    foreign_key = next(iter(owner_column.foreign_keys))

    assert foreign_key.target_fullname == "users.id"
    assert foreign_key.ondelete == "CASCADE"


def test_playlist_check_constraints():
    # Проверяем ограничения названия и видимости.
    constraints = {
        constraint.name: str(constraint.sqltext)
        for constraint in Playlist.__table__.constraints
        if isinstance(constraint, CheckConstraint)
    }

    assert "ck_playlists_name_not_blank" in constraints
    assert "ck_playlists_visibility" in constraints

    assert "name ~ ('[^[:space:]'" in constraints[
        "ck_playlists_name_not_blank"
    ]

    assert "visibility IN ('private', 'public')" in constraints[
        "ck_playlists_visibility"
    ]


def test_playlist_defaults():
    # Проверяем значения, назначаемые PostgreSQL.
    table = Playlist.__table__

    assert table.c.id.server_default is not None
    assert table.c.visibility.server_default is not None
    assert table.c.created_at.server_default is not None

    assert str(table.c.visibility.server_default.arg) == "'private'"


def test_playlist_postgresql_sql():
    # Проверяем генерацию SQL без обращения к базе.
    sql = str(
        CreateTable(Playlist.__table__).compile(
            dialect=postgresql.dialect()
        )
    )

    assert "CREATE TABLE playlists" in sql
    assert "REFERENCES users (id) ON DELETE CASCADE" in sql
    assert "CHECK" in sql


@pytest.mark.parametrize(
    "name,valid",
    [
        ("", False),
        (" \t\n ", False),
        ("\u00a0", False),
        ("\u2003", False),
        ("\u202f", False),
        ("Музыка", True),
        ("A" * 100, True),
        ("A" * 101, False),
    ],
)
def test_playlist_name_check_in_postgresql(name, valid):
    if settings.postgres_db != "mini_spotify_test":
        pytest.skip("Требуется POSTGRES_DB=mini_spotify_test")

    check = next(
        constraint for constraint in Playlist.__table__.constraints
        if constraint.name == "ck_playlists_name_not_blank"
    )
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TEMP TABLE playlist_name_probe "
            f"(name varchar(100) NOT NULL CHECK ({check.sqltext})) "
            "ON COMMIT DROP"
        ))
        savepoint = connection.begin_nested()
        if valid:
            connection.execute(
                text("INSERT INTO playlist_name_probe (name) VALUES (:name)"),
                {"name": name},
            )
        else:
            with pytest.raises(DBAPIError):
                connection.execute(
                    text("INSERT INTO playlist_name_probe (name) VALUES (:name)"),
                    {"name": name},
                )
        savepoint.rollback()
