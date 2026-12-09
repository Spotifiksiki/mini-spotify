import io

import pytest

from app.services.audio_storage import InvalidRange, parse_range, stream_file


@pytest.mark.parametrize("header,size,expected", [
    (None, 0, None), ("bytes=0-0", 1, (0, 0)),
    ("bytes=0-999999999999999999999999", 1000, (0, 999)),
    ("bytes=-999999999999999999999999", 1000, (0, 999)),
    ("items=abc", 1000, None), ("bytes= 0-0 ", 1000, (0, 0)),
])
def test_range_normalization(header, size, expected):
    assert parse_range(header, size) == expected


@pytest.mark.parametrize("header", ["bytes=0-", "bytes=-1", "bytes=0-0"])
def test_empty_file_has_no_satisfiable_range(header):
    with pytest.raises(InvalidRange):
        parse_range(header, 0)


def test_stream_uses_bounded_chunks_and_closes_file():
    stream = io.BytesIO(b"0123456789" * 20000)
    chunks = list(stream_file(stream, 123, 150000))
    assert max(map(len, chunks)) <= 64 * 1024
    assert b"".join(chunks) == (b"0123456789" * 20000)[123:150123]
    assert stream.closed


def test_stream_closes_file_when_consumer_stops():
    stream = io.BytesIO(b"0123456789")
    iterator = stream_file(stream, 0, 10)
    assert next(iterator) == b"0123456789"
    iterator.close()
    assert stream.closed


def test_stream_handles_zero_length_file():
    stream = io.BytesIO(b"")
    assert list(stream_file(stream, 0, 0)) == []
    assert stream.closed
