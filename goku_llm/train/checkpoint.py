"""Sharded checkpoints with torch.distributed.checkpoint (DCP).

Every GPU writes its own shard in parallel, and a checkpoint loads onto any
GPU count. A checkpoint is written to ``step_N.tmp`` and renamed once every
shard is on disk; ``meta.json`` is written last. Only a directory with
``meta.json`` counts as a checkpoint, so a crash mid-save can never be
resumed from by mistake.

``out_dir`` must be on storage that every node can see (shared filesystem).
"""

from __future__ import annotations

import os
import re
import shutil

import torch
import torch.distributed.checkpoint as dcp
from torch.distributed.checkpoint.state_dict import (
    get_model_state_dict,
    get_state_dict,
    set_model_state_dict,
    set_state_dict,
)

from ..config import save_json

_STEP = re.compile(r"^step_(\d{9})$")


def _finalise(tmp: str, path: str, meta: dict, is_main: bool, barrier) -> None:
    barrier()
    if is_main:
        if os.path.exists(path):
            shutil.rmtree(path)
        os.replace(tmp, path)
        save_json(meta, os.path.join(path, "meta.json"))
    barrier()


def _prepare_tmp(tmp: str, is_main: bool, barrier) -> None:
    if is_main and os.path.exists(tmp):
        shutil.rmtree(tmp)
    barrier()


class Checkpointer:
    def __init__(self, root: str, keep_last: int, keep_every: int, is_main: bool, barrier):
        self.root, self.keep_last, self.keep_every = root, keep_last, keep_every
        self.is_main, self.barrier = is_main, barrier
        if is_main:
            os.makedirs(root, exist_ok=True)

    def list(self) -> list[tuple[int, str]]:
        if not os.path.isdir(self.root):
            return []
        out = []
        for name in os.listdir(self.root):
            m = _STEP.match(name)
            path = os.path.join(self.root, name)
            if m and os.path.exists(os.path.join(path, "meta.json")):
                out.append((int(m.group(1)), path))
        return sorted(out)

    def latest(self) -> str | None:
        found = self.list()
        return found[-1][1] if found else None

    def save(self, step: int, model, optimizer, meta: dict) -> str:
        path = os.path.join(self.root, f"step_{step:09d}")
        tmp = path + ".tmp"
        _prepare_tmp(tmp, self.is_main, self.barrier)
        msd, osd = get_state_dict(model, optimizer)
        dcp.save({"model": msd, "optim": osd}, checkpoint_id=tmp)
        _finalise(tmp, path, meta, self.is_main, self.barrier)
        if self.is_main:
            self._rotate()
        self.barrier()
        return path

    def load(self, path: str, model, optimizer) -> None:
        msd, osd = get_state_dict(model, optimizer)
        state = {"model": msd, "optim": osd}
        dcp.load(state, checkpoint_id=path)
        set_state_dict(model, optimizer, model_state_dict=state["model"], optim_state_dict=state["optim"])

    def _rotate(self) -> None:
        found = self.list()
        recent = {p for _, p in found[-self.keep_last:]} if self.keep_last > 0 else set()
        for step, path in found:
            milestone = self.keep_every > 0 and step % self.keep_every == 0
            if path not in recent and not milestone:
                shutil.rmtree(path, ignore_errors=True)


def save_model(path: str, model, meta: dict, is_main: bool, barrier) -> None:
    """Weights only (no optimizer): the hand-off format between stages and for chat/export."""
    tmp = path + ".tmp"
    _prepare_tmp(tmp, is_main, barrier)
    dcp.save({"model": get_model_state_dict(model)}, checkpoint_id=tmp)
    _finalise(tmp, path, meta, is_main, barrier)


def load_model_weights(model, path: str) -> None:
    """Load the ``model`` part of any checkpoint (a training checkpoint or a final/ directory)."""
    sd = get_model_state_dict(model)
    dcp.load({"model": sd}, checkpoint_id=path)
    set_model_state_dict(model, sd)


def param_checksum(model) -> float:
    """Sum of |w| over this rank's shards (identical before saving and after loading a checkpoint)."""
    total = 0.0
    with torch.no_grad():
        for p in model.parameters():
            local = p.to_local() if hasattr(p, "to_local") else p
            total += float(local.detach().abs().double().sum())
    return total
