"""Reproducible, label-honest offline retrieval evaluation for the fixed catalog."""

import argparse
import csv
import hashlib
import json
import random
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from sklearn.decomposition import PCA
from sklearn.metrics.pairwise import cosine_similarity

from .artifacts import read_artifact
from .config import MODEL_ID, MODEL_REVISION


TEXT_QUERIES = (
    "relaxing acoustic guitar music",
    "upbeat electronic instrumental music",
    "soft piano music",
    "energetic rock drums and electric guitar",
    "calm ambient soundscape",
)


def select_sources(tracks: list[dict], count: int = 30) -> list[str]:
    """Deterministic round-robin over genres, independent of input row order."""
    groups = defaultdict(list)
    for track in tracks:
        groups[track.get("genre") or "Unknown"].append(track["id"])
    for values in groups.values():
        values.sort()
    selected = []
    while len(selected) < min(count, len(tracks)):
        for genre in sorted(groups):
            if groups[genre]:
                selected.append(groups[genre].pop(0))
                if len(selected) == count:
                    break
    return selected


def ranking(scores: dict[str, float], source: str | None, limit: int = 10) -> list[str]:
    return [key for key, _ in sorted(
        ((key, score) for key, score in scores.items() if key != source),
        key=lambda item: (-item[1], item[0]),
    )[:limit]]


def diversity(ids: list[str], vectors: dict[str, np.ndarray]) -> float | None:
    present = [vectors[key] for key in ids if key in vectors]
    if len(present) < 2:
        return None
    matrix = np.stack(present)
    similarities = cosine_similarity(matrix)
    upper = np.triu_indices(len(present), k=1)
    return float(np.mean(1 - similarities[upper]))


def mmr_rank(source: str, ids: list[str], similarities: np.ndarray,
             index: dict[str, int], limit: int = 10, weight: float = 0.85) -> list[str]:
    """Use the same full candidate set as plain audio cosine ranking."""
    candidates = [key for key in ids if key != source]
    selected = []
    while candidates and len(selected) < limit:
        best = min(candidates, key=lambda key: (
            -(weight * similarities[index[source], index[key]]
              - (1 - weight) * max((similarities[index[key], index[chosen]]
                                     for chosen in selected), default=0)), key,
        ))
        selected.append(best)
        candidates.remove(best)
    return selected


def retrieval_metrics(ranked: list[str], labels: dict[str, int]) -> dict[str, float | str]:
    """Only judge when every returned item has an independent 0..3 label."""
    if any(key not in labels for key in ranked):
        raise ValueError("Every ranked item needs an independent label")
    if any(type(value) is not int or value < 0 or value > 3 for value in labels.values()):
        raise ValueError("Labels must be integers from 0 to 3")
    result = {}
    for k in (5, 10):
        subset = ranked[:k]
        result[f"precision@{k}"] = sum(labels[key] >= 2 for key in subset) / k
        gains = np.array([2 ** labels[key] - 1 for key in subset], dtype=float)
        discount = np.log2(np.arange(2, len(subset) + 2))
        ideal = np.array(sorted((2 ** value - 1 for value in labels.values()), reverse=True)[:k])
        ideal_discount = np.log2(np.arange(2, len(ideal) + 2))
        denominator = float(np.sum(ideal / ideal_discount))
        result[f"ndcg@{k}"] = float(np.sum(gains / discount) / denominator) if denominator else 0.0
    result["mrr"] = next((1 / rank for rank, key in enumerate(ranked, start=1)
                          if labels[key] >= 2), 0.0)
    return result


def text_vector(service: str, query: str) -> np.ndarray:
    request = Request(
        f"{service.rstrip('/')}/internal/v1/embed/text",
        data=json.dumps({"query": query}).encode(),
        headers={"Content-Type": "application/json"}, method="POST",
    )
    with urlopen(request, timeout=40) as response:
        payload = json.load(response)
    if (payload.get("model_id") != MODEL_ID or payload.get("model_revision") != MODEL_REVISION):
        raise ValueError("Text service checkpoint differs from audio artifacts")
    vector = np.array(payload["embedding"], dtype=np.float32)
    if vector.shape != (512,) or not np.isfinite(vector).all() or abs(np.linalg.norm(vector) - 1) > 1e-4:
        raise ValueError("Invalid text embedding")
    return vector


