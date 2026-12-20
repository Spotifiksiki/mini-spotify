"""Run actual CLAP audio/text inference on two catalog files."""

import argparse
import json
from pathlib import Path

import numpy as np

from music_discovery.audio import decode_segment, probe_duration
from music_discovery.config import EncodeConfig
from music_discovery.encoder import ClapEncoder, aggregate


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("audio", nargs=2, type=Path)
    args = parser.parse_args()
    config = EncodeConfig(number_of_segments=2, batch_size=2)
    encoder = ClapEncoder(config, local_files_only=True)
    vectors = []
    for path in args.audio:
        duration = probe_duration(path)
        waveform = decode_segment(path, max(0, (duration - 10) / 2), config)
        vectors.append(aggregate(encoder.audio([waveform])))
    text_vector = encoder.text(["upbeat instrumental music"])[0]
    repeat = aggregate(encoder.audio([decode_segment(args.audio[0], max(0, (probe_duration(args.audio[0]) - 10) / 2), config)]))
    print(json.dumps({
        "dimensions": [len(vector) for vector in [*vectors, text_vector]],
        "norms": [round(float(np.linalg.norm(vector)), 6) for vector in [*vectors, text_vector]],
        "different_tracks_equal": bool(np.array_equal(vectors[0], vectors[1])),
        "repeat_max_delta": float(np.max(np.abs(vectors[0] - repeat))),
    }, indent=2))


if __name__ == "__main__":
    main()
