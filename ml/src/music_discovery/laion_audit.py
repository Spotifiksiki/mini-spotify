"""E2 control, in a disposable Linux environment with laion-clap 1.1.7."""
import argparse
import hashlib
import json
import random
import time
from pathlib import Path
from unittest.mock import patch

import numpy as np
import torch
from transformers import BartTokenizer, BertTokenizer, RobertaConfig, RobertaModel, RobertaTokenizer

from .ablation import select_sources
from .audio import decode_segment, probe_duration, resolve_audio, segment_starts
from .checkpoint_audit import PROMPTS, summarize
from .config import EncodeConfig

SHA = "fae3e9c087f2909c28a09dc31c8dfcdacbc42ba44c70e972b58c1bd1caf6dedd"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("checkpoint", "tokenizer", "data", "output"):
        parser.add_argument(arg, type=Path)
    parser.add_argument("--reference", type=Path)
    args = parser.parse_args()
    with args.checkpoint.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != SHA:
            raise ValueError("Unexpected original checkpoint")
    start = time.perf_counter()
    random.seed(42)
    np.random.seed(42)
    torch.manual_seed(42)
    tokenizer = RobertaTokenizer.from_pretrained(args.tokenizer, local_files_only=True)
    # Avoid unrelated training-time downloads. The checkpoint must replace every
    # parameter of the base RoBERTa architecture before any inference.
    config = RobertaConfig(vocab_size=50265, max_position_embeddings=514, type_vocab_size=1)
    with (patch.object(BertTokenizer, "from_pretrained", return_value=None),
          patch.object(BartTokenizer, "from_pretrained", return_value=None),
          patch.object(RobertaTokenizer, "from_pretrained", return_value=tokenizer),
          patch.object(RobertaModel, "from_pretrained", return_value=RobertaModel(config))):
        import laion_clap
        encoder = laion_clap.CLAP_Module(amodel="HTSAT-base", device="cpu", enable_fusion=False)
    with torch.serialization.safe_globals([
        (np._core.multiarray.scalar, "numpy.core.multiarray.scalar"), np.dtype,
        np.dtypes.Float64DType, np.dtypes.Float32DType,
    ]):
        checkpoint = torch.load(args.checkpoint, weights_only=True, map_location="cpu", mmap=True)
    state = {k.removeprefix("module."): v for k, v in checkpoint["state_dict"].items()}
    extra = set(state) - set(encoder.model.state_dict())
    if extra - {"text_branch.embeddings.position_ids", "text_branch.embeddings.token_type_ids"}:
        raise ValueError(sorted(extra))
    for key in extra:
        del state[key]
    encoder.model.load_state_dict(state, strict=True)
    encoder.eval()
    report = dict(sha256=SHA, cold_s=time.perf_counter()-start, ignored_buffers=sorted(extra),
                  verified=len(list(encoder.model.parameters())), torch=torch.__version__)
    print(report, flush=True)
    if args.reference:
        reference = torch.load(args.reference, weights_only=True, map_location="cpu", mmap=True)
        matches = {}
        for key, tensor in state.items():
            target = key.replace("text_branch.", "text_model.")
            for name in ("text_projection", "audio_projection"):
                target = target.replace(name + ".0.", name + ".linear1.")
                target = target.replace(name + ".2.", name + ".linear2.")
            if target in reference:
                matches[key] = torch.equal(tensor, reference[target])
        report["reference_matches"] = matches
        print("Exact matches", sum(matches.values()), "of", len(matches), flush=True)
    data = json.loads((args.data / "tracks.json").read_text())
    ids = select_sources(data, 30)
    metadata = {r["id"]: r for r in data}
    genres = np.array([metadata[i]["genre"] for i in ids])
    cfg = EncodeConfig()
    text = encoder.get_text_embedding(PROMPTS)
    audio = []
    for key in ids:
        path = resolve_audio(args.data / "audio", metadata[key]["audio_key"])
        starts = segment_starts(probe_duration(path), cfg)
        waves = [decode_segment(path, starts[i], cfg) for i in (1, 2)]
        audio.append(encoder.get_audio_embedding_from_data(waves))
    summarize(report, ids, genres, np.stack(audio), text, start)
    args.output.write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    with torch.inference_mode():
        main()
