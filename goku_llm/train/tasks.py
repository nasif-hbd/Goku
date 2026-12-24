"""The three training stages as tasks that plug into one trainer.

A task supplies this GPU's micro-batches for a step and a loss that returns
*sums*. Each micro-batch carries ``count``, the number of tokens (or pairs)
it contributes to the loss. Every forward pass is collective under sharding,
so every GPU runs the same number of forward passes, even at evaluation time
when the data does not divide evenly.
"""

from __future__ import annotations

import json
import math
import os

import numpy as np
import torch
import torch.distributed as dist

from ..data.conversations import IGNORE_INDEX, encode_chat
from ..data.loader import PairData, PretrainData, RowData, epoch_indices, read_info
from ..data.prepare import file_sha256, load_mix
from ..tokenizer import GokuTokenizer
from .losses import dpo_losses, lm_loss_sums, sequence_logps


def _rank_rows(gbs: int, mbs: int, rank: int, world: int) -> list[list[int]]:
    if gbs % world:
        raise ValueError(f"global_batch_size {gbs} must be divisible by the number of GPUs ({world})")
    per = gbs // world
    if per % mbs:
        raise ValueError(f"per-GPU batch ({per}) must be divisible by micro_batch_size ({mbs})")
    start = rank * per
    return [list(range(start + i, start + i + mbs)) for i in range(0, per, mbs)]


def _check_tokenizer(sha: str | None, tok: GokuTokenizer, where: str) -> None:
    if sha and sha != file_sha256(tok.path):
        raise ValueError(f"{where} was tokenised with a different tokenizer than {tok.path}. "
                         "Re-run prepare with this tokenizer (or point the config at the original one).")


class Task:
    unit = "tokens"

    def __init__(self, cfg, tok: GokuTokenizer, ctx):
        self.cfg, self.tok, self.ctx = cfg, tok, ctx
        self.t = cfg.train
        self.dev = ctx.device
        self.warnings: list[str] = []  # printed by the trainer when the run starts

    def _t(self, a) -> torch.Tensor:
        return torch.as_tensor(np.ascontiguousarray(a), dtype=torch.long).to(self.dev, non_blocking=True)

    def prepare(self, model, resumed: bool) -> None:
        pass

    def state_dict(self) -> dict:
        return {}

    def load_state_dict(self, state: dict) -> None:
        pass

    def sample_prompt(self, text: str) -> list[int]:
        return encode_chat(self.tok, [{"role": "user", "content": text}], add_generation_prompt=True)

    def lm_loss(self, model, mb):
        logits = model(mb["x"], doc_ids=mb.get("doc_ids"))
        ce, z = lm_loss_sums(logits, mb["y"])
        return ce + self.t.z_loss * z, ce, {}


