"""Catalog tables. Track matches the agreed ER diagram."""
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Track(Base):
    __tablename__ = "tracks"
    __table_args__ = (CheckConstraint("duration_ms > 0"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    title: Mapped[str] = mapped_column(String(255))
    artist: Mapped[str] = mapped_column(String(255))
    album: Mapped[str] = mapped_column(String(255))
    genre: Mapped[str] = mapped_column(String(255))
    duration_ms: Mapped[int] = mapped_column(Integer)
    audio_key: Mapped[str] = mapped_column(Text)
    cover_url: Mapped[str] = mapped_column(Text)


class TrackLicense(Base):
    """Attribution accompanies each recording without extending the Track API."""
    __tablename__ = "track_licenses"

    track_id: Mapped[UUID] = mapped_column(ForeignKey("tracks.id", ondelete="CASCADE"), primary_key=True)
    license: Mapped[str] = mapped_column(String(255))
    license_url: Mapped[str] = mapped_column(Text)
    source_url: Mapped[str] = mapped_column(Text)
    attribution: Mapped[str] = mapped_column(Text)
