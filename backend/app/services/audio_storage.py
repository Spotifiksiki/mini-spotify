"""Resolve private recording files and normalize a single HTTP byte range."""
from pathlib import Path
import re
from typing import BinaryIO


class InvalidRange(ValueError):
    pass


def resolve_audio(root: Path, key: str) -> Path:
    relative = Path(key)
    base = root.resolve()
    target = (base / relative).resolve()
    if relative.is_absolute() or not target.is_relative_to(base):
        raise FileNotFoundError("Invalid audio key")
    if not target.is_file():
        raise FileNotFoundError("Audio file not found")
    return target


def parse_range(header: str | None, size: int) -> tuple[int, int] | None:
    if header is None:
        return None
    # RFC 9110 requires ignoring unrecognized range units.
    unit, separator, value = header.partition("=")
    if unit.strip().lower() != "bytes":
        return None
    if not separator or len(header) > 256 or size <= 0:
        raise InvalidRange()
    match = re.fullmatch(r"([0-9]*)-([0-9]*)", value.strip())
    if match is None or not any(match.groups()):
        raise InvalidRange()
    first, last = match.groups()
    if not first:
        suffix = int(last)
        if suffix == 0:
            raise InvalidRange()
        return max(0, size - suffix), size - 1
    start = int(first)
    end = int(last) if last else size - 1
    if start >= size or end < start:
        raise InvalidRange()
    return start, min(end, size - 1)


def stream_file(stream: BinaryIO, start: int, length: int):
    try:
        stream.seek(start)
        remaining = length
        while remaining:
            chunk = stream.read(min(64 * 1024, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk
    finally:
        stream.close()
