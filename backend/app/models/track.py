"""Catalog tables. Track matches the agreed ER diagram."""
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Track(Base):
    __tablename__ = "tracks"
    __table_args__ = (
        CheckConstraint("duration_ms > 0", name="ck_tracks_positive_duration"),
        UniqueConstraint("audio_key", name="uq_tracks_audio_key"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    title: Mapped[str] = mapped_column(String(255))
    artist: Mapped[str] = mapped_column(String(255))
    album: Mapped[str] = mapped_column(String(255))
    genre: Mapped[str] = mapped_column(String(100))
    duration_ms: Mapped[int] = mapped_column(Integer)
    audio_key: Mapped[str] = mapped_column(Text)
    cover_url: Mapped[str | None] = mapped_column(Text)
    attribution: Mapped["TrackLicense"] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, uselist=False, lazy="raise",
    )


class TrackLicense(Base):
    """Source credits used to build the public Track.attribution object."""
    __tablename__ = "track_licenses"

    track_id: Mapped[UUID] = mapped_column(ForeignKey("tracks.id", ondelete="CASCADE"), primary_key=True)
    creator: Mapped[str] = mapped_column(String(255))
    license: Mapped[str] = mapped_column(String(255))
    license_url: Mapped[str | None] = mapped_column(Text)
    source_url: Mapped[str] = mapped_column(Text)
    attribution: Mapped[str] = mapped_column(Text)
