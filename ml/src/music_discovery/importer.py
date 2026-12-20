"""Validate and atomically import immutable embedding releases into pgvector."""

import hashlib
import json
from pathlib import Path
from uuid import UUID

import numpy as np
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


def assert_existing_vector(cursor, item: dict, vector: np.ndarray, release_id: str) -> bool:
    track_id = UUID(item["track_id"])
    cursor.execute(
        """SELECT model_id, model_revision, embedding, embedding_dimension,
                  audio_sha256, preprocessing_version
           FROM track_embeddings WHERE track_id = %s AND embedding_version = %s""",
        (track_id, release_id),
    )
    existing = cursor.fetchone()
    if existing is None:
        return False
    identity = (item["model_id"], item["model_revision"], item["embedding_dimension"],
                item["audio_sha256"], item["preprocessing_version"])
    actual_identity = (existing[0], existing[1], existing[3], existing[4], existing[5])
    if actual_identity != identity or not np.array_equal(existing[2].to_numpy(), vector):
        raise ValueError(f"Embedding release is immutable: {track_id}")
    return True


def load_manifest(output_dir: Path) -> tuple[dict, list[tuple[dict, object]], str]:
    manifest = json.loads((output_dir / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("format_version") != 1 or manifest.get("artifact_count") != len(manifest.get("tracks", [])):
        raise ValueError("Invalid manifest format or artifact count")
    catalog_count = manifest.get("catalog_count")
    if (type(catalog_count) is not int or catalog_count < 0
            or len(manifest["tracks"]) > catalog_count
            or manifest.get("coverage") != (len(manifest["tracks"]) / catalog_count if catalog_count else 0)):
        raise ValueError("Invalid manifest catalog coverage")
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
                and 0 < actual["segment_duration"] <= 10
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
    # Older or orphaned NPZ files may remain on disk. Only manifest entries are
    # eligible for the current release; each was checked against its artifact.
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
            # One transaction-scoped lock serializes release creation, vector
            # import and active-release switching across independent sessions.
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", (0x4D4C5F52454C4541,))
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
            first = records[0][0]
            release_identity = (first["model_id"], first["model_revision"],
                                first["preprocessing_version"], first["embedding_dimension"])
            cursor.execute(
                """SELECT model_id, model_revision, preprocessing_version, embedding_dimension
                   FROM embedding_releases WHERE version = %s""", (release_id,),
            )
            existing_release = cursor.fetchone()
            if existing_release is not None and existing_release != release_identity:
                raise ValueError("Embedding release identity is immutable")
            if dry_run:
                for item, vector in records:
                    assert_existing_vector(cursor, item, vector, release_id)
                return {"validated": len(records), "release_id": release_id, "activated": False}
            if existing_release is None:
                cursor.execute(
                    """INSERT INTO embedding_releases
                       (version, model_id, model_revision, preprocessing_version, embedding_dimension)
                       VALUES (%s, %s, %s, %s, %s)""", (release_id, *release_identity),
                )
            inserted = 0
            for item, vector in records:
                track_id = UUID(item["track_id"])
                if assert_existing_vector(cursor, item, vector, release_id):
                    continue
                cursor.execute(
                    """INSERT INTO track_embeddings
                       (track_id, embedding_version, model_id, model_revision, embedding,
                        embedding_dimension, audio_sha256, preprocessing_version)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                       """,
                    (track_id, release_id, item["model_id"], item["model_revision"],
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
