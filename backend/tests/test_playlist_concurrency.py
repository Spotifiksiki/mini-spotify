"""Concurrent playlist operations use separate PostgreSQL sessions."""

from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.playlist import Playlist
from app.models.playlist_track import PlaylistTrack
from app.models.track import Track
from app.models.user import User
from app.services.playlists import (
    PlaylistTrackAlreadyExistsError,
    add_playlist_track,
    create_playlist,
    remove_playlist_track,
    reorder_playlist_tracks,
)


@pytest.mark.parametrize("scenario", ["different", "same", "reorder", "add_remove"])
def test_concurrent_playlist_changes(scenario: str) -> None:
    if settings.postgres_db != "mini_spotify_test":
        pytest.skip("Requires isolated PostgreSQL test database")

    suffix = uuid4().hex[:12]
    ids = [uuid4() for _ in range(3)]
    with SessionLocal.begin() as db:
        owner = User(email=f"concurrent-{suffix}@example.com", login=suffix, password_hash="test-hash")
        db.add(owner)
        db.flush()
        playlist = create_playlist(db, owner.id, "Concurrent test", "private")
        owner_id, playlist_id = owner.id, playlist.id
        db.add_all([
            Track(id=track_id, title="Test", artist="Test", album="Test", genre="Pop",
                  duration_ms=1000, audio_key=f"test/{track_id}.mp3")
            for track_id in ids
        ])
        db.flush()
        if scenario in {"reorder", "add_remove"}:
            add_playlist_track(db, playlist, owner_id, ids[0])
            add_playlist_track(db, playlist, owner_id, ids[1])

    def run(operation: str) -> str:
        with SessionLocal.begin() as db:
            playlist = db.get(Playlist, playlist_id)
            if operation == "add0":
                try:
                    add_playlist_track(db, playlist, owner_id, ids[0])
                except PlaylistTrackAlreadyExistsError:
                    return "duplicate"
            elif operation == "add1":
                add_playlist_track(db, playlist, owner_id, ids[1])
            elif operation == "add2":
                add_playlist_track(db, playlist, owner_id, ids[2])
            elif operation == "remove0":
                remove_playlist_track(db, playlist, owner_id, ids[0])
            elif operation == "forward":
                reorder_playlist_tracks(db, playlist, owner_id, ids[:2])
            else:
                reorder_playlist_tracks(db, playlist, owner_id, ids[1::-1])
        return "ok"

    operations = {
        "different": ("add0", "add1"),
        "same": ("add0", "add0"),
        "reorder": ("forward", "reverse"),
        "add_remove": ("add2", "remove0"),
    }[scenario]
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(executor.map(run, operations))
        with SessionLocal() as db:
            rows = db.scalars(select(PlaylistTrack).where(PlaylistTrack.playlist_id == playlist_id)
                              .order_by(PlaylistTrack.position)).all()
            track_ids = [row.track_id for row in rows]
            assert len(track_ids) == len(set(track_ids))
            assert [row.position for row in rows] == list(range(len(rows)))
            if scenario == "different":
                assert set(track_ids) == set(ids[:2])
            elif scenario == "same":
                assert sorted(results) == ["duplicate", "ok"]
                assert track_ids == ids[:1]
            elif scenario == "reorder":
                assert track_ids in (ids[:2], ids[1::-1])
            else:
                assert set(track_ids) == set(ids[1:])
    finally:
        with SessionLocal.begin() as db:
            db.delete(db.get(Playlist, playlist_id))
            for track_id in ids:
                db.delete(db.get(Track, track_id))
            db.delete(db.get(User, owner_id))
