# CLAP checkpoint audit, 17 December 2026

The audit compares identical local music files and seven contrastive English
queries. `music_discovery.checkpoint_audit` records file SHA-256, token IDs,
attention masks, hidden CLS, pooled and projected features, full forward
agreement, single/batch agreement, cosine quantiles, centroid norm, variance,
singular spectrum, Top-1 repetition, Top-K overlap, coverage and ILD.
Results are stored outside Git in `.audit/ml99-result/e1.json`, `e3.json`
and `e4.json`.

| Experiment | Runtime | Audio median | Text median | Cross median | Top-1 repetition | Top-10 coverage |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| E1 larger_clap_music | Transformers 4.57.6 | .96098 | .99931 | -.00163 | 100% | 33.3% |
| E3 same weights | Transformers 4.49.0 | .96098 | .99931 | -.00163 | 100% | 33.3% |
| E4 clap-htsat-unfused | Transformers 4.57.6 | .39397 | .27110 | .14732 | 28.6% | 90% |

All three runs used 30 identical tracks and two ten-second segments per track.
The reported audio distribution uses the first segment. All parameters match
their checkpoint tensors exactly. Loading reports have no missing, unexpected,
mismatched keys or error messages. E1 verifies 532 parameters including both
projection layers and logit scales. E4 verifies 430 parameters. Full forward
and feature methods agree. E1 and E3 reproduce identical diagnostic values.

For E1, hidden CLS median cosine is .99921, pooled .99918 and projected .99931.
The collapse therefore precedes the projection layer. Different token IDs and
attention masks do not restore distinguishable text features. Audio decoding,
finite mel tensors and single/batch agreement were checked by the script.
The tested Transformers version change does not explain the collapse.
Its underlying cause in the current checkpoint remains unresolved.

E4 demonstrates distinguishable pretrained features on the same inputs. This
uses `laion/clap-htsat-unfused` revision
`8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a`, with Apache-2.0 recorded in its
model card. Its projected dimension is 512, with its own pinned processor and
48 kHz mono input. Peak process RSS was 1519 MiB and the diagnostic run took
45.40 seconds on CPU. E4's checkpoint differs from E1.

This
does not prove retrieval relevance. No independent human labels were available,
so Precision and NDCG remain NOT EVALUATED. The production checkpoint is retained
pending comparative relevance review. AI Search stays experimental and defaults
to disabled. No release vectors were overwritten.

The original LAION music checkpoint was downloaded into ignored storage for E2.
Equivalence with the converted Hugging Face weights has not been established.
Original-runtime inference is NOT RUN to completion. The original runtime uses
an isolated experimental dependency directory. No production lockfile was changed.

The script requires a pinned local snapshot, the catalog directory with original
MP3 files, and an output path. For example, run `python -m
music_discovery.checkpoint_audit SNAPSHOT DATA OUTPUT --count 30` in the isolated
Linux environment. Resolve and record snapshot revision and weight license before
using another checkpoint for production. The alternative model is experimental.
