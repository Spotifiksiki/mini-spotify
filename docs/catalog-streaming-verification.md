# Shared catalog and streaming verification

Verified on 2026-12-08 from main revision `457a483`, using Python 3.12,
PostgreSQL 17.11, the existing uv lockfiles and an isolated Compose project.

## Model and database integration

The canonical classes now live in `backend/app/models/track.py` and use
`app.db.base.Base`. Both are registered in the shared Alembic environment.
The CLI compatibility module imports those same classes. Existing CLI commands
and catalog UUIDs continue to work.

`alembic heads` and `alembic current` each reported `1bf24c80e6a3` as the sole
head. `alembic upgrade head` created the schema on a fresh PostgreSQL 17 volume.
`alembic check` reported no new upgrade operations for the integrated mappings.
The current sequence remains
`e7135687d061 -> 57659cc8d48b -> 1bf24c80e6a3`.

The first import inserted 250 tracks and 250 license rows. The repeat import
inserted zero and skipped all 250, with zero errors. SQL confirmed 250 distinct
audio keys. The tests exercise NOT NULL, genre length, positive duration and
unique audio-key constraints on PostgreSQL.

## Automated checks

- Backend `pytest -q` completed with **153 passed**. This includes authenticated
  catalog routes, search escaping and pagination, public attribution, byte-exact
  full and partial responses, malformed/unsatisfiable ranges, missing audio,
  traversal and symlink rejection, token expiry, signature and track/user scope.
- Root importer `pytest -q` against PostgreSQL completed with **54 passed,
  6 skipped**. Skipped cases are SQLite variants of PostgreSQL-only checks.
- Compose built the frontend and backend from their lockfiles. nginx config and
  all service healthchecks passed. The Backend test run retains the existing
  Starlette/httpx deprecation warning.
- `backend/tests/smoke_catalog_compose.py` passed through nginx with the real
  dataset. It checked account registration/login, 250 catalog records, search,
  attribution, audio authorization, repeated Range, full file bytes, 416 headers
  and the default cover. CI also runs this script using its generated fixtures.

## Browser verification

Using the Compose frontend with mocks disabled, a fresh fixture account could
register, log in, search and play `the way out` by airnino. The browser audio
reported readyState 4, no media error and a duration of about 248.06 seconds.
Playback advanced from about 5 seconds to beyond 69 seconds after seeking to
60 seconds. Search retained the selected track and playback position. Playback
was paused at the end of the check.

## Reproduction

Configure the root `.env` using `.env.example`, download the pinned data and run
`docker compose up --build -d --wait`. Import using
`docker compose --profile import run --build --rm -T import-tracks`, twice.
Run `python3 backend/tests/smoke_catalog_compose.py` against the default exposed
Backend, or set `SMOKE_BASE_URL` to the frontend origin to include nginx.
For local backend tests use `POSTGRES_DB=mini_spotify_test`, the configured
PostgreSQL connection and `uv run --locked alembic upgrade head` before pytest.

The verification used alternate loopback ports and separate volumes. Secrets
were generated in a temporary environment file outside the repository. No
opponent image has been supplied for Issue #65. Its actual HTTP review and
curator confirmation remain pending. The preparation record is
[cross-http-review.md](cross-http-review.md).

Search uses case-insensitive literal substrings, exact stored genre values and
UUID ordering. Audio grants use the existing JWT key, HS256, a separate audio
audience/type, user and track UUIDs, and a 900-second lifetime. These choices
are explicit for peer review. Independent code review and merge are pending.

## Existing dependency notices

The existing frontend lockfile produced npm audit notices during its image
build. `npm audit --omit=dev --json` identifies one high-severity production
dependency, `react-router` 8.4.0, with advisories
[GHSA-2rq8-3rm6-2w8f](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f) and
[GHSA-qhgm-jj2j-75wj](https://github.com/advisories/GHSA-qhgm-jj2j-75wj).
This PR does not change the frontend dependency versions. The advisories need
separate frontend-owner triage, including applicability to the deployed SPA.
