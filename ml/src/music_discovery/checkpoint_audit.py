"""Offline Linux CPU audit. Supply a local, pinned Hugging Face snapshot."""
import argparse
import hashlib
import json
import resource
import time
from collections import Counter
from pathlib import Path

import numpy as np
import torch
import transformers
from transformers import ClapModel, ClapProcessor

from .ablation import select_sources
from .audio import decode_segment, probe_duration, resolve_audio, segment_starts
from .config import EncodeConfig

PROMPTS = ["heavy metal electric guitar", "relaxing solo piano",
           "energetic electronic dance music", "acoustic folk music",
           "jazz saxophone", "dark ambient soundscape", "orchestral classical music"]


def normalized(x):
    return torch.nn.functional.normalize(x, dim=-1).cpu().numpy()


def pairs(matrix):
    return matrix[np.triu_indices(len(matrix), 1)]


def stats(values):
    return np.quantile(values, [.05, .5, .95]).tolist()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("data", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--count", type=int, default=30)
    args = parser.parse_args()
    start = time.perf_counter()
    torch.manual_seed(42)
    np.random.seed(42)
    processor = ClapProcessor.from_pretrained(args.snapshot, local_files_only=True)
    model, info = ClapModel.from_pretrained(args.snapshot, output_loading_info=True, local_files_only=True)
    info = {key: sorted(value) if isinstance(value, set) else value for key, value in info.items()}
    model.eval()
    report = dict(runtime=transformers.__version__, torch=torch.__version__, loading=info,
                  cold_s=time.perf_counter()-start)
    print(report, flush=True)
    checkpoint = torch.load(args.snapshot / "pytorch_model.bin", map_location="cpu", weights_only=True)
    unequal = [k for k, v in model.named_parameters() if k not in checkpoint or not torch.equal(v, checkpoint[k])]
    report["unequal"] = unequal
    report["verified"] = dict(Counter(k.split(".")[0] for k, _ in model.named_parameters() if k not in unequal))
    print(report["verified"], unequal[:5], flush=True)
    del checkpoint
    report["sha256"] = {}
    for path in args.snapshot.iterdir():
        if path.is_file():
            with path.open("rb") as file:
                report["sha256"][path.name] = hashlib.file_digest(file, "sha256").hexdigest()
    data = json.loads((args.data / "tracks.json").read_text())
    ids = select_sources(data, args.count)
    metadata = {r["id"]: r for r in data}
    genres = np.array([metadata[i]["genre"] for i in ids])
    cfg = EncodeConfig()
    tokens = processor(text=PROMPTS, padding=True, return_tensors="pt")
    report["tokens"] = {k: v.tolist() for k, v in tokens.items()}
    encoded = model.text_model(**tokens, output_hidden_states=True)
    text = normalized(model.get_text_features(**tokens).pooler_output)
    stages = {"hidden_cls": encoded.last_hidden_state[:, 0], "pool": encoded.pooler_output,
              "projection": model.text_projection(encoded.pooler_output)}
    report["cls_by_layer"] = [stats(pairs(normalized(h[:, 0]) @ normalized(h[:, 0]).T))[1]
                              for h in encoded.hidden_states]
    report["text_stages"] = {k: stats(pairs(normalized(v) @ normalized(v).T)) for k, v in stages.items()}
    audio = []
    first = None
    for key in ids:
        path = resolve_audio(args.data / "audio", metadata[key]["audio_key"])
        starts = segment_starts(probe_duration(path), cfg)
        waves = [decode_segment(path, starts[i], cfg) for i in (1, 2)]
        if len(audio) == 1:
            waves.append(first)
        inputs = processor.feature_extractor(waves, sampling_rate=48000, padding="repeatpad",
                                             truncation="rand_trunc", return_tensors="pt")
        mel = inputs["input_features"]
        assert torch.isfinite(mel).all()
        batch = normalized(model.get_audio_features(**inputs).pooler_output)
        if not audio:
            first = waves[0]
            one = {k: v[:1] for k, v in inputs.items()}
            full = model(**tokens, **one)
            report.update(audio_single_delta=float(abs(normalized(model.get_audio_features(**one).pooler_output)[0]-batch[0]).max()),
                          text_forward_delta=float(abs(normalized(full.text_embeds)-text).max()),
                          audio_forward_delta=float(abs(normalized(full.audio_embeds)[0]-batch[0]).max()),
                          first_vector_sha=hashlib.sha256(batch[0].tobytes()).hexdigest())
        if len(audio) == 1:
            length = min(len(first), len(waves[0]))
            report.update(mel_difference=float((mel[0]-mel[-1]).abs().mean()),
                          pcm_difference=float(abs(first[:length]-waves[0][:length]).mean()), dtype=str(first.dtype))
        audio.append(batch[:2])
    summarize(report, ids, genres, np.stack(audio), text, start)
    args.output.write_text(json.dumps(report, indent=2))


def summarize(report, ids, genres, a, text, start):
    """Evaluate the middle window. Use quarter windows only for within-track pairs."""
    if len(ids) < 11 or a.shape != (len(ids), 2, 512) or text.shape != (len(PROMPTS), 512):
        raise ValueError("Top-10 requires 11 tracks and aligned 512-dimensional features")
    for matrix in (a, text):
        if not np.allclose(np.linalg.norm(matrix, axis=-1), 1, atol=1e-4):
            raise ValueError("Expected finite unit features")
    report["sample_ids"] = ids
    x = a[:, 1]
    aa = x @ x.T
    report["neighbors"] = {key: [ids[j] for j in np.argsort(-aa[i], kind="stable") if j != i][:10]
                           for i, key in enumerate(ids)}
    ta = text @ x.T
    same = pairs(genres[:, None] == genres)
    order = np.argsort(-ta, kind="stable")[:, :10]
    hits = np.zeros_like(ta)
    np.put_along_axis(hits, order, 1, axis=1)
    report.update(audio=stats(pairs(aa)), text=stats(pairs(text @ text.T)), cross=stats(ta),
                  within=stats((a[:, 0]*x).sum(1)), genre=stats(pairs(aa)[same]),
                  other=stats(pairs(aa)[~same]), centroid=float(np.linalg.norm(x.mean(0))),
                  variance=x.var(0).tolist(), spectrum=np.linalg.svd(x-x.mean(0), compute_uv=False).tolist(),
                  top1=max(Counter(order[:, 0]).values())/len(order),
                  overlap=float(pairs(hits @ hits.T).mean()/10), coverage=len(np.unique(order))/len(x),
                  ild=float(np.mean([1-pairs(aa[np.ix_(r, r)]).mean() for r in order])),
                  retrieval={q: [ids[i] for i in r] for q, r in zip(PROMPTS, order, strict=True)},
                  rss_mib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024,
                  elapsed_s=time.perf_counter()-start)


if __name__ == "__main__":
    with torch.inference_mode():
        main()
