"""Exercise the complete playlist/favorites contract with real PostgreSQL and JWTs."""

from concurrent.futures import ThreadPoolExecutor
import json
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.config import settings
from app.core.tokens import create_access_token
from app.db.session import SessionLocal, engine
from app.main import app
from app.models.favorite import Favorite
from app.models.playlist_track import PlaylistTrack
from app.models.track import Track, TrackLicense
from app.models.user import User

pytestmark = pytest.mark.skipif(
    settings.postgres_db != "mini_spotify_test",
    reason="Dedicated PostgreSQL test DB required",
)
ROOT = "/api/v1"


def seed(db):
    users = [
        User(
            id=uuid4(),
            email=f"{uuid4()}@example.com",
            login=uuid4().hex,
            password_hash="fixture",
        )
        for _ in range(2)
    ]
    tracks = [
        Track(
            id=uuid4(),
            title=f"Song {i}",
            artist="Artist",
            album="Album",
            genre="Pop",
            duration_ms=1000,
            audio_key=f"fixture/{uuid4()}.mp3",
            cover_url=None,
        )
        for i in range(3)
    ]
    for track in tracks:
        track.attribution = TrackLicense(
            track_id=track.id,
            creator="Creator",
            license="CC0",
            license_url=None,
            source_url="https://example.com/song",
            attribution="credit",
        )
    db.add_all(users + tracks)
    db.commit()
    return users, tracks


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(
        settings,
        "jwt_secret_key",
        SecretStr("playlist-api-test-key-with-at-least-thirty-two-bytes"),
    )
    with engine.connect() as connection, connection.begin():
        assert (
            connection.scalar(text("SELECT current_database()")) == "mini_spotify_test"
        )
        with Session(
            bind=connection,
            join_transaction_mode="create_savepoint",
            expire_on_commit=False,
        ) as db:
            users, tracks = seed(db)

        def override_db():
            # Each request gets a fresh session; failed requests roll back normally.
            with Session(
                bind=connection, join_transaction_mode="create_savepoint"
            ) as session:
                yield session

        previous = app.dependency_overrides.copy()
        app.dependency_overrides[get_db] = override_db
        try:
            with TestClient(app) as client:
                headers = [
                    {"Authorization": f"Bearer {create_access_token(user.id)}"}
                    for user in users
                ]
                client.headers.update(headers[0])
                yield SimpleNamespace(
                    client=client,
                    db=connection,
                    users=users,
                    tracks=tracks,
                    other=headers[1],
                )
        finally:
            app.dependency_overrides.clear()
            app.dependency_overrides.update(previous)
            # Roll back the outer transaction, including successful HTTP commits.
            connection.rollback()


def create(api, visibility="private", other=False):
    response = api.client.post(
        ROOT + "/playlists",
        json={"name": "Моя музыка", "visibility": visibility},
        headers=api.other if other else {},
    )
    assert response.status_code == 201, response.text
    return ROOT + "/playlists/" + response.json()["id"], response.json()


def assert_error(response, status, code):
    assert response.status_code == status, response.text
    assert set(response.json()) == {"code", "message"}
    assert response.json()["code"] == code


def test_playlist_crud_and_public_payload(api):
    path, playlist = create(api)
    assert set(playlist) == {
        "id",
        "owner_id",
        "owner",
        "name",
        "visibility",
        "cover_url",
        "tracks",
    }
    assert playlist["owner"] == {
        "id": str(api.users[0].id),
        "login": api.users[0].login,
    }
    assert playlist["owner_id"] == str(api.users[0].id)
    assert playlist["tracks"] == [] and playlist["cover_url"] is None
    assert api.client.get(path).json() == playlist
    renamed = api.client.patch(path, json={"name": "New name"})
    assert renamed.status_code == 200 and renamed.json()["visibility"] == "private"
    assert api.client.get(path).json()["name"] == "New name"
    public = api.client.patch(path, json={"visibility": "public"})
    assert public.json()["name"] == "New name"
    assert api.client.get(path, headers=api.other).json() == public.json()
    assert api.client.patch(path, json={"visibility": "private"}).status_code == 200
    assert_error(api.client.get(path, headers=api.other), 404, "not_found")
    assert api.client.delete(path).status_code == 204
    assert_error(api.client.get(path), 404, "not_found")
    assert_error(api.client.delete(path), 404, "not_found")


