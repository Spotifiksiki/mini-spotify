"""Manage the standalone schema and serialize the agreed public Track shape."""
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy.engine import Connection

# Locate the shared Backend mappings when running the root CLI.
from scripts import catalog_models  # noqa: F401
from app.schemas.track import TrackAttribution, TrackResponse  # noqa: F401,E402


def upgrade_catalog(connection: Connection) -> None:
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).with_name("catalog_migrations")))
    config.attributes["connection"] = connection
    command.upgrade(config, "head")
