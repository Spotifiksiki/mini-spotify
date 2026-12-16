"""Projected CLAP audio and text embeddings in a shared 512-D space."""

from collections.abc import Sequence

import numpy as np

from .config import EMBEDDING_DIMENSION, MODEL_ID, MODEL_REVISION, EncodeConfig


def normalize(vector: np.ndarray) -> np.ndarray:
    vector = np.asarray(vector, dtype=np.float32)
    if vector.shape != (EMBEDDING_DIMENSION,) or not np.all(np.isfinite(vector)):
        raise ValueError("Invalid embedding shape or non-finite values")
    norm = float(np.linalg.norm(vector.astype(np.float64)))
    if not np.isfinite(norm) or norm < 1e-12:
        raise ValueError("Zero or invalid embedding norm")
    return vector / norm


def aggregate(segments: np.ndarray) -> np.ndarray:
    if segments.ndim != 2 or segments.shape[1] != EMBEDDING_DIMENSION or len(segments) == 0:
        raise ValueError("Invalid segment embedding shape")
    unit = np.stack([normalize(row) for row in segments])
    return normalize(unit.astype(np.float64).mean(axis=0))


class ClapEncoder:
    def __init__(self, config: EncodeConfig, *, local_files_only: bool = False) -> None:
        import torch
        from transformers import ClapModel, ClapProcessor

        if config.device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("CUDA was requested but is unavailable")
        self.config = config
        self.torch = torch
        self.processor = ClapProcessor.from_pretrained(
            MODEL_ID, revision=MODEL_REVISION, local_files_only=local_files_only
        )
        self.model = ClapModel.from_pretrained(
            MODEL_ID, revision=MODEL_REVISION, local_files_only=local_files_only
        ).to(config.device)
        self.model.eval()
        if self.model.config.projection_dim != EMBEDDING_DIMENSION:
            raise ValueError("Checkpoint projection dimension changed")

    def audio(self, waveforms: Sequence[np.ndarray]) -> np.ndarray:
        if not waveforms:
            raise ValueError("No audio segments")
        results = []
        for offset in range(0, len(waveforms), self.config.batch_size):
            batch = list(waveforms[offset:offset + self.config.batch_size])
            encoded = self.processor(
                audio=batch, sampling_rate=self.config.sample_rate, return_tensors="pt"
            )
            inputs = {key: value.to(self.config.device) for key, value in encoded.items()}
            with self.torch.inference_mode():
                vectors = self.model.get_audio_features(**inputs)
            results.extend(normalize(row) for row in vectors.cpu().numpy())
        return np.stack(results)

    def text(self, texts: Sequence[str]) -> np.ndarray:
        if not texts or any(not item.strip() for item in texts):
            raise ValueError("Nonempty text is required")
        results = []
        for offset in range(0, len(texts), self.config.batch_size):
            encoded = self.processor(
                text=list(texts[offset:offset + self.config.batch_size]),
                padding=True, return_tensors="pt"
            )
            inputs = {key: value.to(self.config.device) for key, value in encoded.items()}
            with self.torch.inference_mode():
                vectors = self.model.get_text_features(**inputs)
            results.extend(normalize(row) for row in vectors.cpu().numpy())
        return np.stack(results)
