"""Deterministic preprocessing and artifact integrity checks."""

from uuid import uuid4
import wave

import numpy as np
import pytest

from music_discovery.artifacts import artifact_path, read_artifact, write_artifact, write_manifest
from music_discovery.audio import decode_segment, probe_duration, resolve_audio, segment_starts
from music_discovery.config import EMBEDDING_DIMENSION, EncodeConfig
from music_discovery.encoder import aggregate, normalize
from music_discovery.cli import is_current


def test_segment_starts_cover_song_without_duplicate_positions():
    config = EncodeConfig()
    starts = segment_starts(180, config)
    assert starts == [0, 42.5, 85, 127.5, 170]
    assert segment_starts(4, config) == [0]
    assert segment_starts(10, config) == [0]


def test_segment_starts_reject_invalid_duration():
    with pytest.raises(ValueError):
        segment_starts(float("nan"), EncodeConfig())


def test_audio_key_rejects_traversal_and_symlink(tmp_path):
    root = tmp_path / "audio"
    root.mkdir()
    (root / "ok.mp3").write_bytes(b"MP3")
    assert resolve_audio(root, "ok.mp3") == root / "ok.mp3"
    for key in ("../outside.mp3", "C:/outside.mp3", "/outside.mp3"):
        with pytest.raises((ValueError, FileNotFoundError)):
            resolve_audio(root, key)
    outside = tmp_path / "outside.mp3"
    outside.write_bytes(b"MP3")
    link = root / "link.mp3"
    try:
        link.symlink_to(outside)
    except OSError:
        return  # Windows users without Developer Mode cannot create symlinks.
    with pytest.raises(ValueError):
        resolve_audio(root, "link.mp3")


def test_ffmpeg_decodes_bounded_float32_window(tmp_path):
    path = tmp_path / "sample.wav"
    samples = (np.sin(np.arange(16_000) * 0.03) * 20_000).astype("<i2")
    with wave.open(str(path), "wb") as destination:
        destination.setnchannels(1)
        destination.setsampwidth(2)
        destination.setframerate(16_000)
        destination.writeframes(samples.tobytes())
    assert probe_duration(path) == 1
    waveform = decode_segment(path, 0, EncodeConfig(segment_duration=0.5))
    assert waveform.shape == (24_000,)
    assert waveform.dtype == np.float32
    assert np.all(np.isfinite(waveform))


def test_normalized_mean_and_invalid_vectors():
    first = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    second = np.zeros_like(first)
    first[0] = 2
    second[1] = 3
    result = aggregate(np.stack([first, second]))
    assert np.isclose(np.linalg.norm(result), 1)
    assert np.allclose(result[:2], np.sqrt(0.5))
    with pytest.raises(ValueError):
        normalize(np.zeros_like(first))
    with pytest.raises(ValueError):
        normalize(np.full_like(first, np.nan))


def test_artifact_round_trip_and_corruption(tmp_path):
    track_id = str(uuid4())
    path = artifact_path(tmp_path, track_id)
    vector = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    vector[0] = 1
    write_artifact(path, {"track_id": track_id, "processing_status": "success"}, vector)
    metadata, restored = read_artifact(path)
    assert metadata["track_id"] == track_id
    assert np.array_equal(restored, vector)
    manifest_path = write_manifest(tmp_path, catalog_count=2)
    assert '"coverage": 0.5' in manifest_path.read_text(encoding="utf-8")
    assert is_current(path, {"track_id": track_id})
    assert not is_current(path, {"track_id": str(uuid4())})
    path.write_bytes(b"broken")
    assert not is_current(path, {"track_id": track_id})
    with pytest.raises(ValueError):
        read_artifact(path)
