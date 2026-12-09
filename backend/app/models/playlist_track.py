
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Integer,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PlaylistTrack(Base):
    __tablename__ = "playlist_tracks"

    # Ограничения целостности таблицы.
    __table_args__ = (
        # Один трек может находиться в плейлисте только один раз.
        UniqueConstraint(
            "playlist_id",
            "track_id",
            name="uq_playlist_tracks_playlist_track",
        ),

        # Два трека не могут занимать одну позицию.
        UniqueConstraint(
            "playlist_id",
            "position",
            name="uq_playlist_tracks_playlist_position",
        ),

        # Позиция трека не может быть отрицательной.
        CheckConstraint(
            "position >= 0",
            name="ck_playlist_tracks_position_nonnegative",
        ),
    )

    # Уникальный идентификатор записи.
    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )

    # Плейлист, которому принадлежит трек.
    playlist_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("playlists.id", ondelete="CASCADE"),
        nullable=False,
    )

    # Идентификатор музыкального трека.
    track_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("tracks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Позиция трека внутри плейлиста.
    position: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )
