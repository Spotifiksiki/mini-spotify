"""Recommendation rankings against an isolated PostgreSQL database."""

from datetime import UTC, datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import Column, DateTime, MetaData, String, Table, Uuid, select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import settings
from app.core.tokens import create_access_token
from app.db.session import engine
from app.main import app
from app.models.listening_event import ListeningEvent
from app.models.playlist import Playlist
from app.models.playlist_track import PlaylistTrack
from app.models.track import Track, TrackLicense
from app.models.user import User
from app.schemas.auth import ApiError
from app.services.recommendations import popular_ranking_query, similar_tracks

pytestmark = pytest.mark.skipif(
    settings.postgres_db != "mini_spotify_test", reason="Dedicated PostgreSQL test DB required"
)


@pytest.fixture
def catalog(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("recommendation-test-key-at-least-thirty-two-bytes"))
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            user = User(id=uuid4(), email=f"{uuid4()}@example.com", login=uuid4().hex, password_hash="fixture")
            other = User(id=uuid4(), email=f"{uuid4()}@example.com", login=uuid4().hex, password_hash="fixture")
            db.add_all([user, other])
            ids = {key: UUID(int=1000 + index) for index, key in enumerate("ABCDEF")}
            for key, track_id in ids.items():
                track = Track(id=track_id, title=key, artist="Artist", album="Album", genre="Pop",
                              duration_ms=1000, audio_key=f"recommendations/{uuid4()}.mp3")
                track.attribution = TrackLicense(track_id=track_id, creator="Creator", license="CC0",
                                                 source_url="https://example.com", attribution="Credit")
                db.add(track)
            db.flush()
            playlists = []
            for visibility, keys, owner in [
                ("public", "ABC", user), ("public", "ABD", other),
                ("private", "ACE", other), ("public", "BE", other),
                ("private", "AF", user),
            ]:
                playlist = Playlist(owner_id=owner.id, name=f"Fixture {uuid4()}", visibility=visibility)
                db.add(playlist)
                db.flush()
                db.add_all(PlaylistTrack(playlist_id=playlist.id, track_id=ids[key], position=position)
                           for position, key in enumerate(keys))
                playlists.append(playlist)
            db.flush()

            def override_db():
                yield db

            previous = app.dependency_overrides.copy()
            app.dependency_overrides[get_db] = override_db
            try:
                with TestClient(app) as client:
                    client.headers["Authorization"] = f"Bearer {create_access_token(user.id)}"
                    yield client, db, ids, playlists, other
            finally:
                app.dependency_overrides.clear()
                app.dependency_overrides.update(previous)
        transaction.rollback()


def test_public_playlist_ranking_and_pagination(catalog):
    client, _, ids, _, _ = catalog
    url = f"/api/v1/tracks/{ids['A']}/similar"
    response = client.get(url)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"items", "page", "page_size", "total"}
    assert body["total"] == 3
    assert [item["id"] for item in body["items"]] == [str(ids[key]) for key in "BCD"]
    assert body["items"][0]["attribution"]["creator"] == "Creator"
    assert client.get(url, params={"page_size": 1, "page": 2}).json()["items"][0]["id"] == str(ids["C"])
    for page in (10, 10**100):
        beyond = client.get(url, params={"page": page})
        assert beyond.status_code == 200
        assert beyond.json() == {"items": [], "page": page, "page_size": 20, "total": 3}
    for _ in range(3):
        assert client.get(url).json() == body


def test_visibility_changes_and_removed_links(catalog):
    client, db, ids, playlists, _ = catalog
    url = f"/api/v1/tracks/{ids['A']}/similar"

    playlists[1].visibility = "private"
    db.flush()
    assert [item["id"] for item in client.get(url).json()["items"]] == [str(ids[key]) for key in "BC"]
    playlists[1].visibility = "public"
    db.delete(db.scalar(select(PlaylistTrack).where(
        PlaylistTrack.playlist_id == playlists[0].id, PlaylistTrack.track_id == ids["C"]
    )))
    db.flush()
    assert [item["id"] for item in client.get(url).json()["items"]] == [str(ids[key]) for key in "BD"]


def test_empty_result_is_http_200(catalog):
    client, db, ids, _, _ = catalog
    assert similar_tracks(db, ids["A"], 1, 20).total == 3
    response = client.get(f"/api/v1/tracks/{ids['F']}/similar")
    assert response.status_code == 200
    assert response.json() == {"items": [], "page": 1, "page_size": 20, "total": 0}


