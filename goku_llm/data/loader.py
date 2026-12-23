"""Deterministic data loading.

Every batch is a pure function of the seed, the step and the global row index.
So:

* the global batch is the same whatever the GPU count (each rank reads a
  disjoint slice of rows);
* resuming after a crash continues with exactly the data that would have come
  next (pretraining keeps a tiny per-source counter in the checkpoint);
* within one pass over a source no window is repeated, via a seeded
  permutation that needs no memory proportional to the dataset.
"""

from __future__ import annotations

import json
import math
import os
from functools import lru_cache

import numpy as np

from .shards import TokenStream


class _Permutation:
    """A seeded bijection on [0, n): block-wise shuffle followed by an affine map."""

    def __init__(self, n: int, seed: tuple[int, ...], block: int = 65536):
        self.n, self.seed, self.block = n, seed, block
        rng = np.random.default_rng([*seed, 7919])
        if n > 1:
            a = int(rng.integers(1, n))
            while math.gcd(a, n) != 1:
                a = a % (n - 1) + 1
            self.a, self.c = a, int(rng.integers(0, n))
        else:
            self.a, self.c = 1, 0
        self._blocks: dict[int, np.ndarray] = {}

    def _block_perm(self, b: int) -> np.ndarray:
        p = self._blocks.get(b)
        if p is None:
            size = min(self.block, self.n - b * self.block)
            p = np.random.default_rng([*self.seed, b]).permutation(size)
            if len(self._blocks) > 8:
                self._blocks.clear()
            self._blocks[b] = p
        return p

    def __call__(self, i: int) -> int:
        b, o = divmod(i, self.block)
        j = b * self.block + int(self._block_perm(b)[o])
        return (self.a * j + self.c) % self.n


class PretrainData:
    """Fixed-length windows sampled from a weighted mixture of token streams."""

    def __init__(self, sources: list[tuple[str, str, float]], seq_len: int, global_batch_size: int, seed: int):
        if not sources:
            raise ValueError("no data sources")
        self.names = [s[0] for s in sources]
        self.dirs = {s[0]: s[1] for s in sources}
        w = np.array([float(s[2]) for s in sources])
        if (w < 0).any() or w.sum() <= 0:
            raise ValueError("mixture weights must be non-negative and not all zero")
        self.weights = w / w.sum()
        self.seq_len, self.gbs, self.seed = seq_len, global_batch_size, seed
        self.streams = [TokenStream(s[1], "train") for s in sources]
        self.n_windows = []
        for name, st, wt in zip(self.names, self.streams, self.weights):
            n = (len(st) - 1) // seq_len
            if n < 1 and wt > 0:
                raise ValueError(f"source {name!r} has {len(st)} training tokens: too few for one sequence")
            self.n_windows.append(max(n, 1))
        self.consumed = [0] * len(sources)
        self.step = 0
        self._perms: dict[tuple[int, int], _Permutation] = {}
        self._val: dict[str, TokenStream] = {}

    def _window_start(self, src: int, k: int) -> int:
        n = self.n_windows[src]
        epoch, i = divmod(k, n)
        key = (src, epoch)
        if key not in self._perms:
            if len(self._perms) > 16:
                self._perms.clear()
            self._perms[key] = _Permutation(n, (self.seed, src, epoch))
        return self._perms[key](i) * self.seq_len

    def next_rows(self, step: int, rows) -> tuple[np.ndarray, np.ndarray]:
        """Inputs and next-token targets for the given global rows of ``step``. Steps must be consecutive."""
        if step != self.step + 1:
            raise ValueError(f"expected step {self.step + 1}, got {step}")
        rng = np.random.default_rng([self.seed, step])
        if len(self.names) > 1:
            choice = rng.choice(len(self.names), size=self.gbs, p=self.weights)
        else:
            choice = np.zeros(self.gbs, dtype=np.int64)
        k = np.empty(self.gbs, dtype=np.int64)
        counts = np.bincount(choice, minlength=len(self.names))
        for s in range(len(self.names)):
            idx = np.nonzero(choice == s)[0]
            k[idx] = self.consumed[s] + np.arange(len(idx))
        rows = list(rows)
        out = np.empty((len(rows), self.seq_len + 1), dtype=np.int64)
        for r, j in enumerate(rows):
            s = int(choice[j])
            out[r] = self.streams[s].read(self._window_start(s, int(k[j])), self.seq_len + 1)
        for s in range(len(self.names)):
            self.consumed[s] += int(counts[s])
        self.step = step
        return out[:, :-1], out[:, 1:]

    def val_rows(self, name: str, n_rows: int, offset: int = 0) -> tuple[np.ndarray, np.ndarray] | None:
        """Fixed, sequential validation windows of one source (None if it has no validation split)."""
        if name not in self._val:
            self._val[name] = TokenStream(self.dirs[name], "val")
        st = self._val[name]
        n = (len(st) - 1) // self.seq_len
        if n < 1:
            return None
        out = np.stack([st.read(((offset + i) % n) * self.seq_len, self.seq_len + 1) for i in range(n_rows)])
        return out[:, :-1], out[:, 1:]

    def state_dict(self) -> dict:
        return {"step": self.step, "consumed": dict(zip(self.names, self.consumed))}

    def load_state_dict(self, state: dict) -> None:
        self.step = int(state["step"])
        consumed = state.get("consumed", {})
        self.consumed = [int(consumed.get(n, 0)) for n in self.names]


