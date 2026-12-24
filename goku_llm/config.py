"""Model and run configuration.

Every config is a dataclass loaded from YAML. Unknown keys are an error rather
than silently ignored, so a typo in a config can never quietly change a run.
"""

from __future__ import annotations

import dataclasses
import json
import os
from dataclasses import dataclass, field
from typing import Any

import yaml


def coerce_numbers(cls, d: dict[str, Any]) -> dict[str, Any]:
    """YAML reads ``1e-4`` and ``2e9`` as strings; turn such values into the int/float their field expects."""
    out = dict(d)
    for f in dataclasses.fields(cls):
        v = out.get(f.name)
        kind = str(f.type).replace(" ", "")
        if isinstance(v, str) and kind in ("float", "int", "float|None", "int|None"):
            try:
                num = float(v)
            except ValueError as e:
                raise ValueError(f"{cls.__name__}.{f.name}: {v!r} is not a number") from e
            out[f.name] = int(num) if kind.startswith("int") else num
        elif isinstance(v, float) and kind.startswith("int") and v.is_integer():
            out[f.name] = int(v)
    return out


class _Strict:
    """Mixin: build a dataclass from a dict, rejecting unknown keys."""

    @classmethod
    def from_dict(cls, d: dict[str, Any] | None):
        d = dict(d or {})
        names = {f.name for f in dataclasses.fields(cls)}
        unknown = sorted(set(d) - names)
        if unknown:
            raise ValueError(f"{cls.__name__}: unknown key(s) {unknown}. Valid keys: {sorted(names)}")
        return cls(**coerce_numbers(cls, d))

    def to_dict(self) -> dict[str, Any]:
        return dataclasses.asdict(self)


@dataclass
class ModelConfig(_Strict):
    vocab_size: int = 65536
    dim: int = 4096
    n_layers: int = 44
    n_heads: int = 32
    n_kv_heads: int = 8
    head_dim: int = 128
    ffn_dim: int = 14336
    max_seq_len: int = 4096
    rope_theta: float = 500000.0
    norm_eps: float = 1e-6
    tie_embeddings: bool = False
    init_std: float = 0.02

    def __post_init__(self):
        for name in ("vocab_size", "dim", "n_layers", "n_heads", "n_kv_heads", "head_dim", "ffn_dim", "max_seq_len"):
            if int(getattr(self, name)) <= 0:
                raise ValueError(f"ModelConfig.{name} must be positive")
        if self.n_heads % self.n_kv_heads:
            raise ValueError(f"n_heads ({self.n_heads}) must be a multiple of n_kv_heads ({self.n_kv_heads})")
        if self.head_dim % 2:
            raise ValueError("head_dim must be even for rotary embeddings")


MODEL_PRESETS: dict[str, ModelConfig] = {
    # 10.13B parameters. Layout matches Hugging Face Qwen3ForCausalLM.
    "goku-10b": ModelConfig(),
    # ~5M parameters: runs every stage on a laptop CPU in minutes.
    "goku-test": ModelConfig(vocab_size=4096, dim=256, n_layers=4, n_heads=4, n_kv_heads=2,
                             head_dim=64, ffn_dim=768, max_seq_len=256, rope_theta=10000.0,
                             tie_embeddings=True),
}


def count_params(cfg: ModelConfig, include_embedding: bool = True) -> int:
    """Exact parameter count for a config, without building the model."""
    d, hd = cfg.dim, cfg.head_dim
    attn = d * cfg.n_heads * hd + 2 * d * cfg.n_kv_heads * hd + cfg.n_heads * hd * d + 2 * hd
    mlp = 3 * d * cfg.ffn_dim
    per_layer = attn + mlp + 2 * d
    n = cfg.n_layers * per_layer + d  # + final norm
    emb = cfg.vocab_size * d
    if include_embedding:
        n += emb
    if not cfg.tie_embeddings:
        n += emb  # lm_head
    return n


def resolve_model(spec: str | dict | ModelConfig) -> ModelConfig:
    """A model is given as a preset name, a preset plus overrides, or a full dict."""
    if isinstance(spec, ModelConfig):
        return spec
    if isinstance(spec, str):
        if spec not in MODEL_PRESETS:
            raise ValueError(f"unknown model preset {spec!r}; choose from {sorted(MODEL_PRESETS)}")
        return dataclasses.replace(MODEL_PRESETS[spec])
    spec = dict(spec)
    preset = spec.pop("preset", None)
    if preset is not None:
        base = resolve_model(preset).to_dict()
        base.update(spec)
        return ModelConfig.from_dict(base)
    return ModelConfig.from_dict(spec)


