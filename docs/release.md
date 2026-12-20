# Release candidate and handoff

AI Search remains experimental and disabled by default. AI recommendation
relevance is not an acceptance claim. See `docs/release-readiness.md` in the
source repository for measured results and outstanding human approvals.

## Build from a reviewed commit

Use Docker Engine with Linux containers, Docker Compose v2 and Python 3.12.
Check out the exact reviewed commit with a clean working tree. Prepare the real
licensed catalog as described in `data/README.md` and the validated CLAP artifacts
as described in `ml/README.md`. Do not substitute fixture audio or synthetic vectors.

```sh
python scripts/release.py build --output ../mini-spotify-release --catalog /absolute/path/to/data --embeddings /absolute/path/to/artifacts
python scripts/release.py verify ../mini-spotify-release
```

The bundle contains Linux/amd64 images tagged with the source commit, an
image-only Compose file, the media/attribution catalog, immutable embeddings and
a SHA-256 manifest. Base images are pinned by digest and package locks are used.
The image archive is the handoff artifact; byte-identical independent rebuilds
have not been established. The manifest provides integrity, not a publisher signature.
Keep its trusted copy with the handoff record.

## Run the bundle without source code or a build

Verify the bundle using the script from the trusted source checkout. In the
bundle directory, copy `.env.example` to `.env`, set a unique PostgreSQL password
and at least 32 random bytes for `JWT_SECRET_KEY`. Keep the AI flags false.

```sh
docker load -i images.tar.gz
docker compose -p mini-spotify-release -f compose.json --env-file .env up -d --wait
docker compose -p mini-spotify-release -f compose.json --env-file .env --profile import run --rm import-tracks
```

Open http://127.0.0.1:8080. API health is http://127.0.0.1:8000/health.
Repeat the import: it must insert zero tracks. Register two accounts and check
search, Range playback, private/public playlists, favorites, history, Popular
and Similar. Restart with `docker compose ... restart` and verify persistence.
Never use `down -v` on a deployment whose user data must be retained.

To inspect optional audio recommendations, import the supplied vectors first:

```sh
docker compose -p mini-spotify-release -f compose.json --env-file .env --profile import-ai run --rm import-embeddings
```

Start the supplied optional UI/API override after importing vectors:

```sh
docker compose -p mini-spotify-release -f compose.json -f ai.compose.json --env-file .env up -d --wait
```

This uses a separately built AI frontend and enables audio recommendations.
AI Search stays off in both images.
Text inference additionally needs the fixed Hugging Face model snapshot and
the private `ai` profile; its first start downloads the checkpoint unless a
prewarmed model-cache volume is supplied. The core bundle needs no model download.
Keep `AI_SEARCH_ENABLED=false` for acceptance and the final demonstration.

## Release controls

Do not replace an existing database or embedding release. Back up PostgreSQL
before upgrading, apply Alembic migrations through the `migrate` service, and
retain the previous image archive and backup. A database rollback uses the
matching backup; changing an image tag does not undo schema changes.

This candidate changes the PostgreSQL 17 base from Debian Bookworm to Trixie.
For an existing volume, stop application writes and take a verified backup
first. After starting the new DB, connect to each application database as its
owner, run `REINDEX DATABASE your_database;` outside a transaction, then
`ALTER DATABASE your_database REFRESH COLLATION VERSION;`. Apply this maintenance
to `template1` as well before creating new databases from it. Check
`pg_database_collation_actual_version(oid)` against `datcollversion` in
`pg_database`; refreshing the recorded version alone does not rebuild indexes.
Fresh bundle volumes initialize with the correct collation automatically.

Merge/release publication, independent review, clean-machine handoff, curator
acceptance and team demonstration remain separate recorded decisions.
