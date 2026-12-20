"""Atomic, pickle-free per-track embedding artifacts."""

import json
import os
import tempfile
import zipfile
from pathlib import Path
from uuid import UUID

import numpy as np

from .config import EMBEDDING_DIMENSION
from .encoder import normalize


def artifact_path(output_dir: Path, track_id: str) -> Path:
    return output_dir / f"{UUID(track_id)}.npz"


def read_artifact(path: Path) -> tuple[dict, np.ndarray]:
    with np.load(path, allow_pickle=False) as artifact:
        metadata = json.loads(str(artifact["metadata"].item()))
        vector = np.array(artifact["embedding"], dtype=np.float32)
    if vector.shape != (EMBEDDING_DIMENSION,) or not np.all(np.isfinite(vector)):
        raise ValueError(f"Invalid embedding in {path.name}")
    if abs(float(np.linalg.norm(vector)) - 1) > 1e-4:
        raise ValueError(f"Embedding is not normalized in {path.name}")
    return metadata, vector


def is_current(path: Path, expected: dict) -> bool:
    try:
        metadata, _ = read_artifact(path)
    except (OSError, ValueError, KeyError, json.JSONDecodeError, zipfile.BadZipFile, EOFError):
        return False
    return (metadata.get("processing_status") == "success"
            and all(metadata.get(key) == value for key, value in expected.items()))


def write_manifest(output_dir: Path, *, expected_by_id: dict[str, dict | None],
                   failed_ids: set[str] | None = None) -> Path:
    """Count only valid artifacts for the current catalog and processing contract."""
    failed_ids = failed_ids or set()
    normalized = {str(UUID(track_id)): expected for track_id, expected in expected_by_id.items()}
    if len(normalized) != len(expected_by_id):
        raise ValueError("Duplicate catalog track IDs")
    records = []
    identity = None
    for track_id in sorted(normalized):
        expected = normalized[track_id]
        if expected is not None and expected.get("track_id") != track_id:
            raise ValueError(f"Expected metadata has a different track ID: {track_id}")
        path = artifact_path(output_dir, track_id)
        if track_id in failed_ids or expected is None or not is_current(path, expected):
            continue
        metadata, _ = read_artifact(path)
        current_identity = tuple(metadata.get(key) for key in (
            "model_id", "model_revision", "embedding_version", "preprocessing_version",
            "sample_rate", "segment_duration", "number_of_segments",
        ))
        if identity is None:
            identity = current_identity
        elif current_identity != identity:
            raise ValueError("Artifact directory mixes incompatible embedding versions")
        records.append(metadata)
    catalog_count = len(normalized)
    active_ids = {record["track_id"] for record in records}
    manifest = {
        "format_version": 1,
        "catalog_count": catalog_count,
        "artifact_count": len(records),
        "stale_artifact_count": sum(1 for path in output_dir.glob("*.npz")
                                    if path.stem not in active_ids),
        "coverage": len(records) / catalog_count if catalog_count else 0,
        "tracks": records,
    }
    output_dir.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=".manifest-", suffix=".json", dir=output_dir)
    path = output_dir / "manifest.json"
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as destination:
            json.dump(manifest, destination, ensure_ascii=False, indent=2, sort_keys=True)
            destination.flush()
            os.fsync(destination.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    return path


def write_artifact(path: Path, metadata: dict, embedding: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    vector = normalize(embedding)
    descriptor, temporary = tempfile.mkstemp(prefix=".embedding-", suffix=".npz", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as destination:
            np.savez_compressed(destination, metadata=json.dumps(metadata, sort_keys=True), embedding=vector)
            destination.flush()
            os.fsync(destination.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
