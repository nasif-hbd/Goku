"""Memory, time and cost estimates, and a dry run that builds the model on the meta device.

    python -m goku_llm estimate --model goku-10b --gpus 8 --gpu h100 --tokens 200e9 --price 2.5
    python -m goku_llm estimate --config goku_llm/configs/pretrain-10b.yaml --gpus 64 --dry-run

The numbers are estimates, not promises. Throughput depends on the
interconnect, the attention kernel and the batch shape, so the first
``--smoke`` run on real hardware is the measurement that counts.
"""

from __future__ import annotations

import argparse
import glob
import json
import math
import os
from dataclasses import dataclass

from .config import ModelConfig, RunConfig, count_params, resolve_model

BYTES_PER_TOKEN = 4.4  # typical for English text with a 65k-token vocabulary (code and math come out a bit lower)

# Approximate dense bf16 peak TFLOP/s and memory (GB) per GPU.
GPUS = {
    "h100": (989.0, 80), "h200": (989.0, 141), "b200": (2250.0, 180), "a100": (312.0, 80),
    "a100-40gb": (312.0, 40), "l40s": (362.0, 48), "rtx4090": (165.0, 24), "mi300x": (1307.0, 192),
}


def flops_per_token(cfg: ModelConfig, seq_len: int) -> float:
    """Training FLOPs per token: 6 x (non-embedding params incl. output layer) + attention."""
    n = count_params(cfg, include_embedding=False)
    if cfg.tie_embeddings:
        n += cfg.vocab_size * cfg.dim  # the output projection is still a matmul
    attn = 12 * cfg.n_layers * cfg.n_heads * cfg.head_dim * seq_len / 2  # causal: half the score matrix
    return 6 * n + attn


@dataclass
class Estimate:
    params: int
    state_gb_per_gpu: float
    activation_gb_per_gpu: float
    total_gb_per_gpu: float
    tokens_per_sec: float
    days: float
    gpu_hours: float
    cost: float


def estimate(cfg: ModelConfig, gpus: int, gpu: str = "h100", tokens: float = 200e9, seq_len: int = 4096,
             micro_batch_size: int = 2, mfu: float = 0.40, price_per_gpu_hour: float = 2.5,
             activation_checkpointing: bool = True, peak_tflops: float | None = None) -> Estimate:
    peak = (peak_tflops or GPUS[gpu][0]) * 1e12
    n = count_params(cfg)
    state = n * 16 / gpus  # fp32 weights + fp32 grads + 2 fp32 Adam moments, sharded
    layer_params = count_params(cfg, include_embedding=False) / cfg.n_layers
    gathered = 2 * layer_params * 2  # two bf16 layers unsharded at once (current + prefetch)
    tokens_mb = micro_batch_size * seq_len
    if activation_checkpointing:
        acts = cfg.n_layers * tokens_mb * cfg.dim * 2 + tokens_mb * (14 * cfg.dim + 4 * cfg.ffn_dim) * 2
    else:
        acts = cfg.n_layers * tokens_mb * (14 * cfg.dim + 4 * cfg.ffn_dim) * 2
    logits = tokens_mb * cfg.vocab_size * (2 + 4 + 4)  # bf16 logits + fp32 copy + fp32 grad
    act_gb = (gathered + acts + logits) / 1e9
    tps = gpus * peak * mfu / flops_per_token(cfg, seq_len)
    secs = tokens / tps
    return Estimate(params=n, state_gb_per_gpu=state / 1e9, activation_gb_per_gpu=act_gb,
                    total_gb_per_gpu=state / 1e9 + act_gb + 2.0, tokens_per_sec=tps, days=secs / 86400,
                    gpu_hours=secs * gpus / 3600, cost=secs * gpus / 3600 * price_per_gpu_hour)


def tokens_for_run(run: RunConfig) -> tuple[float | None, str]:
    """How many tokens a run trains on, and where that number comes from (None if it cannot be told yet)."""
    t = run.train
    if t.total_tokens:
        return float(t.total_tokens), "train.total_tokens"
    if t.epochs and run.stage == "pretrain":
        from .data.prepare import load_mix

        if not os.path.exists(run.data["mix"]):
            return None, f"train.epochs is set, but {run.data['mix']} does not exist yet (run `download` first)"
        exact, approx, missing = 0, 0.0, []
        for spec in load_mix(run.data["mix"]):
            if spec.weight <= 0:
                continue
            manifest = os.path.join(run.data["dir"], spec.name, "manifest.json")
            if os.path.exists(manifest):
                with open(manifest) as f:
                    exact += int(json.load(f)["train_tokens"])
            elif spec.files:
                paths = {p for pattern in spec.files for p in glob.glob(os.path.expanduser(pattern))}
                approx += sum(os.path.getsize(p) for p in paths) / BYTES_PER_TOKEN
            else:
                missing.append(spec.name)
        if missing:
            return None, f"train.epochs is set, but {missing} are neither downloaded nor prepared yet"
        if approx:
            return t.epochs * (exact + approx), (f"train.epochs x the data's size at ~{BYTES_PER_TOKEN} bytes per "
                                                 f"token; exact once prepared")
        return t.epochs * exact, "train.epochs x the prepared tokens"
    if t.epochs:
        info = os.path.join(run.data["dir"], "info.json")
        if not os.path.exists(info):
            return None, f"train.epochs is set, but {info} does not exist yet (run prepare-{run.stage} first)"
        with open(info) as f:
            i = json.load(f)
        per_epoch = i["train_rows"] if run.stage == "sft" else 2 * i["train_pairs"]  # dpo: chosen + rejected
        return t.epochs * per_epoch * t.seq_len, f"train.epochs x the prepared {run.stage} data"
    if t.total_steps:
        return float(t.total_steps * t.global_batch_size * t.seq_len), "train.total_steps"
    return None, "the config sets no training length"