def test_list_visibility_pagination_and_stable_order(api):
    _, own_private = create(api)
    _, own_public = create(api, "public")
    _, other_public = create(api, "public", other=True)
    hidden_path, _ = create(api, other=True)
    expected = {p["id"] for p in (own_private, own_public, other_public)}
    pages = [
        api.client.get(ROOT + "/playlists", params={"page": p, "page_size": 2}).json()
        for p in (1, 2)
    ]
    ids = [row["id"] for page in pages for row in page["items"]]
    assert set(ids) == expected and len(ids) == 3
    assert all(page["total"] == 3 and page["page_size"] == 2 for page in pages)
    assert (
        api.client.get(ROOT + "/playlists", params={"page_size": 2}).json() == pages[0]
    )
    assert_error(api.client.get(hidden_path), 404, "not_found")
    assert (
        api.client.get(ROOT + "/playlists", params={"page": 10**30}).json()["items"]
        == []
    )


@pytest.mark.parametrize("visibility,status", [("private", 404), ("public", 403)])
def test_other_user_cannot_mutate_playlist(api, visibility, status):
    path, original = create(api, visibility)
    operations = [
        ("patch", path, {"name": "Stolen"}),
        ("delete", path, None),
        ("post", path + "/tracks", {"track_id": str(api.tracks[0].id)}),
        ("put", path + "/tracks", {"track_ids": []}),
        ("delete", path + f"/tracks/{api.tracks[0].id}", None),
    ]
    for method, url, body in operations:
        kwargs = {"headers": api.other}
        if body is not None:
            kwargs["json"] = body
        assert_error(
            api.client.request(method, url, **kwargs),
            status,
            "not_found" if status == 404 else "forbidden",
        )
    assert api.client.get(path).json() == original


def test_tracks_append_reorder_remove_and_atomic_errors(api):
    path, _ = create(api, "public")
    ids = [str(track.id) for track in api.tracks]
    for i, track_id in enumerate(ids):
        response = api.client.post(path + "/tracks", json={"track_id": track_id})
        assert response.status_code == 200
        assert [row["id"] for row in response.json()["tracks"]] == ids[: i + 1]
    assert response.json()["tracks"][0]["attribution"]["creator"] == "Creator"
    assert "audio_key" not in response.json()["tracks"][0]
    assert_error(
        api.client.post(path + "/tracks", json={"track_id": ids[0]}), 409, "conflict"
    )
    assert_error(
        api.client.post(path + "/tracks", json={"track_id": str(uuid4())}),
        404,
        "not_found",
    )
    for invalid in [
        ids[:1],
        ids + [str(uuid4())],
        ids[:2] + [str(uuid4())],
        [ids[0], ids[0], ids[1]],
        [],
    ]:
        assert_error(
            api.client.put(path + "/tracks", json={"track_ids": invalid}),
            422,
            "validation_error",
        )
        assert [row["id"] for row in api.client.get(path).json()["tracks"]] == ids
    reversed_ids = list(reversed(ids))
    for _ in range(2):
        response = api.client.put(path + "/tracks", json={"track_ids": reversed_ids})
        assert response.status_code == 200
        assert [row["id"] for row in response.json()["tracks"]] == reversed_ids
    response = api.client.delete(path + "/tracks/" + ids[1])
    remaining = [ids[2], ids[0]]
    assert response.status_code == 200
    assert [row["id"] for row in response.json()["tracks"]] == remaining
    assert_error(api.client.delete(path + "/tracks/" + ids[1]), 404, "not_found")
    api.client.post(path + "/tracks", json={"track_id": ids[1]})
    positions = api.db.scalars(
        select(PlaylistTrack.position)
        .where(PlaylistTrack.playlist_id == response.json()["id"])
        .order_by(PlaylistTrack.position)
    ).all()
    assert positions == [0, 1, 2]
    assert [
        row["id"] for row in api.client.get(path, headers=api.other).json()["tracks"]
    ] == remaining + [ids[1]]
    api.client.delete(path)
    assert api.db.scalar(select(func.count()).select_from(PlaylistTrack)) == 0
    assert (
        api.db.scalar(
            select(func.count())
            .select_from(Track)
            .where(Track.id.in_([t.id for t in api.tracks]))
        )
        == 3
    )


def test_empty_playlist_reorder(api):
    path, _ = create(api)
    response = api.client.put(path + "/tracks", json={"track_ids": []})
    assert response.status_code == 200 and response.json()["tracks"] == []


