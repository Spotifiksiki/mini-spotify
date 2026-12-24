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
            assert source['kind'] == 'original'
            assert 'spectrogram' not in source['source_filename'].lower()
            assert source['source_filename'] != '__ia_thumb.jpg'
        else:
            assert track['cover_url'] == '/covers/default.svg'


def test_catalogue_cover_files_exist_and_are_images():
    tracks = json.loads((ROOT / 'data/tracks.json').read_text())
    for url in {track['cover_url'] for track in tracks}:
        path = ROOT / 'data' / url.lstrip('/')
        assert path.is_file(), url
        content = path.read_bytes()
        assert content.startswith((b'\xff\xd8\xff', b'\x89PNG', b'<svg', b'<?xml')), url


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