def test_api_error_responses(catalog):
    client, _, ids, _, _ = catalog
    source = f"/api/v1/tracks/{ids['A']}/similar"
    missing = client.get(f"/api/v1/tracks/{UUID(int=9999)}/similar")
    assert missing.status_code == 404
    assert missing.json() == {"code": "not_found", "message": "Track not found"}
    assert ApiError.model_validate(missing.json()).model_dump() == missing.json()

    invalid_uuid = client.get("/api/v1/tracks/not-a-uuid/similar")
    assert invalid_uuid.status_code == 422
    assert invalid_uuid.json() == {"code": "validation_error", "message": "Invalid request data"}
    assert ApiError.model_validate(invalid_uuid.json()).model_dump() == invalid_uuid.json()
    for params in ({"page": 0}, {"page_size": 0}, {"page_size": 101}):
        response = client.get(source, params=params)
        assert response.status_code == 422
        assert response.json() == invalid_uuid.json()

    del client.headers["Authorization"]
    missing_token = client.get(source)
    assert missing_token.status_code == 401
    assert missing_token.json() == {"code": "unauthorized", "message": "Authentication required"}
    assert ApiError.model_validate(missing_token.json()).model_dump() == missing_token.json()
    assert missing_token.headers["WWW-Authenticate"] == "Bearer"

    client.headers["Authorization"] = "Bearer invalid.jwt.token"
    invalid_token = client.get(source)
    assert invalid_token.status_code == 401
    assert invalid_token.json() == missing_token.json()
    assert invalid_token.headers["WWW-Authenticate"] == "Bearer"


def test_recommendations_are_independent_of_authenticated_user(catalog):
    client, _, ids, _, other = catalog
    source = f"/api/v1/tracks/{ids['A']}/similar"
    expected = client.get(source).json()
    client.headers["Authorization"] = f"Bearer {create_access_token(other.id)}"
    assert client.get(source).json() == expected


POPULAR = "/api/v1/recommendations/popular"


def test_popular_page_from_other_users_completions(catalog, monkeypatch):
    client, db, ids, _, other = catalog
    now = datetime.now(UTC)

    class FrozenTime(datetime):
        @classmethod
        def now(cls, tz):
            return now.astimezone(tz)

    monkeypatch.setattr("app.services.recommendations.datetime", FrozenTime)
    start = now - timedelta(days=7)
    tick = timedelta(microseconds=1)
    for key, kind, timestamp in [
        ("A", "completed", start), ("B", "completed", now),
        ("C", "completed", now), ("C", "completed", now),
        ("D", "completed", start - tick), ("D", "completed", now + tick),
        ("E", "listened", now), ("F", "skipped", now),
    ]:
        db.add(ListeningEvent(
            user_id=other.id, track_id=ids[key], event_type=kind, played_ms=1000,
            position_ms=1000, listen_ratio=1, client_event_id=uuid4(),
            request_hash="a" * 64, occurred_at=timestamp,
        ))
    db.flush()
    for page, keys in [(1, "CA"), (2, "B"), (10**100, "")]:
        response = client.get(POPULAR, params={"page": page, "page_size": 2})
        assert response.status_code == 200
        data = response.json()
        assert (data["page"], data["page_size"], data["total"]) == (page, 2, 3)
        assert [item["id"] for item in data["items"]] == [str(ids[key]) for key in keys]
        assert all(item["attribution"]["creator"] == "Creator" for item in data["items"])


def test_empty_popular_and_errors(catalog):
    client = catalog[0]
    response = client.get(POPULAR)
    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "page": 1, "page_size": 20}
    for params in ({"page": 0}, {"page_size": 0}, {"page_size": 101}):
        response = client.get(POPULAR, params=params)
        assert response.status_code == 422
        assert ApiError.model_validate(response.json()).code == "validation_error"
    del client.headers["Authorization"]
    response = client.get(POPULAR)
    assert response.status_code == 401
    assert ApiError.model_validate(response.json()).code == "unauthorized"


def test_popular_ranking_boundaries_and_ties():
    now = datetime(2026, 12, 9, 12, tzinfo=UTC)
    with engine.begin() as connection:
        events = Table(
            f"recommendation_events_{uuid4().hex}", MetaData(),
            Column("id", Uuid, primary_key=True),
            Column("track_id", Uuid, nullable=False),
            Column("event_type", String(20), nullable=False),
            Column("occurred_at", DateTime(timezone=True), nullable=False),
            prefixes=["TEMPORARY"], postgresql_on_commit="DROP",
        )
        events.create(connection)
        rows = []

        def add(track: int, kind: str, occurred_at: datetime):
            rows.append({"id": uuid4(), "track_id": UUID(int=track),
                         "event_type": kind, "occurred_at": occurred_at})

        for _ in range(4):
            add(1000, "completed", now - timedelta(hours=1))
        add(1000, "completed", (now - timedelta(hours=168)).astimezone(timezone(timedelta(hours=3))))
        for track in (1001, 1002):
            for _ in range(3):
                add(track, "completed", now.astimezone(timezone(timedelta(hours=-5))))
        add(1003, "skipped", now)
        add(1000, "listened", now)
        add(1000, "completed", now - timedelta(hours=168, microseconds=1))
        add(1000, "completed", now + timedelta(microseconds=1))
        connection.execute(events.insert(), rows)

        expected = [
            (UUID(int=1000), 5), (UUID(int=1001), 3), (UUID(int=1002), 3),
        ]
        for same_instant in (now, now.astimezone(timezone(timedelta(hours=3))),
                             now.astimezone(timezone(timedelta(hours=-5)))):
            ranked = connection.execute(popular_ranking_query(events, same_instant)).all()
            assert [(row.track_id, row.score) for row in ranked] == expected
        with pytest.raises(ValueError, match="timezone-aware"):
            popular_ranking_query(events, now.replace(tzinfo=None))
