"""Release verification rejects changed bytes and paths outside the bundle."""

import json

import pytest

from scripts.release import checksum, verify


def test_release_integrity_and_tampering(tmp_path):
    asset = tmp_path / "images.tar"
    asset.write_bytes(b"release image fixture")
    (tmp_path / "manifest.json").write_text(json.dumps({
        "revision": "test", "files": {"images.tar": checksum(asset)},
    }))
    verify(tmp_path)
    asset.write_bytes(b"changed")
    with pytest.raises(ValueError, match="Integrity check failed"):
        verify(tmp_path)


def test_release_rejects_manifest_path_traversal(tmp_path):
    (tmp_path / "manifest.json").write_text(json.dumps({
        "revision": "test", "files": {"../outside": "unused"},
    }))
    with pytest.raises(ValueError, match="Integrity check failed"):
        verify(tmp_path)
