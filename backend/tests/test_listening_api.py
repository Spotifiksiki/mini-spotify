"""Интеграционные HTTP-тесты событий и истории с PostgreSQL."""
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import settings
from app.core.tokens import create_access_token
from app.db.session import engine
from app.main import app
from app.models.listening_event import ListeningEvent
from app.models.track import Track
from app.models.user import User


pytestmark = pytest.mark.skipif(
    settings.postgres_db != "mini_spotify_test",
    reason="Dedicated PostgreSQL test DB required",
)

ROOT = "/api/v1"


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(
        settings, "jwt_secret_key",
        SecretStr("listening-events-test-secret-key-at-least-thirty-two-bytes"),
    )
    with engine.connect() as connection, connection.begin():
        assert connection.scalar(text("SELECT current_database()")) == "mini_spotify_test"
        with Session(
            bind=connection, join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        ) as db:
            users = [
                User(
                    id=uuid4(), email=f"{uuid4()}@example.com",
                    login=uuid4().hex, password_hash="fixture",
                )
                for _ in range(2)
            ]
            tracks = [
                Track(
                    id=uuid4(), title="Demo", artist="Artist", album="Demo",
                    genre="Ambient", duration_ms=duration,
                    audio_key=f"test/listening/{uuid4()}.mp3",
                )
                for duration in (100_000, 9_000)
            ]
            db.add_all(users + tracks)
            db.commit()

        def override_db():
            with Session(
                bind=connection, join_transaction_mode="create_savepoint",
                expire_on_commit=False,
            ) as session:
                yield session

        old = app.dependency_overrides.copy()
        app.dependency_overrides[get_db] = override_db
        try:
            with TestClient(app) as client:
                own = {"Authorization": f"Bearer {create_access_token(users[0].id)}"}
                other = {"Authorization": f"Bearer {create_access_token(users[1].id)}"}
                yield SimpleNamespace(
                    client=client, users=users, tracks=tracks, own=own, other=other,
                    connection=connection,
                )
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(old)
            connection.rollback()


def payload(track, *, played=10_000, position=None, event_id=None):
    if position is None:
        position = played
    return {
        "track_id": str(track.id),
        "event_type": (
            "completed" if played * 10 >= track.duration_ms * 7
            else "listened" if played >= 10_000 and played * 10 >= track.duration_ms
            else "skipped"
        ),
        "position_ms": position,
        "played_ms": played,
        "listen_ratio": played / track.duration_ms,
        "client_event_id": str(event_id or uuid4()),
    }


def post(api, data, *, other=False):
    return api.client.post(
        ROOT + "/listening-events", json=data,
        headers=api.other if other else api.own,
    )


def test_create_idempotent_retry_conflict_and_user_scoping(api):
    data = payload(api.tracks[0], played=20_000)
    created = post(api, data)
    assert created.status_code == 201, created.text
    result = created.json()
    assert set(result) == set(data) | {"id", "occurred_at"}
    assert all(result[key] == value for key, value in data.items())

    retry = post(api, data)
    assert retry.status_code == 200 and retry.json() == result

    conflict = post(api, {**data, "position_ms": 21_000})
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "conflict"

    # Повторное прослушивание того же трека допустимо с новым client_event_id.
    another = post(api, payload(api.tracks[0], played=20_000))
    assert another.status_code == 201
    assert another.json()["id"] != result["id"]

    # Идентификаторы повторов и история изолированы по пользователям.
    second_user = post(api, data, other=True)
    assert second_user.status_code == 201
    assert second_user.json()["id"] != result["id"]

    history = api.client.get(ROOT + "/users/me/listening-history", headers=api.own)
    assert history.status_code == 200
    assert history.json()["total"] == 2

    other_history = api.client.get(
        ROOT + "/users/me/listening-history", headers=api.other,
    )
    assert other_history.status_code == 200
    assert other_history.json()["total"] == 1

    with Session(bind=api.connection, join_transaction_mode="create_savepoint") as db:
        assert len(db.scalars(select(ListeningEvent)).all()) == 3


