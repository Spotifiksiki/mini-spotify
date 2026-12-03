
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import inspect, text

from app.core.config import settings
from app.db.session import engine


def test_postgresql_migration():
    # Защита от случайного изменения рабочей базы.
    if settings.postgres_db != "mini_spotify_test":
        pytest.skip("Требуется POSTGRES_DB=mini_spotify_test")

    # Проверяем реальное подключение к тестовой базе.
    with engine.connect() as connection:
        database_name = connection.execute(
            text("SELECT current_database()")
        ).scalar_one()

    assert database_name == "mini_spotify_test"

    # Применяем миграции Alembic автоматически.
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_config = Config(str(backend_dir / "alembic.ini"))
    alembic_config.set_main_option(
        "script_location", str(backend_dir / "alembic")
    )

    command.upgrade(alembic_config, "head")

    # Проверяем созданную таблицу и её столбцы.
    inspector = inspect(engine)
    assert {"users", "tracks", "track_licenses"} <= set(inspector.get_table_names())

    columns = {
        column["name"]: column
        for column in inspector.get_columns("users")
    }

    required_columns = {
        "id", "email", "login", "password_hash", "created_at"
    }
    assert required_columns <= columns.keys()

    # Все необходимые столбцы должны иметь NOT NULL.
    for name in required_columns:
        assert columns[name]["nullable"] is False

    # Проверяем первичный ключ.
    primary_key = inspector.get_pk_constraint("users")
    assert primary_key["constrained_columns"] == ["id"]

    # Проверяем UNIQUE для email и login.
    unique_constraints = {
        frozenset(item["column_names"])
        for item in inspector.get_unique_constraints("users")
    }

    assert frozenset({"email"}) in unique_constraints
    assert frozenset({"login"}) in unique_constraints

    # Проверяем сохранённую ревизию Alembic.
    with engine.connect() as connection:
        revision = connection.execute(
            text("SELECT version_num FROM alembic_version")
        ).scalar_one()

    assert revision == ScriptDirectory.from_config(alembic_config).get_current_head()
