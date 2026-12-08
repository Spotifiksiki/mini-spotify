"""Exercise the shared mappings and normal authenticated API on PostgreSQL."""
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import inspect, select, text, update
from sqlalchemy.exc import DataError, IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import settings
from app.core.tokens import create_access_token, get_jwt_secret
from app.db.base import Base
from app.db.session import engine
from app.main import app
from app.models.track import Track, TrackLicense
from app.models.user import User
from app.services.audio_tokens import AUDIO_AUDIENCE, create_audio_token

pytestmark = pytest.mark.skipif(settings.postgres_db != "mini_spotify_test", reason="Dedicated PostgreSQL test DB required")


@pytest.fixture
def catalog(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("catalog-test-key-with-at-least-thirty-two-bytes"))
    monkeypatch.setattr(settings, "audio_root", tmp_path)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT current_database()")) == "mini_spotify_test"
        transaction = connection.begin_nested()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            user = User(id=uuid4(), email=f"{uuid4()}@example.com", login=uuid4().hex, password_hash="fixture")
            db.add(user)
            rows = []
            marker = "catalog-" + uuid4().hex
            for i, (title, artist, genre) in enumerate([
                (f"{marker}% Sunshine", "Artist One", "Pop"),
                (f"{marker} Sunset", "Artist Two", "Ambient"),
                ("Third Song", f"{marker} Sunrise", "Pop"),
            ]):
                track_id = UUID(int=100 + i)
                track = Track(id=track_id, title=title, artist=artist, album="Album", genre=genre,
                              duration_ms=1000, audio_key=f"{track_id}.mp3", cover_url=None)
                track.attribution = TrackLicense(track_id=track_id, creator="Actual Creator", license="CC0-1.0",
                                                license_url=None, source_url="https://example.com/recording", attribution="credit")
                db.add(track)
                rows.append(track)
                (tmp_path / track.audio_key).write_bytes(bytes(range(250)) * 4)
            db.flush()
            def override_db():
                yield db
            previous = app.dependency_overrides.copy()
            app.dependency_overrides[get_db] = override_db
            try:
                with TestClient(app) as client:
                    client.headers["Authorization"] = f"Bearer {create_access_token(user.id)}"
                    yield client, db, rows, user, tmp_path
            finally:
                app.dependency_overrides.clear()
                app.dependency_overrides.update(previous)
        transaction.rollback()
        connection.rollback()


def audio_url(client, track):
    response = client.post(f"/api/v1/tracks/{track.id}/audio-url")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    result = response.json()
    assert result["expires_in"] == 900
    assert datetime.fromisoformat(result["expires_at"]) > datetime.now(UTC)
    return result["url"]


def test_catalog_search_filters_and_pagination(catalog):
    client, _, rows, _, _ = catalog
    marker = rows[0].title.split("%", 1)[0]
    # Restrict to fixture records even when the real catalog is already imported.
    page = client.get("/api/v1/tracks", params={"q": marker, "page_size": 2}).json()
    assert page["total"] == 3
    assert len(page["items"]) == 2
    second = client.get("/api/v1/tracks", params={"q": marker, "page_size": 2, "page": 2}).json()
    assert len(second["items"]) == 1
    assert {x["id"] for x in page["items"]}.isdisjoint(x["id"] for x in second["items"])
    assert client.get("/api/v1/tracks", params={"q": marker.upper(), "genre": "Ambient"}).json()["items"][0]["id"] == str(rows[1].id)
    assert client.get("/api/v1/tracks", params={"q": marker + "%"}).json()["total"] == 1
    assert client.get("/api/v1/tracks", params={"q": marker + "_"}).json()["total"] == 0
    assert client.get("/api/v1/tracks", params={"page": 10**30}).json()["items"] == []