def test_favorites_idempotency_isolation_and_pagination(api):
    path = ROOT + "/users/me/favorites"
    assert api.client.get(path).json() == {
        "items": [],
        "page": 1,
        "page_size": 20,
        "total": 0,
    }
    for track in api.tracks:
        for _ in range(2):
            response = api.client.put(path + f"/{track.id}")
            assert response.status_code == 204 and response.content == b""
    first = api.client.get(path, params={"page_size": 2}).json()
    second = api.client.get(path, params={"page_size": 2, "page": 2}).json()
    ids = [row["id"] for page in (first, second) for row in page["items"]]
    assert ids == sorted(str(track.id) for track in api.tracks)
    assert first["total"] == second["total"] == 3
    assert (
        "audio_key" not in first["items"][0]
        and first["items"][0]["attribution"]["creator"] == "Creator"
    )
    assert api.client.get(path, headers=api.other).json()["total"] == 0
    assert (
        api.client.delete(path + f"/{api.tracks[0].id}", headers=api.other).status_code
        == 204
    )
    assert api.client.get(path).json()["total"] == 3
    assert api.client.get(path, params={"page": 10**30}).json()["items"] == []
    for _ in range(2):
        assert api.client.delete(path + f"/{api.tracks[0].id}").status_code == 204
    assert api.client.get(path).json()["total"] == 2
    assert api.db.scalar(select(func.count()).select_from(Favorite)) == 2
    for method in ("put", "delete"):
        assert_error(api.client.request(method, path + f"/{uuid4()}"), 404, "not_found")


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("get", "/playlists", None),
        ("post", "/playlists", {"name": "x", "visibility": "private"}),
        ("get", "/playlists/{id}", None),
        ("patch", "/playlists/{id}", {"name": "x"}),
        ("delete", "/playlists/{id}", None),
        ("post", "/playlists/{id}/tracks", {"track_id": str(uuid4())}),
        ("put", "/playlists/{id}/tracks", {"track_ids": []}),
        ("delete", "/playlists/{id}/tracks/{id}", None),
        ("get", "/users/me/favorites", None),
        ("put", "/users/me/favorites/{id}", None),
        ("delete", "/users/me/favorites/{id}", None),
    ],
)
def test_every_operation_requires_authentication(api, method, path, body):
    api.client.headers.pop("authorization")
    kwargs = {"json": body} if body is not None else {}
    url = ROOT + path.format(id=uuid4())
    assert_error(api.client.request(method, url, **kwargs), 401, "unauthorized")
    assert_error(
        api.client.request(
            method, url, headers={"Authorization": "Bearer invalid"}, **kwargs
        ),
        401,
        "unauthorized",
    )


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"name": ""},
        {"name": "x"},
        {"name": "x", "visibility": "hidden"},
        {"name": "x", "visibility": "private", "owner_id": str(uuid4())},
    ],
)
def test_invalid_create(api, body):
    assert_error(
        api.client.post(ROOT + "/playlists", json=body), 422, "validation_error"
    )


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"name": ""},
        {"name": None},
        {"visibility": None},
        {"visibility": "hidden"},
        {"cover_url": "https://example.com"},
    ],
)
def test_invalid_patch_preserves_playlist(api, body):
    path, original = create(api)
    assert_error(api.client.patch(path, json=body), 422, "validation_error")
    assert api.client.get(path).json() == original


@pytest.mark.parametrize("method", ["post", "patch"])
@pytest.mark.parametrize("name", ["bad\x00name", "bad\ud800name"])
def test_unstorable_names_return_validation_error(api, method, name):
    path, original = create(api)
    data = {"name": name}
    if method == "post":
        data["visibility"] = "private"
    response = api.client.request(
        method,
        ROOT + "/playlists" if method == "post" else path,
        content=json.dumps(data).encode("ascii"),
        headers={"Content-Type": "application/json"},
    )
    assert_error(response, 422, "validation_error")
    assert api.client.get(path).json() == original


@pytest.mark.parametrize(
    "method,body",
    [
        ("post", {}),
        ("post", {"track_id": "invalid"}),
        ("post", {"track_id": str(uuid4()), "position": 0}),
        ("put", {}),
        ("put", {"track_ids": None}),
        ("put", {"track_ids": ["invalid"]}),
        ("put", {"track_ids": [], "unknown": True}),
    ],
)
def test_invalid_track_mutations(api, method, body):
    path, original = create(api)
    assert_error(
        api.client.request(method, path + "/tracks", json=body), 422, "validation_error"
    )
    assert api.client.get(path).json() == original


