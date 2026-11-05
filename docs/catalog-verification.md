# Catalog verification

Verified on 2026-11-05 using Python 3.12 containers and PostgreSQL 17.11.

- Manifest: 250 tracks, 250 unique UUIDs and unique source audio checksums.
- Download: 250 original MP3 files, 1,686,875,491 bytes (1.69 GB).
- Audio verification: all files match source size/MD5; MP3 headers parse;
  measured durations differ from manifest values by at most one second.
- Source verification: all selected release snapshots explicitly declare CC BY 4.0;
  each selected file/checksum exists in its saved source metadata.
- First import: read 250, imported 250, skipped 0, errors 0.
- Repeat import: read 250, imported 0, skipped 250, errors 0.
- Database checks: public.tracks contains 250 rows; public.track_licenses contains
  250 rows. Tracks has the eight columns from the supplied ER diagram, with UUID
  IDs and integer duration_ms.
- Automated tests: 43 passed, 1 skipped. Only SQLite's concurrency scenario is
  skipped; the corresponding PostgreSQL concurrency test passes.

Database: `mini_spotify`, user `spotify`, Compose service `db`, container
`mini-spotify-db-1`, persistent Docker volume `mini-spotify_catalog_db`.
Audio: `data/audio/`; default cover: `data/covers/default.svg`.
See `docs/import_tracks.md` for exact reproduction and inspection commands.

This verifies the standalone local catalog stack. Main-stack integration,
Alembic integration and independent code review remain team follow-up work.