class PretrainTask(Task):
    def __init__(self, cfg, tok, ctx):
        super().__init__(cfg, tok, ctx)
        d = cfg.data
        sha = file_sha256(tok.path)
        sources = []
        for spec in load_mix(d["mix"]):
            if spec.weight <= 0:
                continue
            sdir = os.path.join(d["dir"], spec.name)
            mpath = os.path.join(sdir, "manifest.json")
            if not os.path.exists(mpath):
                raise FileNotFoundError(f"{mpath} not found: run `python -m goku_llm prepare` for source {spec.name}")
            with open(mpath) as f:
                manifest = json.load(f)
            if manifest.get("tokenizer_sha256") != sha:
                _check_tokenizer(manifest.get("tokenizer_sha256"), tok, sdir)
            sources.append((spec.name, sdir, spec.weight))
        self.data = PretrainData(sources, self.t.seq_len, self.t.global_batch_size, self.t.seed)
        step_tokens = self.t.global_batch_size * self.t.seq_len
        if self.t.total_tokens:
            self.total_steps = math.ceil(self.t.total_tokens / step_tokens)
        elif self.t.epochs:
            available = sum(len(st) for st in self.data.streams)
            self.total_steps = max(1, math.ceil(self.t.epochs * available / step_tokens))
        else:
            self.total_steps = self.t.total_steps
        if self.total_steps <= 0:
            raise ValueError("set train.total_tokens, train.epochs or train.total_steps")
        self._check_repeats()
        self.groups = _rank_rows(self.t.global_batch_size, self.t.micro_batch_size, ctx.rank, ctx.world)

    def _check_repeats(self) -> None:
        """Catch a run that would read its data far more often than is useful (too little data for its length)."""
        rows = self.total_steps * self.t.global_batch_size
        for name, weight, st, n_windows in zip(self.data.names, self.data.weights, self.data.streams,
                                               self.data.n_windows):
            passes = weight * rows / n_windows
            if passes > self.t.max_data_passes:
                raise ValueError(
                    f"source {name!r} has {len(st):,} training tokens, but this run would read it about "
                    f"{passes:.0f} times. Data repeated that often gets memorised instead of learned. Add more "
                    f"data (python -m goku_llm download --gb <size>), lower train.total_tokens or train.epochs, "
                    f"or, for a deliberate small-data experiment, raise train.max_data_passes "
                    f"(now {self.t.max_data_passes:g}).")
            if passes > 4:
                self.warnings.append(
                    f"source {name!r} will be read about {passes:.0f} times ({len(st):,} tokens). Beyond about "
                    f"4 passes repeats add little: more data would train a better model.")

    def micro_batches(self, step: int) -> list[dict]:
        rows = [r for g in self.groups for r in g]
        x, y = self.data.next_rows(step, rows)
        mbs = self.t.micro_batch_size
        return [{"x": self._t(x[i:i + mbs]), "y": self._t(y[i:i + mbs]), "count": int(y[i:i + mbs].size),
                 "n_tokens": int(x[i:i + mbs].size)} for i in range(0, len(rows), mbs)]

    loss = Task.lm_loss

    @torch.no_grad()
    def evaluate(self, model) -> dict[str, float]:
        out, mbs, w = {}, self.t.micro_batch_size, self.ctx.world
        total_ce = total_n = 0.0
        for name in self.data.names:
            ce = torch.zeros((), dtype=torch.float64, device=self.dev)
            n = 0
            for b in range(self.t.eval_batches):
                rows = self.data.val_rows(name, mbs, offset=(b * w + self.ctx.rank) * mbs)
                if rows is None:
                    break
                _, c, _ = self.lm_loss(model, {"x": self._t(rows[0]), "y": self._t(rows[1])})
                ce += c.double()
                n += rows[1].size
            if n == 0:
                continue
            s = torch.stack([ce, torch.tensor(float(n), dtype=torch.float64, device=self.dev)])
            dist.all_reduce(s)
            out[f"val/{name}"] = float(s[0] / s[1])
            total_ce += float(s[0])
            total_n += float(s[1])
        if total_n:
            out["val/loss"] = total_ce / total_n
        return out

    def state_dict(self) -> dict:
        return self.data.state_dict()

    def load_state_dict(self, state: dict) -> None:
        self.data.load_state_dict(state)

    def sample_prompt(self, text: str) -> list[int]:
        return self.tok.encode(text)


