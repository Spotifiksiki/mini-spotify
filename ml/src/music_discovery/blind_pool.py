"""Combine offline baselines and checkpoint controls for blind human rating."""
import argparse
import json
from pathlib import Path

from .evaluation import select_sources, write_annotation_template


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("candidates", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("controls", nargs="+", type=Path)
    args = parser.parse_args()
    tracks = json.loads(args.catalog.read_text(encoding="utf-8"))
    rows = json.loads(args.candidates.read_text(encoding="utf-8"))
    for path in args.controls:
        report = json.loads(path.read_text(encoding="utf-8"))
        for query, candidates in report["retrieval"].items():
            rows.append({"query": query, "candidate_ids": candidates})
        for source, candidates in report.get("neighbors", {}).items():
            rows.append({"source_id": source, "candidate_ids": candidates})
    print(write_annotation_template(args.output, rows, {t["id"]: t for t in tracks}, select_sources(tracks)))


if __name__ == "__main__":
    main()
