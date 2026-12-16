"""Pinned model and preprocessing settings for reproducible embeddings."""

from dataclasses import dataclass

MODEL_ID = "laion/larger_clap_music"
MODEL_REVISION = "a0b4534a14f58e20944452dff00a22a06ce629d1"
MODEL_LICENSE = "Apache-2.0"
EMBEDDING_DIMENSION = 512
PREPROCESSING_VERSION = "ffmpeg-mono-f32-48k-even-v1"
EMBEDDING_VERSION = "clap-normalized-mean-v1"


@dataclass(frozen=True)
class EncodeConfig:
    sample_rate: int = 48_000
    segment_duration: float = 10.0
    number_of_segments: int = 5
    batch_size: int = 2
    device: str = "cpu"
    seed: int = 42

    def __post_init__(self) -> None:
        if self.sample_rate != 48_000:
            raise ValueError("This checkpoint requires 48000 Hz audio")
        if self.segment_duration <= 0 or self.segment_duration > 10:
            raise ValueError("segment_duration must be between 0 and 10 seconds for this checkpoint")
        if not 1 <= self.number_of_segments <= 20:
            raise ValueError("number_of_segments must be between 1 and 20")
        if not 1 <= self.batch_size <= 32:
            raise ValueError("batch_size must be between 1 and 32")
        if self.device not in {"cpu", "cuda"}:
            raise ValueError("device must be cpu or cuda")
