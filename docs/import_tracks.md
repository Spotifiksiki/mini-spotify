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

`tracks` matches the supplied ER diagram exactly:

| Column | Type |
| --- | --- |
| id | UUID primary key |
| title | varchar |
| artist | varchar |
| album | varchar |
| genre | varchar |
| duration_ms | positive integer |
| audio_key | text, path relative to the audio root |
| cover_url | text |

The related `track_licenses` table stores `track_id`, `license`, `license_url`,
`source_url` and `attribution`. Track and attribution commit in one transaction.
The application should expose the attribution alongside each track or in a
credits page. Retain any additional notices in the source snapshots when
redistributing the catalog. Licensing is recorded as declared by the uploader;
these metadata records are evidence, not an independent rights audit.

The collector uses a repository-created cover at `data/covers/default.svg`
instead of redistributing album artwork. The web service must mount/serve
`data/covers` at `/covers`. The SVG is provided under CC0-1.0.

Source references:
- https://archive.org/developers/md-read.html
- https://creativecommons.org/licenses/by/4.0/
- Per-release and per-file URLs in `data/tracks.json`.

## Import into PostgreSQL 17

Docker Desktop must be running. Set a URL-safe local development password:

```sh
export POSTGRES_PASSWORD='spotify_local'
docker compose -f compose.import.yaml --profile import run --build --rm import-tracks
```

This starts PostgreSQL 17, waits for readiness and runs the Python 3.12 importer.
Tables/data persist in the `catalog_db` volume. It does not expose a host port.
Repeat the same command: existing IDs are skipped. It never overwrites existing
metadata. `ON CONFLICT DO NOTHING` also handles concurrent imports atomically.
Different UUIDs denote different catalog tracks; the collector additionally
removes files with identical source checksums.

For a different existing database:

```sh
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements-import.txt
export DATABASE_URL='postgresql+psycopg://user:password@localhost:5432/mini_spotify'
python -m scripts.import_tracks data/tracks.json --audio-root data/audio --init-schema
```

`--init-schema` creates missing tables for standalone development only; it does
not alter existing tables. A database created using the earlier draft model
must be migrated before importing. Integrate these tables into the team's
Alembic migrations when the backend scaffold lands. Do not drop existing tables.
The standalone Compose file must be coordinated with the owner of the main stack.

## Manifest and error handling

JSON is an array of objects. CSV uses UTF-8 (optional BOM), a comma delimiter and
a header with the same field names. Required fields are the eight Track columns
plus `license`, `license_url`, `source_url`, `attribution`. Unknown source fields
are retained in JSON but ignored by the importer. Title, artist, album, genre and
license are non-empty strings up to 255 characters. Duration is a positive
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
records intact. For local pytest use `pip install -r requirements-test.txt` and
set `TEST_DATABASE_URL` to a dedicated test database; without it PostgreSQL cases
are explicitly skipped.

To check downloaded audio and source evidence:

```sh
docker compose -f compose.import.yaml --profile test run --rm --entrypoint python -v "$(pwd)/data:/catalog:ro" test-import -m scripts.verify_catalog /catalog
```

To inspect the populated database:

```sh
docker compose -f compose.import.yaml exec db psql -U spotify -d mini_spotify -c 'SELECT count(*) FROM tracks; SELECT count(*) FROM track_licenses;'
```
