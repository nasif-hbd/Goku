"""Token shards: flat arrays of token ids on disk, memory-mapped for reading.

A split (``train`` or ``val``) of one source is a set of files named
``{split}_w{worker}_{index}.bin`` (uint32) or ``....u16.bin`` (uint16, used
whenever the vocabulary fits, which halves disk space and read bandwidth).
Read in sorted order, they form one long token stream. Files are written
under a temporary name and renamed when complete, so a crash never leaves a
half-written shard that looks valid.
"""

from __future__ import annotations

import glob
import os

import numpy as np

DTYPE = np.uint32


def dtype_for_vocab(vocab_size: int):
    return np.uint16 if vocab_size <= 65536 else np.uint32


def _file_dtype(path: str):
    return np.uint16 if path.endswith(".u16.bin") else np.uint32


class ShardWriter:
    def __init__(self, directory: str, split: str, shard_tokens: int = 100_000_000, worker: int = 0,
                 dtype=DTYPE):
        self.directory, self.split, self.shard_tokens, self.worker = directory, split, int(shard_tokens), worker
        self.dtype = np.dtype(dtype)
        self.suffix = ".u16.bin" if self.dtype == np.uint16 else ".bin"
        os.makedirs(directory, exist_ok=True)
        self._buf: list[np.ndarray] = []
        self._n = 0
        self._index = 0
        self.files: list[str] = []
        self.total = 0

    def add(self, ids) -> None:
        a = np.asarray(ids, dtype=np.int64)
        if a.size and (a.min() < 0 or a.max() > np.iinfo(self.dtype).max):
            raise ValueError(f"token id out of range for {self.dtype} shards")
        self._buf.append(a.astype(self.dtype))
        self._n += a.size
        self.total += a.size
        if self._n >= self.shard_tokens:
            self._flush()

    def _flush(self) -> None:
        if not self._n:
            return
        path = os.path.join(self.directory, f"{self.split}_w{self.worker:03d}_{self._index:05d}{self.suffix}")
        tmp = path + ".tmp"
        np.concatenate(self._buf).tofile(tmp)
        os.replace(tmp, path)
        self.files.append(path)
        self._index += 1
        self._buf, self._n = [], 0

    def close(self) -> list[str]:
        self._flush()
        return self.files


class TokenStream:
    """All shards of one split, read as a single contiguous array of tokens."""

    def __init__(self, directory: str, split: str):
        self.files = sorted(glob.glob(os.path.join(directory, f"{split}_*.bin")))
        self._maps = [np.memmap(f, dtype=_file_dtype(f), mode="r") for f in self.files]
        sizes = np.array([m.shape[0] for m in self._maps], dtype=np.int64)
        self._starts = np.concatenate([[0], np.cumsum(sizes)])
        self.n_tokens = int(self._starts[-1])

    def __len__(self) -> int:
        return self.n_tokens

    def read(self, start: int, length: int) -> np.ndarray:
        if start < 0 or start + length > self.n_tokens:
            raise IndexError(f"read [{start}, {start + length}) outside stream of {self.n_tokens} tokens")
        out = np.empty(length, dtype=np.int64)
        pos, filled = start, 0
        f = int(np.searchsorted(self._starts, start, side="right") - 1)
        while filled < length:
            local = pos - self._starts[f]
            take = int(min(length - filled, self._maps[f].shape[0] - local))
            out[filled:filled + take] = self._maps[f][local:local + take]
            filled += take
            pos += take
            f += 1
        return out
