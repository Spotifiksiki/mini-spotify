"""Offline checks for artwork coverage and provenance, without requesting audio."""
import json
from pathlib import Path

from scripts import collect_covers

ROOT = Path(__file__).resolve().parents[1]


def test_artwork_manifest_covers_every_catalogue_track_once():
    tracks = json.loads((ROOT / 'data/tracks.json').read_text())
    manifest = json.loads((ROOT / 'data/covers/manifest.json').read_text())
    mapped = [track_id for source in manifest for track_id in source['track_ids']]
    assert len(mapped) == len(set(mapped)) == len(tracks)
    assert set(mapped) == {track['id'] for track in tracks}
    by_id = {track_id: source for source in manifest for track_id in source['track_ids']}
    for track in tracks:
        source = by_id[track['id']]
        assert source['cover_url'] == track['cover_url']
        assert source['source_url'] == track['source_url']
        if source['status'] == 'downloaded':
            assert source['kind'] in {'original', 'store_artwork'}
            if source['kind'] == 'original':
                assert 'spectrogram' not in source['source_filename'].lower()
                assert source['source_filename'] != '__ia_thumb.jpg'
            else:
                assert source['license_url'] is None
                assert source['artwork_page_url'].startswith('https://music.apple.com/')
        else:
            assert track['cover_url'] == '/covers/default.svg'


def test_catalogue_cover_files_exist_and_are_images():
    tracks = json.loads((ROOT / 'data/tracks.json').read_text())
    for url in {track['cover_url'] for track in tracks}:
        path = ROOT / 'data' / url.lstrip('/')
        assert path.is_file(), url
        content = path.read_bytes()
        assert content.startswith((b'\xff\xd8\xff', b'\x89PNG', b'<svg', b'<?xml', b'GIF87a', b'GIF89a', b'RIFF')), url


def test_waveform_thumbnail_is_not_used_as_album_art(tmp_path, monkeypatch):
    source = tmp_path / 'data/sources/audio-only.json'
    source.parent.mkdir(parents=True)
    source.write_text(json.dumps({
        'metadata': {'identifier': 'audio-only'},
        'files': [{'name': '__ia_thumb.jpg', 'source': 'original'},
                  {'name': 'track_spectrogram.png', 'source': 'derivative'}],
    }))
    monkeypatch.setattr(collect_covers, 'ROOT', tmp_path)
    result = collect_covers.collect('sources/audio-only.json')
    assert result['status'] == 'missing'
    assert result['cover_url'] == '/covers/default.svg'


def test_original_gif_artwork_is_not_skipped(tmp_path, monkeypatch):
    import hashlib
    metadata = json.loads((ROOT / 'tests/fixtures/rfa004-cover.json').read_text())
    image = (ROOT / 'data/covers/rfa004.gif').read_bytes()
    source = tmp_path / 'data/sources/rfa004.json'
    source.parent.mkdir(parents=True)
    source.write_text(json.dumps(metadata))
    covers = tmp_path / 'data/covers'
    covers.mkdir()
    (covers / 'rfa004.gif').write_bytes(image)
    original = next(file for file in metadata['files'] if file['name'] == 'Front Cover.gif')
    assert hashlib.md5(image).hexdigest() == original['md5']
    monkeypatch.setattr(collect_covers, 'ROOT', tmp_path)
    monkeypatch.setattr(collect_covers, 'COVERS', covers)
    result = collect_covers.collect('sources/rfa004.json')
    assert result['status'] == 'downloaded'
    assert result['kind'] == 'original'
    assert result['cover_url'] == '/covers/rfa004.gif'
    assert result['source_filename'] == 'Front Cover.gif'


def test_store_artwork_is_pinned_to_the_verified_track_and_version(tmp_path, monkeypatch):
    tracks = {track['id']: track for track in json.loads((ROOT / 'data/tracks.json').read_text())}
    overrides = json.loads((ROOT / 'data/covers/track-artwork-overrides.json').read_text())
    covers = tmp_path / 'covers'
    covers.mkdir()
    monkeypatch.setattr(collect_covers, 'COVERS', covers)
    for override in overrides:
        (covers / override['filename']).write_bytes((ROOT / 'data/covers' / override['filename']).read_bytes())
        track = tracks[override['track_id']]
        matched = collect_covers.collect_track_override(track, override)
        assert matched['status'] == 'downloaded'
        assert matched['license_url'] is None
        assert matched['audio_source_license_url'] == track['license_url']
        wrong_version = collect_covers.collect_track_override({**track, 'duration_ms': track['duration_ms'] + 1000}, override)
        assert wrong_version['status'] == 'unavailable'
        wrong_track = collect_covers.collect_track_override({**track, 'id': 'another-track'}, override)
        assert wrong_track['status'] == 'unavailable'


def test_two_store_remixes_keep_their_distinct_artwork():
    tracks = {track['id']: track for track in json.loads((ROOT / 'data/tracks.json').read_text())}
    overrides = json.loads((ROOT / 'data/covers/track-artwork-overrides.json').read_text())
    urls = {tracks[item['track_id']]['cover_url'] for item in overrides}
    assert len(urls) == 2
    assert '/covers/default.svg' not in urls
