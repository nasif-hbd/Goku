"""Byte-level BPE tokenizer.

Byte-level means every possible string can be encoded, with no "unknown"
token, in any language. The pre-tokenizer keeps letters together with their
combining marks, which matters for scripts such as Bengali, Hindi and Thai.
It splits digits one at a time, which helps arithmetic.

Special tokens are never produced from ordinary text. The literal string
``<|im_end|>`` typed by a user encodes as plain characters, so nobody can
forge a chat turn by typing it.
"""

from __future__ import annotations

import json
import os
import shutil
from collections.abc import Iterable, Iterator

from tokenizers import Regex, Tokenizer, decoders, models, pre_tokenizers, trainers

EOS = "<|endoftext|>"
IM_START = "<|im_start|>"
IM_END = "<|im_end|>"
PAD = "<|pad|>"
SPECIAL_TOKENS = [EOS, IM_START, IM_END, PAD]

# GPT-4 style split, with letters+combining marks kept together and single digits.
SPLIT_PATTERN = (
    r"(?i:'s|'t|'re|'ve|'m|'ll|'d)"
    r"|[^\r\n\p{L}\p{M}\p{N}]?[\p{L}\p{M}]+"
    r"|\p{N}"
    r"| ?[^\s\p{L}\p{M}\p{N}]+[\r\n]*"
    r"|\s*[\r\n]+"
    r"|\s+(?!\S)"
    r"|\s+"
)


def _base_tokenizer() -> Tokenizer:
    tok = Tokenizer(models.BPE())
    tok.pre_tokenizer = pre_tokenizers.Sequence([
        pre_tokenizers.Split(Regex(SPLIT_PATTERN), behavior="isolated"),
        pre_tokenizers.ByteLevel(add_prefix_space=False, use_regex=False),
    ])
    tok.decoder = decoders.ByteLevel()
    return tok


def train_tokenizer(texts: Iterable[str], vocab_size: int, out_path: str, min_frequency: int = 2,
                    show_progress: bool = False) -> None:
    """Train a tokenizer on an iterator of documents and save it as one JSON file."""
    tok = _base_tokenizer()
    trainer = trainers.BpeTrainer(
        vocab_size=vocab_size,
        min_frequency=min_frequency,
        special_tokens=SPECIAL_TOKENS,
        initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
        show_progress=show_progress,
    )
    tok.train_from_iterator(texts, trainer=trainer)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    tmp = out_path + ".tmp"  # written in full before it takes the real name, so no half-saved tokenizer is left
    try:
        tok.save(tmp)
        os.replace(tmp, out_path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


class GokuTokenizer:
    def __init__(self, path: str):
        self.path = path
        with open(path) as f:
            spec = json.load(f)
        self._full = Tokenizer.from_str(json.dumps(spec))
        plain = dict(spec)
        plain["added_tokens"] = []  # so special-token text in content is encoded as plain text
        self._plain = Tokenizer.from_str(json.dumps(plain))
        for t in SPECIAL_TOKENS:
            if self._full.token_to_id(t) is None:
                raise ValueError(f"{path} is missing special token {t}")
        self.eos_id = self.id_of(EOS)
        self.im_start_id = self.id_of(IM_START)
        self.im_end_id = self.id_of(IM_END)
        self.pad_id = self.id_of(PAD)
        self.special_ids = {self.eos_id, self.im_start_id, self.im_end_id, self.pad_id}

    @property
    def vocab_size(self) -> int:
        return self._full.get_vocab_size(with_added_tokens=True)

    def id_of(self, token: str) -> int:
        i = self._full.token_to_id(token)
        if i is None:
            raise KeyError(token)
        return i

    def encode(self, text: str) -> list[int]:
        return self._plain.encode(text, add_special_tokens=False).ids

    def encode_batch(self, texts: list[str]) -> list[list[int]]:
        return [e.ids for e in self._plain.encode_batch(texts, add_special_tokens=False)]

    def decode(self, ids: Iterable[int], skip_special: bool = True) -> str:
        return self._full.decode(list(ids), skip_special_tokens=skip_special)

    def save(self, directory: str) -> str:
        os.makedirs(directory, exist_ok=True)
        dst = os.path.join(directory, "tokenizer.json")
        if os.path.abspath(dst) != os.path.abspath(self.path):
            shutil.copyfile(self.path, dst)
        return dst


class IncrementalDecoder:
    """Turns a stream of token ids into text without splitting multi-byte characters."""

    def __init__(self, tok: GokuTokenizer, max_hold: int = 8):
        self.tok = tok
        self.max_hold = max_hold
        self.pending: list[int] = []

    def add(self, token_id: int) -> str:
        self.pending.append(token_id)
        text = self.tok.decode(self.pending)
        if text.endswith("\ufffd") and len(self.pending) < self.max_hold:
            return ""
        self.pending = []
        return text

    def flush(self) -> str:
        text = self.tok.decode(self.pending) if self.pending else ""
        self.pending = []
        return text


def iter_limit(it: Iterable[str], n: int) -> Iterator[str]:
    for i, x in enumerate(it):
        if i >= n:
            return
        yield x
