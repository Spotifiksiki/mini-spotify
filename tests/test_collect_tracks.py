import hashlib

import pytest

from scripts import collect_tracks


@pytest.mark.parametrize("value,expected", [("1:30.5", 90500), ("120", 120000), ("NaN", None), ("5", None)])
def test_duration(value, expected):
    assert collect_tracks.duration_ms(value) == expected


def test_verified_download_and_cache(tmp_path, monkeypatch):
    content = b"mock audio data"
    row = {"download_url": "https://archive.org/download/test/audio.mp3",
           "audio_key": "audio.mp3", "size_bytes": len(content),
           "source_md5": hashlib.md5(content).hexdigest()}
    monkeypatch.setattr(collect_tracks, "fetch", lambda url: content)
    assert collect_tracks.download_track(tmp_path, row) == "downloaded"
    monkeypatch.setattr(collect_tracks, "fetch", lambda url: pytest.fail("cached file should not be fetched"))
    assert collect_tracks.download_track(tmp_path, row) == "cached"


def test_bad_checksum_not_saved(tmp_path, monkeypatch):
    monkeypatch.setattr(collect_tracks, "fetch", lambda url: b"wrong")
    row = {"download_url": "https://archive.org/download/test/audio.mp3",
           "audio_key": "audio.mp3", "size_bytes": 5, "source_md5": "0" * 32}
    with pytest.raises(ValueError, match="checksum"):
        collect_tracks.download_track(tmp_path, row)
    assert not (tmp_path / "audio/audio.mp3").exists()


def test_discovery_requires_explicit_license_and_deduplicates(tmp_path, monkeypatch):
    import json
    good_file = {"name": "one.mp3", "source": "original", "length": "120",
                 "size": "10000", "md5": "a" * 32, "title": "One", "creator": "Artist"}
    metadata = {
        "unlicensed": {"metadata": {"licenseurl": "https://example.org/all-rights-reserved"}, "files": [good_file]},
        "licensed": {"metadata": {"licenseurl": collect_tracks.LICENSE, "title": "Album", "subject": "Ambient"},
                     "files": [good_file, {**good_file, "name": "duplicate.mp3"},
                               {**good_file, "name": "derivative.mp3", "source": "derivative", "md5": "b" * 32},
                               {**good_file, "name": "two.mp3", "title": "Two", "md5": "c" * 32}]},
    }
    def fetch(url):
        if "advancedsearch" in url:
            return json.dumps({"response": {"docs": [{"identifier": key} for key in metadata]}}).encode()
        return json.dumps(metadata[url.rsplit("/", 1)[1]]).encode()
    monkeypatch.setattr(collect_tracks, "fetch", fetch)
    rows = collect_tracks.discover(tmp_path, 2)
    assert len(rows) == 2
    assert all(row["license"] == "CC-BY-4.0" and row["genre"] == "Ambient" for row in rows)
    assert len({row["source_md5"] for row in rows}) == 2
    from uuid import UUID
    assert all(UUID(row["id"]).version == 5 for row in rows)
