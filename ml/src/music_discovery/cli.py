"""CLI for reproducible offline catalog embedding generation."""

import argparse
import json
import os
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from .artifacts import artifact_path, read_artifact, write_artifact, write_manifest
from .audio import decode_segment, probe_duration, resolve_audio, segment_starts, sha256_file
from .config import (
    EMBEDDING_DIMENSION,
    EMBEDDING_VERSION,
    MODEL_ID,
    MODEL_LICENSE,
    MODEL_REVISION,
    PREPROCESSING_VERSION,
    EncodeConfig,
)
from .encoder import ClapEncoder, aggregate


def catalog_tracks(database_url: str, selected_ids: list[str] | None, limit: int | None) -> tuple[int, list[dict]]:
    import psycopg

    query = "SELECT id, audio_key, duration_ms, title, artist, album, genre FROM tracks"
    parameters: list = []
    if selected_ids:
        query += " WHERE id = ANY(%s)"
        parameters.append([UUID(item) for item in selected_ids])
    query += " ORDER BY id"
    if limit is not None:
        if limit < 1:
            raise ValueError("limit must be positive")
        query += " LIMIT %s"
        parameters.append(limit)
    with psycopg.connect(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT count(*) FROM tracks")
            catalog_count = cursor.fetchone()[0]
            cursor.execute(query, parameters)
            tracks = [
                dict(zip(("id", "audio_key", "duration_ms", "title", "artist", "album", "genre"), row))
                for row in cursor.fetchall()
            ]
            return catalog_count, tracks


def expected_metadata(track: dict, audio_sha256: str, config: EncodeConfig) -> dict:
    return {
        "track_id": str(track["id"]),
        "audio_sha256": audio_sha256,
        "model_id": MODEL_ID,
        "model_revision": MODEL_REVISION,
        "embedding_version": EMBEDDING_VERSION,
        "embedding_dimension": EMBEDDING_DIMENSION,
        "preprocessing_version": PREPROCESSING_VERSION,
        "sample_rate": config.sample_rate,
        "segment_duration": config.segment_duration,
        "number_of_segments": config.number_of_segments,
        "seed": config.seed,
    }


def is_current(path: Path, expected: dict) -> bool:
    try:
        metadata, _ = read_artifact(path)
    except (OSError, ValueError, KeyError, json.JSONDecodeError, zipfile.BadZipFile, EOFError):
        return False
    return all(metadata.get(key) == value for key, value in expected.items()) and metadata.get("processing_status") == "success"


def encode_catalog(args: argparse.Namespace) -> int:
    config = EncodeConfig(
        sample_rate=args.sample_rate,
        segment_duration=args.segment_duration,
        number_of_segments=args.number_of_segments,
        batch_size=args.batch_size,
        device=args.device,
        seed=args.seed,
    )
    if args.model_id != MODEL_ID or args.model_revision != MODEL_REVISION:
        raise ValueError("Only the pinned and verified CLAP checkpoint is supported")
    database_url = args.database_url or os.environ.get("DATABASE_URL")
    if not database_url:
        raise ValueError("Set DATABASE_URL or pass --database-url")
    catalog_count, tracks = catalog_tracks(database_url, args.track_id, args.limit)
    if args.track_id and not tracks:
        raise ValueError("Requested track IDs were not found in the catalog")
    report = {"tracks_in_database": catalog_count, "tracks_in_query": len(tracks),
              "found_files": 0, "valid_files": 0,
              "processed": 0, "skipped": 0, "errors": {}, "embedding_dimension": EMBEDDING_DIMENSION,
              "device": config.device}
    encoder = None
    started = time.monotonic()
    for track in tracks:
        track_id = str(track["id"])
        try:
            path = resolve_audio(args.audio_root, track["audio_key"])
            report["found_files"] += 1
            audio_hash = sha256_file(path)
            target = artifact_path(args.output_dir, track_id)
            expected = expected_metadata(track, audio_hash, config)
            if args.resume and not args.force and is_current(target, expected):
                report["valid_files"] += 1
                report["skipped"] += 1
                continue
            duration = probe_duration(path)
            starts = segment_starts(duration, config)
            report["valid_files"] += 1
            if args.dry_run:
                continue
            if encoder is None:
                encoder = ClapEncoder(config, local_files_only=args.offline)
            track_started = time.monotonic()
            waveforms = [decode_segment(path, start, config) for start in starts]
            embeddings = encoder.audio(waveforms)
            vector = aggregate(embeddings)
            metadata = {
                **expected,
                "processing_status": "success",
                "actual_duration_seconds": duration,
                "actual_number_of_segments": len(starts),
                "processing_time_ms": round((time.monotonic() - track_started) * 1000),
                "processed_at": datetime.now(timezone.utc).isoformat(),
            }
            write_artifact(target, metadata, vector)
            report["processed"] += 1
        except (OSError, ValueError, TimeoutError) as error:
            report["errors"][track_id] = str(error)
    report["elapsed_seconds"] = round(time.monotonic() - started, 2)
    report["coverage_in_query"] = (report["processed"] + report["skipped"]) / len(tracks) if tracks else 0
    if not args.dry_run:
        manifest_path = write_manifest(args.output_dir, catalog_count=catalog_count)
        report["manifest"] = str(manifest_path)
        report["catalog_coverage"] = json.loads(manifest_path.read_text(encoding="utf-8"))["coverage"]
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if report["errors"] else 0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("model-info")
    download = commands.add_parser("download-model")
    download.add_argument("--cache-dir", type=Path)
    for name in ("encode-track", "encode-catalog"):
        command = commands.add_parser(name)
        command.add_argument("--database-url")
        command.add_argument("--audio-root", type=Path, required=True)
        command.add_argument("--output-dir", type=Path, required=True)
        command.add_argument("--track-id", action="append", required=name == "encode-track")
        command.add_argument("--limit", type=int)
        command.add_argument("--device", choices=("cpu", "cuda"), default="cpu")
        command.add_argument("--batch-size", type=int, default=2)
        command.add_argument("--seed", type=int, default=42)
        command.add_argument("--sample-rate", type=int, default=48_000)
        command.add_argument("--model-id", default=MODEL_ID)
        command.add_argument("--model-revision", default=MODEL_REVISION)
        command.add_argument("--segment-duration", type=float, default=10)
        command.add_argument("--number-of-segments", type=int, default=5)
        command.add_argument("--resume", action="store_true", default=True)
        command.add_argument("--force", action="store_true")
        command.add_argument("--dry-run", action="store_true")
        command.add_argument("--offline", action="store_true")
    validate = commands.add_parser("validate-embeddings")
    validate.add_argument("--output-dir", type=Path, required=True)
    manifest = commands.add_parser("write-manifest")
    manifest.add_argument("--output-dir", type=Path, required=True)
    manifest.add_argument("--catalog-count", type=int, required=True)
    importing = commands.add_parser("import-embeddings")
    importing.add_argument("--database-url")
    importing.add_argument("--audio-root", type=Path, required=True)
    importing.add_argument("--output-dir", type=Path, required=True)
    importing.add_argument("--activate", action="store_true")
    importing.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.command == "model-info":
        print(json.dumps({"model_id": MODEL_ID, "revision": MODEL_REVISION,
                          "license": MODEL_LICENSE, "embedding_dimension": EMBEDDING_DIMENSION}, indent=2))
    elif args.command == "download-model":
        from huggingface_hub import snapshot_download

        print(snapshot_download(MODEL_ID, revision=MODEL_REVISION, cache_dir=args.cache_dir))
    elif args.command == "validate-embeddings":
        files = sorted(args.output_dir.glob("*.npz"))
        for path in files:
            metadata, _ = read_artifact(path)
            if str(UUID(metadata["track_id"])) != path.stem:
                raise ValueError(f"Artifact track ID mismatch: {path.name}")
        print(json.dumps({"validated": len(files)}))
    elif args.command == "write-manifest":
        print(write_manifest(args.output_dir, catalog_count=args.catalog_count))
    elif args.command == "import-embeddings":
        from .importer import import_embeddings

        database_url = args.database_url or os.environ.get("DATABASE_URL")
        if not database_url:
            raise ValueError("Set DATABASE_URL or pass --database-url")
        print(json.dumps(import_embeddings(
            database_url, args.output_dir, args.audio_root,
            activate=args.activate, dry_run=args.dry_run,
        ), indent=2))
    else:
        raise SystemExit(encode_catalog(args))


if __name__ == "__main__":
    main()
