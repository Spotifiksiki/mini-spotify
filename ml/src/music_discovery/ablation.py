"""Offline CLAP concentration study; never changes production artifacts."""

import argparse
import json
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

try:
    import resource
except ModuleNotFoundError:  # Windows can run unit tests; measurements run on Linux.
    resource = None

from .artifacts import read_artifact
from .audio import decode_segment, probe_duration, resolve_audio, segment_starts
from .config import EncodeConfig, MODEL_ID, MODEL_REVISION
from .encoder import ClapEncoder, aggregate, normalize

TEXT_QUERIES = (
    "relaxing acoustic guitar music",
    "upbeat electronic instrumental music",
    "soft piano music",
    "energetic rock drums and electric guitar",
    "calm ambient soundscape",
)


CONTRASTS = (
    "loud distorted heavy metal guitar and drums",
    "quiet solo piano with no percussion",
    "fast electronic dance beat with synthesizers",
    "slow acoustic folk guitar and vocals",
    "ambient drone without a beat",
    "energetic live rock band with drums",
    "soft classical string quartet",
    "rap vocals over a hip hop beat",
    "jazz saxophone and upright bass",
    "orchestral cinematic soundtrack",
)


def select_sources(tracks: list[dict], count: int) -> list[str]:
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


def pairwise_stats(vectors: np.ndarray) -> dict[str, float]:
    similarities = vectors @ vectors.T
    values = similarities[np.triu_indices(len(vectors), 1)]
    return {key: float(value) for key, value in zip(
        ("min", "p05", "median", "p95", "max", "std"),
        (np.min(values), *np.quantile(values, [0.05, 0.5, 0.95]), np.max(values), np.std(values)),
        strict=True,
    )}


def retrieval(query_vectors: np.ndarray, audio_vectors: np.ndarray, ids: list[str],
              titles: dict[str, dict], queries: tuple[str, ...]) -> dict:
    scores = query_vectors @ audio_vectors.T
    rows = []
    unique = set()
    for query, values in zip(queries, scores, strict=True):
        order = sorted(range(len(ids)), key=lambda index: (-float(values[index]), ids[index]))[:10]
        unique.update(ids[index] for index in order)
        rows.append({"query": query, "top10": [
            {"id": ids[index], "title": titles[ids[index]]["title"],
             "genre": titles[ids[index]].get("genre"), "cosine": float(values[index])}
            for index in order
        ]})
    return {"unique_top10": len(unique), "queries": rows,
            "similarity_matrix_first_8x8": scores[:8, :8].round(6).tolist()}