@dataclass
class TrainConfig(_Strict):
    """Optimisation and bookkeeping for one training stage (pretrain, sft or dpo)."""

    out_dir: str = "runs/goku"
    seq_len: int = 4096
    global_batch_size: int = 1024  # sequences (pretrain/sft) or pairs (dpo) per optimizer step
    micro_batch_size: int = 2  # per GPU per forward/backward
    total_tokens: float = 0  # pretrain: training length in tokens (sets total_steps)
    epochs: float = 0  # training length in passes over the data (pretrain: used when total_tokens is 0)
    total_steps: int = 0  # used when total_tokens and epochs are 0
    max_data_passes: float = 16  # pretrain: refuse to start if any source would be read more times than this

    lr: float = 3e-4
    min_lr_ratio: float = 0.0
    warmup_steps: int = 2000
    decay_fraction: float = 0.15  # last fraction of steps that decay the LR (warmup-stable-decay)
    decay_shape: str = "sqrt"  # "sqrt" (1 - sqrt), "linear" or "cosine"
    weight_decay: float = 0.1
    beta1: float = 0.9
    beta2: float = 0.95
    eps: float = 1e-8
    grad_clip: float = 1.0
    z_loss: float = 1e-4

    seed: int = 1234
    dtype: str = "bfloat16"  # compute dtype: bfloat16 or float32
    compile: bool = True
    activation_checkpointing: bool = True
    hsdp_shard_size: int = 0  # 0 = shard across all GPUs; N = shard within groups of N, replicate across groups

    log_every: int = 10
    eval_every: int = 250
    eval_batches: int = 20
    sample_every: int = 250
    sample_prompts: list[str] = field(default_factory=lambda: [
        "The capital of France is",
        "def fibonacci(n):",
        "Photosynthesis is the process by which",
    ])
    sample_tokens: int = 48
    ckpt_every: int = 250
    keep_last: int = 3
    keep_every: int = 5000  # milestone checkpoints kept forever (0 = none)

    spike_factor: float = 1.5  # a step whose loss exceeds this x the recent median is skipped
    spike_window: int = 200
    spike_min_history: int = 50
    max_consecutive_skips: int = 20  # stop the run (it has diverged) if more steps than this are skipped in a row

    gpu_peak_tflops: float = 989.0  # for utilisation (MFU) reporting; H100 bf16 dense
    wandb_project: str | None = None

    def __post_init__(self):
        if self.dtype not in ("bfloat16", "float32"):
            raise ValueError("dtype must be bfloat16 or float32")
        if self.decay_shape not in ("sqrt", "linear", "cosine"):
            raise ValueError("decay_shape must be sqrt, linear or cosine")
        if not 0.0 <= self.decay_fraction <= 1.0:
            raise ValueError("decay_fraction must be within [0, 1]")


@dataclass
class RunConfig:
    stage: str  # pretrain | sft | dpo
    model: ModelConfig
    train: TrainConfig
    data: dict[str, Any]
    tokenizer: str
    init_from: str | None = None  # checkpoint dir to start from (sft/dpo: the previous stage's final/)
    dpo: dict[str, Any] = field(default_factory=dict)
    path: str | None = None  # where this config was loaded from

    @classmethod
    def load(cls, path: str, overrides: list[str] | None = None) -> "RunConfig":
        with open(path) as f:
            raw = yaml.safe_load(f) or {}
        for ov in overrides or []:
            _apply_override(raw, ov)
        allowed = {"stage", "model", "train", "data", "tokenizer", "init_from", "dpo"}
        unknown = sorted(set(raw) - allowed)
        if unknown:
            raise ValueError(f"{path}: unknown top-level key(s) {unknown}; allowed: {sorted(allowed)}")
        for req in ("stage", "model", "tokenizer", "data"):
            if req not in raw:
                raise ValueError(f"{path}: missing required key {req!r}")
        if raw["stage"] not in ("pretrain", "sft", "dpo"):
            raise ValueError("stage must be pretrain, sft or dpo")
        return cls(
            stage=raw["stage"],
            model=resolve_model(raw["model"]),
            train=TrainConfig.from_dict(raw.get("train")),
            data=dict(raw["data"]),
            tokenizer=raw["tokenizer"],
            init_from=raw.get("init_from"),
            dpo=dict(raw.get("dpo") or {}),
            path=os.path.abspath(path),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "stage": self.stage,
            "model": self.model.to_dict(),
            "train": self.train.to_dict(),
            "data": self.data,
            "tokenizer": self.tokenizer,
            "init_from": self.init_from,
            "dpo": self.dpo,
        }


def _apply_override(raw: dict, override: str) -> None:
    """Apply a command-line override such as ``train.lr=1e-4`` to a raw config dict."""
    if "=" not in override:
        raise ValueError(f"override {override!r} must look like section.key=value")
    key, value = override.split("=", 1)
    parts = key.split(".")
    node = raw
    if parts[0] == "model" and isinstance(raw.get("model"), str) and len(parts) > 1:
        raw["model"] = {"preset": raw["model"]}  # a preset name plus overrides
    for p in parts[:-1]:
        if not isinstance(node.get(p), dict):
            node[p] = {} if node.get(p) is None else node[p]
            if not isinstance(node[p], dict):
                raise ValueError(f"cannot override {key}: {p} is not a section")
        node = node[p]
    node[parts[-1]] = yaml.safe_load(value)


def save_json(obj: Any, path: str) -> None:
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(obj, f, indent=2)
    os.replace(tmp, path)
