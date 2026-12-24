# Track catalog

The team assembles the shared catalog. `data/tracks.json` pins 250 original MP3
recordings from Internet Archive's netlabels collection whose release metadata
explicitly declares CC BY 4.0. No account, API key or paid service is needed.
Source metadata snapshots are retained under `data/sources/`; audio binaries are
excluded from Git and can be downloaded again using the pinned manifest.

## Download the pinned set

From the repository root, using Python 3.12:

```sh
python3.12 -m scripts.collect_tracks --download
```

The command reuses `data/tracks.json`, downloads to `data/audio/`, checks source
size and MD5, skips already verified files and reports errors in
`data/download-report.json`. It uses four download workers and retries network
errors. Rerun after interruptions. No audio transformation is performed.

To deliberately select a NEW set from current search results:

```sh
python3.12 -m scripts.collect_tracks --discover --count 250 --download
```

Discovery is not required to reproduce this set. It selects original MP3 files,
30–600 seconds, under 30 MB each, with title, creator, album and checksum, and
removes identical audio checksums. IDs are deterministic UUIDv5 of each source
file URL. Genres are a documented normalization of source genre/subject tags;
`Other` means no recognized tag. Original subjects remain in the manifest.
Discovery reads live source results; only the committed manifest is pinned.

## Schema and attribution

`tracks` follows the catalog constraints agreed in PR #31:

| Column | Type |
| --- | --- |
| id | UUID primary key |
| title | varchar |
| artist | varchar |
| album | varchar(255), NOT NULL |
| genre | varchar(100), NOT NULL |
| duration_ms | positive integer |
| audio_key | text, NOT NULL UNIQUE, relative to the audio root |
| cover_url | nullable text |

The proposed public mapping uses `track_licenses` as the source of
`Track.attribution`. `TrackResponse.from_catalog` emits `creator`, `source_url`,
`license` and nullable `license_url`, matching the OpenAPI contract. It keeps
the internal audio key and credit text out of the response. New manifests can
specify a creator distinct from the artist. For the pinned catalog, the
collector originally populated `artist` from source creator metadata, so older
manifest rows default `creator` to that value.

Track and credit commit in one transaction. Retain the original notices in the
source snapshots when redistributing. Attribution mapping still requires team
approval. The shared Backend response path now returns the mapped credits.

The catalogue uses original artwork for 224 tracks, with source image URLs and
source-declared licences in `data/covers/manifest.json`. The remaining 26 tracks
use the repository-created CC0 placeholder `data/covers/default.svg`.
The web service must mount/serve `data/covers` at `/covers`.
See [the artwork audit](vinyl-player-review.md) for missing source covers.

Source references:
- https://archive.org/developers/md-read.html
- https://creativecommons.org/licenses/by/4.0/
- Per-release and per-file URLs in `data/tracks.json`.

## Import into PostgreSQL 17

Docker Desktop must be running. Configure the root `.env` as described in the README, then import into the shared Backend database:

```sh
docker compose --profile import run --build --rm import-tracks
```

This uses the root Compose PostgreSQL 17 database after Backend migrations, including catalog revision `1bf24c80e6a3`, and imports the catalog with Python 3.12. Existing IDs are skipped on rerun. A
different ID with an occupied audio key produces a validation report error.
The collector also removes files with identical source checksums.

The older `compose.import.yaml` remains available for an isolated standalone catalog database. Do not use it to populate the shared Backend database.

For local use against a fresh **standalone** PostgreSQL database:

```sh
uv sync --locked --python 3.12
export DATABASE_URL='postgresql+psycopg://user:password@localhost:5432/mini_spotify_catalog'
uv run --locked python -m scripts.import_tracks data/tracks.json --audio-root data/audio --migrate-standalone
```

The standalone revision has its own version table and is separate from the shared Backend migration chain.

## Manifest and error handling

JSON is an array of objects. CSV uses UTF-8 (optional BOM), a comma delimiter and
a header with the same field names. Required input fields are `id`, `title`,
`artist`, `genre`, `duration_ms`, `audio_key`, `license`, `source_url` and
`attribution` (credit text). The importer uses the title as the album for a
single without a named release. Missing or blank cover and license URLs become
NULL. Unknown source fields are ignored. Genre is limited to 100 characters.
Title, artist, album, creator and license are limited to 255 characters. Duration is a positive
32-bit integer in milliseconds. IDs must be UUIDs. Source/license URLs use
HTTP(S); cover URLs may also be local absolute URL paths such as `/covers/default.svg`.

Audio files must be readable and non-empty. Absolute filesystem paths and paths
or symlinks escaping the audio root are rejected. The importer checks presence;
the collector verifies checksums and the separate verifier checks MP3 headers
and duration. Original license/source records are not discarded.

The JSON report includes `read`, `imported`, `skipped` and `errors` with record
numbers. Exit code is 1 if any error occurred, 0 otherwise. Valid rows commit
independently; fix rejected rows and rerun. An unreadable/malformed manifest is
rejected before database writes and reports zero rows read.

## Tests and verification

```sh
export POSTGRES_PASSWORD='spotify_local'
docker compose -f compose.import.yaml --profile import build import-tracks
docker compose -f compose.import.yaml --profile test run --build --rm test-import
```

Tests run under Python 3.12 against SQLite and PostgreSQL 17. PostgreSQL tests use
unique temporary schemas and remove those schemas afterwards, leaving catalog
records intact. For local pytest use `uv run --locked pytest` and set `TEST_DATABASE_URL` to a dedicated test database; without it PostgreSQL cases
are explicitly skipped.

To check downloaded audio and source evidence:

```sh
docker compose -f compose.import.yaml --profile test run --rm --entrypoint python -v "$(pwd)/data:/catalog:ro" test-import -m scripts.verify_catalog /catalog
```

To inspect the populated database:

```sh
docker compose -f compose.import.yaml exec db psql -U spotify -d mini_spotify_catalog -c 'SELECT count(*) FROM tracks; SELECT count(*) FROM track_licenses;'
```

## Shared application database

The shared application already has a catalog migration. Use the root Compose
stack and its migration dependency instead of the standalone migration flag.

```sh
uv run --locked python -m scripts.collect_tracks --download
docker compose up --build -d --wait
docker compose --profile import run --build --rm -T import-tracks
```

Repeat the import command to confirm 250 skipped records. The API reads these
same tables. The compatibility modules under `scripts/` keep the existing CLI
entry points working while using the shared Backend classes. The standalone
migration command remains available for earlier isolated catalog deployments.

On an existing application volume run `alembic upgrade head` before import.
The model integration introduces no new revision because its schema matches
`1bf24c80e6a3`. `alembic check` must report no new upgrade operations. Keep the
source catalog UUIDs, including when moving data from a standalone database.

### Обновление обложек существующих треков

Опция `--update-covers` обновляет только `cover_url` при совпадении ID.
Названия, аудиофайлы, остальные метаданные и лицензии сохраняются. Обычный
импорт без флага по-прежнему пропускает существующие ID. Счётчик
`covers_updated` показывает количество изменённых URL; повторный запуск
с теми же данными даёт 0. Проверка уже существующих локальных аудиофайлов
остаётся обязательной.

```sh
docker compose --profile import run --rm import-tracks /catalog/tracks.json --audio-root /catalog/audio --update-covers
```
