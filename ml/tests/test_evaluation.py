"""Evaluation never substitutes model scores or missing labels for ground truth."""

import json
import csv
from datetime import datetime, timezone

import numpy as np
import pytest

from music_discovery.artifacts import write_artifact
from music_discovery.evaluation import diversity, evaluate, mmr_rank, ranking, retrieval_metrics, select_sources


def test_source_selection_and_ranking_are_order_independent():
    tracks = [{"id": str(index), "genre": "A" if index % 2 else "B"} for index in range(40)]
    assert select_sources(tracks) == select_sources(list(reversed(tracks)))
    assert len(select_sources(tracks)) == 30
    assert ranking({"b": 1, "a": 1, "c": 2}, "c") == ["a", "b"]


def test_diversity_uses_unique_pairs():
    vectors = {"a": np.array([1.0, 0.0]), "b": np.array([0.0, 1.0])}
    assert diversity(["a", "b"], vectors) == pytest.approx(1.0)
    assert diversity(["a"], vectors) is None


def test_mmr_diversifies_same_candidate_pool():
    ids = ["a", "b", "c"]
    similarities = np.array([[1, 0.9, 0.8], [0.9, 1, 0], [0.8, 0, 1]])
    assert mmr_rank("a", ids, similarities, {key: i for i, key in enumerate(ids)}, weight=0.5) == ["b", "c"]


def test_ranking_metrics_require_complete_independent_labels():
    ranked = [str(index) for index in range(10)]
    labels = {key: 0 for key in ranked}
    labels["0"] = 3
    scores = retrieval_metrics(ranked, labels)
    assert scores["precision@5"] == pytest.approx(0.2)
    assert scores["precision@10"] == pytest.approx(0.1)
    assert scores["ndcg@5"] == pytest.approx(1)
    assert scores["mrr"] == pytest.approx(1)
    with pytest.raises(ValueError, match="independent label"):
        retrieval_metrics(ranked, {"0": 3})
    with pytest.raises(ValueError, match="integers"):
        retrieval_metrics(ranked, {key: 4 for key in ranked})


def test_optional_real_baseline_snapshots_and_missing_labels(tmp_path):
    catalog = tmp_path / "tracks.json"
    artifacts = tmp_path / "artifacts"
    artifacts.mkdir()
    tracks = [{"id": str(index), "title": f"Track {index}", "genre": "A",
               "artist": str(index), "album": str(index)}
              for index in range(3)]
    catalog.write_text(json.dumps(tracks))
    records = []
    for index in range(3):
        record = {"track_id": str(index)}
        vector = np.zeros(512, dtype=np.float32)
        vector[index] = 1
        write_artifact(artifacts / f"{index}.npz", record, vector)
        records.append(record)
    (artifacts / "manifest.json").write_text(json.dumps({"catalog_count": 3, "tracks": records}))
    events = tmp_path / "events.json"
    events.write_text(json.dumps([{"id": "event-1", "track_id": "1", "event_type": "completed",
                                   "occurred_at": "2026-12-16T00:00:00Z"}]))
    playlists = tmp_path / "playlists.json"
    playlists.write_text(json.dumps([{"is_public": True, "track_ids": ["0", "1"]}]))
    labels = tmp_path / "labels.json"
    labels.write_text("{}")
    summary = evaluate(catalog, artifacts, tmp_path / "out", None, events, playlists, labels,
                       datetime(2026, 12, 16, tzinfo=timezone.utc))
    assert "popularity" in summary["methods"]
    assert "playlist_cooccurrence" in summary["methods"]
    assert summary["relevance_metrics"].startswith("NOT EVALUATED")
    with (tmp_path / "out" / "annotation-template.csv").open(newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == len({(row["task"], row["source_id_or_query"], row["candidate_id"])
                             for row in rows})
    assert all(row["rating_0_to_3"] == "" and row["rater_id"] == "" for row in rows)
    assert "method" not in rows[0]
    labels.write_text(json.dumps({"0": {"1": 3, "2": 0}}))
    judged = evaluate(catalog, artifacts, tmp_path / "judged", None, events, playlists, labels,
                      datetime(2026, 12, 16, tzinfo=timezone.utc))
    assert judged["relevance_metrics"]["audio_sources"] == 1
    assert "clap_audio" in judged["relevance_metrics"]["audio"]