def _fmt_tokens(tokens: float) -> str:
    return f"{tokens / 1e9:,.1f}B" if tokens >= 1e9 else f"{tokens / 1e6:,.1f}M"


def describe(e: Estimate, gpus: int, gpu: str, tokens: float, mem_gb: float | None, how: str = "") -> str:
    lines = [
        f"parameters            {e.params / 1e9:,.2f}B",
        f"GPUs                  {gpus} x {gpu}",
        f"memory per GPU        ~{e.total_gb_per_gpu:,.0f} GB  (optimizer+weights {e.state_gb_per_gpu:,.1f}, "
        f"activations ~{e.activation_gb_per_gpu:,.1f})",
        f"training tokens       {_fmt_tokens(tokens)}" + (f"  ({how})" if how else ""),
        f"throughput            ~{e.tokens_per_sec:,.0f} tokens/s",
        f"time                  ~{e.days:,.1f} days",
        f"GPU-hours             ~{e.gpu_hours:,.0f}",
        f"cost                  ~${e.cost:,.0f}",
    ]
    if mem_gb is not None and e.total_gb_per_gpu > mem_gb * 0.92:
        lines.append(f"WARNING: needs ~{e.total_gb_per_gpu:.0f} GB per GPU but a {gpu} has {mem_gb} GB. "
                     "Use more GPUs, a smaller micro_batch_size, or activation checkpointing.")
    return "\n".join(lines)


def dry_run(run: RunConfig, gpus: int) -> tuple[list[str], list[str]]:
    """Build the full model on the meta device (no memory) and check the run config is consistent.

    Returns (problems, notes): problems would stop the run; notes are things not built yet.
    """
    import torch

    from .model import Transformer
    from .tokenizer import GokuTokenizer

    problems, notes = [], []
    with torch.device("meta"):
        m = Transformer(run.model)
    n = sum(p.numel() for p in m.parameters())
    if n != count_params(run.model):
        problems.append(f"parameter count mismatch: built {n}, expected {count_params(run.model)}")
    t = run.train
    if t.seq_len > run.model.max_seq_len:
        problems.append(f"train.seq_len {t.seq_len} > model.max_seq_len {run.model.max_seq_len}")
    if t.global_batch_size % gpus:
        problems.append(f"global_batch_size {t.global_batch_size} is not divisible by {gpus} GPUs")
    elif (t.global_batch_size // gpus) % t.micro_batch_size:
        problems.append(f"per-GPU batch {t.global_batch_size // gpus} is not divisible by micro_batch_size "
                        f"{t.micro_batch_size}")
    try:
        tok = GokuTokenizer(run.tokenizer)
        if tok.vocab_size > run.model.vocab_size:
            problems.append(f"tokenizer has {tok.vocab_size} tokens but model.vocab_size is {run.model.vocab_size}")
    except FileNotFoundError:
        notes.append(f"tokenizer {run.tokenizer} does not exist yet (build it with `python -m goku_llm tokenizer`)")
    return problems, notes


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="goku_llm estimate", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", help="a run config (reads the model, seq_len, micro batch and run length from it)")
    ap.add_argument("--model", default="goku-10b", help="model preset when no --config is given")
    ap.add_argument("--gpus", type=int, default=8)
    ap.add_argument("--gpu", default="h100", choices=sorted(GPUS))
    ap.add_argument("--tokens", type=float, default=None,
                    help="training tokens (default: worked out from --config, else 200e9)")
    ap.add_argument("--price", type=float, default=2.5, help="dollars per GPU-hour")
    ap.add_argument("--mfu", type=float, default=0.40, help="assumed model FLOPs utilisation")
    ap.add_argument("--dry-run", action="store_true", help="also build the model on the meta device and check the config")
    a = ap.parse_args(argv)

    run = RunConfig.load(a.config) if a.config else None
    cfg = run.model if run else resolve_model(a.model)
    seq = run.train.seq_len if run else 4096
    mbs = run.train.micro_batch_size if run else 2
    ac = run.train.activation_checkpointing if run else True
    if a.tokens:
        tokens, how = a.tokens, ""
    elif run:
        tokens, how = tokens_for_run(run)
        if tokens is None:
            ap.error(f"cannot tell how many tokens this run trains on: {how}. Pass --tokens.")
    else:
        tokens, how = 200e9, "the default; pass --tokens to change it"
    e = estimate(cfg, a.gpus, a.gpu, tokens, seq, mbs, a.mfu, a.price, ac)
    print(describe(e, a.gpus, a.gpu, tokens, GPUS[a.gpu][1], how))
    if a.dry_run:
        if run is None:
            ap.error("--dry-run needs --config")
        problems, notes = dry_run(run, a.gpus)
        print("\ndry run: " + ("OK" if not problems else "problems found"))
        for p in problems:
            print("  - " + p)
        for n in notes:
            print("  note: " + n)
        if problems:
            raise SystemExit(1)


def steps_for_tokens(tokens: float, global_batch_size: int, seq_len: int) -> int:
    return max(1, math.ceil(tokens / (global_batch_size * seq_len)))