def svg_scatter(path: Path, points: np.ndarray, genres: list[str]) -> None:
    x, y = points.T
    x = 20 + 760 * (x - x.min()) / max(float(np.ptp(x)), 1e-9)
    y = 20 + 560 * (y - y.min()) / max(float(np.ptp(y)), 1e-9)
    palette = ("#e55050", "#e5a450", "#8abf50", "#50b8ad", "#598ee6", "#af6ad4")
    distinct = {genre: palette[i % len(palette)] for i, genre in enumerate(sorted(set(genres)))}
    dots = "".join(f'<circle cx="{a:.1f}" cy="{b:.1f}" r="3" fill="{distinct[g]}"/>'
                   for a, b, g in zip(x, y, genres, strict=True))
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" '
                    f'viewBox="0 0 800 600"><rect width="800" height="600" fill="#fff"/>{dots}</svg>')


def svg_heatmap(path: Path, similarities: np.ndarray) -> None:
    sample = similarities[:30, :30]
    tiles = []
    for row in range(len(sample)):
        for column in range(len(sample)):
            shade = round(255 * (1 - max(0, min(1, float(sample[row, column])))))
            tiles.append(f'<rect x="{column * 20}" y="{row * 20}" width="20" height="20" '
                         f'fill="rgb(255,{shade},{shade})"/>')
    path.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">'
                    + "".join(tiles) + '</svg>')


def svg_histogram(path: Path, values: np.ndarray) -> None:
    counts, _ = np.histogram(values, bins=20, range=(-1, 1))
    peak = max(int(counts.max()), 1)
    bars = "".join(f'<rect x="{index * 30}" y="{400 - count / peak * 380:.1f}" '
                   f'width="29" height="{count / peak * 380:.1f}" fill="#356ac3"/>'
                   for index, count in enumerate(counts))
    path.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400">'
                    + bars + '</svg>')


def write_annotation_template(path: Path, rows: list[dict], metadata: dict[str, dict],
                              source_ids: list[str], source_limit: int = 10) -> int:
    """Export unique pairs without method names or manufactured judgments."""
    selected = set(source_ids[:source_limit])
    pairs = set()
    for row in rows:
        if "source_id" in row and row["source_id"] in selected:
            pairs.update(("audio", row["source_id"], candidate) for candidate in row["candidate_ids"])
        elif "query" in row:
            pairs.update(("text", row["query"], candidate) for candidate in row["candidate_ids"])
    ordered = sorted(pairs)
    random.Random(42).shuffle(ordered)
    with path.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.writer(destination)
        writer.writerow(("task", "source_id_or_query", "source_title", "candidate_id",
                         "candidate_title", "rating_0_to_3", "rater_id"))
        for task, source, candidate in ordered:
            writer.writerow((task, source, metadata[source]["title"] if task == "audio" else "",
                             candidate, metadata[candidate]["title"], "", ""))
    return len(ordered)


