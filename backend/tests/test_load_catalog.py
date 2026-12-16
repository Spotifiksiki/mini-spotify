"""Reject truncated or inconsistent successful Range responses."""
import pytest

from load_catalog import valid_range_response


@pytest.mark.parametrize("total", [100, 65536, 100000])
def test_valid_range(total):
    size = min(65536, total)
    assert valid_range_response(
        {"Content-Range": f"bytes 0-{size - 1}/{total}", "Content-Length": str(size)},
        b"x" * size,
    )


@pytest.mark.parametrize("content_range,length,actual", [
    ("bytes 0-65535/100000", "65536", 65535),
    ("bytes 1-65536/100000", "65536", 65536),
    ("bytes 0-65534/100000", "65535", 65535),
    ("bytes 0-65535/100000", "1", 65536),
    ("bytes 0-99/99", "100", 100),
    ("bytes */100000", "65536", 65536),
    ("", "65536", 65536),
])
def test_invalid_range(content_range, length, actual):
    assert not valid_range_response(
        {"Content-Range": content_range, "Content-Length": length}, b"x" * actual,
    )
