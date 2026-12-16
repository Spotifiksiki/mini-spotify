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
  the last complete window. A shorter track contributes one window; the official
  CLAP processor pads it. There is no random truncation of longer waveforms.
- Each projected segment vector is L2-normalized. Their arithmetic mean is
  L2-normalized again. Zero, non-finite, and incorrectly sized vectors are rejected.
- Audio SHA-256, model ID and revision, preprocessing version, segment settings,
  and aggregation version form the cache identity. Changing any of these causes
  recomputation.

The initial segment settings are a baseline, not proven optimal. Similarity scores
are cosine similarities, not probabilities. This checkpoint has not been trained
on Mini-Spotify user behavior and must not be presented as a personalized model.
Minor numeric variation across platforms or CPU/GPU implementations is expected.

## Verification

On 2026-12-16, CPU inference in a Linux container succeeded with two different
catalog MP3 files and the text prompt `upbeat instrumental music`. All three
vectors had dimension 512 and L2 norm 1. The audio vectors differed; repeating
the first audio inference in the same process yielded maximum absolute delta 0.
