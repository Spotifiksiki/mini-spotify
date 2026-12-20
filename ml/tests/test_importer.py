"""Import validation and immutable release identity tests."""

import json
from uuid import uuid4

import numpy as np
import pytest

from music_discovery.artifacts import artifact_path, read_artifact, write_artifact, write_manifest
from music_discovery.config import (
    EMBEDDING_DIMENSION, MODEL_ID, MODEL_REVISION, PREPROCESSING_VERSION,
)
from music_discovery.importer import load_manifest


def make_artifact(directory, track_id, audio_hash):
    vector = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    vector[0] = 1
    write_artifact(artifact_path(directory, track_id), {
        "track_id": track_id,
        "audio_sha256": audio_hash,
        "model_id": MODEL_ID,
        "model_revision": MODEL_REVISION,
        "embedding_version": "clap-normalized-mean-v1",
        "embedding_dimension": EMBEDDING_DIMENSION,
        "preprocessing_version": PREPROCESSING_VERSION,
        "sample_rate": 48_000,
        "segment_duration": 10.0,
        "number_of_segments": 5,
        "seed": 42,
        "processing_status": "success",
    }, vector)


def manifest_for(directory, *track_ids):
    return write_manifest(directory, expected_by_id={
        track_id: read_artifact(artifact_path(directory, track_id))[0]
        for track_id in track_ids
    })


def test_release_id_changes_when_audio_changes(tmp_path):
    track_id = str(uuid4())
    make_artifact(tmp_path, track_id, "a" * 64)
    manifest_for(tmp_path, track_id)
    manifest, records, first = load_manifest(tmp_path)
    assert manifest["coverage"] == 1
    assert len(records) == 1

    make_artifact(tmp_path, track_id, "b" * 64)
    manifest_for(tmp_path, track_id)
    _, _, second = load_manifest(tmp_path)
    assert first != second


def test_manifest_tampering_is_rejected(tmp_path):
    track_id = str(uuid4())
    make_artifact(tmp_path, track_id, "a" * 64)
    path = manifest_for(tmp_path, track_id)
    manifest = json.loads(path.read_text(encoding="utf-8"))
    manifest["tracks"][0]["audio_sha256"] = "b" * 64
    path.write_text(json.dumps(manifest), encoding="utf-8")
    with pytest.raises(ValueError, match="disagree"):
        load_manifest(tmp_path)


def test_mixed_embedding_spaces_are_rejected(tmp_path):
    first, second = str(uuid4()), str(uuid4())
    make_artifact(tmp_path, first, "a" * 64)
    make_artifact(tmp_path, second, "b" * 64)
    path = artifact_path(tmp_path, second)
    metadata, vector = read_artifact(path)
    metadata["segment_duration"] = 8.0
    write_artifact(path, metadata, vector)
    with pytest.raises(ValueError, match="mixes"):
        manifest_for(tmp_path, first, second)


def test_stale_npz_is_not_imported(tmp_path):
    current, old = str(uuid4()), str(uuid4())
    make_artifact(tmp_path, current, "a" * 64)
    make_artifact(tmp_path, old, "b" * 64)
    manifest_for(tmp_path, current)
    manifest, records, _ = load_manifest(tmp_path)
    assert manifest["stale_artifact_count"] == 1
    assert [item["track_id"] for item, _ in records] == [current]
