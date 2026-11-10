"""Check pinned source evidence, file checksums and actual MP3 durations."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
from uuid import UUID

from mutagen import MutagenError
from mutagen.mp3 import MP3


def verify(root):
    rows = json.loads((root / "tracks.json").read_text())
    errors, ids, checksums = [], set(), set()
    for row in rows:
        try:
            track_id = UUID(row["id"])
            assert track_id not in ids, "duplicate UUID"
            ids.add(track_id)
            assert row["source_md5"] not in checksums, "duplicate audio checksum"
            checksums.add(row["source_md5"])
            path = (root / "audio" / row["audio_key"]).resolve()
            assert path.is_relative_to((root / "audio").resolve()), "unsafe audio path"
            assert path.stat().st_size == row["size_bytes"], "size mismatch"
            assert hashlib.md5(path.read_bytes()).hexdigest() == row["source_md5"], "checksum mismatch"
            duration = round(MP3(path).info.length * 1000)
            assert abs(duration - row["duration_ms"]) <= 1000, "duration mismatch over 1 second"
            source = json.loads((root / row["source_metadata"]).read_text())
            assert source["metadata"]["licenseurl"].replace("http://", "https://").rstrip("/") == row["license_url"].rstrip("/"), "source license mismatch"
            assert row["license"] == "CC-BY-4.0", "unexpected license"
            assert row["artist"] in row["attribution"], "missing creator credit"
            assert any(f.get("name") == row["source_filename"] and f.get("md5") == row["source_md5"] for f in source["files"]), "missing file evidence"
        except (ValueError, OSError, KeyError, AssertionError, MutagenError) as exc:
            errors.append(f'{row.get("id")}: {exc}')
    return {"tracks": len(rows), "unique_ids": len(ids), "genres": dict(Counter(r["genre"] for r in rows)), "errors": errors}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    report = verify(args.root)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return bool(report["errors"])


if __name__ == "__main__":
    raise SystemExit(main())
