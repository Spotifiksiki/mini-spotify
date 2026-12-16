"""Bounded, deterministic FFmpeg decoding of catalog audio."""

import hashlib
import math
import re
import subprocess
from pathlib import Path

import imageio_ffmpeg
import numpy as np

from .config import EncodeConfig

_DURATION = re.compile(rb"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)")


def resolve_audio(audio_root: Path, audio_key: str) -> Path:
    """Resolve an audio key without allowing paths outside AUDIO_ROOT."""
    if not audio_key or Path(audio_key).is_absolute() or ":" in audio_key:
        raise ValueError("Invalid audio key")
    root = audio_root.resolve(strict=True)
    path = (root / audio_key).resolve(strict=True)
    if not path.is_relative_to(root) or not path.is_file():
        raise ValueError("Audio key escapes AUDIO_ROOT or is not a file")
    return path


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def probe_duration(path: Path, timeout: int = 30) -> float:
    """Read FFmpeg's media duration without decoding a whole song into RAM."""
    result = subprocess.run(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-i", str(path)],
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    match = _DURATION.search(result.stderr)
    if not match:
        raise ValueError(f"Cannot determine audio duration: {path.name}")
    hours, minutes, seconds = match.groups()
    duration = int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("Audio duration is invalid")
    return duration


def segment_starts(duration: float, config: EncodeConfig) -> list[float]:
    """Choose evenly spaced windows across the entire playable duration."""
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("Audio duration must be positive and finite")
    end = max(0.0, duration - config.segment_duration)
    if end == 0:
        return [0.0]
    count = min(config.number_of_segments, max(1, math.ceil(end * 1000) + 1))
    if count == 1:
        return [end / 2]
    return [end * i / (count - 1) for i in range(count)]


def decode_segment(path: Path, start: float, config: EncodeConfig) -> np.ndarray:
    """Decode one mono float32 window with a strict output and time bound."""
    expected_samples = round(config.segment_duration * config.sample_rate)
    max_bytes = expected_samples * 4
    command = [
        imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-hide_banner", "-loglevel", "error",
        "-ss", f"{start:.6f}", "-i", str(path), "-t", str(config.segment_duration),
        "-vn", "-ac", "1", "-ar", str(config.sample_rate), "-f", "f32le", "pipe:1",
    ]
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        output, error = process.communicate(timeout=90)
    except subprocess.TimeoutExpired:
        process.kill()
        process.communicate()
        raise TimeoutError("FFmpeg decode timed out") from None
    if process.returncode != 0:
        raise ValueError(f"FFmpeg could not decode audio: {error.decode(errors='replace')[:200]}")
    if not output or len(output) > max_bytes + 4096 or len(output) % 4:
        raise ValueError("Decoded audio has an invalid length")
    samples = np.frombuffer(output, dtype="<f4").copy()
    if not np.all(np.isfinite(samples)):
        raise ValueError("Decoded audio contains NaN or Inf")
    return samples