def test_track_attribution_and_missing_track(catalog):
    client, _, rows, _, _ = catalog
    result = client.get(f"/api/v1/tracks/{rows[0].id}").json()
    assert set(result) == {"id", "title", "artist", "album", "genre", "duration_ms", "cover_url", "attribution"}
    assert result["cover_url"] is None
    assert result["attribution"] == {"creator": "Actual Creator", "license": "CC0-1.0", "license_url": None,
                                      "source_url": "https://example.com/recording"}
    assert client.get(f"/api/v1/tracks/{uuid4()}").status_code == 404
    assert client.get("/api/v1/tracks/not-a-uuid").json()["code"] == "validation_error"


@pytest.mark.parametrize("params", [{"page": 0}, {"page_size": 0}, {"page_size": 101}, {"q": ""}, {"genre": ""}])
def test_catalog_invalid_parameters(catalog, params):
    client, *_ = catalog
    response = client.get("/api/v1/tracks", params=params)
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


def test_access_boundaries(catalog):
    client, _, rows, _, _ = catalog
    issued_url = audio_url(client, rows[0])
    access_token = client.headers.pop("authorization")
    for path in ("/api/v1/tracks", f"/api/v1/tracks/{rows[0].id}"):
        assert client.get(path).status_code == 401
    assert client.post(f"/api/v1/tracks/{rows[0].id}/audio-url").status_code == 401
    assert client.get(issued_url).status_code == 200
    assert client.get(f"/api/v1/tracks/{rows[0].id}/audio").status_code == 401
    # An API access token cannot be substituted for an audio grant.
    assert client.get(f"/api/v1/tracks/{rows[0].id}/audio", params={"token": access_token.split()[1]}).status_code == 401
    audio_token = issued_url.split("token=")[1]
    assert client.get("/api/v1/tracks", headers={"Authorization": f"Bearer {audio_token}"}).status_code == 401


@pytest.mark.parametrize("header,status,selection,content_range", [
    (None, 200, (0, 1000), None),
    ("bytes=0-99", 206, (0, 100), "bytes 0-99/1000"),
    ("bytes=900-", 206, (900, 1000), "bytes 900-999/1000"),
    ("bytes=-50", 206, (950, 1000), "bytes 950-999/1000"),
    ("bytes=950-1200", 206, (950, 1000), "bytes 950-999/1000"),
    ("bytes=-2000", 206, (0, 1000), "bytes 0-999/1000"),
    ("items=0-2", 200, (0, 1000), None),
])
def test_audio_exact_bytes_and_repeat_range(catalog, header, status, selection, content_range):
    client, _, rows, _, root = catalog
    url = audio_url(client, rows[0])
    for _ in range(2):
        response = client.get(url, headers={"Range": header} if header else {})
        assert response.status_code == status
        assert response.headers["content-type"] == "audio/mpeg"
        assert response.headers["cache-control"] == "private, no-store"
        assert response.headers["accept-ranges"] == "bytes"
        assert response.headers.get("content-range") == content_range
        assert response.content == (root / rows[0].audio_key).read_bytes()[slice(*selection)]
        assert int(response.headers["content-length"]) == len(response.content)


@pytest.mark.parametrize("header", ["bytes=1000-", "bytes=-0", "bytes=50-10", "bytes=0-0,2-2", "bytes=wat", "bytes=-", "bytes="+"9"*500+"-"])
def test_invalid_ranges(catalog, header):
    client, _, rows, _, _ = catalog
    response = client.get(audio_url(client, rows[0]), headers={"Range": header})
    assert response.status_code == 416
    assert response.headers["content-range"] == "bytes */1000"
    assert response.headers["accept-ranges"] == "bytes"
    assert response.json()["code"] == "range_not_satisfiable"
    assert int(response.headers["content-length"]) == len(response.content)


