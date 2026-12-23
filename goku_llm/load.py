"""Load a trained model for chat, serving, evaluation or export (one process, no sharding)."""

from __future__ import annotations

import json
import os
import warnings

import torch
import torch.distributed as dist
import torch.distributed.checkpoint as dcp

from .config import ModelConfig
from .model import Transformer
from .tokenizer import GokuTokenizer


def read_model_config(path: str) -> ModelConfig:
    with open(os.path.join(path, "config.json")) as f:
        cfg = json.load(f)
    return ModelConfig.from_dict(cfg["model"])


def load_model(path: str, device: str | torch.device = "cpu",
               dtype: torch.dtype = torch.float32) -> tuple[Transformer, GokuTokenizer]:
    """Load a ``final/`` directory (or any training checkpoint that has config.json and tokenizer.json)."""
    if not os.path.exists(os.path.join(path, "config.json")):
        raise FileNotFoundError(f"{path} has no config.json: point at a run's final/ directory")
    cfg = read_model_config(path)
    with torch.device("meta"):
        model = Transformer(cfg)
    model.to(dtype=dtype)  # still on the meta device: memory is only allocated below, directly in `dtype`
    model.to_empty(device=device)
    _reset_rope(model)
    sd = model.state_dict()
    with warnings.catch_warnings():  # single-process loading is intended here; silence DCP's note about it
        warnings.filterwarnings("ignore", message="torch.distributed is disabled")
        dcp.load({"model": sd}, checkpoint_id=path, no_dist=not dist.is_initialized())
    model.load_state_dict(sd)
    model.eval()
    tok = GokuTokenizer(os.path.join(path, "tokenizer.json"))
    return model, tok


def _reset_rope(model: Transformer) -> None:
    from .model import rope_cos_sin

    cos, sin = rope_cos_sin(model.cfg.head_dim, model.cfg.max_seq_len, model.cfg.rope_theta,
                            device=model.rope_cos.device)
    model.rope_cos = cos  # keep RoPE tables in float32 whatever the weight dtype
    model.rope_sin = sin
