# Deterministic recommendations

## Similar: implemented

`GET /api/v1/tracks/{trackId}/similar?page=1&page_size=20` requires a Bearer access token. The source must be an existing UUID track. The response is the existing `TrackPage`; scores are used only for ordering and are not exposed.

For each candidate, the score is `COUNT(DISTINCT playlists.id)` over public playlists containing both the source and candidate. The source and zero-score tracks are excluded. PostgreSQL groups by candidate track ID, sorts by score descending and UUID ascending, then applies `LIMIT` and `OFFSET`. A separate count of ranked candidates supplies `total` before pagination. Track attribution is loaded in one additional query, without per-track queries. Private playlists are excluded for every caller, including their owner.

The endpoint returns `200` with empty `items` and `total: 0` when a source has no matches; an out-of-range page retains the actual `total`. Missing authorization returns `401`, an unknown source returns `404`, and malformed UUID or pagination returns `422`, all using the shared API error format.

Example:

```http
GET /api/v1/tracks/00000000-0000-0000-0000-0000000003e8/similar?page=1&page_size=20
Authorization: Bearer <access-token>
```

For public playlists `{A,B,C}` and `{A,B,D}` plus private `{A,C,E}`, the order for A is B (score 2), then C and D (score 1, UUID order); E is absent. The JSON contains Track objects rather than scores.

## Popular: pending Issue #47

`GET /api/v1/recommendations/popular` is specified in OpenAPI but is not registered in the application yet. Main has no `ListeningEvent` model or `listening_events` table. Registering an endpoint now would query a missing table. No placeholder ranking or independent event migration is introduced here.

`popular_ranking_query` prepares the SQLAlchemy aggregate against a caller-supplied event table. A PostgreSQL test with a temporary table verifies completed-only counting, included and excluded UTC boundaries, future events, and deterministic ties. The helper is deliberately unused by the application until #47 defines the real model and idempotency behavior.

The current **draft** formula is `COUNT(DISTINCT listening_events.id)` for `completed` events in a rolling 168-hour UTC window, with the lower bound and current instant included and future events excluded. Group by `track_id`, exclude zero scores, order by score descending and UUID ascending, then paginate; `total` counts ranked tracks before pagination. Idempotent resend of one `client_event_id` must preserve the original event ID and score. Different valid events by one user count separately. This logic must be adapted to the actual #47 model and its chosen timestamp.

Before implementing Popular, confirm with the curator: the draft score formulas for both routes, exact UTC window boundaries, whether event occurrence or server registration time defines the window, repeated event semantics, and `200` with an empty `TrackPage`. These decisions remain open; this document does not amend `docs/openapi.yaml`.

Similar depends on the shared Track model (#42) and playlist tables (#46). Popular additionally depends on listening events and idempotency (#47). Neither route depends on the future ML module. No cache or new index was introduced.

## Local verification

Use a dedicated PostgreSQL database named `mini_spotify_test`. From `backend/`, run `uv sync --locked`, `uv run --locked alembic upgrade head`, `uv run --locked alembic check`, and `uv run --locked pytest tests/test_recommendations.py -v`. From the repository root, run `uv sync --locked`, `uv run --locked ruff check backend scripts tests`, and `uv run --locked pytest`. Do not run these migrations against a personal or production database.
