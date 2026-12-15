# Listening events and history (Issue #47)

The API contract is frozen in `docs/openapi.yaml` (do not change thresholds
independently). Both endpoints require an access bearer token.

## POST /api/v1/listening-events

The player sends one **final** event per playback:

```json
{
  "track_id": "00000000-0000-4000-8000-000000000001",
  "event_type": "listened",
  "position_ms": 20000,
  "played_ms": 20000,
  "listen_ratio": 0.2,
  "client_event_id": "00000000-0000-4000-8000-000000000002"
}
```

`played_ms` is the union of **unique, actually played intervals**, not
the current playhead position. Seeking and replaying the same interval do not
increase the counted duration. Pausing without any actual playback produces
no event.

The Backend validates `1 <= played_ms <= track.duration_ms`,
`0 <= position_ms <= track.duration_ms`,
`listen_ratio ~= played_ms / duration_ms`, and the event type:

1. `completed` if `played_ms >= 70% * duration_ms`;
2. otherwise `listened` if
   `played_ms >= max(10000, 10% * duration_ms)`;
3. otherwise `skipped`.

A track shorter than ten seconds can still be `completed`.

The same `client_event_id` must be reused for retrying the **same**
playback. Identical retries return `200` with the original event, new
events return `201`, and reused IDs with different payloads return
`409`. Events are unique per user, so a later playback of the same
track has a different client event ID. The server checks numerical
consistency, but cannot independently prove actual playback.

## GET /api/v1/users/me/listening-history

Accepts `page` (default 1) and `page_size` (default 20, maximum 100).
Returns `{items, page, page_size, total}`, ordered by `occurred_at`
descending, then event `id` ascending. A user sees **only their own**
events.

## Testing

Run `BACKEND_TRUSTED_HOSTS=testserver,localhost,127.0.0.1,backend uv run --locked pytest -q`
from `backend/`. The integration tests use only the isolated PostgreSQL
database named `mini_spotify_test`; other local databases skip those tests.
GitHub Actions provisions this test DB and applies Alembic migrations.
