"""Collect images from archived metadata and manually verified store artwork.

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


def save_image(url: str, path: Path, expected_digest: str | None, algorithm: str) -> None:
    def checksum(content: bytes) -> str:
        return hashlib.new(algorithm, content).hexdigest()
    if path.exists() and (not expected_digest or checksum(path.read_bytes()) == expected_digest):
        return
    with urlopen(url, timeout=60) as response:
        if not response.headers.get('Content-Type', '').startswith('image/'):
            raise ValueError('Response is not an image')
        content = response.read(16 * 1024 * 1024 + 1)
    if len(content) > 16 * 1024 * 1024:
        raise ValueError('Image exceeds 16 MiB')
    if expected_digest and checksum(content) != expected_digest:
        raise ValueError('Image checksum differs from pinned source metadata')
    temporary = path.with_suffix(path.suffix + '.part')
    temporary.write_bytes(content)
    temporary.replace(path)


def collect_track_override(track: dict, override: dict) -> dict:
    """An exact track match must never propagate to another track in its source item."""
    result = {
        'identifier': Path(track['source_metadata']).stem,
        'source_url': track['source_url'],
        'audio_source_license_url': track.get('license_url'),
        'license_url': override.get('artwork_license_url'),
        'kind': 'store_artwork', 'track_ids': [],
        'provider': override['provider'],
        'artwork_page_url': override['artwork_page_url'],
        'image_source_url': override['image_source_url'],
        'pinned_sha256': override['pinned_sha256'],
        'artwork_license_note': override['artwork_license_note'],
        'matched_release': override['matched_release'],
    }
    try:
        if any(track[key] != override['catalog_' + key] for key in ('artist', 'title', 'duration_ms')):
            raise ValueError('Catalogue metadata differs from the verified artwork match')
        if track['id'] != override['track_id']:
            raise ValueError('Artwork belongs to another track ID')
        filename = override['filename']
        if Path(filename).name != filename or Path(filename).suffix.lower() not in {'.jpg', '.jpeg', '.png', '.gif', '.webp'}:
            raise ValueError('Artwork filename must be a local image basename')
        save_image(override['image_source_url'], COVERS / filename, override['pinned_sha256'], 'sha256')
        result.update(status='downloaded', cover_url='/covers/' + filename)
    except (ValueError, OSError) as error:
        result.update(status='unavailable', error=str(error), cover_url='/covers/default.svg')
    return result


def collect(source: str) -> dict:
    metadata = json.loads((ROOT / 'data' / source).read_text())
    identifier = metadata['metadata']['identifier']
    images = [f for f in metadata['files'] if f.get('source') == 'original'
              and f['name'].lower().endswith(('.jpg', '.jpeg', '.png', '.gif', '.webp'))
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
        save_image(url, path, expected_md5, 'md5')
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
    override_path = COVERS / 'track-artwork-overrides.json'
    overrides = json.loads(override_path.read_text()) if override_path.exists() else []
    by_track = {track['id']: track for track in tracks}
    external = {item['track_id']: collect_track_override(by_track[item['track_id']], item) for item in overrides}
    results.extend(external.values())
    for track in tracks:
        item = external.get(track['id'], by_source[track['source_metadata']])
        if item['status'] != 'downloaded':
            failed_override = external.get(track['id'])
            item = by_source[track['source_metadata']]
            if failed_override:
                item.setdefault('override_errors', {})[track['id']] = failed_override['error']
        track['cover_url'] = item['cover_url']
        item['track_ids'].append(track['id'])
    results = [item for item in results if item['track_ids']]
    tracks_path.write_text(json.dumps(tracks, ensure_ascii=False, indent=2) + '\n')
    (COVERS / 'manifest.json').write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
    for item in results:
        print(item['identifier'], item['status'], item['kind'], flush=True)
    print(f'{len(tracks)} tracks, {len(sources)} source releases, {len(results)} artwork groups')


if __name__ == '__main__':
    main()
