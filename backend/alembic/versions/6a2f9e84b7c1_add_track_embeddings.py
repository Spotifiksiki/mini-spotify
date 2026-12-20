"""Store versioned CLAP vectors in PostgreSQL 17 with pgvector."""

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import VECTOR


revision = "6a2f9e84b7c1"
down_revision = "c0d3a47e1201"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Fail clearly if the PostgreSQL image lacks pgvector; all supported DB
    # environments must provide it before this migration is applied.
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.create_table(
        "embedding_releases",
        sa.Column("version", sa.String(100), primary_key=True),
        sa.Column("model_id", sa.String(255), nullable=False),
        sa.Column("model_revision", sa.String(64), nullable=False),
        sa.Column("preprocessing_version", sa.String(100), nullable=False),
        sa.Column("embedding_dimension", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index(
        "uq_embedding_releases_one_active", "embedding_releases", ["active"],
        unique=True, postgresql_where=sa.text("active"),
    )
    op.create_table(
        "track_embeddings",
        sa.Column("track_id", sa.Uuid(), sa.ForeignKey("tracks.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("embedding_version", sa.String(100), sa.ForeignKey("embedding_releases.version", ondelete="RESTRICT"), primary_key=True),
        sa.Column("model_id", sa.String(255), nullable=False),
        sa.Column("model_revision", sa.String(64), nullable=False),
        sa.Column("embedding", VECTOR(512), nullable=False),
        sa.Column("embedding_dimension", sa.Integer(), nullable=False),
        sa.Column("audio_sha256", sa.String(64), nullable=False),
        sa.Column("preprocessing_version", sa.String(100), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("embedding_dimension = 512", name="ck_track_embeddings_dimension"),
    )
    op.create_index("ix_track_embeddings_version", "track_embeddings", ["embedding_version"])


def downgrade() -> None:
    op.drop_index("ix_track_embeddings_version", table_name="track_embeddings")
    op.drop_table("track_embeddings")
    op.drop_index("uq_embedding_releases_one_active", table_name="embedding_releases")
    op.drop_table("embedding_releases")
    # Leave the shared extension installed for other possible consumers.