def run(catalog_path: Path, audio_root: Path, artifacts: Path, output: Path,
        sample_count: int = 30) -> dict:
    started = time.perf_counter()
    tracks = json.loads(catalog_path.read_text(encoding="utf-8"))
    by_id = {track["id"]: track for track in tracks}
    ids = select_sources(tracks, sample_count)
    if len(ids) < 2:
        raise ValueError("At least two tracks are required")
    config = EncodeConfig(number_of_segments=5, batch_size=2)
    model_start = time.perf_counter()
    encoder = ClapEncoder(config, local_files_only=True)
    model_seconds = time.perf_counter() - model_start
    vectors = {count: [] for count in (1, 3, 5)}
    segment_vectors = []
    release_cosine = []
    decode_seconds = 0.0
    encode_seconds = 0.0
    lengths = []
    rms_values = []
    for track_id in ids:
        track = by_id[track_id]
        path = resolve_audio(audio_root, track["audio_key"])
        duration = probe_duration(path)
        waveforms = []
        for offset in segment_starts(duration, config):
            step = time.perf_counter()
            waveforms.append(decode_segment(path, offset, config))
            decode_seconds += time.perf_counter() - step
        lengths.extend(len(waveform) for waveform in waveforms)
        rms_values.extend(float(np.sqrt(np.mean(waveform.astype(np.float64) ** 2)))
                          for waveform in waveforms)
        step = time.perf_counter()
        segments = encoder.audio(waveforms)
        encode_seconds += time.perf_counter() - step
        if segments.shape != (5, 512) or not np.isfinite(segments).all():
            raise ValueError("Projected audio features are invalid")
        segment_vectors.append(segments)
        for count, positions in ((1, [2]), (3, [0, 2, 4]), (5, [0, 1, 2, 3, 4])):
            vectors[count].append(aggregate(segments[positions]))
        _, released = read_artifact(artifacts / f"{track_id}.npz")
        release_cosine.append(float(released @ vectors[5][-1]))
    matrix = {count: np.stack(rows) for count, rows in vectors.items()}
    all_segments = np.concatenate(segment_vectors)
    genre = [by_id[track_id].get("genre") or "Unknown" for track_id in ids]
    genre_groups = defaultdict(list)
    cosine5 = matrix[5] @ matrix[5].T
    for row in range(len(ids)):
        for column in range(row + 1, len(ids)):
            genre_groups["same" if genre[row] == genre[column] else "different"].append(
                float(cosine5[row, column])
            )
    queries = TEXT_QUERIES + CONTRASTS
    step = time.perf_counter()
    text = encoder.text(queries)
    text_seconds = time.perf_counter() - step
    cross = text @ matrix[5].T
    centered = np.stack([normalize(row - matrix[5].mean(axis=0)) for row in matrix[5]])
    result = {
        "model": MODEL_ID, "revision": MODEL_REVISION, "catalog_count": len(tracks),
        "sample_ids": ids, "sample_genres": genre,
        "genre_count": len(set(genre)),
        "audio_centroid_norm": float(np.linalg.norm(matrix[5].mean(axis=0))),
        "text_text_cosine": pairwise_stats(text),
        "text_audio_cosine": {"min": float(cross.min()),
                              "median": float(np.median(cross)),
                              "p95": float(np.quantile(cross, 0.95)),
                              "max": float(cross.max())},
        "configurations": {
            str(count): {"positions": positions, "audio_audio_cosine": pairwise_stats(matrix[count]),
                         "audio_audio_matrix_first_8x8": (matrix[count][:8] @ matrix[count][:8].T).round(6).tolist(),
                         "text_audio": retrieval(text, matrix[count], ids, by_id, queries)}
            for count, positions in ((1, [2]), (3, [0, 2, 4]), (5, [0, 1, 2, 3, 4]))
        },
        "individual_segments": {
            "all_150_audio_audio_cosine": pairwise_stats(all_segments),
            "within_track_median_cosine": float(np.median([
                (row @ row.T)[np.triu_indices(5, 1)] for row in segment_vectors
            ])),
        },
        "genre_diagnostic": {name: {"count": len(values), "median_cosine": float(np.median(values))}
                             for name, values in genre_groups.items()},
        "centered_audio_only_experiment": {"audio_audio_cosine": pairwise_stats(centered),
                                           "text_audio": "NOT RUN: text would require the same transformation"},
        "preprocessing": {"sample_rate": 48000, "segment_seconds": 10,
                          "min_decoded_samples": min(lengths), "max_decoded_samples": max(lengths),
                          "min_segment_rms": min(rms_values), "median_segment_rms": float(np.median(rms_values)),
                          "projected_dimension": int(matrix[5].shape[1]),
                          "min_release_reproduction_cosine": min(release_cosine)},
        "timing_seconds": {"model_cold_load": model_seconds, "decode": decode_seconds,
                           "audio_inference": encode_seconds, "text_inference": text_seconds,
                           "wall_total": time.perf_counter() - started},
        "peak_process_rss_mib": (resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
                                 if resource is not None else None),
        "manual_relevance_labels": "NOT AVAILABLE",
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--audio-root", type=Path, required=True)
    parser.add_argument("--artifacts", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--sample-count", type=int, default=30)
    args = parser.parse_args()
    result = run(args.catalog, args.audio_root, args.artifacts, args.output, args.sample_count)
    print(json.dumps({"sample_count": len(result["sample_ids"]),
                      "timing_seconds": result["timing_seconds"]}, indent=2))


if __name__ == "__main__":
    main()
