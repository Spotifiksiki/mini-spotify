# Catalog verification for PR #26

Verified against main revision `eca10d0` (PR #31), with Python 3.12.16,
PostgreSQL 17.11 and dependencies installed with `uv sync --locked`.

- Alembic applied `catalog_0001` to a fresh standalone database.
- First import read and inserted 250 tracks with zero errors.
- Repeat import read and skipped 250 tracks with zero inserts or errors.
- SQL verified 250 tracks, 250 distinct audio keys and 250 license rows with
  creators. The database reports `audio_key NOT NULL UNIQUE`, `album NOT NULL`,
  `genre VARCHAR(100) NOT NULL` and nullable `cover_url`. The duration check
  and license foreign key are present.
- Pytest reported **52 passed, 6 skipped**. All PostgreSQL cases ran. The
  skipped cases are the SQLite variants of the five PostgreSQL constraint
  checks and the concurrency check.
- Tests verified that a duplicate audio key with a different track ID fails,
  and that public attribution includes creator, source and license without
  exposing the audio key.

The Compose project `mini-spotify-catalog-pr26` used a separate catalog database
and volume. Commands to reproduce the checks are in
[the catalog guide](import_tracks.md).

Issues #8 and #9 remain open. Once Issue #5 provides the shared Base and
baseline migration, integrate the models, make the catalog revision descend
from the current backend head, and test the combined migration chain.
The public attribution mapping and Compose integration await team approval.
