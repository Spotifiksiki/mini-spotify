"""Create tracks and license credits in the standalone catalog."""

import sqlalchemy as sa
from alembic import op

revision = "catalog_0001"
# Standalone only. Attach to the current backend head when Issue #5 lands.
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "tracks",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("artist", sa.String(255), nullable=False),
        sa.Column("album", sa.String(255), nullable=False),
        sa.Column("genre", sa.String(100), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("audio_key", sa.Text(), nullable=False),
        sa.Column("cover_url", sa.Text(), nullable=True),
        sa.CheckConstraint("duration_ms > 0", name="ck_tracks_positive_duration"),
        sa.UniqueConstraint("audio_key", name="uq_tracks_audio_key"),
    )
    op.create_table(
        "track_licenses",
        sa.Column("track_id", sa.Uuid(), sa.ForeignKey("tracks.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("creator", sa.String(255), nullable=False),
        sa.Column("license", sa.String(255), nullable=False),
        sa.Column("license_url", sa.Text(), nullable=True),
        sa.Column("source_url", sa.Text(), nullable=False),
        sa.Column("attribution", sa.Text(), nullable=False),
    )


def downgrade():
    op.drop_table("track_licenses")
    op.drop_table("tracks")
