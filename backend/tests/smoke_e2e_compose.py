"""Check catalog, audio, playlists, favorites, history and similar tracks over HTTP."""

import json
from pathlib import Path
from uuid import uuid4

import smoke_catalog_compose
import smoke_playlists_compose
from smoke_catalog_compose import request
from smoke_playlists_compose import account


def api(path, token, method="GET", data=None, expected=200):
    status, _, body = request(path, method, data, token)
    if status != expected:
        raise AssertionError(f"{method} {path}: expected {expected}, got {status}")
    if expected in (200, 201):
        return json.loads(body)


def check_history(owner, other, track):
    events = "/api/v1/listening-events"
    history = "/api/v1/users/me/listening-history"
    duration = track["duration_ms"]
    event = {
        "track_id": track["id"],
        "event_type": "completed",
        "position_ms": duration,
        "played_ms": duration,
        "listen_ratio": 1.0,
        "client_event_id": str(uuid4()),
    }
    api(history, None, expected=401)
    api(events, None, "POST", event, expected=401)
    created = api(events, owner, "POST", event, expected=201)
    assert all(created[key] == value for key, value in event.items())
    assert api(events, owner, "POST", event) == created
    api(events, owner, "POST", {**event, "position_ms": 0}, expected=409)
    page = api(history, owner)
    assert page["total"] == 1 and page["items"] == [created]
    private = api(history, other)
    assert private["total"] == 0 and private["items"] == []
    print("Listening history passed: authorization, retry, conflict and isolation.")


def check_similar(owner, other, source, candidate):
    route = f"/api/v1/tracks/{source}/similar"
    api(route, None, expected=401)
    playlist = api(
        "/api/v1/playlists", owner, "POST",
        {"name": "E2E similar tracks", "visibility": "public"}, expected=201,
    )
    path = "/api/v1/playlists/" + playlist["id"]
    try:
        for track_id in (source, candidate):
            api(path + "/tracks", owner, "POST", {"track_id": track_id})
        ids = []
        page = 1
        while True:
            result = api(f"{route}?page={page}&page_size=100", other)
            ids.extend(item["id"] for item in result["items"])
            if len(ids) >= result["total"]:
                break
            assert result["items"], "Empty recommendations page before total reached"
            page += 1
        assert candidate in ids and source not in ids
    finally:
        api(path, owner, "DELETE", expected=204)
    print("Similar tracks passed: related track returned and source excluded.")


def main():
    if not __debug__:
        raise RuntimeError("Run without -O so smoke assertions are enabled")
    smoke_catalog_compose.main(data_dir=Path.cwd() / "data")
    smoke_playlists_compose.main()
    owner, other = account(), account()
    tracks = api("/api/v1/tracks?page_size=2", owner)["items"]
    source, candidate = tracks
    check_history(owner, other, source)
    check_similar(owner, other, source["id"], candidate["id"])


if __name__ == "__main__":
    main()
