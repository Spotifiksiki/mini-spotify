# Playlists and favorites API

All routes below are under `/api/v1` and require an access bearer token. They
implement the existing [OpenAPI contract](openapi.yaml), using the shared Track
model and migration `8db71cfa4357`. No additional migration or environment
variable is required.

| Method and path | Success |
| --- | --- |
| `GET /playlists?page=1&page_size=20` | `200`, PlaylistPage |
| `POST /playlists` | `201`, Playlist |
| `GET /playlists/{playlistId}` | `200`, Playlist |
| `PATCH /playlists/{playlistId}` | `200`, Playlist |
| `DELETE /playlists/{playlistId}` | `204`, no body |
| `POST /playlists/{playlistId}/tracks` | `200`, updated Playlist |
| `PUT /playlists/{playlistId}/tracks` | `200`, reordered Playlist |
| `DELETE /playlists/{playlistId}/tracks/{trackId}` | `200`, updated Playlist |
| `GET /users/me/favorites?page=1&page_size=20` | `200`, TrackPage |
| `PUT /users/me/favorites/{trackId}` | `204`, no body |
| `DELETE /users/me/favorites/{trackId}` | `204`, no body |

## Requests and access rules

Create a playlist with `{"name":"My music","visibility":"private"}`. PATCH
accepts name, visibility or both; empty bodies, null fields and unknown fields
return `422`. Playlist names follow the contract's nonempty-string rule. NUL
characters and unpaired Unicode surrogates, which PostgreSQL UTF-8 text cannot
store, also return `422`.

List/read includes owned playlists and other users' public playlists. Another
user's private playlist returns `404`, including mutation attempts, so its
existence is not disclosed. Writes to another user's public playlist return
`403`. Missing resources return `404`. The owner object exposes only UUID and
login; track payloads include attribution and exclude storage keys.

Append with `{"track_id":"<UUID>"}`. Repeating an append returns `409` with
code `conflict`. Reorder with `{"track_ids":["<UUID>","<UUID>"]}` containing
exactly the existing tracks, once each. Invalid membership or duplicates return
`422` without changing the order. An empty order is valid for an empty playlist.
Removing a missing playlist-track link returns `404`; surviving positions stay
contiguous. Deleting a playlist removes its links, preserving catalog tracks.

Favorites are isolated by the authenticated user. PUT/DELETE are idempotent for
an existing catalog track; a missing track returns `404`. Pagination uses
one-based page numbers and page sizes 1–100. Out-of-range pages are empty.
Playlist order is creation time descending, then UUID descending. Favorites use
addition time descending, then track UUID ascending. Repeated PUT preserves the
original addition time. Track order inside a playlist uses its stored position.

Playlist mutations lock the playlist row until commit, including PATCH and
DELETE. Referenced tracks are protected with a PostgreSQL key-share lock during
insertion. Favorite PUT uses `ON CONFLICT DO NOTHING`. Serialization fetches
owners and track metadata in batches. Cross-origin development allows PUT,
PATCH and DELETE only for the configured frontend origin.

## Verification

Use a dedicated PostgreSQL 17 database named `mini_spotify_test`, with the
connection variables described in [backend_local_development.md](backend_local_development.md).
From the repository root:

```bash
uv sync --locked --python 3.12
uv run --locked ruff check backend scripts tests
cd backend
uv sync --locked
uv run --locked alembic upgrade head
uv run --locked pytest -q
uv run --locked alembic heads
uv run --locked alembic check
```

The HTTP tests use real JWTs, two users and per-request sessions backed by
PostgreSQL. They cover visibility, CRUD, schema errors, missing resources,
pagination, exact track ordering, rollback after errors, cascade deletion,
favorite isolation/idempotency and concurrent duplicate requests.

After starting Compose and importing the catalog, run from the root:

```bash
SMOKE_BASE_URL=http://127.0.0.1:8080 python3 backend/tests/smoke_playlists_compose.py
```

This creates two disposable test accounts and verifies real HTTP transactions
through nginx. It deletes its playlist and favorites at the end. Accounts remain
in the test database because account deletion is outside the public contract.
CI runs the same smoke test after catalog import. This change completes the
Backend scope of Issue #46; the browser interface belongs to Issue #56.
