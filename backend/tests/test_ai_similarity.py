"""AI Similar integration tests against PostgreSQL with the pgvector extension."""

from uuid import uuid4

import numpy as np
import httpx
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
from app.models.track import Track, TrackLicense
from app.models.track_embedding import EmbeddingRelease, TrackEmbedding
from app.models.user import User

pytestmark = pytest.mark.skipif(
    settings.postgres_db != "mini_spotify_test", reason="Dedicated PostgreSQL test DB required"
)


def unit_vector(first: float, second: float = 0) -> list[float]:
    vector = np.zeros(512, dtype=np.float32)
    vector[0:2] = (first, second)
    return (vector / np.linalg.norm(vector)).tolist()


@pytest.fixture
def ai_catalog(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", SecretStr("ai-test-key-with-at-least-thirty-two-bytes"))
    monkeypatch.setattr(settings, "ai_discovery_enabled", True)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT current_database()")) == "mini_spotify_test"
        assert connection.scalar(text("SELECT extversion FROM pg_extension WHERE extname='vector'"))
        transaction = connection.begin_nested()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
            user = User(id=uuid4(), email=f"{uuid4()}@example.com", login=uuid4().hex, password_hash="fixture")
            db.add(user)
            tracks = []
            for index in range(6):
                track = Track(
                    id=uuid4(), title=f"AI Test {index}", artist="Test Artist",
                    album="Test Album", genre="Test", duration_ms=10_000,
                    audio_key=f"{uuid4()}.mp3", cover_url=None,
                )
                track.attribution = TrackLicense(
                    track_id=track.id, creator="Creator", license="CC0-1.0",
                    license_url=None, source_url="https://example.com/audio", attribution="credit",
                )
                db.add(track)
                tracks.append(track)
            active = EmbeddingRelease(
                version=f"test-{uuid4().hex}", model_id="test", model_revision="test",
                preprocessing_version="test", embedding_dimension=512, active=True,
            )
            inactive = EmbeddingRelease(
                version=f"test-{uuid4().hex}", model_id="test", model_revision="test",
                preprocessing_version="test", embedding_dimension=512, active=False,
            )
            db.add_all([active, inactive])
            db.flush()
            for track, version, vector in (
                (tracks[0], active.version, unit_vector(1)),
                (tracks[1], active.version, unit_vector(1)),
                (tracks[2], active.version, unit_vector(0.5, 0.8660254)),
                (tracks[3], active.version, unit_vector(-1)),
                (tracks[4], inactive.version, unit_vector(1)),
                (tracks[5], active.version, unit_vector(1)),
            ):
                db.add(TrackEmbedding(
                    track_id=track.id, embedding_version=version, model_id="test",
                    model_revision="test", embedding=vector, embedding_dimension=512,
                    audio_sha256="a" * 64, preprocessing_version="test",
                ))
            db.flush()
            db.commit()  # keep fixtures in the outer transaction across read-only route rollbacks

            def override_db():
                yield db

            previous = app.dependency_overrides.copy()
            app.dependency_overrides[get_db] = override_db
            try:
                with TestClient(app) as client:
                    client.headers["Authorization"] = f"Bearer {create_access_token(user.id)}"
                    yield client, db, tracks, active
            finally:
                app.dependency_overrides.clear()
                app.dependency_overrides.update(previous)
        transaction.rollback()
        connection.rollback()


def test_ai_similar_exact_cosine_and_version_isolation(ai_catalog):
    client, _, tracks, active = ai_catalog
    result = client.get(f"/api/v1/ai/tracks/{tracks[0].id}/similar", params={"limit": 4})
    assert result.status_code == 200
    body = result.json()
    assert client.get(f"/api/v1/ai/tracks/{tracks[0].id}/similar", params={"limit": 4}).json() == body
    assert body["model_version"] == active.version
    assert body["strategy"] == "audio_similarity"
    expected_order = [*sorted((tracks[1], tracks[5]), key=lambda track: track.id), tracks[2], tracks[3]]
    assert [item["track"]["id"] for item in body["items"]] == [str(track.id) for track in expected_order]
    expected = [float(np.dot(unit_vector(1), unit_vector(*pair)))
                for pair in ((1, 0), (1, 0), (0.5, 0.8660254), (-1, 0))]
    assert [item["score"] for item in body["items"]] == pytest.approx(expected, abs=1e-5)
    assert body["items"][0]["track"]["attribution"]["license"] == "CC0-1.0"
    assert "embedding" not in str(body)


def test_ai_similar_errors_and_empty_result(ai_catalog, monkeypatch):
    client, _, tracks, _ = ai_catalog
    path = f"/api/v1/ai/tracks/{tracks[4].id}/similar"
    assert client.get(path).status_code == 200
    assert client.get(path).json()["items"] == []
    authorization = client.headers["Authorization"]
    client.headers.pop("Authorization")
    response = client.get(path)
    assert response.status_code == 401
    assert set(response.json()) == {"code", "message"}
    client.headers["Authorization"] = "Bearer broken"
    assert client.get(path).status_code == 401
    client.headers["Authorization"] = authorization
    response = client.get(f"/api/v1/ai/tracks/{uuid4()}/similar")
    assert response.status_code == 404
    assert set(response.json()) == {"code", "message"}
    response = client.get(path, params={"limit": 101})
    assert response.status_code == 422
    assert set(response.json()) == {"code", "message"}
    monkeypatch.setattr(settings, "ai_discovery_enabled", False)
    response = client.get(path)
    assert response.status_code == 503
    assert response.json()["code"] == "ai_unavailable"


def test_deleting_track_cascades_to_embeddings(ai_catalog):
    _, db, tracks, active = ai_catalog
    target_id = tracks[2].id
    db.delete(tracks[2])
    db.flush()
    db.expire_all()
    assert db.get(TrackEmbedding, (target_id, active.version)) is None


def test_ai_search_uses_same_release_and_exact_ranking(ai_catalog, monkeypatch):
    client, _, tracks, active = ai_catalog
    monkeypatch.setattr(settings, "ai_search_enabled", True)
    monkeypatch.setattr(settings, "ai_text_inference_url", "http://ml-text:8090")

    class FakeClient:
        def __init__(self, timeout):
            assert timeout == 35

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def post(self, url, json):
            assert url == "http://ml-text:8090/internal/v1/embed/text"
            assert json == {"query": "calm music"}
            assert not ai_catalog[1].in_transaction()
            return httpx.Response(200, json={
                "model_id": active.model_id, "model_revision": active.model_revision,
                "embedding": unit_vector(1),
            })

    monkeypatch.setattr(httpx, "Client", FakeClient)
    response = client.post("/api/v1/ai/search", json={"query": "  calm music  ", "limit": 2})
    assert response.status_code == 200
    body = response.json()
    assert body["strategy"] == "text_audio_similarity"
    assert body["model_version"] == active.version
    assert len(body["items"]) == 2
    assert set(item["track"]["id"] for item in body["items"]) <= {
        str(tracks[0].id), str(tracks[1].id), str(tracks[5].id)
    }


def test_ai_search_rejects_bad_query_and_model_mismatch(ai_catalog, monkeypatch):
    client, _, _, _ = ai_catalog
    monkeypatch.setattr(settings, "ai_search_enabled", True)
    monkeypatch.setattr(settings, "ai_text_inference_url", "http://ml-text:8090")
    assert client.post("/api/v1/ai/search", json={"query": "   "}).status_code == 422
    assert client.post("/api/v1/ai/search", json={"query": "x" * 501}).status_code == 422

    class WrongModelClient:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def post(self, *_args, **_kwargs):
            return httpx.Response(200, json={
                "model_id": "wrong", "model_revision": "wrong", "embedding": unit_vector(1),
            })

    monkeypatch.setattr(httpx, "Client", WrongModelClient)
    response = client.post("/api/v1/ai/search", json={"query": "calm music"})
    assert response.status_code == 503
    assert response.json()["code"] == "ai_unavailable"


@pytest.mark.parametrize("method,path,body", [
    ("get", "/ai/tracks/{trackId}/similar", None),
    ("get", "/ai/recommendations/for-you", None),
    ("post", "/ai/search", {"query": "calm music"}),
])
def test_disabled_ai_response_matches_published_error_schema(ai_catalog, monkeypatch, method, path, body):
    client, _, tracks, _ = ai_catalog
    monkeypatch.setattr(settings, "ai_discovery_enabled", False)
    response = client.request(method, "/api/v1" + path.replace("{trackId}", str(tracks[0].id)), json=body)
    assert response.status_code == 503
    specification = app.openapi()
    reference = specification["paths"]["/api/v1" + path][method]["responses"]["503"]["content"]["application/json"]["schema"]["$ref"]
    schema = specification["components"]["schemas"][reference.rsplit("/", 1)[1]]
    payload = response.json()
    assert set(payload) == set(schema["required"]) == {"code", "message"}
    code = schema["properties"]["code"]
    assert payload["code"] in code.get("enum", [code.get("const")])
    assert payload["message"]
