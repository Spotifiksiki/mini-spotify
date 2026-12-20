"""For You authorization, user isolation, and cold-start integration tests."""

from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import settings
from app.core.tokens import create_access_token
from app.db.session import engine
from app.main import app
from app.models.favorite import Favorite
from app.models.listening_event import ListeningEvent
from app.models.playlist import Playlist
from app.models.playlist_track import PlaylistTrack
from app.models.track import Track, TrackLicense
from app.models.track_embedding import EmbeddingRelease, TrackEmbedding
from app.models.user import User

pytestmark = pytest.mark.skipif(
    settings.postgres_db != "mini_spotify_test", reason="Dedicated PostgreSQL test DB required"
)


@pytest.fixture
def users_and_vectors(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("for-you-test-key-with-at-least-thirty-two-bytes"))
    monkeypatch.setattr(settings, "ai_discovery_enabled", True)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT current_database()")) == "mini_spotify_test"
        transaction = connection.begin_nested()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            users = [
                User(id=uuid4(), email=f"{uuid4()}@example.com", login=uuid4().hex, password_hash="fixture")
                for _ in range(4)
            ]
            db.add_all(users)
            tracks = []
            for index in range(3):
                track = Track(
                    id=uuid4(), title=f"Profile Test {index}", artist="Test Artist",
                    album="Test Album", genre="Test", duration_ms=10_000,
                    audio_key=f"{uuid4()}.mp3", cover_url=None,
                )
                track.attribution = TrackLicense(
                    track_id=track.id, creator="Creator", license="CC0-1.0",
                    license_url=None, source_url="https://example.com/audio", attribution="credit",
                )
                db.add(track)
                tracks.append(track)
            release = EmbeddingRelease(
                version=f"profile-{uuid4().hex}", model_id="test", model_revision="test",
                preprocessing_version="test", embedding_dimension=512, active=True,
            )
            db.add(release)
            db.flush()
            for index, track in enumerate(tracks):
                vector = [0.0] * 512
                vector[index] = 1.0
                db.add(TrackEmbedding(
                    track_id=track.id, embedding_version=release.version, model_id="test",
                    model_revision="test", embedding=vector, embedding_dimension=512,
                    audio_sha256="a" * 64, preprocessing_version="test",
                ))
            db.add_all([
                Favorite(user_id=users[0].id, track_id=tracks[0].id),
                Favorite(user_id=users[1].id, track_id=tracks[1].id),
                ListeningEvent(
                    id=uuid4(), user_id=users[1].id, track_id=tracks[1].id,
                    event_type="completed", position_ms=0, played_ms=10_000,
                    listen_ratio=Decimal("1.0000"), client_event_id=uuid4(),
                    request_hash="a" * 64, occurred_at=datetime.now(UTC),
                ),
            ])
            db.flush()
            playlist = Playlist(
                id=uuid4(), owner_id=users[3].id, name="Own playlist", visibility="public",
            )
            db.add(playlist)
            db.flush()
            db.add(PlaylistTrack(
                id=uuid4(), playlist_id=playlist.id, track_id=tracks[2].id, position=0,
            ))
            db.flush()

            def override_db():
                yield db

            previous = app.dependency_overrides.copy()
            app.dependency_overrides[get_db] = override_db
            try:
                with TestClient(app) as client:
                    yield client, users, tracks, release
            finally:
                app.dependency_overrides.clear()
                app.dependency_overrides.update(previous)
        transaction.rollback()
        connection.rollback()


def test_for_you_isolates_users_and_handles_cold_start(users_and_vectors):
    client, users, tracks, release = users_and_vectors
    path = "/api/v1/ai/recommendations/for-you"
    for user, expected in ((users[0], tracks[0]), (users[1], tracks[1]), (users[3], tracks[2])):
        client.headers["Authorization"] = f"Bearer {create_access_token(user.id)}"
        response = client.get(path, params={"limit": 2})
        assert response.status_code == 200
        body = response.json()
        assert body["strategy"] == "hybrid_mmr"
        assert body["model_version"] == release.version
        assert body["items"][0]["id"] == str(expected.id)
    client.headers["Authorization"] = f"Bearer {create_access_token(users[2].id)}"
    cold = client.get(path, params={"limit": 2})
    assert cold.status_code == 200
    assert cold.json()["strategy"] == "cold_start"
    assert cold.json()["fallback_reason"] == "no_positive_signals"
    assert cold.json()["items"][0]["id"] == str(tracks[1].id)


def test_for_you_auth_validation_and_feature_flag(users_and_vectors, monkeypatch):
    client, users, _, _ = users_and_vectors
    path = "/api/v1/ai/recommendations/for-you"
    assert client.get(path).status_code == 401
    client.headers["Authorization"] = f"Bearer {create_access_token(users[0].id)}"
    assert client.get(path, params={"limit": 101}).status_code == 422
    monkeypatch.setattr(settings, "ai_discovery_enabled", False)
    response = client.get(path)
    assert response.status_code == 503
    assert set(response.json()) == {"code", "message"}


def test_for_you_reflects_successful_preference_change(users_and_vectors):
    client, users, tracks, _ = users_and_vectors
    client.headers["Authorization"] = f"Bearer {create_access_token(users[2].id)}"
    path = "/api/v1/ai/recommendations/for-you"
    assert client.get(path).json()["strategy"] == "cold_start"
    saved = client.put(f"/api/v1/users/me/favorites/{tracks[0].id}")
    assert saved.status_code == 204
    refreshed = client.get(path)
    assert refreshed.status_code == 200
    assert refreshed.json()["strategy"] == "hybrid_mmr"
    assert refreshed.json()["items"][0]["id"] == str(tracks[0].id)
