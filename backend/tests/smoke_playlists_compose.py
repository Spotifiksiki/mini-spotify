"""Verify playlist/favorite HTTP transactions through a running Compose stack."""

import json
import secrets

from smoke_catalog_compose import request


def account():
    suffix = secrets.token_hex(8)
    data = {
        "email": f"playlists-{suffix}@example.com",
        "login": f"playlists_{suffix}",
        "password": secrets.token_urlsafe(24),
    }
    status, _, _ = request("/api/v1/auth/register", "POST", data)
    assert status == 201, "Fixture registration failed"
    status, _, body = request(
        "/api/v1/auth/login",
        "POST",
        {"email": data["email"], "password": data["password"]},
    )
    assert status == 200, "Fixture login failed"
    return json.loads(body)["access_token"]


def main():
    owner, other = account(), account()
    root = "/api/v1/playlists"
    favorites = "/api/v1/users/me/favorites"
    status, _, body = request("/api/v1/tracks?page_size=2", token=owner)
    assert status == 200
    tracks = [row["id"] for row in json.loads(body)["items"]]
    assert len(tracks) == 2, "Import the catalog before running this smoke test"
    assert request(root)[0] == 401
    status, _, body = request(
        root, "POST", {"name": "HTTP smoke", "visibility": "private"}, owner
    )
    assert status == 201
    playlist = json.loads(body)
    path = root + "/" + playlist["id"]
    try:
        assert playlist["tracks"] == [] and playlist["cover_url"] is None
        assert set(playlist["owner"]) == {"id", "login"}
        assert request(path, token=other)[0] == 404
        for track in tracks:
            assert (
                request(path + "/tracks", "POST", {"track_id": track}, owner)[0] == 200
            )
        assert (
            request(path + "/tracks", "POST", {"track_id": tracks[0]}, owner)[0] == 409
        )
        assert (
            request(path + "/tracks", "PUT", {"track_ids": tracks[:1]}, owner)[0] == 422
        )
        assert [
            row["id"] for row in json.loads(request(path, token=owner)[2])["tracks"]
        ] == tracks
        status, _, body = request(
            path + "/tracks", "PUT", {"track_ids": tracks[::-1]}, owner
        )
        assert (
            status == 200
            and [row["id"] for row in json.loads(body)["tracks"]] == tracks[::-1]
        )
        assert (
            request(
                path,
                "PATCH",
                {"name": "Public HTTP smoke", "visibility": "public"},
                owner,
            )[0]
            == 200
        )
        status, _, body = request(path, token=other)
        assert status == 200 and json.loads(body)["tracks"][0]["attribution"]["creator"]
        assert request(path, "PATCH", {"name": "Forbidden"}, other)[0] == 403
        status, _, body = request(root, token=other)
        assert status == 200 and playlist["id"] in {
            row["id"] for row in json.loads(body)["items"]
        }
        for _ in range(2):
            status, _, body = request(favorites + "/" + tracks[0], "PUT", token=owner)
            assert status == 204 and body == b""
        assert json.loads(request(favorites, token=owner)[2])["total"] == 1
        assert json.loads(request(favorites, token=other)[2])["total"] == 0
        assert request(favorites + "/" + tracks[0], "DELETE", token=other)[0] == 204
        assert json.loads(request(favorites, token=owner)[2])["total"] == 1
        status, _, body = request(path + "/tracks/" + tracks[0], "DELETE", token=owner)
        assert (
            status == 200
            and [row["id"] for row in json.loads(body)["tracks"]] == tracks[1:]
        )
    finally:
        assert request(path, "DELETE", token=owner)[0] == 204
        for _ in range(2):
            assert request(favorites + "/" + tracks[0], "DELETE", token=owner)[0] == 204
    assert request(path, token=owner)[0] == 404
    print(
        "Playlist HTTP smoke passed: CRUD, visibility, owner-only writes, track order, duplicate conflict and isolated idempotent favorites."
    )


if __name__ == "__main__":
    main()
