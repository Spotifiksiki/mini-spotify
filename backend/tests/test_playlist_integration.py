from app.db.base import Base
from sqlalchemy import text

from app.services.playlists import (
    add_playlist_track,
    reorder_playlist_tracks,
)

from uuid import uuid4

import pytest

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.user import User
from app.services.playlists import (
    create_playlist,
    get_visible_playlist,
    update_playlist,
)


def test_playlist_visibility_in_postgresql():
    # Защищаем основную базу от тестовых изменений.
    if settings.postgres_db != "mini_spotify_test":
        pytest.skip("Требуется POSTGRES_DB=mini_spotify_test")

    db = SessionLocal()

    try:
        # Создаём двух независимых пользователей.
        suffix = uuid4().hex[:12]

        owner = User(
            email=f"owner-{suffix}@example.com",
            login=f"owner_{suffix}",
            password_hash="test-hash",
        )

        other_user = User(
            email=f"other-{suffix}@example.com",
            login=f"other_{suffix}",
            password_hash="test-hash",
        )

        db.add_all([owner, other_user])
        db.flush()

        # Владелец создаёт приватный плейлист.
        playlist = create_playlist(
            db=db,
            owner_id=owner.id,
            name="Тестовый плейлист",
            visibility="private",
        )

        playlist_id = playlist.id

        # Сбрасываем кеш объектов SQLAlchemy,
        # чтобы при следующем обращении данные читались из БД.
        db.expire_all()

        # Владелец видит свой приватный плейлист.
        assert get_visible_playlist(
            db, playlist_id, owner.id
        ) is not None

        # Другой пользователь его не видит.
        assert get_visible_playlist(
            db, playlist_id, other_user.id
        ) is None

        # Другой пользователь не может изменять плейлист.
        with pytest.raises(PermissionError):
            update_playlist(
                db,
                playlist,
                other_user.id,
                visibility="public",
            )

        # Владелец делает плейлист публичным.
        update_playlist(
            db,
            playlist,
            owner.id,
            visibility="public",
        )

        db.expire_all()

        # Теперь другой пользователь может его просматривать.
        visible_playlist = get_visible_playlist(
            db, playlist_id, other_user.id
        )

        assert visible_playlist is not None
        assert visible_playlist.visibility == "public"

    finally:
        # Отменяем все изменения теста.
        # Пользователи и плейлист не сохраняются.
        db.rollback()
        db.close()


def test_playlist_track_reordering_in_postgresql():
    # Используем только тестовую базу.
    if settings.postgres_db != "mini_spotify_test":
        pytest.skip("Требуется POSTGRES_DB=mini_spotify_test")

    with SessionLocal() as db:
        try:
            # Временно загружаем описание таблицы tracks
            # из PostgreSQL, пока ORM-модель Track находится в PR #82.
            Base.metadata.reflect(
                bind=db.get_bind(),
                only=["tracks"],
            )

            suffix = uuid4().hex[:12]

            # Создаём владельца.
            owner = User(
                email=f"tracks-{suffix}@example.com",
                login=f"tracks_{suffix}",
                password_hash="test-hash",
            )
            db.add(owner)
            db.flush()

            # Создаём его плейлист.
            playlist = create_playlist(
                db=db,
                owner_id=owner.id,
                name="Плейлист для перестановки",
                visibility="private",
            )

            # Создаём два тестовых трека.
            track_ids = [uuid4(), uuid4()]

            for track_id in track_ids:
                db.execute(
                    text("""
                        INSERT INTO tracks
                        (id, title, artist, album, genre,
                         duration_ms, audio_key)
                        VALUES
                        (:id, 'Тестовый трек', 'Исполнитель',
                         'Альбом', 'Поп', 120000, :audio_key)
                    """),
                    {
                        "id": track_id,
                        "audio_key": f"test/{track_id}.mp3",
                    },
                )

            # Добавляем треки в исходном порядке.
            for track_id in track_ids:
                add_playlist_track(
                    db, playlist, owner.id, track_id
                )

            def get_order():
                return db.execute(
                    text("""
                        SELECT track_id, position
                        FROM playlist_tracks
                        WHERE playlist_id = :playlist_id
                        ORDER BY position
                    """),
                    {"playlist_id": playlist.id},
                ).all()

            # Проверяем исходный порядок.
            assert get_order() == [
                (track_ids[0], 0),
                (track_ids[1], 1),
            ]

            # Меняем треки местами.
            reorder_playlist_tracks(
                db,
                playlist,
                owner.id,
                list(reversed(track_ids)),
            )

            # Проверяем новый порядок в PostgreSQL.
            assert get_order() == [
                (track_ids[1], 0),
                (track_ids[0], 1),
            ]

        finally:
            # Отменяем все тестовые изменения.
            db.rollback()