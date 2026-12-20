"""Deterministic preprocessing and artifact integrity checks."""

import argparse
import json
from types import SimpleNamespace
from uuid import uuid4
import wave

import numpy as np
import pytest

from music_discovery.artifacts import artifact_path, read_artifact, write_artifact, write_manifest
from music_discovery.audio import decode_segment, probe_duration, resolve_audio, segment_starts
from music_discovery.config import EMBEDDING_DIMENSION, EncodeConfig
from music_discovery.encoder import ClapEncoder, aggregate, normalize
from music_discovery.cli import encode_catalog, expected_metadata, is_current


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
    manifest_path = write_manifest(tmp_path, expected_by_id={
        track_id: {"track_id": track_id}, str(uuid4()): None,
    })
    assert '"coverage": 0.5' in manifest_path.read_text(encoding="utf-8")
    assert is_current(path, {"track_id": track_id})
    assert not is_current(path, {"track_id": str(uuid4())})
    path.write_bytes(b"broken")
    assert not is_current(path, {"track_id": track_id})
    with pytest.raises(ValueError):
        read_artifact(path)


def test_manifest_excludes_removed_changed_and_replaced_catalog_entries(tmp_path):
    first, removed, added = (str(uuid4()) for _ in range(3))
    vector = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    vector[0] = 1
    original = {"track_id": first, "audio_sha256": "a" * 64,
                "preprocessing_version": "v1", "processing_status": "success"}
    write_artifact(artifact_path(tmp_path, first), original, vector)
    write_artifact(artifact_path(tmp_path, removed),
                   {**original, "track_id": removed}, vector)
    current = {first: {"track_id": first, "audio_sha256": "a" * 64,
                       "preprocessing_version": "v1"}, added: None}
    manifest = json.loads(write_manifest(tmp_path, expected_by_id=current).read_text())
    assert manifest["catalog_count"] == 2
    assert manifest["artifact_count"] == 1
    assert manifest["stale_artifact_count"] == 1
    assert manifest["coverage"] == 0.5
    for changed in ({"audio_sha256": "b" * 64}, {"preprocessing_version": "v2"}):
        altered = {first: {**current[first], **changed}, added: None}
        manifest = json.loads(write_manifest(tmp_path, expected_by_id=altered).read_text())
        assert manifest["artifact_count"] == 0
        assert manifest["coverage"] == 0


def test_failed_forced_resume_does_not_count_old_success(tmp_path, monkeypatch, capsys):
    from music_discovery import cli

    track_id = uuid4()
    audio_root = tmp_path / "audio"
    audio_root.mkdir()
    (audio_root / "sample.mp3").write_bytes(b"not decoded in this test")
    track = {"id": track_id, "audio_key": "sample.mp3", "duration_ms": 1000,
             "title": "sample", "artist": "sample", "album": "sample", "genre": "Other"}
    config = EncodeConfig()
    metadata = {**expected_metadata(track, cli.sha256_file(audio_root / "sample.mp3"), config),
                "processing_status": "success"}
    vector = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    vector[0] = 1
    write_artifact(artifact_path(tmp_path, str(track_id)), metadata, vector)
    monkeypatch.setattr(cli, "catalog_tracks", lambda *_: ([track], [track]))
    monkeypatch.setattr(cli, "probe_duration", lambda *_: 1.0)
    monkeypatch.setattr(cli, "decode_segment", lambda *_: (_ for _ in ()).throw(ValueError("decode failed")))
    monkeypatch.setattr(cli, "ClapEncoder", lambda *_, **__: object())
    args = argparse.Namespace(sample_rate=48000, segment_duration=10, number_of_segments=5,
                              batch_size=2, device="cpu", seed=42, model_id=cli.MODEL_ID,
                              model_revision=cli.MODEL_REVISION, database_url="test-only",
                              track_id=None, limit=None, audio_root=audio_root,
                              output_dir=tmp_path, resume=True, force=True, dry_run=False,
                              offline=True)
    assert encode_catalog(args) == 1
    report = json.loads(capsys.readouterr().out)
    assert report["catalog_coverage"] == 0
    assert report["coverage_in_query"] == 0
    assert json.loads((tmp_path / "manifest.json").read_text())["tracks"] == []


def test_checkpoint_rejects_longer_than_ten_seconds():
    with pytest.raises(ValueError, match="10 seconds"):
        EncodeConfig(segment_duration=10.001)
    encoder = ClapEncoder.__new__(ClapEncoder)
    encoder.processor = SimpleNamespace(feature_extractor=SimpleNamespace(nb_max_samples=480_000))
    with pytest.raises(ValueError, match="480000 samples"):
        encoder.audio([np.zeros(480_001, dtype=np.float32)])


@pytest.mark.parametrize("modality", ["audio", "text"])
def test_encoder_reads_transformers_five_projected_pooler_output(modality):
    import torch

    encoder = ClapEncoder.__new__(ClapEncoder)
    encoder.config = EncodeConfig()
    encoder.torch = torch

    class Processor:
        feature_extractor = SimpleNamespace(nb_max_samples=480_000)

        def __call__(self, **kwargs):
            return {"input_features": torch.zeros((1, 1))}

    encoder.processor = Processor()
    output = SimpleNamespace(pooler_output=torch.ones((1, EMBEDDING_DIMENSION)))
    encoder.model = SimpleNamespace(
        get_audio_features=lambda **kwargs: output,
        get_text_features=lambda **kwargs: output,
    )
    value = [np.zeros(48_000, dtype=np.float32)] if modality == "audio" else ["piano"]
    actual = getattr(encoder, modality)(value)
    assert actual.shape == (1, EMBEDDING_DIMENSION)
    assert np.allclose(actual, 1 / np.sqrt(EMBEDDING_DIMENSION))
