# CLAP checkpoint audit, 20 December 2026

The audit compares identical local music files and seven contrastive English
queries. `music_discovery.checkpoint_audit` records file SHA-256, token IDs,
attention masks, hidden CLS, pooled and projected features, full forward
agreement, single/batch agreement, cosine quantiles, centroid norm, variance,
singular spectrum, Top-1 repetition, Top-K overlap, coverage and ILD.
Results are stored outside Git in `.audit/ml99-result/e1.json`, `e3.json`
and `e4.json`. E2 uses a separate loader and shares the ranking metrics.

| Experiment | Runtime | Audio median | Text median | Cross median | Top-1 repetition | Top-10 coverage |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| E1 larger_clap_music | Transformers 4.57.6 | .96098 | .99931 | -.00163 | 100% | 33.3% |
| E2 music_audioset | laion-clap 1.1.7 | .21869 | .33020 | .02009 | 57.1% | 80% |
| E3 same weights | Transformers 4.49.0 | .96098 | .99931 | -.00163 | 100% | 33.3% |
| E4 clap-htsat-unfused | Transformers 4.57.6 | .39397 | .27110 | .14732 | 28.6% | 90% |

All four runs used 30 identical tracks and two ten-second segments per track.
The reported audio distribution uses the **second** segment, centered on the track.
The first starts at one quarter of the available start interval. It is paired
with the center for the within-track diagnostic. Each row has 435 between-track
pairs, 21 prompt pairs and 210 prompt/track pairs. Top-1 repetition is the
most frequent winner's share of seven queries. Top-10 overlap is the mean
pairwise intersection size divided by ten. Coverage is the union size divided
by the candidate pool size. ILD uses each model's own cosine geometry and
cannot establish comparative relevance across models.

| Experiment | Within track | Same genre | Different genre | Centroid norm | Overlap | ILD | Peak RSS MiB |
|---|---:|---:|---:|---:|---:|---:|---:|
| E1 | .9924 | .9608 | .9610 | .9733 | 1 | .0277 | 1827 |
| E2 | .8535 | .3462 | .2000 | .5156 | .4524 | .6963 | 2466 |
| E3 | .9924 | .9608 | .9610 | .9733 | 1 | .0277 | 1759 |
| E4 | .9091 | .4874 | .3788 | .6568 | .40 | .4716 | 1514 |

Both Hugging Face model cards record Apache-2.0. E1/E3 use
[LAION music](https://huggingface.co/laion/larger_clap_music/tree/a0b4534a14f58e20944452dff00a22a06ce629d1)
with weight SHA-256 `5c289311f4a030d768af7ffbfdecd01b008aa64824211899a4e59f4f9d154fd1`.
The first audio vector had identical bytes in the E1 and E3 processes.
For the three Transformers runs, all parameters match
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
48 kHz mono input. Its weight SHA-256 is
`1cd3c601bc4afe0fa87be3de4c13dd2cfadd249fac1e29acf74a9b296c3219bb`.
E4's checkpoint differs from E1.

No independent human labels were available,
so Precision and NDCG remain NOT EVALUATED. The production checkpoint is retained
pending comparative relevance review. AI Search stays experimental and defaults
to disabled. No release vectors were overwritten.

E2 uses [LAION CLAP](https://github.com/LAION-AI/CLAP) with the
[CC0-1.0 snapshot](https://huggingface.co/lukewys/laion_clap/tree/b3708341862f581175dba5c356a4ebf74a9b6651)
and `music_audioset_epoch_15_esc_90.14.pt`. The loader checks its SHA-256,
loads all 475 parameters strictly and omits only the regenerated position ID
buffer. The torch.meshgrid warning concerns future indexing defaults. This
control uses HTSAT-base without fusion, native int16 quantization and
repeatpad, 48 kHz mono and the RoBERTa tokenizer files from the E4 snapshot.
The loader bypasses unrelated BERT/BART downloads and fills the RoBERTa
architecture entirely from the checked state dict. Use a disposable Linux
Python 3.12 environment with torch/torchaudio 2.9.1+cpu, torchvision 0.24.1+cpu,
Transformers 4.57.6, numpy 2.3.5, librosa 0.11.0 and torchlibrosa 0.1.0.
Run `python -m music_discovery.laion_audit CHECKPOINT TOKENIZER DATA OUTPUT`.
Weight equivalence with E1 is unverified, so E2 cannot isolate runtime effects.
Both metal and piano ranked *A Letter to Cadence* first in E2. E1 returned
*Track 2* for all seven prompts. E4 returned *Преодоление* for metal and
*You're Enough (version a)* for piano.

The E4 full-catalog run decoded two windows from all 250 MP3s. The median
audio and cross-modal cosines were .5027 and .1509. Seven Top-10s covered
54/250 tracks, with .0905 mean overlap and .3953 ILD. The most frequent
winner appeared twice. Peak RSS was 1512 MiB over 229.1 seconds. Sample and
full-catalog coverage have different denominators. These figures describe
the center-window experiment only. No replacement release was selected.
The blind pool combines baseline candidates and E1–E4 including full-catalog
E4 into 761 shuffled, unrated pairs in local `blind-dec20.csv`.

The script requires a pinned local snapshot, the catalog directory with original
MP3 files, and an output path. For example, run `python -m
music_discovery.checkpoint_audit SNAPSHOT DATA OUTPUT --count 30` in the isolated
Linux environment. Resolve and record snapshot revision and weight license before
using another checkpoint for production. The alternative model is experimental.