class SFTTask(Task):
    def __init__(self, cfg, tok, ctx):
        super().__init__(cfg, tok, ctx)
        d = cfg.data["dir"]
        info = read_info(d)
        _check_tokenizer(info.get("tokenizer_sha256"), tok, d)
        if info["seq_len"] != self.t.seq_len:
            raise ValueError(f"{d} was packed for seq_len {info['seq_len']} but train.seq_len is {self.t.seq_len}")
        self.train = RowData(d, "train")
        self.val = RowData(d, "val")
        n = len(self.train)
        if n == 0:
            raise ValueError(f"{d} has no training rows")
        if self.t.epochs:
            self.total_steps = max(1, math.ceil(self.t.epochs * n / self.t.global_batch_size))
        else:
            self.total_steps = self.t.total_steps
        self.groups = _rank_rows(self.t.global_batch_size, self.t.micro_batch_size, ctx.rank, ctx.world)

    def _mb(self, tokens, labels, docs) -> dict:
        y = labels[:, 1:]
        return {"x": self._t(tokens[:, :-1]), "y": self._t(y), "doc_ids": self._t(docs[:, :-1]),
                "count": int((y != IGNORE_INDEX).sum()), "n_tokens": int(y.size)}

    def micro_batches(self, step: int) -> list[dict]:
        n = len(self.train)
        return [self._mb(*self.train.get(epoch_indices(step, g, self.t.global_batch_size, n, self.t.seed)))
                for g in self.groups]

    loss = Task.lm_loss

    @torch.no_grad()
    def evaluate(self, model) -> dict[str, float]:
        n = len(self.val)
        if n == 0:
            return {}
        mbs, w = self.t.micro_batch_size, self.ctx.world
        n_batches = min(self.t.eval_batches, math.ceil(n / (mbs * w)))
        s = torch.zeros(2, dtype=torch.float64, device=self.dev)
        for b in range(n_batches):
            idx = [(b * w + self.ctx.rank) * mbs + i for i in range(mbs)]
            tokens, labels, docs = self.val.get([i if i < n else 0 for i in idx])
            labels[[k for k, i in enumerate(idx) if i >= n]] = IGNORE_INDEX  # padding rows count for nothing
            mb = self._mb(tokens, labels, docs)
            _, ce, _ = self.lm_loss(model, mb)
            s += torch.stack([ce.double(), torch.tensor(float(mb["count"]), dtype=torch.float64, device=self.dev)])
        dist.all_reduce(s)
        return {"val/loss": float(s[0] / s[1])} if s[1] > 0 else {}