def test_audio_expired_changed_and_wrong_track_tokens(catalog):
    client, _, rows, user, _ = catalog
    token, _ = create_audio_token(user.id, rows[0].id)
    path = f"/api/v1/tracks/{rows[0].id}/audio"
    assert client.get(f"/api/v1/tracks/{rows[1].id}/audio", params={"token": token}).status_code == 401
    signature = token.rsplit(".", 1)[1]
    tampered = token.rsplit(".", 1)[0] + "." + ("A" if signature[0] != "A" else "B") + signature[1:]
    assert client.get(path, params={"token": tampered}).status_code == 401
    now = datetime.now(UTC)
    for changes in ({"exp": now - timedelta(seconds=1)}, {"type": "access"}, {"sub": "invalid"}, {"track_id": "invalid"}):
        payload = {"sub": str(user.id), "track_id": str(rows[0].id), "type": "audio", "aud": AUDIO_AUDIENCE,
                   "iat": now - timedelta(minutes=16), "exp": now + timedelta(minutes=1), **changes}
        signed = jwt.encode(payload, get_jwt_secret(), algorithm="HS256")
        response = client.get(path, params={"token": signed})
        assert response.status_code == 401
        assert response.json()["code"] == "audio_url_invalid_or_expired"


@pytest.mark.parametrize("key", ["../outside.mp3", "/etc/passwd", "missing.mp3", "escape.mp3"])
def test_storage_boundaries(catalog, key):
    client, db, rows, user, root = catalog
    outside = root.parent / "outside.mp3"
    outside.write_bytes(b"outside")
    (root / "escape.mp3").symlink_to(outside)
    rows[0].audio_key = key
    db.flush()
    assert client.post(f"/api/v1/tracks/{rows[0].id}/audio-url").status_code == 404
    token, _ = create_audio_token(user.id, rows[0].id)
    assert client.get(f"/api/v1/tracks/{rows[0].id}/audio", params={"token": token}).status_code == 404


def test_shared_metadata_and_constraints(catalog):
    _, db, rows, _, _ = catalog
    assert Track.metadata is Base.metadata
    assert Base.metadata.tables["tracks"] is Track.__table__
    assert db.scalar(select(TrackLicense).where(TrackLicense.track_id == rows[0].id)).creator == "Actual Creator"
    for field, value, error in [("album", None, IntegrityError), ("audio_key", None, IntegrityError),
                                ("audio_key", rows[1].audio_key, IntegrityError),
                                ("genre", "x"*101, DataError), ("duration_ms", 0, IntegrityError)]:
        with pytest.raises(error), db.begin_nested():
            db.execute(update(Track).where(Track.id == rows[0].id).values({field: value}))
    assert inspect(db.bind).get_pk_constraint("tracks")["constrained_columns"] == ["id"]


def test_deleted_account_and_missing_recording(catalog):
    client, db, rows, user, root = catalog
    url = audio_url(client, rows[0])
    (root / rows[0].audio_key).unlink()
    assert client.get(url).status_code == 404
    db.delete(user)
    db.flush()
    assert client.get(url).status_code == 401


def test_cors_preflight_for_browser_audio(catalog):
    client, _, rows, _, _ = catalog
    # Middleware uses the deployment's configured allowed origin.
    if not settings.frontend_origin:
        pytest.skip("Cross-origin environment not configured")
    response = client.options(f"/api/v1/tracks/{rows[0].id}/audio", headers={
        "Origin": settings.frontend_origin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "Range",
    })
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == settings.frontend_origin
    assert "range" in response.headers["access-control-allow-headers"].lower()


def test_generated_openapi_matches_audio_and_catalog_shapes(catalog):
    client, *_ = catalog
    schema = client.get("/openapi.json").json()
    paths = schema["paths"]
    stream = paths["/api/v1/tracks/{trackId}/audio"]["get"]
    assert stream["security"] == [{"audioToken": []}]
    assert schema["components"]["securitySchemes"]["audioToken"]["in"] == "query"
    for status in ("200", "206"):
        assert set(stream["responses"][status]["content"]) == {"audio/mpeg"}
    for status in ("401", "404", "416", "422"):
        assert "application/json" in stream["responses"][status]["content"]
    track = schema["components"]["schemas"]["TrackResponse"]
    assert "attribution" in track["required"]
    assert "audio_key" not in track["properties"]
