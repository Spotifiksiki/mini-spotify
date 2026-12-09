"""Создание таблиц плейлистов и избранных треков."""

import sqlalchemy as sa
from alembic import op


revision = "8db71cfa4357"
down_revision = "1bf24c80e6a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Создаём таблицу плейлистов.
    op.create_table(
        "playlists",
        sa.Column(
            "id",
            sa.Uuid(),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "owner_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "name",
            sa.Text(),
            nullable=False,
        ),
        sa.Column(
            "visibility",
            sa.String(7),
            nullable=False,
            server_default=sa.text("'private'"),
        ),
        sa.Column(
            "cover_url",
            sa.Text(),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
        sa.CheckConstraint(
            "length(name) > 0",
            name="ck_playlists_name_not_blank",
        ),
        sa.CheckConstraint(
            "visibility IN ('private', 'public')",
            name="ck_playlists_visibility",
        ),
    )

    op.create_index(
        "ix_playlists_owner_id",
        "playlists",
        ["owner_id"],
    )

    # 2. Создаём таблицу связей плейлистов и треков.
    op.create_table(
        "playlist_tracks",
        sa.Column(
            "id",
            sa.Uuid(),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "playlist_id",
            sa.Uuid(),
            sa.ForeignKey("playlists.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "track_id",
            sa.Uuid(),
            sa.ForeignKey("tracks.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "position",
            sa.Integer(),
            nullable=False,
        ),
        sa.UniqueConstraint(
            "playlist_id",
            "track_id",
            name="uq_playlist_tracks_playlist_track",
        ),
        sa.UniqueConstraint(
            "playlist_id",
            "position",
            name="uq_playlist_tracks_playlist_position",
        ),
        sa.CheckConstraint(
            "position >= 0",
            name="ck_playlist_tracks_position_nonnegative",
        ),
    )

    op.create_index(
        "ix_playlist_tracks_track_id",
        "playlist_tracks",
        ["track_id"],
    )

    # 3. Создаём таблицу избранных треков.
    op.create_table(
        "favorites",
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "track_id",
            sa.Uuid(),
            sa.ForeignKey("tracks.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "added_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
    )

    op.create_index(
        "ix_favorites_track_id",
        "favorites",
        ["track_id"],
    )


def downgrade() -> None:
    # Удаляем таблицы в обратном порядке,
    # чтобы не нарушить внешние ключи.

    op.drop_index(
        "ix_favorites_track_id",
        table_name="favorites",
    )
    op.drop_table("favorites")

    op.drop_index(
        "ix_playlist_tracks_track_id",
        table_name="playlist_tracks",
    )
    op.drop_table("playlist_tracks")

    op.drop_index(
        "ix_playlists_owner_id",
        table_name="playlists",
    )
    op.drop_table("playlists")