class DPOTask(Task):
    unit = "pairs"

    def __init__(self, cfg, tok, ctx):
        super().__init__(cfg, tok, ctx)
        d = cfg.data["dir"]
        info = read_info(d)
        _check_tokenizer(info.get("tokenizer_sha256"), tok, d)
        self.beta = float(cfg.dpo.get("beta", 0.1))
        self.train = PairData(d, "train")
        self.val = PairData(d, "val")
        n = len(self.train)
        if n == 0:
            raise ValueError(f"{d} has no training pairs")
        self.total_steps = max(1, math.ceil(self.t.epochs * n / self.t.global_batch_size)) if self.t.epochs \
            else self.t.total_steps
        self.groups = _rank_rows(self.t.global_batch_size, self.t.micro_batch_size, ctx.rank, ctx.world)
        self.ref: dict[str, np.ndarray] = {}

    def _ref_path(self, split: str) -> str:
        return os.path.join(self.t.out_dir, f"ref_logps_{split}.npy")

    def _batch(self, data: PairData, idx: list[int], weights: list[float], ref: np.ndarray | None) -> dict:
        seqs, starts = [], []
        for i in idx:
            c, cs, r, rs = data.get(i)
            seqs.append(c)
            starts.append(cs)
            seqs.append(r)
            starts.append(rs)
        order = list(range(0, len(seqs), 2)) + list(range(1, len(seqs), 2))  # chosen first, then rejected
        L = max(len(s) for s in seqs)
        tokens = np.full((len(seqs), L), self.tok.pad_id, dtype=np.int64)
        labels = np.full((len(seqs), L), IGNORE_INDEX, dtype=np.int64)
        for row, k in enumerate(order):
            s = seqs[k]
            tokens[row, :len(s)] = s
            labels[row, starts[k]:len(s)] = s[starts[k]:]
        mb = {"x": self._t(tokens[:, :-1]), "y": self._t(labels[:, 1:]),
              "w": torch.tensor(weights, dtype=torch.float32, device=self.dev),
              "count": int(sum(weights)), "n_tokens": int(tokens.size)}
        if ref is not None:
            mb["ref"] = torch.as_tensor(ref[idx], dtype=torch.float32, device=self.dev)
        return mb

    def _logps(self, model, mb) -> tuple[torch.Tensor, torch.Tensor]:
        lp = sequence_logps(model(mb["x"]), mb["y"])
        k = lp.shape[0] // 2
        return lp[:k], lp[k:]

    @torch.no_grad()
    def prepare(self, model, resumed: bool) -> None:
        """Reference log-probs: computed once with the starting (SFT) model, so no second model is kept in memory."""
        for split, data in (("train", self.train), ("val", self.val)):
            path = self._ref_path(split)
            if os.path.exists(path):
                self.ref[split] = np.load(path)
                continue
            if resumed:
                raise FileNotFoundError(f"{path} is missing; it must come from the model the DPO run started from")
            n, mbs, w = len(data), self.t.micro_batch_size, self.ctx.world
            out = torch.zeros(n, 2, dtype=torch.float64, device=self.dev)
            model.eval()
            for b in range(math.ceil(n / (mbs * w)) if n else 0):
                idx = [(b * w + self.ctx.rank) * mbs + i for i in range(mbs)]
                mb = self._batch(data, [i if i < n else 0 for i in idx], [1.0] * mbs, None)
                c, r = self._logps(model, mb)
                for k, i in enumerate(idx):
                    if i < n:
                        out[i, 0], out[i, 1] = c[k].double(), r[k].double()
            model.train()
            dist.all_reduce(out)
            self.ref[split] = out.cpu().numpy()
            if self.ctx.is_main:
                os.makedirs(self.t.out_dir, exist_ok=True)
                np.save(path + ".tmp.npy", self.ref[split])
                os.replace(path + ".tmp.npy", path)
            self.ctx.barrier()
            if self.ctx.is_main:
                print(f"[dpo] reference log-probs for {n:,} {split} pairs -> {path}", flush=True)

    def micro_batches(self, step: int) -> list[dict]:
        n = len(self.train)
        return [self._batch(self.train, epoch_indices(step, g, self.t.global_batch_size, n, self.t.seed),
                            [1.0] * len(g), self.ref["train"]) for g in self.groups]

    def loss(self, model, mb):
        c, r = self._logps(model, mb)
        losses, acc, margin = dpo_losses(c, r, mb["ref"][:, 0], mb["ref"][:, 1], self.beta)
        w = mb["w"]
        total = (losses * w).sum()
        return total, total, {"acc": (acc * w).sum(), "margin": (margin * w).sum()}

    @torch.no_grad()
    def evaluate(self, model) -> dict[str, float]:
        n = len(self.val)
        if n == 0:
            return {}
        mbs, w = self.t.micro_batch_size, self.ctx.world
        s = torch.zeros(3, dtype=torch.float64, device=self.dev)
        for b in range(min(self.t.eval_batches, math.ceil(n / (mbs * w)))):
            idx = [(b * w + self.ctx.rank) * mbs + i for i in range(mbs)]
            mb = self._batch(self.val, [i if i < n else 0 for i in idx], [1.0 if i < n else 0.0 for i in idx],
                             self.ref["val"])
            loss, _, extra = self.loss(model, mb)
            s += torch.stack([loss.double(), extra["acc"].double(), torch.tensor(float(mb["count"]),
                                                                                 dtype=torch.float64, device=self.dev)])
        dist.all_reduce(s)
        return {"val/loss": float(s[0] / s[2]), "val/accuracy": float(s[1] / s[2])} if s[2] > 0 else {}


def make_task(cfg, tok, ctx) -> Task:
    return {"pretrain": PretrainTask, "sft": SFTTask, "dpo": DPOTask}[cfg.stage](cfg, tok, ctx)
