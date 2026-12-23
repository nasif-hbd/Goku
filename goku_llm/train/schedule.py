"""Warmup-stable-decay learning-rate schedule.

Linear warmup, then a constant LR, then a decay over the last
``decay_fraction`` of training. Because the long middle is flat, a run can be
extended just by raising its length and resuming. Any checkpoint from the flat
part can also be "cooled down" into a finished model.
"""

from __future__ import annotations

import math

from ..config import TrainConfig


def lr_at(step: int, total_steps: int, cfg: TrainConfig) -> float:
    warm = min(1.0, step / cfg.warmup_steps) if cfg.warmup_steps > 0 else 1.0
    decay_steps = int(round(cfg.decay_fraction * total_steps))
    decay_start = total_steps - decay_steps
    if decay_steps > 0 and step > decay_start:
        p = min(1.0, (step - decay_start) / decay_steps)
        if cfg.decay_shape == "linear":
            f = 1.0 - p
        elif cfg.decay_shape == "sqrt":
            f = 1.0 - math.sqrt(p)
        else:
            f = 0.5 * (1.0 + math.cos(math.pi * p))
        decay = cfg.min_lr_ratio + (1.0 - cfg.min_lr_ratio) * f
    else:
        decay = 1.0
    return cfg.lr * min(warm, decay)
