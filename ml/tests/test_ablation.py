"""Deterministic, label-free diagnostics for the offline ablation study."""

import numpy as np

from music_discovery.ablation import pairwise_stats, retrieval, select_sources


def test_source_selection_is_stable_across_catalog_order():
    tracks = [
        {"id": "b", "genre": "Jazz"}, {"id": "a", "genre": "Rock"},
        {"id": "d", "genre": "Jazz"}, {"id": "c", "genre": "Rock"},
    ]
    assert select_sources(tracks, 3) == select_sources(list(reversed(tracks)), 3)
    assert select_sources(tracks, 3) == ["b", "a", "d"]


def test_pairwise_and_retrieval_use_real_vectors_without_relevance_labels():
    vectors = np.eye(3, dtype=np.float32)
    assert pairwise_stats(vectors)["median"] == 0
    tracks = {key: {"title": key, "genre": key} for key in ("a", "b", "c")}
    result = retrieval(vectors[:2], vectors, ["a", "b", "c"], tracks, ("first", "second"))
    assert result["queries"][0]["top10"][0]["id"] == "a"
    assert result["queries"][1]["top10"][0]["id"] == "b"
    assert result["unique_top10"] == 3