@pytest.mark.parametrize("endpoint", ["/playlists", "/users/me/favorites"])
@pytest.mark.parametrize(
    "params", [{"page": 0}, {"page": "bad"}, {"page_size": 0}, {"page_size": 101}]
)
def test_invalid_pagination(api, endpoint, params):
    assert_error(
        api.client.get(ROOT + endpoint, params=params), 422, "validation_error"
    )


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("get", "/playlists/{id}", None),
        ("patch", "/playlists/{id}", {"name": "x"}),
        ("delete", "/playlists/{id}", None),
        ("post", "/playlists/{id}/tracks", {"track_id": str(uuid4())}),
        ("put", "/playlists/{id}/tracks", {"track_ids": []}),
        ("delete", "/playlists/{id}/tracks/{id}", None),
        ("put", "/users/me/favorites/{id}", None),
        ("delete", "/users/me/favorites/{id}", None),
    ],
)
def test_missing_resources_and_malformed_uuids(api, method, path, body):
    kwargs = {"json": body} if body is not None else {}
    assert_error(
        api.client.request(method, ROOT + path.format(id=uuid4()), **kwargs),
        404,
        "not_found",
    )
    assert_error(
        api.client.request(method, ROOT + path.format(id="bad"), **kwargs),
        422,
        "validation_error",
    )


@pytest.mark.parametrize("method", ["PUT", "PATCH", "DELETE"])
def test_cross_origin_mutations_are_allowed(api, method):
    if not settings.frontend_origin:
        pytest.skip("Cross-origin environment not configured")
    response = api.client.options(
        ROOT + "/playlists",
        headers={
            "Origin": settings.frontend_origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == settings.frontend_origin


@pytest.mark.parametrize("kind", ["playlist", "favorite"])
def test_concurrent_http_duplicate_requests(monkeypatch, kind):
    monkeypatch.setattr(
        settings,
        "jwt_secret_key",
        SecretStr("concurrent-api-test-key-with-at-least-thirty-two-bytes"),
    )
    with SessionLocal() as db:
        users, tracks = seed(db)
        owner_id, other_id = [user.id for user in users]
        track_ids = [track.id for track in tracks]
    try:
        with TestClient(app) as client:
            client.headers["Authorization"] = f"Bearer {create_access_token(owner_id)}"
            if kind == "playlist":
                created = client.post(
                    ROOT + "/playlists",
                    json={"name": "Concurrent", "visibility": "private"},
                )
                assert created.status_code == 201
                path = ROOT + "/playlists/" + created.json()["id"] + "/tracks"

                def send(_):
                    return client.post(
                        path, json={"track_id": str(track_ids[0])}
                    ).status_code
            else:
                path = ROOT + "/users/me/favorites/" + str(track_ids[0])

                def send(_):
                    return client.put(path).status_code

            with ThreadPoolExecutor(max_workers=2) as pool:
                statuses = sorted(pool.map(send, range(2)))
            assert statuses == ([200, 409] if kind == "playlist" else [204, 204])
            if kind == "playlist":
                assert (
                    len(client.get(path.removesuffix("/tracks")).json()["tracks"]) == 1
                )
            else:
                assert client.get(ROOT + "/users/me/favorites").json()["total"] == 1
    finally:
        with SessionLocal.begin() as db:
            db.execute(delete(User).where(User.id.in_([owner_id, other_id])))
            db.execute(delete(Track).where(Track.id.in_(track_ids)))


def test_generated_openapi_has_all_operations():
    spec = app.openapi()
    expected = {
        "/playlists": {"get": "listPlaylists", "post": "createPlaylist"},
        "/playlists/{playlistId}": {
            "get": "getPlaylist",
            "patch": "updatePlaylist",
            "delete": "deletePlaylist",
        },
        "/playlists/{playlistId}/tracks": {
            "post": "addPlaylistTrack",
            "put": "reorderPlaylistTracks",
        },
        "/playlists/{playlistId}/tracks/{trackId}": {"delete": "removePlaylistTrack"},
        "/users/me/favorites": {"get": "listFavorites"},
        "/users/me/favorites/{trackId}": {
            "put": "addFavorite",
            "delete": "removeFavorite",
        },
    }
    for path, methods in expected.items():
        for method, operation_id in methods.items():
            operation = spec["paths"][ROOT + path][method]
            assert operation["operationId"] == operation_id
            assert operation["security"] == [{"bearerAuth": []}]
            for status in ("401", "422"):
                assert operation["responses"][status]["content"]["application/json"][
                    "schema"
                ]["$ref"].endswith("/ApiError")
