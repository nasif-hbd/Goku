"""Evaluate a trained model.

Validation loss and perplexity on prepared data (held-out text of each source):

    python -m goku_llm eval --model runs/goku-10b/final --data goku_llm/configs/data/pretrain-mix.yaml \\
        --data-dir data/pretrain --device cuda

Standard benchmarks via EleutherAI's lm-evaluation-harness, on an exported
model (``pip install lm-eval``; it downloads the benchmark data):

    python -m goku_llm eval --hf-dir exports/goku-10b --benchmarks hellaswag,arc_easy,arc_challenge,piqa,mmlu,gsm8k
"""

from __future__ import annotations

import argparse
import json
import math
import os

import numpy as np
import torch

from .data.prepare import load_mix
from .data.shards import TokenStream
from .train.losses import lm_loss_sums


@torch.no_grad()
def validation_loss(model, mix_path: str, data_dir: str, seq_len: int, batches: int = 50,
                    batch_size: int = 4) -> dict[str, float]:
    device = model.embed_tokens.weight.device
    out = {}
    tot_ce = tot_n = 0.0
    for spec in load_mix(mix_path):
        sdir = os.path.join(data_dir, spec.name)
        if not os.path.isdir(sdir):
            continue
        st = TokenStream(sdir, "val")
        n_windows = (len(st) - 1) // seq_len
        if n_windows < 1:
            continue
        ce = n = 0.0
        for b in range(min(batches, math.ceil(n_windows / batch_size))):
            rows = [st.read(w * seq_len, seq_len + 1)
                    for w in range(b * batch_size, min((b + 1) * batch_size, n_windows))]
            x = torch.from_numpy(np.stack(rows)).to(device)
            c, _ = lm_loss_sums(model(x[:, :-1]), x[:, 1:])
            ce += float(c)
            n += x[:, 1:].numel()
        out[spec.name] = ce / n
        tot_ce += ce
        tot_n += n
    if tot_n:
        out["all"] = tot_ce / tot_n
    return out


def run_benchmarks(hf_dir: str, tasks: list[str], batch_size: str = "auto", limit: float | None = None) -> dict:
    try:
        import lm_eval
    except ImportError as e:
        raise SystemExit("benchmarks need lm-evaluation-harness: pip install lm-eval") from e
    res = lm_eval.simple_evaluate(model="hf", model_args=f"pretrained={hf_dir},dtype=bfloat16", tasks=tasks,
                                  batch_size=batch_size, limit=limit)
    return res["results"]


def main(argv: list[str] | None = None) -> None:
    from .chat import pick_device, pick_dtype

    ap = argparse.ArgumentParser(prog="goku_llm eval", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", help="a run's final/ directory (for validation loss)")
    ap.add_argument("--data", help="the pretraining data mix YAML")
    ap.add_argument("--data-dir", help="where `prepare` wrote the shards")
    ap.add_argument("--seq-len", type=int, default=0, help="default: the model's max_seq_len")
    ap.add_argument("--batches", type=int, default=50)
    ap.add_argument("--batch-size", type=int, default=4)
    ap.add_argument("--device", default="auto")
    ap.add_argument("--dtype", default="auto", choices=["auto", "bfloat16", "float16", "float32"])
    ap.add_argument("--hf-dir", help="an exported model folder (for --benchmarks)")
    ap.add_argument("--benchmarks", help="comma-separated lm-eval task names")
    ap.add_argument("--limit", type=float, default=None, help="examples per benchmark (for a quick check)")
    a = ap.parse_args(argv)
    if not (a.model or a.benchmarks):
        ap.error("give --model (validation loss) and/or --hf-dir with --benchmarks")
    if a.model:
        if not (a.data and a.data_dir):
            ap.error("--model needs --data and --data-dir")
        from .load import load_model

        device = pick_device(a.device)
        model, _ = load_model(a.model, device=device, dtype=pick_dtype(a.dtype, device))
        res = validation_loss(model, a.data, a.data_dir, a.seq_len or model.cfg.max_seq_len, a.batches, a.batch_size)
        for k, v in res.items():
            print(f"{k:24s} loss {v:.4f}   perplexity {math.exp(min(v, 50)):,.2f}")
    if a.benchmarks:
        if not a.hf_dir:
            ap.error("--benchmarks needs --hf-dir (run `python -m goku_llm export` first)")
        print(json.dumps(run_benchmarks(a.hf_dir, a.benchmarks.split(","), limit=a.limit), indent=2))
