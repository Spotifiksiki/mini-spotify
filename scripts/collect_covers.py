"""Collect images only from the catalogue's archived source metadata.

Never downloads audio. Keeps original artwork bytes and records provenance.
Run from the repository root: python scripts/collect_covers.py
"""
from concurrent.futures import ThreadPoolExecutor
import json
import hashlib
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
COVERS = ROOT / 'data/covers'


def collect(source: str) -> dict:
    metadata = json.loads((ROOT / 'data' / source).read_text())
    identifier = metadata['metadata']['identifier']
    images = [f for f in metadata['files'] if f.get('source') == 'original'
              and f['name'].lower().endswith(('.jpg', '.jpeg', '.png'))
              and not f['name'].startswith('__')]
    def rank(file: dict) -> tuple:
        name = file['name'].lower()
        return (3 if any(word in name for word in ('play list', 'tracklist', 'back')) else 0 if 'front' in name else 1 if 'cover' in name else 2, name)
    images.sort(key=rank)
    chosen = images[0] if images else None
    result = {'identifier': identifier, 'source_url': f'https://archive.org/details/{identifier}',
              'license_url': metadata['metadata'].get('licenseurl'),
              'kind': 'original' if images else 'missing_original', 'track_ids': []}
    if chosen is None:
        return {**result, 'status': 'missing', 'cover_url': '/covers/default.svg'}
    name = chosen['name']
    url = f'https://archive.org/download/{quote(identifier)}/{quote(name, safe="/")}'
    path = COVERS / (identifier + Path(name).suffix.lower())
    expected_md5 = chosen.get('md5')
    result.update({'image_source_url': url, 'source_filename': name,
                   'source_md5': expected_md5, 'cover_url': '/covers/' + path.name})
    try:
        cached_matches = path.exists() and (
            not expected_md5 or hashlib.md5(path.read_bytes()).hexdigest() == expected_md5
        )
        if not cached_matches:
            with urlopen(url, timeout=60) as response:
                if not response.headers.get('Content-Type', '').startswith('image/'):
                    raise ValueError('Response is not an image')
                content = response.read(16 * 1024 * 1024 + 1)
                if len(content) > 16 * 1024 * 1024:
                    raise ValueError('Image exceeds 16 MiB')
                if expected_md5 and hashlib.md5(content).hexdigest() != expected_md5:
                    raise ValueError('Image checksum differs from pinned source metadata')
                path.write_bytes(content)
        result['status'] = 'downloaded'
    except Exception as error:
        result.update({'status': 'unavailable', 'error': str(error), 'cover_url': '/covers/default.svg'})
    return result


def main() -> None:
    tracks_path = ROOT / 'data/tracks.json'
    tracks = json.loads(tracks_path.read_text())
    sources = sorted({track['source_metadata'] for track in tracks})
    COVERS.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(collect, sources))
    by_source = dict(zip(sources, results, strict=True))
    for track in tracks:
        item = by_source[track['source_metadata']]
        track['cover_url'] = item['cover_url']
        item['track_ids'].append(track['id'])
    tracks_path.write_text(json.dumps(tracks, ensure_ascii=False, indent=2) + '\n')
    (COVERS / 'manifest.json').write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
    for item in results:
        print(item['identifier'], item['status'], item['kind'], flush=True)
    print(f'{len(tracks)} tracks, {len(results)} source releases')


if __name__ == '__main__':
    main()
