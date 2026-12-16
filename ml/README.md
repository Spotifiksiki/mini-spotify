# Offline CLAP embeddings

This module is isolated from the FastAPI runtime. It requires Python 3.12, `uv`,
FFmpeg (provided by `imageio-ffmpeg`), access to the catalog PostgreSQL database,
and the existing audio files. On Windows hosts where PyTorch cannot load, run it
in a Linux container. No model weights or generated embeddings belong in Git.

```bash
cd ml
uv sync --locked
uv run --locked music-discovery model-info
uv run --locked music-discovery download-model
uv run --locked music-discovery encode-catalog \
  --audio-root ../data/audio --output-dir artifacts --resume
uv run --locked music-discovery validate-embeddings --output-dir artifacts
```

Set `DATABASE_URL` to a PostgreSQL connection URI before `encode-catalog`. The
CLI reads `tracks.id`, `audio_key`, and metadata from the existing `tracks` table.
`--database-url` can be used instead. `--track-id` with `encode-track`, `--limit`,
`--dry-run`, `--force`, and `--offline` support incremental operation. `--offline`
requires a previously downloaded checkpoint. A separate NPZ file per track holds
JSON metadata and a float32 vector; NumPy pickle deserialization is disabled.
`manifest.json` summarizes validated artifacts. Rerunning with unchanged inputs
skips inference. Processing errors are reported per track and produce a nonzero
exit code.

The default five windows do not reproduce the whole song. They cover different
parts of it while bounding CPU and memory use. Source duration is probed with
FFmpeg and each window is decoded separately. The output is useful for ranking;
its quality requires the later evaluation in Issue #53.

See [MODEL_CARD.md](MODEL_CARD.md) for the fixed checkpoint, license, processing
contract, and measured smoke test.