def evaluate(catalog: Path, artifacts: Path, output: Path, service: str | None,
             events: Path | None = None, playlists: Path | None = None,
             labels: Path | None = None, as_of: datetime | None = None) -> dict:
    tracks = json.loads(catalog.read_text(encoding="utf-8"))
    if len({item["id"] for item in tracks}) != len(tracks):
        raise ValueError("Duplicate catalog track IDs")
    metadata = {item["id"]: item for item in tracks}
    manifest = json.loads((artifacts / "manifest.json").read_text(encoding="utf-8"))
    if manifest["catalog_count"] != len(tracks):
        raise ValueError("Manifest and catalog counts differ")
    vectors = {}
    for track in manifest["tracks"]:
        record, vector = read_artifact(artifacts / f'{track["track_id"]}.npz')
        if record != track or track["track_id"] not in metadata:
            raise ValueError("Artifact does not match manifest/catalog")
        vectors[track["track_id"]] = vector
    ids = sorted(metadata)
    matrix = np.stack([vectors[key] for key in ids])
    similarities = matrix @ matrix.T
    sources = select_sources(tracks)
    index = {key: position for position, key in enumerate(ids)}
    rows = []
    seen = defaultdict(set)
    ild = defaultdict(list)
    artist_coverage = defaultdict(list)
    genre_coverage = defaultdict(list)
    rng = random.Random(42)
    event_counts = Counter()
    if events:
        if as_of is None or as_of.tzinfo is None:
            raise ValueError("Timestamp with timezone is required for 168-hour Popular baseline")
        seen_event_ids = set()
        for event in json.loads(events.read_text(encoding="utf-8")):
            occurred = datetime.fromisoformat(event["occurred_at"].replace("Z", "+00:00"))
            if (event["id"] not in seen_event_ids and event["event_type"] == "completed"
                    and as_of - timedelta(hours=168) <= occurred <= as_of
                    and event["track_id"] in metadata):
                event_counts[event["track_id"]] += 1
            seen_event_ids.add(event["id"])
    public_playlists = []
    if playlists:
        public_playlists = [set(item["track_ids"]) for item in
                            json.loads(playlists.read_text(encoding="utf-8")) if item["is_public"]]
    judgments = json.loads(labels.read_text(encoding="utf-8")) if labels else {}
    for source in sources:
        source_track = metadata[source]
        random_ids = [key for key in ids if key != source]
        rng.shuffle(random_ids)
        alternatives = {
            "random": random_ids[:10],
            "genre": ranking({key: float(metadata[key].get("genre") == source_track.get("genre"))
                              for key in ids}, source),
            "metadata": ranking({key: sum(metadata[key].get(field) == source_track.get(field)
                                           for field in ("artist", "album", "genre"))
                                 for key in ids}, source),
            "clap_audio": ranking(dict(zip(ids, similarities[index[source]], strict=True)), source),
            "clap_audio_mmr": mmr_rank(source, ids, similarities, index),
        }
        if events:
            alternatives["popularity"] = ranking({key: event_counts[key] for key in ids
                                                   if event_counts[key] > 0}, source)
        if playlists:
            scores = {
                key: sum(source in playlist and key in playlist for playlist in public_playlists)
                for key in ids
            }
            alternatives["playlist_cooccurrence"] = ranking({key: value for key, value in scores.items()
                                                              if value > 0}, source)
        for name, candidates in alternatives.items():
            seen[name].update(candidates)
            if candidates:
                score = diversity(candidates, vectors)
                if score is not None:
                    ild[name].append(score)
                artist_coverage[name].append(len({metadata[key].get("artist") for key in candidates}) / len(candidates))
                genre_coverage[name].append(len({metadata[key].get("genre") for key in candidates}) / len(candidates))
            rows.append({"source_id": source, "method": name, "candidate_ids": candidates})
    if service:
        for query in TEXT_QUERIES:
            vector = text_vector(service, query)
            candidates = ranking(dict(zip(ids, matrix @ vector, strict=True)), None)
            seen["clap_text"].update(candidates)
            ild["clap_text"].append(diversity(candidates, vectors))
            artist_coverage["clap_text"].append(len({metadata[key].get("artist") for key in candidates}) / len(candidates))
            genre_coverage["clap_text"].append(len({metadata[key].get("genre") for key in candidates}) / len(candidates))
            rows.append({"query": query, "method": "clap_text", "candidate_ids": candidates})
    pca = PCA(n_components=2, svd_solver="full")
    coordinates = pca.fit_transform(matrix)
    output.mkdir(parents=True, exist_ok=True)
    svg_scatter(output / "pca.svg", coordinates, [metadata[key].get("genre") or "Unknown" for key in ids])
    svg_heatmap(output / "cosine-heatmap.svg", similarities)
    pairwise = similarities[np.triu_indices(len(ids), k=1)]
    svg_histogram(output / "cosine-distribution.svg", pairwise)
    (output / "candidates.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")
    annotation_pairs = write_annotation_template(output / "annotation-template.csv", rows, metadata, sources)
    audio_rankings = defaultdict(dict)
    text_rankings = {}
    for row in rows:
        if "source_id" in row:
            audio_rankings[row["source_id"]][row["method"]] = row["candidate_ids"]
        else:
            text_rankings[row["query"]] = row["candidate_ids"]
    complete_sources = [source for source, methods in audio_rankings.items()
                        if source in judgments and all(
                            candidate in judgments[source] for candidates in methods.values()
                            for candidate in candidates)]
    complete_queries = [query for query, candidates in text_rankings.items()
                        if query in judgments and all(candidate in judgments[query]
                                                      for candidate in candidates)]
    relevance = "NOT EVALUATED: no complete independent human labels"
    if complete_sources or complete_queries:
        relevance = {"audio_sources": len(complete_sources), "text_queries": len(complete_queries)}
        if complete_sources:
            relevance["audio"] = {
                name: {metric: float(np.mean([retrieval_metrics(audio_rankings[source][name], judgments[source])[metric]
                                              for source in complete_sources]))
                       for metric in ("precision@5", "precision@10", "ndcg@5", "ndcg@10")}
                for name in audio_rankings[complete_sources[0]]
            }
        if complete_queries:
            scores = [retrieval_metrics(text_rankings[query], judgments[query])
                      for query in complete_queries]
            relevance["text"] = {
                metric: float(np.mean([score[metric] for score in scores]))
                for metric in ("precision@5", "precision@10", "ndcg@5", "ndcg@10", "mrr")
            }
    summary = {
        "catalog_sha256": hashlib.sha256(catalog.read_bytes()).hexdigest(),
        "model_id": MODEL_ID, "model_revision": MODEL_REVISION,
        "catalog_tracks": len(tracks), "valid_embeddings": len(vectors),
        "embedding_coverage": len(vectors) / len(tracks),
        "source_ids": sources, "source_genres": dict(Counter(metadata[key].get("genre") for key in sources)),
        "annotation_template_pairs": annotation_pairs,
        "methods": {name: {"catalog_coverage": len(seen[name]) / len(tracks),
                            "intra_list_diversity": float(np.mean(ild[name])) if ild[name] else None,
                            "artist_coverage_per_list": float(np.mean(artist_coverage[name]))
                            if artist_coverage[name] else None,
                            "genre_coverage_per_list": float(np.mean(genre_coverage[name]))
                            if genre_coverage[name] else None}
                    for name in sorted(seen)},
        "relevance_metrics": relevance,
        "personalization_quality": "NOT EVALUATED: no real held-out listening histories",
        "unavailable_baselines": (["popularity: no real event snapshot"] if not events else []) +
                                 (["playlist co-occurrence: no public playlist snapshot"] if not playlists else []),
        "pca_explained_variance_ratio": pca.explained_variance_ratio_.tolist(),
        "pairwise_cosine": {"min": float(pairwise.min()), "p50": float(np.median(pairwise)),
                            "p95": float(np.percentile(pairwise, 95)), "max": float(pairwise.max())},
    }
    (output / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--artifacts", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--text-service", help="private CLAP service URL, if available")
    parser.add_argument("--events", type=Path, help="real event snapshot JSON, if available")
    parser.add_argument("--as-of", type=datetime.fromisoformat, help="fixed timezone-aware Popular cutoff")
    parser.add_argument("--playlists", type=Path, help="public playlist snapshot JSON, if available")
    parser.add_argument("--labels", type=Path, help="independent human labels JSON, if available")
    args = parser.parse_args()
    print(json.dumps(evaluate(args.catalog, args.artifacts, args.output, args.text_service,
                              args.events, args.playlists, args.labels, args.as_of), indent=2))


if __name__ == "__main__":
    main()
