
from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Playlist(Base):
    __tablename__ = "playlists"

    # Ограничения целостности таблицы.
    __table_args__ = (
        CheckConstraint(
            "length(btrim(name)) > 0",
            name="ck_playlists_name_not_blank",
        ),
        CheckConstraint(
            "visibility IN ('private', 'public')",
            name="ck_playlists_visibility",
        ),
    )

    # Уникальный идентификатор плейлиста.
    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )

    # Идентификатор владельца плейлиста.
    owner_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Название плейлиста.
    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    # Видимость: приватный или публичный.
    visibility: Mapped[str] = mapped_column(
        String(7),
        nullable=False,
        server_default=text("'private'"),
    )

    # Необязательная ссылка на обложку.
    cover_url: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    # Дата создания.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.current_timestamp(),
    )
