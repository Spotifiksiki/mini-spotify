"""Модель итоговых событий воспроизведения для конкретного пользователя."""
from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint, DateTime, Float, ForeignKey, Index, Integer,
    String, UniqueConstraint, func, text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ListeningEvent(Base):
    __tablename__ = "listening_events"
    __table_args__ = (
        CheckConstraint(
            "event_type IN ('skipped', 'listened', 'completed')",
            name="ck_listening_events_event_type",
        ),
        CheckConstraint("played_ms >= 1", name="ck_listening_events_played_positive"),
        CheckConstraint("position_ms >= 0", name="ck_listening_events_position_nonnegative"),
        CheckConstraint(
            "listen_ratio >= 0 AND listen_ratio <= 1",
            name="ck_listening_events_ratio_bounds",
        ),
        UniqueConstraint(
            "user_id", "client_event_id",
            name="uq_listening_events_user_client_event",
        ),
        Index("ix_listening_events_user_history", "user_id", "occurred_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    track_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("tracks.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(9), nullable=False)
    position_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    played_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    listen_ratio: Mapped[float] = mapped_column(Float, nullable=False)
    client_event_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), nullable=False,
    )
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
        server_default=func.current_timestamp(),
    )
