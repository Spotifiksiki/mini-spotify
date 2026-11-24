"""Build a pinned CC BY 4.0 catalog from Internet Archive netlabel releases."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from decimal import Decimal, InvalidOperation
import hashlib
import json
from pathlib import Path
import time
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from uuid import NAMESPACE_URL, uuid5

LICENSE = "https://creativecommons.org/licenses/by/4.0/"
QUERY = f'collection:netlabels AND licenseurl:"{LICENSE}"'


def fetch(url):
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={"User-Agent": "MiniSpotifyCatalog/1.0"}), timeout=60) as response:
                return response.read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(attempt + 1)


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def text(value):
    if isinstance(value, list):
        return "; ".join(str(part) for part in value)
    return str(value or "").strip()


def duration_ms(value):
    try:
        parts = str(value).split(":")
        seconds = Decimal(0)
        for part in parts:
            seconds = seconds * 60 + Decimal(part)
        if seconds.is_finite() and 30 <= seconds <= 600:
            return int(seconds * 1000)
    except (InvalidOperation, ValueError):
        pass
    return None


def discover(root, count):
    search_url = "https://archive.org/advancedsearch.php?" + urlencode({
        "q": QUERY, "output": "json", "rows": 300,
        "sort[]": "identifier asc", "fl[]": "identifier",
    })
    search = json.loads(fetch(search_url))
    write_json(root / "sources/search.json", search)
    tracks, seen_audio = [], set()
    for item in search["response"]["docs"]:
        identifier = item["identifier"]
        snapshot = root / "sources" / f"{identifier}.json"
        try:
            metadata = json.loads(snapshot.read_text()) if snapshot.exists() else json.loads(fetch("https://archive.org/metadata/" + quote(identifier)))
        except (OSError, ValueError) as exc:
            print(f"Skip {identifier}: {exc}", flush=True)
            continue
        info = metadata.get("metadata", {})
        if text(info.get("licenseurl")).replace("http://", "https://").rstrip("/") != LICENSE.rstrip("/"):
            continue
        write_json(snapshot, metadata)
        for file in sorted(metadata.get("files", []), key=lambda f: f.get("name", "")):
            name = file.get("name", "")
            duration = duration_ms(file.get("length"))
            size = int(file.get("size", 0))
            checksum = file.get("md5", "")
            # Keep original MP3s only: no second encode of the same recording.
            if (not name.lower().endswith(".mp3") or file.get("source") != "original"
                    or not duration or not 1000 < size < 30_000_000
                    or len(checksum) != 32 or checksum in seen_audio):
                continue
            title = text(file.get("title"))
            artist = text(file.get("creator") or info.get("creator"))
            album = text(file.get("album")) or text(info.get("title")) or title
            if not all((title, artist, album)) or max(map(len, (title, artist, album))) > 255:
                continue
            source = "https://archive.org/details/" + quote(identifier)
            audio_url = "https://archive.org/download/" + quote(identifier) + "/" + quote(name, safe="/")
            track_id = str(uuid5(NAMESPACE_URL, audio_url))
            subjects = text(file.get("genre") or info.get("subject"))
            genres = ["Ambient", "Electronic", "Techno", "House", "Experimental", "Jazz", "Rock", "Pop", "Hip-Hop", "Classical", "Folk", "Noise", "Drone"]
            genre = next((g for g in genres if g.lower() in subjects.lower()), "Other")
            tracks.append({
                "id": track_id, "title": title, "artist": artist, "album": album,
                "genre": genre, "duration_ms": duration, "audio_key": track_id + ".mp3",
                "cover_url": "/covers/default.svg", "creator": artist, "license": "CC-BY-4.0",
                "license_url": LICENSE, "source_url": source,
                "attribution": f'{title} — {artist}. {album}. CC BY 4.0 ({LICENSE}). Source: {source}. Audio unchanged.',
                "download_url": audio_url, "source_filename": name,
                "source_md5": checksum, "size_bytes": size,
                "source_metadata": snapshot.relative_to(root).as_posix(),
                "source_subjects": subjects,
            })
            seen_audio.add(checksum)
            if len(tracks) == count:
                write_json(root / "tracks.json", tracks)
                return tracks
        print(f"Selected {len(tracks)}/{count}: {identifier}", flush=True)
    raise RuntimeError(f"Only found {len(tracks)} eligible tracks; manifest not replaced")


def download_track(root, track):
    # Restrict pinned manifests to the intended public source and local basename.
    url = track["download_url"]
    key = track["audio_key"]
    if not url.startswith("https://archive.org/download/") or Path(key).name != key or not key.endswith(".mp3"):
        raise ValueError("Invalid catalog download URL or audio_key")
    path = root / "audio" / key
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and hashlib.md5(path.read_bytes()).hexdigest() == track["source_md5"]:
        return "cached"
    content = fetch(url)
    if len(content) != track["size_bytes"] or hashlib.md5(content).hexdigest() != track["source_md5"]:
        raise ValueError("Downloaded file does not match source size/checksum")
    temporary = path.with_suffix(".part")
    temporary.write_bytes(content)
    temporary.replace(path)
    return "downloaded"


def write_attribution(root, tracks):
    lines = ["# Catalog attribution", "",
             "Each recording is declared CC BY 4.0 in the source release metadata.",
             "Audio is redistributed unchanged. See data/sources for original notices.",
             "License: " + LICENSE, "",
             "The repository-created generic cover is CC0 1.0.", ""]
    for track in tracks:
        lines.append(f"- {track['attribution']} ID: `{track['id']}`")
    (root / "ATTRIBUTION.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("data"))
    parser.add_argument("--count", type=int, default=250)
    parser.add_argument("--discover", action="store_true", help="Replace manifest from current search results; default reuses pinned manifest")
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.count <= 300:
        parser.error("--count must be between 1 and 300")
    manifest = args.root / "tracks.json"
    tracks = discover(args.root, args.count) if args.discover else json.loads(manifest.read_text())
    write_attribution(args.root, tracks)
    if args.download:
        counts = {"downloaded": 0, "cached": 0, "errors": []}
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = {pool.submit(download_track, args.root, track): track for track in tracks}
            for future in as_completed(futures):
                track = futures[future]
                try:
                    counts[future.result()] += 1
                except (OSError, ValueError) as exc:
                    counts["errors"].append(f'{track["id"]}: {exc}')
                completed = counts["downloaded"] + counts["cached"] + len(counts["errors"])
                if completed % 10 == 0:
                    print(f"Files {completed}/{len(tracks)}", flush=True)
        write_json(args.root / "download-report.json", counts)
        print(json.dumps(counts, indent=2))
        return bool(counts["errors"])
    print(f"Pinned {len(tracks)} tracks in {manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
