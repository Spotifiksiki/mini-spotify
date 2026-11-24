"""Manage the standalone schema and serialize the agreed public Track shape."""
from pathlib import Path
from uuid import UUID

from alembic import command
from alembic.config import Config
from pydantic import BaseModel, ConfigDict, PositiveInt
from sqlalchemy.engine import Connection

from scripts.catalog_models import Track, TrackLicense


def upgrade_catalog(connection: Connection) -> None:
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).with_name("catalog_migrations")))
    config.attributes["connection"] = connection
    command.upgrade(config, "head")


class TrackAttribution(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    creator: str
    source_url: str
    license: str
    license_url: str | None = None


class TrackResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    title: str
    artist: str
    album: str
    genre: str
    duration_ms: PositiveInt
    cover_url: str | None
    attribution: TrackAttribution

    @classmethod
    def from_catalog(cls, track: Track, credit: TrackLicense) -> "TrackResponse":
        if track.id != credit.track_id:
            raise ValueError("Attribution belongs to a different track")
        return cls(
            id=track.id,
            title=track.title,
            artist=track.artist,
            album=track.album,
            genre=track.genre,
            duration_ms=track.duration_ms,
            cover_url=track.cover_url,
            attribution=TrackAttribution.model_validate(credit),
        )