@pytest.mark.parametrize(
    "change,status",
    [
        ({"played_ms": 0}, 422),
        ({"played_ms": 100_001}, 422),
        ({"position_ms": 100_001}, 422),
        ({"listen_ratio": 0.9}, 422),
        ({"event_type": "completed"}, 422),
        ({"event_type": "invalid"}, 422),
        ({"unexpected": 5}, 422),
    ],
)
def test_invalid_reports_are_rejected(api, change, status):
    invalid = {**payload(api.tracks[0], played=10_000), **change}
    response = post(api, invalid)
    assert response.status_code == status, response.text
    assert response.json()["code"] == "validation_error"


def test_missing_track_and_authorization(api):
    missing = {**payload(api.tracks[0]), "track_id": str(uuid4())}
    response = post(api, missing)
    assert response.status_code == 404
    assert response.json()["code"] == "not_found"

    data = payload(api.tracks[0])
    unauthorized_post = api.client.post(ROOT + "/listening-events", json=data)
    unauthorized_get = api.client.get(ROOT + "/users/me/listening-history")
    assert unauthorized_post.status_code == 401
    assert unauthorized_get.status_code == 401


def test_history_pagination_order_and_short_track(api):
    for played in (1, 10_000, 70_000, 100_000):
        assert post(api, payload(api.tracks[0], played=played)).status_code == 201

    short = payload(api.tracks[1], played=6_300)
    assert short["event_type"] == "completed"
    assert post(api, short).status_code == 201

    pages = [
        api.client.get(
            ROOT + "/users/me/listening-history",
            params={"page": i, "page_size": 2},
            headers=api.own,
        )
        for i in (1, 2, 3, 4)
    ]
    assert all(r.status_code == 200 for r in pages)
    assert all(r.json()["total"] == 5 for r in pages)
    assert list(map(lambda r: len(r.json()["items"]), pages)) == [2, 2, 1, 0]
    items = [item for r in pages for item in r.json()["items"]]
    timestamps_and_ids = [(item["occurred_at"], item["id"]) for item in items]
    assert timestamps_and_ids == sorted(
        timestamps_and_ids, key=lambda x: (-__import__("datetime").datetime.fromisoformat(x[0]).timestamp(), x[1]),
    )

    invalid = api.client.get(
        ROOT + "/users/me/listening-history",
        params={"page": 0, "page_size": 101}, headers=api.own,
    )
    assert invalid.status_code == 422

    huge_page = api.client.get(
        ROOT + "/users/me/listening-history",
        params={"page": str(10**30), "page_size": 2}, headers=api.own,
    )
    assert huge_page.status_code == 200, huge_page.text
    assert huge_page.json()["items"] == []
    assert huge_page.json()["total"] == 5

def test_track_with_history_cannot_be_deleted(api):
    """Решение O11: удаление трека с историей должно быть запрещено."""
    track = api.tracks[0]
    saved = post(api, payload(track, played=12_000))
    assert saved.status_code == 201, saved.text

    with Session(bind=api.connection, join_transaction_mode="create_savepoint") as db:
        with pytest.raises(IntegrityError):
            with db.begin_nested():
                db.execute(delete(Track).where(Track.id == track.id))
        assert db.scalar(select(Track.id).where(Track.id == track.id)) == track.id
        assert db.get(ListeningEvent, UUID(saved.json()["id"])) is not None


def test_numeric_ratio_and_exact_retry_payload(api):
    """Округление NUMERIC(5,4) не должно скрывать конфликт повторных запросов."""
    data = payload(api.tracks[0], played=12_345)
    assert data["listen_ratio"] == 0.12345
    first = post(api, data)
    assert first.status_code == 201, first.text
    assert first.json()["listen_ratio"] == 0.1235

    repeated = post(api, data)
    assert repeated.status_code == 200
    assert repeated.json() == first.json()

    # Отличие меньше точности NUMERIC(5,4), но содержимое запроса изменено.
    conflict = post(api, {**data, "listen_ratio": data["listen_ratio"] + 5e-7})
    assert conflict.status_code == 409, conflict.text
    assert conflict.json()["code"] == "conflict"

    history = api.client.get(ROOT + "/users/me/listening-history", headers=api.own)
    assert history.status_code == 200
    assert history.json()["items"][0]["listen_ratio"] == 0.1235
