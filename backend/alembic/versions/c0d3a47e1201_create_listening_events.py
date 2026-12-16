"""Создание таблицы событий прослушивания с защитой от дублей и индексом истории."""
import sqlalchemy as sa
from alembic import op


revision = "c0d3a47e1201"
down_revision = "8db71cfa4357"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "listening_events",
        sa.Column(
            "id", sa.Uuid(), primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id", sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "track_id", sa.Uuid(),
            sa.ForeignKey("tracks.id", ondelete="RESTRICT"), nullable=False,
        ),
        sa.Column("event_type", sa.String(9), nullable=False),
        sa.Column("position_ms", sa.Integer(), nullable=False),
        sa.Column("played_ms", sa.Integer(), nullable=False),
        sa.Column("listen_ratio", sa.Numeric(5, 4), nullable=False),
        sa.Column("client_event_id", sa.Uuid(), nullable=False),
        sa.Column("request_hash", sa.String(64), nullable=False),
        sa.Column(
            "occurred_at", sa.DateTime(timezone=True), nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
        sa.CheckConstraint(
            "event_type IN ('skipped', 'listened', 'completed')",
            name="ck_listening_events_event_type",
        ),
        sa.CheckConstraint(
            "played_ms >= 1", name="ck_listening_events_played_positive",
        ),
        sa.CheckConstraint(
            "position_ms >= 0", name="ck_listening_events_position_nonnegative",
        ),
        sa.CheckConstraint(
            "listen_ratio >= 0 AND listen_ratio <= 1",
            name="ck_listening_events_ratio_bounds",
        ),
        sa.UniqueConstraint(
            "user_id", "client_event_id",
            name="uq_listening_events_user_client_event",
        ),
    )
    op.create_index(
        "ix_listening_events_user_history", "listening_events",
        ["user_id", "occurred_at", "id"],
    )


def downgrade() -> None:
    op.drop_index("ix_listening_events_user_history", table_name="listening_events")
    op.drop_table("listening_events")
