# Audio storage and streaming design

[Issue #7](https://github.com/Spotifiksiki/mini-spotify/issues/7) covers the
catalog audit and the design for future playback. The existing API contract
comes from [OpenAPI v1](openapi.yaml) and
[backend architecture, section 4.5](mini_spotify_backend_architecture_ru_v2.md#45-аудио-по-временной-ссылке--уже-описано-в-openapi).
The first-stage storage layout and the handling of ambiguous Range headers are
proposals for Backend, Frontend and DevOps review.

## Catalog audit

Audited the pinned [manifest](../data/tracks.json) from main revision `3962468`.
The SHA-256 of the manifest is
`455a631759af712961a737b3c1b5d56c0332d6196ffa1e3455afcc792511bc6a`.
Each row corresponds to one recording and one local audio file.

| Check | Observed result |
| --- | --- |
| Inventory | 250 manifest rows and 250 MP3 files, 1,686,875,491 bytes total |
| Identity | 250 distinct UUIDs, audio keys and source MD5 checksums |
| File integrity | 0 missing, 0 extra, 0 size or checksum mismatches, 0 decoder failures |
| Audio format | 250 MP3 streams, 248 stereo and 2 mono |
| Sample rates | 233 at 44.1 kHz, 16 at 48 kHz and 1 at 32 kHz |
| Duration | 31,630–596,780 ms in the manifest, maximum difference from ffprobe 8 ms |
| Metadata | No blank title, artist, album, genre or cover URL |
| Source and rights | 250 CC BY 4.0 declarations across 36 source releases. Saved source records match each filename and MD5. Creator and license credits are present for all tracks. |

The audit found these metadata limitations:

- **119/250 tracks (47.6%)** use the normalized genre `Other`. This is a fallback
  for unrecognized source tags. Retain the original tags for future review.
- **14/250 tracks (5.6%)** use the release title as the album because the source
  file has no album tag.
- **250/250 tracks** use the same repository-created placeholder
  [cover](../data/covers/default.svg). Individual artwork is outside this catalog.

License evidence reflects the declarations in the archived source metadata.
The [credits](../data/ATTRIBUTION.md) retain creator, source and license references.
The audio files match the source checksums and were downloaded without transcoding.

To reproduce the integrity check from the repository root, use the locked
environment and the catalog commands below. The full decode was run with FFmpeg
7.1.1. The repository verifier also checks MP3 headers and duration against the
pinned manifest.

```sh
uv sync --locked --python 3.12
uv run --locked python -m scripts.collect_tracks --download
uv run --locked python -m scripts.verify_catalog data
find data/audio -type f -name '*.mp3' -exec sh -c '
  for file do
    ffmpeg -v error -xerror -err_detect explode -i "$file" -map 0:a:0 -f null - || exit 1
  done
' sh {} +
```

## Manifest and storage keys

Use the pinned UTF-8 JSON array as the shared manifest. The importer also
accepts UTF-8 CSV with the same field names. Keep a stable UUID and one unique
`audio_key` per recording.

| Group | Fields and rules |
| --- | --- |
| Identity and metadata | `id` is a UUID. `title`, `artist` and `genre` are required. `genre` is at most 100 characters. `album` is stored as required and defaults to the title for a single without a named release. `duration_ms` is a positive integer. |
| Media | `audio_key` is a relative key such as `<uuid>.mp3`. `cover_url` is optional and can point to `/covers/default.svg`. |
| Credits | `creator`, `source_url`, `license`, optional `license_url` and `attribution` credit text. For existing rows, `artist` came from source creator metadata and provides the importer fallback. |
| Reproduction evidence | JSON retains `download_url`, `size_bytes`, `source_md5`, `source_filename`, `source_metadata` and `source_subjects`. The collector uses these fields to reproduce the set. |

PostgreSQL stores the media key and track metadata in `tracks`, and creator,
source, license and credit text in `track_licenses`. The proposed public
`Track.attribution` maps the creator, source URL, license and optional license URL
from the credits. `audio_key` stays internal. See the
[import guide](import_tracks.md) for validation and database setup.

## First-stage storage

Choose a **Docker named volume** for a single-host deployment. Populate the
volume from the pinned manifest with a provisioning job that can write it.
Mount the volume read-only in Backend at `/srv/catalog/audio`. Store each MP3
under that root by its `audio_key`. The current standalone importer checks the
local `data/audio` directory, so DevOps must wire the deployment mount and
provisioning path together. Serve the placeholder from a separate public
`/covers/` path. Private audio remains behind the playback endpoint.

| Option | Fit and operational cost |
| --- | --- |
| [Docker named volume](https://docs.docker.com/engine/storage/volumes/) | Files persist across container replacement. A single host can share the volume between provisioning and Backend. Backup and restore are host operations. |
| [MinIO / S3-compatible storage](https://docs.min.io/aistor/developers/s3-api-compatibility/) | Backend can resolve the same keys using object storage and request object metadata or byte ranges. Adds a storage service, credentials and availability management. Revisit if Backend instances need shared media across hosts. |

Backend resolves the key inside the private audio root and rejects absolute
paths, traversal and symlinks that escape the root. It reads only the requested
bytes in bounded chunks. Keep file bytes stable while a URL is valid so Range
requests refer to the same representation.

## Playback contract

1. The client sends an access JWT as `Authorization: Bearer ...` to
   `POST /api/v1/tracks/{trackId}/audio-url`.
2. Backend returns `200` with `url`, `expires_at` and `expires_in: 900`.
   It sets `Cache-Control: no-store`.
3. The client assigns the URL to `<audio src>`.
   `GET /api/v1/tracks/{trackId}/audio?token=...` validates the signed token,
   the user and track binding of the grant, and its expiry before serving bytes.
   The token can be reused for multiple requests during its lifetime.
4. Keep the URL in player memory. Exclude the token from access logs and
   analytics. Request a fresh URL 1–2 minutes before expiry. Replace an active
   `src` only when necessary and restore `currentTime` when replacing it.
   A missing, expired, invalid or wrong-track token produces `401` with
   `audio_url_invalid_or_expired`.

### Byte ranges

Ranges apply to the MP3 bytes. Offsets are zero-based and inclusive. For a file
with `N` bytes, a bounded range ends at the smaller of its requested end and
`N - 1`. An open-ended range ends at `N - 1`. A positive suffix length selects
the last requested number of bytes, capped at `N`. A satisfiable Range returns
`206` even if it selects the entire file. See
[RFC 9110 §14](https://www.rfc-editor.org/rfc/rfc9110.html#section-14).

| Response | Body and headers |
| --- | --- |
| `200 OK` | Full MP3, `Content-Type: audio/mpeg`, `Content-Length: N`, `Accept-Ranges: bytes`. |
| `206 Partial Content` | Requested bytes, `Content-Type: audio/mpeg`, `Content-Length: end - start + 1`, `Content-Range: bytes start-end/N`, `Accept-Ranges: bytes`. |
| `416 Range Not Satisfiable` | JSON `ApiError`, `Content-Range: bytes */N`, `Accept-Ranges: bytes`. Any `Content-Length` is the JSON body length. |

Both successful audio responses use `Cache-Control: private, no-store`. The
full response has no `Content-Range`. For a 1,000-byte MP3, these are the
acceptance examples:

| Request header | Status | Content-Range | Audio bytes |
| --- | --- | --- | --- |
| Absent | 200 | — | 1,000 |
| `Range: bytes=0-99` | 206 | `bytes 0-99/1000` | 100 |
| `Range: bytes=900-` | 206 | `bytes 900-999/1000` | 100 |
| `Range: bytes=-50` | 206 | `bytes 950-999/1000` | 50 |
| `Range: bytes=950-1200` | 206 | `bytes 950-999/1000` | 50 |
| `Range: bytes=-2000` | 206 | `bytes 0-999/1000` | 1,000 |
| `Range: bytes=1000-` | 416 | `bytes */1000` | — |
| `Range: bytes=-0` | 416 | `bytes */1000` | — |

OpenAPI supports one byte range per request. Proposed policy for the cases it
leaves unspecified: return `416` for multiple ranges or malformed `bytes`
syntax such as `bytes=90-20`. Ignore unrecognized range units and use the full
`200` response, as required by RFC 9110. Backend and Frontend should confirm the
proposed cases before endpoint implementation.

### Integration acceptance

Use a known MP3 fixture to verify status, exact response bytes and headers for
the examples above. Test token reuse and rejection after expiry or for another
track. In a browser, verify that a real `<audio>` element can start and seek, and
that replacing an expired URL restores the playback position. Confirm the
mount, provisioning and backup plan with DevOps. The catalog audit is complete.
The storage layout, proposed Range cases and document still require team review.
