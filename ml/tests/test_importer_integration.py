"""Concurrent imports and immutable releases on a dedicated PostgreSQL database."""

import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import numpy as np
import psycopg
import pytest

from music_discovery.artifacts import artifact_path, write_artifact, write_manifest
from music_discovery.audio import sha256_file
from music_discovery.config import (
    EMBEDDING_DIMENSION, EMBEDDING_VERSION, MODEL_ID, MODEL_REVISION, PREPROCESSING_VERSION,
)
from music_discovery.importer import import_embeddings


@pytest.fixture
def import_database(tmp_path):
    url = os.environ.get("ML_IMPORT_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Dedicated ML_IMPORT_TEST_DATABASE_URL is required")
    with psycopg.connect(url) as connection:
        name = connection.execute("SELECT current_database()").fetchone()[0]
        assert name == "mini_spotify_import_test", "Refusing to modify a non-test database"
        connection.execute("TRUNCATE tracks CASCADE")
        connection.execute("DELETE FROM embedding_releases")
    audio_root = tmp_path / "audio"
    audio_root.mkdir()
    track_id = uuid4()
    audio_key = f"{track_id}.mp3"
    (audio_root / audio_key).write_bytes(b"integration-test-audio")
    with psycopg.connect(url) as connection:
        connection.execute(
            """INSERT INTO tracks (id, title, artist, album, genre, duration_ms, audio_key)
               VALUES (%s, 'test', 'test', 'test', 'Other', 1000, %s)""", (track_id, audio_key),
        )
    yield url, audio_root, track_id, tmp_path
    with psycopg.connect(url) as connection:
        connection.execute("TRUNCATE tracks CASCADE")
        connection.execute("DELETE FROM embedding_releases")


def make_release(directory, track_id, audio_root, *, segment_duration=10, axis=0):
    directory.mkdir()
    vector = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    vector[axis] = 1
    metadata = {
        "track_id": str(track_id), "audio_sha256": sha256_file(audio_root / f"{track_id}.mp3"),
        "model_id": MODEL_ID, "model_revision": MODEL_REVISION,
        "embedding_version": EMBEDDING_VERSION, "embedding_dimension": EMBEDDING_DIMENSION,
        "preprocessing_version": PREPROCESSING_VERSION, "sample_rate": 48_000,
        "segment_duration": segment_duration, "number_of_segments": 5, "seed": 42,
        "processing_status": "success",
    }
    write_artifact(artifact_path(directory, str(track_id)), metadata, vector)
    write_manifest(directory, expected_by_id={str(track_id): metadata})
    return metadata


def test_concurrent_idempotent_import_and_changed_vector(import_database):
    url, audio_root, track_id, tmp_path = import_database
    directory = tmp_path / "release"
    metadata = make_release(directory, track_id, audio_root)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: import_embeddings(url, directory, audio_root, activate=True), range(2)))
    assert sorted(result["inserted"] for result in results) == [0, 1]
    with psycopg.connect(url) as connection:
        assert connection.execute("SELECT count(*) FROM track_embeddings").fetchone()[0] == 1
        assert connection.execute("SELECT count(*) FROM embedding_releases WHERE active").fetchone()[0] == 1
    changed = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    changed[1] = 1
    write_artifact(artifact_path(directory, str(track_id)), metadata, changed)
    with pytest.raises(ValueError, match="immutable"):
        import_embeddings(url, directory, audio_root, dry_run=True)
    with pytest.raises(ValueError, match="immutable"):
        import_embeddings(url, directory, audio_root)


def test_concurrent_activation_keeps_one_active_and_database_rejects_mutation(import_database):
    url, audio_root, track_id, tmp_path = import_database
    first = tmp_path / "first"
    second = tmp_path / "second"
    make_release(first, track_id, audio_root, segment_duration=10, axis=0)
    make_release(second, track_id, audio_root, segment_duration=8, axis=1)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda directory: import_embeddings(url, directory, audio_root, activate=True),
                                (first, second)))
    assert len({result["release_id"] for result in results}) == 2
    with psycopg.connect(url) as connection:
        assert connection.execute("SELECT count(*) FROM embedding_releases WHERE active").fetchone()[0] == 1
        assert connection.execute("SELECT count(*) FROM track_embeddings").fetchone()[0] == 2
    with pytest.raises(psycopg.Error, match="immutable"):
        with psycopg.connect(url) as connection:
            connection.execute("UPDATE embedding_releases SET model_id = 'changed'")
    with pytest.raises(psycopg.Error, match="immutable"):
        with psycopg.connect(url) as connection:
            connection.execute("UPDATE track_embeddings SET audio_sha256 = %s", ("b" * 64,))
