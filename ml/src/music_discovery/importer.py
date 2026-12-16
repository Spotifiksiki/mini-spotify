"""Validate and atomically import immutable embedding releases into pgvector."""

import hashlib
import json
from pathlib import Path
from uuid import UUID

import psycopg
from pgvector.psycopg import register_vector

from .artifacts import artifact_path, read_artifact
from .audio import resolve_audio, sha256_file
from .config import (
    EMBEDDING_DIMENSION, EMBEDDING_VERSION, MODEL_ID, MODEL_REVISION, PREPROCESSING_VERSION,
)

IDENTITY_KEYS = (
    "model_id", "model_revision", "embedding_version", "preprocessing_version",
    "sample_rate", "segment_duration", "number_of_segments", "seed",
)


def load_manifest(output_dir: Path) -> tuple[dict, list[tuple[dict, object]], str]:
    manifest = json.loads((output_dir / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("format_version") != 1 or manifest.get("artifact_count") != len(manifest.get("tracks", [])):
        raise ValueError("Invalid manifest format or artifact count")
    records = []
    identity = None
    seen = set()
    for claimed in manifest["tracks"]:
        track_id = str(UUID(claimed["track_id"]))
        if track_id in seen:
            raise ValueError("Duplicate track in manifest")
        seen.add(track_id)
        actual, vector = read_artifact(artifact_path(output_dir, track_id))
        if actual != claimed or actual.get("processing_status") != "success":
            raise ValueError(f"Manifest and artifact disagree for {track_id}")
        if actual.get("embedding_dimension") != EMBEDDING_DIMENSION:
            raise ValueError("Embedding dimension mismatch")
        if actual.get("model_id") != MODEL_ID or actual.get("model_revision") != MODEL_REVISION:
            raise ValueError("Unverified model or revision")
        if (actual.get("embedding_version") != EMBEDDING_VERSION
                or actual.get("preprocessing_version") != PREPROCESSING_VERSION
                or actual.get("sample_rate") != 48_000):
            raise ValueError("Unverified embedding or preprocessing configuration")
        if not (isinstance(actual.get("segment_duration"), (int, float))
                and 0 < actual["segment_duration"] <= 30
                and isinstance(actual.get("number_of_segments"), int)
                and 1 <= actual["number_of_segments"] <= 20):
            raise ValueError("Invalid segmentation configuration")
        current = tuple(actual.get(key) for key in IDENTITY_KEYS)
        if identity is None:
            identity = current
        elif current != identity:
            raise ValueError("Manifest mixes incompatible embedding spaces")
        if len(actual.get("audio_sha256", "")) != 64:
            raise ValueError("Missing audio SHA-256")
        records.append((actual, vector))
    if len(records) != len(list(output_dir.glob("*.npz"))):
        raise ValueError("Artifact directory and manifest counts disagree")
    release_input = {
        "identity": identity,
        "catalog": sorted((item["track_id"], item["audio_sha256"]) for item, _ in records),
    }
    digest = hashlib.sha256(json.dumps(release_input, sort_keys=True).encode()).hexdigest()[:16]
    release_id = f"{records[0][0]['embedding_version']}-{digest}" if records else ""
    return manifest, records, release_id


def import_embeddings(
    database_url: str, output_dir: Path, audio_root: Path, *, activate: bool = False, dry_run: bool = False
) -> dict:
    manifest, records, release_id = load_manifest(output_dir)
    if not records:
        raise ValueError("No embeddings to import")
    ids = [UUID(item["track_id"]) for item, _ in records]
    with psycopg.connect(database_url) as connection:
        register_vector(connection)
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, audio_key FROM tracks WHERE id = ANY(%s)", (ids,))
            audio_keys = dict(cursor.fetchall())
            cursor.execute("SELECT count(*) FROM tracks")
            catalog_count = cursor.fetchone()[0]
            if len(audio_keys) != len(records):
                raise ValueError("Manifest references missing catalog tracks")
            if manifest["catalog_count"] != catalog_count:
                raise ValueError("Catalog size changed since manifest creation")
            for item, _ in records:
                path = resolve_audio(audio_root, audio_keys[UUID(item["track_id"])])
                if sha256_file(path) != item["audio_sha256"]:
                    raise ValueError(f"Audio file changed for {item['track_id']}")
            if dry_run:
                return {"validated": len(records), "release_id": release_id, "activated": False}

            first = records[0][0]
            cursor.execute(
                """INSERT INTO embedding_releases
                   (version, model_id, model_revision, preprocessing_version, embedding_dimension)
                   VALUES (%s, %s, %s, %s, %s) ON CONFLICT (version) DO NOTHING""",
                (release_id, first["model_id"], first["model_revision"],
                 first["preprocessing_version"], first["embedding_dimension"]),
            )
            inserted = 0
            for item, vector in records:
                cursor.execute(
                    """INSERT INTO track_embeddings
                       (track_id, embedding_version, model_id, model_revision, embedding,
                        embedding_dimension, audio_sha256, preprocessing_version)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                       ON CONFLICT (track_id, embedding_version) DO NOTHING""",
                    (UUID(item["track_id"]), release_id, item["model_id"], item["model_revision"],
                     vector, item["embedding_dimension"], item["audio_sha256"], item["preprocessing_version"]),
                )
                inserted += cursor.rowcount
            if activate:
                if len(records) != catalog_count:
                    raise ValueError("Cannot activate a release without full catalog coverage")
                cursor.execute(
                    "SELECT count(*) FROM track_embeddings WHERE embedding_version = %s", (release_id,)
                )
                if cursor.fetchone()[0] != catalog_count:
                    raise ValueError("Cannot activate an incomplete embedding release")
                cursor.execute("UPDATE embedding_releases SET active = false WHERE active")
                cursor.execute("UPDATE embedding_releases SET active = true WHERE version = %s", (release_id,))
            return {"validated": len(records), "inserted": inserted, "release_id": release_id,
                    "activated": activate}
