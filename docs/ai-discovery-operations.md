# AI Similar deployment and database operations

This document covers the optional pgvector extension in Issue #51. The mandatory
API, classic Similar route, catalog, and audio streaming do not load CLAP or its
Python dependencies. `AI_DISCOVERY_ENABLED` defaults to `false`.

## PostgreSQL image and migration

`compose.yaml` uses the maintained `pgvector/pgvector:0.8.7-pg17-bookworm`
image. It contains PostgreSQL 17.12 and pgvector 0.8.7. The previous image was
PostgreSQL 17.11, so this is a minor release update within the same major. A
separate Docker volume test preserved a row across this exact image change and
loaded pgvector 0.8.7 afterward. The existing `db_data` volume stays mounted
at `/var/lib/postgresql/data`. No volume removal or database reinitialization
is required. CI PostgreSQL services use
the same pgvector image. The Alembic migrations create the extension, a release
registry, versioned 512-dimensional vectors, and triggers that prevent changes
to published release identity and vector rows while allowing active switching.
They fail clearly if an
unsupported PostgreSQL image lacks pgvector. There is one Alembic head.

Before changing the image for an existing deployment, make a logical backup
with `pg_dump -Fc` and verify a restore to an isolated PostgreSQL 17 database.
Stop application writes during the backup and migration. Check available disk
space and retain the original backup. Then deploy the new image and run the
normal `alembic upgrade head` path. Confirm `SELECT extversion FROM
pg_extension WHERE extname='vector'`, `alembic current`, and `alembic check`.

For rollback of the API feature, set `AI_DISCOVERY_ENABLED=false` and keep the
pgvector-capable PostgreSQL image; the core continues to run. The new migration
can be downgraded on an isolated database, but doing so on a populated database
deletes embeddings. Restoring the previous image after migration requires a
verified pre-migration backup and restore, because it lacks the vector type.
Never use `docker compose down -v` on an existing deployment.

## Import and activation

Run the Issue #50 offline encoder to obtain validated NPZ files and
`manifest.json`. The importer runs outside FastAPI with the separate `ml`
environment and a PostgreSQL `DATABASE_URL`:

```bash
cd ml
uv sync --locked
uv run --locked music-discovery import-embeddings \
  --audio-root ../data/audio --output-dir artifacts --dry-run
uv run --locked music-discovery import-embeddings \
  --audio-root ../data/audio --output-dir artifacts --activate
```

The importer compares manifest metadata to each NPZ, verifies dimensions and
finite unit vectors, checks every track ID in the existing catalog, and hashes
the current audio files. A release ID includes a digest of model settings and
all track IDs/audio hashes, so a changed catalog cannot silently replace the
previous release. Repeat imports compare every stored float32 vector and its
metadata exactly; a changed vector with the same release ID raises an error,
including in `--dry-run`. A transaction-scoped PostgreSQL advisory lock
serializes concurrent imports and active-release switching. Activation requires a
vector for every current catalog track and switches the active release in one
transaction. The previous release remains stored for rollback. Reimporting an
unchanged release inserts zero rows.

After activation, set `AI_DISCOVERY_ENABLED=true` for Backend. The API returns
503 when AI discovery is disabled or no release is active, 200 with empty items
for a track without an embedding, and 404 for a missing track. The endpoint
requires the existing Bearer JWT. It returns catalog metadata and attribution,
never audio paths or vector arrays. Scores are cosine similarities, not
probabilities. Exact search is used for the current 250-track catalog; no HNSW
or IVFFlat index is required until measured growth justifies one.

The extension contract is in `docs/ai-openapi.yaml`. The mandatory
`docs/openapi.yaml` remains unchanged.

## Private text inference service and UI

AI Search uses the same pinned CLAP checkpoint as audio embedding generation.
The optional `ai` Compose profile runs `ml-text`, a separate CPU image built from
`ml/uv.lock`, loads the checkpoint once, and exposes port 8090 only to the
private Compose network. No host port is published. Its readiness endpoint
responds only after model loading. The service bounds actual inference to two
worker threads, rejects blank or oversized input, rejects text above the
tokenizer limit, and times out requests. At most four inference jobs are admitted
(two active and two queued); admission waits up to one second and returns 503 on
overload. A timed-out request retains its slot until its worker thread actually
finishes, since cancelling the HTTP coroutine cannot stop that thread. Backend
releases its PostgreSQL connection before waiting for inference. User prompts are not written to
access logs. Backend checks the returned model ID, revision, vector dimension,
finiteness, and unit norm before searching pgvector; service failures return
the shared 503 error envelope while other API routes remain available.

Run the model download once with the persistent `ml_model_cache` volume using
`docker compose --profile ai run --rm ml-text music-discovery download-model`
before setting `ML_OFFLINE=true` for a deployment that has no outbound network.
Start the optional service with `docker compose --profile ai up -d --build ml-text`.
After the release has been imported and activated, set
`AI_DISCOVERY_ENABLED=true`, `AI_SEARCH_ENABLED=true` and
`AI_TEXT_INFERENCE_URL=http://ml-text:8090`, then recreate Backend with the new
configuration. The `/discover` route and navigation are always present.
`GET /api/v1/ai/capabilities` reports which actions are configured; disabled
features remain visible with an explanation and do not send inference requests.
No frontend AI build flags are required. Keep backend discovery/search disabled
until the real model service and vectors are ready. Capabilities report
configuration, not model readiness: runtime 503 states still appear in the UI.

The first supported AI Search language is English. Russian queries are not
blocked, but retrieval quality has not been validated. Text requests are sent
only to the local private model service, with no external translation API.
## For You signals and mandatory Popular

For You uses hand-set heuristic weights, not trained parameters. A completed or
listened event is scaled by its stored `listen_ratio` within its event type; a
skip is scaled by `1 - listen_ratio`. Each event decays with age, per-track
contributions are capped, and signal sums use a stable track-ID order with
`math.fsum`. The negative direction is weighted by its magnitude relative to
the positive profile before the final L2 normalization. Thus one old skip
cannot have the same directional effect as several recent skips merely because
both negative vectors were normalized. Direct per-track skip penalties remain
capped at one.

The popularity component calls the existing `popular_ranking_query` helper:
distinct completed events in the inclusive rolling 168-hour UTC window,
sorted by count and track UUID. The mandatory
`GET /recommendations/popular` endpoint, pagination and tests are preserved
from `main`; they do not depend on AI flags. Classic
`GET /tracks/{trackId}/similar` continues to use public playlist co-occurrence.
The AI integration adds separate endpoints and does not change those rules.
