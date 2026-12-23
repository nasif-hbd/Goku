"""Memory, time and cost estimates, and a dry run that builds the model on the meta device.

    python -m goku_llm estimate --model goku-10b --gpus 8 --gpu h100 --tokens 200e9 --price 2.5
    python -m goku_llm estimate --config goku_llm/configs/pretrain-10b.yaml --gpus 64 --dry-run

The numbers are estimates, not promises. Throughput depends on the
interconnect, the attention kernel and the batch shape, so the first
``--smoke`` run on real hardware is the measurement that counts.
"""

from __future__ import annotations

import argparse
import math
from dataclasses import dataclass

from .config import ModelConfig, RunConfig, count_params, resolve_model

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


def describe(e: Estimate, gpus: int, gpu: str, tokens: float, mem_gb: float | None) -> str:
    lines = [
        f"parameters            {e.params / 1e9:,.2f}B",
        f"GPUs                  {gpus} x {gpu}",
        f"memory per GPU        ~{e.total_gb_per_gpu:,.0f} GB  (optimizer+weights {e.state_gb_per_gpu:,.1f}, "
        f"activations ~{e.activation_gb_per_gpu:,.1f})",
        f"training tokens       {tokens / 1e9:,.1f}B",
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
    ap.add_argument("--config", help="a run config (reads model, seq_len, micro batch and total_tokens from it)")
    ap.add_argument("--model", default="goku-10b", help="model preset when no --config is given")
    ap.add_argument("--gpus", type=int, default=8)
    ap.add_argument("--gpu", default="h100", choices=sorted(GPUS))
    ap.add_argument("--tokens", type=float, default=None, help="training tokens (default: from config, else 200e9)")
    ap.add_argument("--price", type=float, default=2.5, help="dollars per GPU-hour")
    ap.add_argument("--mfu", type=float, default=0.40, help="assumed model FLOPs utilisation")
    ap.add_argument("--dry-run", action="store_true", help="also build the model on the meta device and check the config")
    a = ap.parse_args(argv)

    run = RunConfig.load(a.config) if a.config else None
    cfg = run.model if run else resolve_model(a.model)
    seq = run.train.seq_len if run else 4096
    mbs = run.train.micro_batch_size if run else 2
    ac = run.train.activation_checkpointing if run else True
    tokens = a.tokens or (run.train.total_tokens if run and run.train.total_tokens else 200e9)
    e = estimate(cfg, a.gpus, a.gpu, tokens, seq, mbs, a.mfu, a.price, ac)
    print(describe(e, a.gpus, a.gpu, tokens, GPUS[a.gpu][1]))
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
