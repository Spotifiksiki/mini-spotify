"""Versioned CLAP embeddings stored separately from catalog tracks."""

from datetime import datetime
from uuid import UUID

from pgvector.sqlalchemy import VECTOR
from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class EmbeddingRelease(Base):
    __tablename__ = "embedding_releases"
    __table_args__ = (
        Index("uq_embedding_releases_one_active", "active", unique=True, postgresql_where=text("active")),
    )

    version: Mapped[str] = mapped_column(String(100), primary_key=True)
    model_id: Mapped[str] = mapped_column(String(255))
    model_revision: Mapped[str] = mapped_column(String(64))
    preprocessing_version: Mapped[str] = mapped_column(String(100))
    embedding_dimension: Mapped[int] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))


class TrackEmbedding(Base):
    __tablename__ = "track_embeddings"
    __table_args__ = (
        CheckConstraint("embedding_dimension = 512", name="ck_track_embeddings_dimension"),
        Index("ix_track_embeddings_version", "embedding_version"),
    )

    track_id: Mapped[UUID] = mapped_column(ForeignKey("tracks.id", ondelete="CASCADE"), primary_key=True)
    embedding_version: Mapped[str] = mapped_column(
        String(100), ForeignKey("embedding_releases.version", ondelete="RESTRICT"), primary_key=True
    )
    model_id: Mapped[str] = mapped_column(String(255))
    model_revision: Mapped[str] = mapped_column(String(64))
    embedding: Mapped[list[float]] = mapped_column(VECTOR(512))
    embedding_dimension: Mapped[int] = mapped_column(Integer)
    audio_sha256: Mapped[str] = mapped_column(String(64))
    preprocessing_version: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), onupdate=text("now()")
    )
