# Music Discovery model

The offline encoder uses [LAION larger_clap_music](https://huggingface.co/laion/larger_clap_music),
revision `a0b4534a14f58e20944452dff00a22a06ce629d1`. The model card declares
the checkpoint Apache-2.0. Model weights are downloaded from Hugging Face and are
never committed to this repository. The fixed revision produces 512-dimensional
projected audio and text features in one shared space. Its processor expects
48 kHz audio.

## Processing contract

- FFmpeg decodes a bounded window to mono float32 at 48 kHz. Source files are read
  only and identified through `tracks.id` and `tracks.audio_key` from PostgreSQL.
- Five 10-second windows start at evenly spaced positions from the beginning to
  the last complete window. This checkpoint's pinned
  [processor configuration](https://huggingface.co/laion/larger_clap_music/blob/a0b4534a14f58e20944452dff00a22a06ce629d1/preprocessor_config.json)
  has `max_length_s=10`, 48 kHz, `padding=repeatpad`, and
  `truncation=rand_trunc`. We reject a decoded window above 480,000 samples,
  so random truncation cannot silently select a different portion. A shorter
  track contributes one window with deterministic repeat padding. The seed
  is set in NumPy and PyTorch before model loading to cover library-level
  randomness; `model.eval()` disables dropout during inference.
- Each projected segment vector is L2-normalized. Their arithmetic mean is
  L2-normalized again. Zero, non-finite, and incorrectly sized vectors are rejected.
- Audio SHA-256, model ID and revision, preprocessing version, segment settings,
  and aggregation version form the cache identity. Changing any of these causes
  recomputation.
- Coverage is computed against current catalog IDs and current audio checksums.
  Orphaned, invalid, and failed reprocessing artifacts are excluded from the
  manifest and counted as stale; they are not silently deleted.

The initial segment settings are a baseline, not proven optimal. Similarity scores
are cosine similarities, not probabilities. This checkpoint has not been trained
on Mini-Spotify user behavior and must not be presented as a personalized model.
Minor numeric variation across platforms or CPU/GPU implementations is expected.
The lockfile selects a CPU PyTorch wheel. In this environment the Windows wheel
could not load `torch` (`WinError 1114`), so the verified inference environment
is Linux Docker on CPU. `--device cuda` is not a supported deployment setting
with this lockfile; it needs a separately validated CUDA environment.

## Catalog run

On 2026-12-16, the CLI read 250 rows from the existing PostgreSQL `tracks`
table and found all 250 MP3 files in the catalog audio root. It generated 247
new embeddings in 501.68 seconds after an earlier three-track smoke run. There
were no processing errors. A subsequent run skipped all 250 unchanged files in
9.45 seconds and produced a manifest with 250 validated artifacts and coverage
1.0. These measurements apply to the isolated local CPU test environment; the
generated vectors and audio files are not included in the repository.

## Verification

On 2026-12-16, CPU inference in a Linux container succeeded with two different
catalog MP3 files and the text prompt `upbeat instrumental music`. All three
vectors had dimension 512 and L2 norm 1. The audio vectors differed; repeating
the first audio inference in the same process yielded maximum absolute delta 0.