@lru_cache(maxsize=4)
def _epoch_perm(n: int, seed: int, epoch: int) -> np.ndarray:
    return np.random.default_rng([seed, epoch, 104729]).permutation(n)


def epoch_indices(step: int, rows, global_batch_size: int, n: int, seed: int) -> list[int]:
    """Item indices for global ``rows`` of ``step`` (1-based), reshuffling the dataset each epoch."""
    out = []
    for j in rows:
        flat = (step - 1) * global_batch_size + j
        epoch, i = divmod(flat, n)
        out.append(int(_epoch_perm(n, seed, epoch)[i]))
    return out


class RowData:
    """Packed SFT rows: tokens, labels and document ids, each (N, seq_len + 1)."""

    def __init__(self, directory: str, split: str):
        self.directory, self.split = directory, split
        self.tokens = np.load(os.path.join(directory, f"{split}_tokens.npy"), mmap_mode="r")
        self.labels = np.load(os.path.join(directory, f"{split}_labels.npy"), mmap_mode="r")
        self.docs = np.load(os.path.join(directory, f"{split}_docs.npy"), mmap_mode="r")

    def __len__(self) -> int:
        return self.tokens.shape[0]

    def arrays(self):
        return self.tokens, self.labels, self.docs

    def get(self, idx: list[int]):
        idx = np.asarray(idx)
        return (np.asarray(self.tokens[idx], dtype=np.int64), np.asarray(self.labels[idx], dtype=np.int64),
                np.asarray(self.docs[idx], dtype=np.int64))


class PairData:
    """Tokenised preference pairs (prompt + chosen, prompt + rejected)."""

    def __init__(self, directory: str, split: str):
        self.flat = np.load(os.path.join(directory, f"{split}_flat.npy"), mmap_mode="r")
        self.index = np.load(os.path.join(directory, f"{split}_index.npy"))

    def __len__(self) -> int:
        return self.index.shape[0]

    def get(self, i: int) -> tuple[np.ndarray, int, np.ndarray, int]:
        c_off, c_len, c_start, r_off, r_len, r_start = (int(v) for v in self.index[i])
        return (np.asarray(self.flat[c_off:c_off + c_len], dtype=np.int64), c_start,
                np.asarray(self.flat[r_off:r_off + r_len], dtype=np.int64), r_start)


def read_info(directory: str) -> dict:
    with open(os.path.join(directory, "info.json")) as f:
        return json.load(f)
