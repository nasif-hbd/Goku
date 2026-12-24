"""Download, tokenise and store training data.

A data mix is a YAML file listing sources. Each source is either a Hugging
Face dataset (streamed, so nothing has to fit in memory) or local files
(.jsonl, .json, .parquet or .txt). See ``goku_llm/configs/data/`` for examples.
"""

from __future__ import annotations

import dataclasses
import glob
import hashlib
import itertools
import json
import multiprocessing as mp
import os
import random
import shutil
from array import array
from dataclasses import dataclass
from typing import Any, Iterator

import numpy as np
import yaml

from ..config import coerce_numbers, save_json
from ..tokenizer import GokuTokenizer
from .conversations import IGNORE_INDEX, ROLES, encode_preference_pair, encode_sft_example
from .shards import ShardWriter, dtype_for_vocab


@dataclass
class SourceSpec:
    name: str
    weight: float = 1.0
    license: str = ""
    # where the data comes from: a Hugging Face dataset, local files, or a built-in generator
    hf_dataset: str | None = None
    hf_config: str | None = None
    hf_data_dir: str | None = None
    split: str = "train"
    files: list[str] | None = None
    generator: str | None = None
    filter: dict[str, list] | None = None  # keep records whose field value is in the list
    keep_fields: list[str] | None = None  # extra fields `download` saves, e.g. where each document came from
    # pretraining text
    text_field: str = "text"
    max_tokens: float = 0  # stop after this many training tokens (0 = use everything)
    val_tokens: float = 2_000_000
    # chat (sft) and preference (dpo) records
    format: str = "text"  # text | messages | instruction | chosen_rejected | prompt_chosen_rejected
    messages_field: str = "messages"
    instruction_field: str = "instruction"
    response_field: str = "response"
    prompt_field: str = "prompt"
    chosen_field: str = "chosen"
    rejected_field: str = "rejected"
    system_prompt: str | None = None
    max_examples: int = 0
    repeat: int = 1
    # identity generator
    bot_name: str = "Goku"
    creator: str | None = None
    count: int = 0

    def __post_init__(self):
        if sum(x is not None for x in (self.hf_dataset, self.files, self.generator)) != 1:
            raise ValueError(f"source {self.name!r}: give exactly one of hf_dataset, files or generator")
        if self.generator == "identity":
            self.format = "messages"


def _read_yaml(path: str) -> dict:
    with open(path) as f:
        return yaml.safe_load(f) or {}


def load_mix(path: str) -> list[SourceSpec]:
    raw = _read_yaml(path)
    names = {f.name for f in dataclasses.fields(SourceSpec)}
    out = []
    for s in raw.get("sources") or []:
        unknown = sorted(set(s) - names)
        if unknown:
            raise ValueError(f"{path}: source {s.get('name')!r} has unknown key(s) {unknown}")
        out.append(SourceSpec(**coerce_numbers(SourceSpec, s)))
    if not out:
        raise ValueError(f"{path}: no sources")
    if len({s.name for s in out}) != len(out):
        raise ValueError(f"{path}: source names must be unique")
    return out


def file_sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# --------------------------------------------------------------------------- reading records

def _iter_jsonl_part(path: str, worker: int = 0, num_workers: int = 1) -> Iterator[dict]:
    """The records of one share of a .jsonl file, by byte range, so each worker reads only its share.

    A line belongs to the share that holds its first byte, so the shares split the
    records exactly, whatever the line lengths.
    """
    size = os.path.getsize(path)
    start, end = size * worker // num_workers, size * (worker + 1) // num_workers
    with open(path, "rb") as f:
        if start > 0:
            f.seek(start - 1)
            f.readline()  # the line that holds byte start-1 belongs to the previous share
        while f.tell() < end:
            line = f.readline()
            if not line:
                break
            if line.strip():
                yield json.loads(line)


def _iter_parquet_part(path: str, worker: int = 0, num_workers: int = 1) -> Iterator[dict]:
    """The records of every num_workers-th row group of a .parquet file."""
    import pyarrow.parquet as pq

    pf = pq.ParquetFile(path)
    groups = list(range(worker, pf.num_row_groups, num_workers))
    if groups:
        for batch in pf.iter_batches(row_groups=groups):
            yield from batch.to_pylist()


def _iter_files(paths: list[str], worker: int, num_workers: int) -> Iterator[dict]:
    """One worker's share of the records of local files: every record goes to exactly one worker."""
    k = 0  # running count over the records of files that cannot be split cheaply (.json, .txt)
    for p in paths:
        if p.endswith(".jsonl"):
            yield from _iter_jsonl_part(p, worker, num_workers)
        elif p.endswith(".parquet"):
            yield from _iter_parquet_part(p, worker, num_workers)
        else:
            for rec in _iter_file(p):
                if k % num_workers == worker:
                    yield rec
                k += 1


def _iter_file(path: str) -> Iterator[dict]:
    if path.endswith(".jsonl"):
        yield from _iter_jsonl_part(path)
    elif path.endswith(".json"):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        yield from (data if isinstance(data, list) else [data])
    elif path.endswith(".parquet"):
        yield from _iter_parquet_part(path)
    elif path.endswith(".txt"):
        with open(path, encoding="utf-8") as f:
            yield {"text": f.read()}
    else:
        raise ValueError(f"unsupported file type: {path}")


# Files of a Hugging Face dataset read side by side (shared between workers). Each holds a large block of
# its file in memory: reading fineweb-edu took 0.9 GB with 1 file open, 2.1 GB with 4 and 6.6 GB with 8.
HUB_OPEN_FILES = 4
VAL_EVERY = 10  # pretraining validation takes one document in ten (worker 0's) until it has val_tokens
_END = object()


def _hub_records(spec: SourceSpec, worker: int, num_workers: int, seed: int) -> Iterator[dict]:
    """Stream a Hugging Face dataset: its files in a fixed random order, several at once, a record from each in turn.

    Hub datasets often list their files in crawl order, oldest first, so a slice read from
    the start would come from one old crawl. Reading randomly chosen files side by side
    spreads even a small slice over the whole dataset. The order is the same on every run,
    which is what lets a download resume exactly.
    """
    try:
        from datasets import load_dataset
    except ImportError as e:  # pragma: no cover
        raise ImportError("streaming Hugging Face datasets needs `pip install datasets`") from e
    ds = load_dataset(spec.hf_dataset, name=spec.hf_config, data_dir=spec.hf_data_dir, split=spec.split,
                      streaming=True)
    n = max(1, int(getattr(ds, "num_shards", None) or getattr(ds, "n_shards", None) or 1))
    files = list(range(n))
    random.Random(f"{seed}/{spec.name}").shuffle(files)
    if num_workers > 1 and n >= num_workers:  # each worker streams its own files
        return _round_robin(ds, n, files[worker::num_workers], max(1, HUB_OPEN_FILES // num_workers))
    records = _round_robin(ds, n, files, HUB_OPEN_FILES)
    if num_workers > 1:  # fewer files than workers: every worker reads everything and keeps 1 in num_workers
        records = (r for i, r in enumerate(records) if i % num_workers == worker)
    return records


def close_stream(records) -> None:
    """Stop reading a stream of records now, letting go of what it holds open."""
    close = getattr(records, "close", None)
    if close is not None:
        close()


def _round_robin(ds, n: int, files: list[int], k: int) -> Iterator[dict]:
    """Read k of the dataset's n files at a time, one record from each in turn; start the next file when one ends.

    Closing this stream closes the files still open. Otherwise the Hugging Face library keeps them until Python
    exits, and then tries to read them again with retries that can hang the command for minutes.
    """
    opened: list = []  # every file open right now

    def open_file(j: int):
        it = iter(ds.shard(num_shards=n, index=j)) if n > 1 else iter(ds)
        opened.append(it)
        return it

    try:
        queue = iter(files)
        active = [open_file(j) for j in itertools.islice(queue, k)]
        while active:
            still_open = []
            for it in active:
                rec = next(it, _END)
                if rec is _END:
                    opened.remove(it)  # finished by itself
                    j = next(queue, None)
                    if j is not None:
                        still_open.append(open_file(j))
                    continue
                still_open.append(it)
                yield rec
            active = still_open
    finally:
        for it in opened:
            try:
                close_stream(it)
            except Exception:  # pragma: no cover - only the library's own clean-up can fail here
                pass


def _expand_files(spec: SourceSpec) -> list[str]:
    paths = sorted({p for pattern in spec.files or [] for p in glob.glob(os.path.expanduser(pattern))})
    if not paths:
        raise FileNotFoundError(f"source {spec.name!r}: no files match {spec.files}")
    return paths


def iter_records(spec: SourceSpec, worker: int = 0, num_workers: int = 1, seed: int = 0) -> Iterator[dict]:
    if spec.generator is not None:
        if spec.generator != "identity":
            raise ValueError(f"unknown generator {spec.generator!r}")
        records: Iterator[dict] = iter(identity_conversations(spec.bot_name, spec.creator, spec.count, seed))
        records = (r for i, r in enumerate(records) if i % num_workers == worker)
    elif spec.files is not None:
        records = _iter_files(_expand_files(spec), worker, num_workers)
    else:
        records = _hub_records(spec, worker, num_workers, seed)
    if spec.filter:
        allowed = {k: set(v) for k, v in spec.filter.items()}
        records = (r for r in records if all(r.get(k) in vals for k, vals in allowed.items()))
    return records


# --------------------------------------------------------------------------- what was prepared, from what

_NOT_INPUTS = ("weight", "license", "keep_fields")  # settings that do not change the prepared tokens


def source_inputs(spec: SourceSpec) -> dict:
    """What preparing this source reads: its settings, and the size of each local file."""
    inputs: dict[str, Any] = {"spec": {k: v for k, v in dataclasses.asdict(spec).items() if k not in _NOT_INPUTS}}
    if spec.files is not None:
        inputs["files"] = [[p, os.path.getsize(p)] for p in _expand_files(spec)]
    return json.loads(json.dumps(inputs, default=str))


def _read_json(path: str) -> dict | None:
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def _already_prepared(path: str, sha: str, inputs: dict) -> dict | None:
    """The record at ``path`` if it says the data there was made from ``inputs`` with this tokenizer."""
    done = _read_json(path)
    if done and done.get("tokenizer_sha256") == sha and done.get("inputs") == inputs:
        return done
    return None


# --------------------------------------------------------------------------- pretraining

def _prepare_source_worker(spec: SourceSpec, tok_path: str, out: str, worker: int, num_workers: int,
                           shard_tokens: int, batch_docs: int) -> dict:
    tok = GokuTokenizer(tok_path)
    dtype = dtype_for_vocab(tok.vocab_size)
    train = ShardWriter(out, "train", shard_tokens, worker, dtype)
    val = ShardWriter(out, "val", shard_tokens, worker, dtype)
    val_left = int(spec.val_tokens) if worker == 0 else 0
    budget = int(spec.max_tokens / num_workers) if spec.max_tokens else None
    docs = 0
    batch: list[str] = []

    def flush() -> bool:
        nonlocal val_left, docs
        for ids in tok.encode_batch(batch):
            ids.append(tok.eos_id)
            docs += 1
            if val_left > 0 and docs % VAL_EVERY == 1:  # never more than one document in VAL_EVERY
                val.add(ids)
                val_left -= len(ids)
            else:
                train.add(ids)
                if budget is not None and train.total >= budget:
                    return True
        batch.clear()
        return False

    records = iter_records(spec, worker, num_workers)
    try:
        for rec in records:
            text = rec.get(spec.text_field)
            if not isinstance(text, str) or not text:
                continue
            batch.append(text)
            if len(batch) >= batch_docs and flush():
                break
        else:
            flush()
    finally:
        close_stream(records)
    train.close()
    val.close()
    return {"train_tokens": train.total, "val_tokens": val.total, "docs": docs}


def _worker_entry(args):
    return _prepare_source_worker(*args)


def prepare_pretrain(mix_path: str, tok: GokuTokenizer, out_dir: str, workers: int = 1,
                     shard_tokens: int = 100_000_000, batch_docs: int = 1000, only: list[str] | None = None) -> None:
    sha = file_sha256(tok.path)
    for spec in load_mix(mix_path):
        if only and spec.name not in only:
            continue
        out = os.path.join(out_dir, spec.name)
        inputs = source_inputs(spec)
        done = _already_prepared(os.path.join(out, "manifest.json"), sha, inputs)
        if done:
            print(f"[prepare] {spec.name}: already prepared from the same data with the same tokenizer "
                  f"({done['train_tokens']:,} train tokens); delete {out} to prepare it again", flush=True)
            continue
        if os.path.isdir(out):
            shutil.rmtree(out)  # never mix shards from an older run
        os.makedirs(out)
        print(f"[prepare] {spec.name}: tokenising with {workers} worker(s) -> {out}", flush=True)
        jobs = [(spec, tok.path, out, w, workers, shard_tokens, batch_docs) for w in range(workers)]
        if workers == 1:
            results = [_worker_entry(jobs[0])]
        else:
            with mp.get_context("spawn").Pool(workers) as pool:
                results = pool.map(_worker_entry, jobs)
        manifest = {
            "name": spec.name,
            "source": spec.hf_dataset or spec.files or spec.generator,
            "license": spec.license,
            "train_tokens": sum(r["train_tokens"] for r in results),
            "val_tokens": sum(r["val_tokens"] for r in results),
            "docs": sum(r["docs"] for r in results),
            "tokenizer_sha256": sha,
            "inputs": inputs,
        }
        save_json(manifest, os.path.join(out, "manifest.json"))
        print(f"[prepare] {spec.name}: {manifest['train_tokens']:,} train / {manifest['val_tokens']:,} val tokens "
              f"from {manifest['docs']:,} documents", flush=True)


# --------------------------------------------------------------------------- chat data

_ROLE_ALIASES = {"human": "user", "gpt": "assistant", "bot": "assistant", "model": "assistant",
                 "chatbot": "assistant", "prompter": "user"}


def _norm_messages(msgs: Any) -> list[dict] | None:
    if not isinstance(msgs, list):
        return None
    out = []
    for m in msgs:
        role = m.get("role", m.get("from"))
        content = m.get("content", m.get("value"))
        role = _ROLE_ALIASES.get(role, role)
        if role not in ROLES or not isinstance(content, str):
            return None
        out.append({"role": role, "content": content})
    return out


def to_messages(spec: SourceSpec, rec: dict) -> list[dict] | None:
    if spec.format == "messages":
        msgs = _norm_messages(rec.get(spec.messages_field))
    elif spec.format == "instruction":
        q, a = rec.get(spec.instruction_field), rec.get(spec.response_field)
        msgs = [{"role": "user", "content": q}, {"role": "assistant", "content": a}] \
            if isinstance(q, str) and isinstance(a, str) else None
    else:
        raise ValueError(f"source {spec.name!r}: format {spec.format!r} is not a chat format")
    if not msgs or not any(m["role"] == "assistant" and m["content"].strip() for m in msgs):
        return None
    if spec.system_prompt and msgs[0]["role"] != "system":
        msgs = [{"role": "system", "content": spec.system_prompt}] + msgs
    return msgs


def identity_conversations(name: str, creator: str | None, count: int, seed: int = 0) -> list[dict]:
    """Short conversations that teach the model its own name."""
    maker = creator or "an independent developer"
    questions = ["Who are you?", "What is your name?", "What's your name?", "Introduce yourself.",
                 "Are you ChatGPT?", "Who made you?", "Who created you?", "What are you?",
                 "Tell me about yourself.", "hi, who am I talking to?"]
    answers = [f"I'm {name}, an AI assistant trained from scratch by {maker}. How can I help?",
               f"My name is {name}. I'm an AI assistant built by {maker}.",
               f"I'm {name}, a language model created by {maker}. I'm happy to help with questions, writing, "
               f"code and more.",
               f"No, I'm {name}, a separate AI assistant trained from scratch by {maker}."]
    rng = random.Random(seed)
    out = []
    for i in range(count):
        q = questions[i % len(questions)]
        a = answers[3] if "ChatGPT" in q else rng.choice(answers[:3])
        out.append({"messages": [{"role": "user", "content": q}, {"role": "assistant", "content": a}]})
    return out


def _items(mix_path: str, convert, seed: int) -> Iterator[tuple[object, int]]:
    """Each source's records, converted, in order, with how many times each is used (its source's repeat)."""
    for spec in load_mix(mix_path):
        n = 0
        records = iter_records(spec, seed=seed)
        try:
            for rec in records:
                item = convert(spec, rec)
                if item is None:
                    continue
                yield item, max(1, spec.repeat)
                n += 1
                if n % 100_000 == 0:
                    print(f"[prepare] {spec.name}: {n:,} examples so far", flush=True)
                if spec.max_examples and n >= spec.max_examples:
                    break
        finally:
            close_stream(records)
        print(f"[prepare] {spec.name}: {n:,} examples", flush=True)


def _collect(mix_path: str, convert, seed: int) -> list:
    items = [item for item, repeat in _items(mix_path, convert, seed) for _ in range(repeat)]
    random.Random(seed).shuffle(items)
    return items


def _split(items: list, opts: dict) -> tuple[list, list]:
    n_val = min(int(round(len(items) * float(opts.get("val_fraction", 0.01)))), int(opts.get("max_val", 2000)))
    return items[n_val:], items[:n_val]


class _ChatTokens:
    """Every conversation's tokens in two flat arrays, 5 bytes a token (Python lists of ints take about 90)."""

    def __init__(self):
        self.ids, self.trained, self.starts = array("i"), array("b"), array("q", [0])

    def add(self, ids: list[int], labels: list[int]) -> int:
        """Keep one conversation; return its number."""
        self.ids.extend(ids)
        self.trained.extend([x != IGNORE_INDEX for x in labels])
        self.starts.append(len(self.ids))
        return len(self.starts) - 2

    def pack(self, order: list[int], row_len: int, pad_id: int, out_dir: str, split: str) -> dict:
        """Save the conversations in ``order`` as rows of row_len tokens: {split}_tokens, _labels and _docs.npy.

        Each row takes conversations until the next one does not fit, then padding. A conversation with nothing
        to train on after its first token is left out. The rows go straight to disk, not through memory.
        """
        ids = np.frombuffer(self.ids, dtype=np.int32)
        trained = np.frombuffer(self.trained, dtype=np.int8).view(bool)
        starts = self.starts
        kept, places, dropped = [], array("q"), 0  # places: row, column of each kept conversation
        row = col = 0
        for k in order:
            s, e = starts[k], starts[k + 1]
            if not trained[s + 1:e].any():
                dropped += 1
                continue
            if kept and col + (e - s) > row_len:
                row, col = row + 1, 0
            kept.append(k)
            places.extend((row, col))
            col += e - s
        rows = row + 1 if kept else 0
        out = {}
        for name, fill in (("tokens", pad_id), ("labels", IGNORE_INDEX), ("docs", -1)):
            path = os.path.join(out_dir, f"{split}_{name}.npy")
            if rows == 0:
                np.save(path, np.zeros((0, row_len), np.int32))
            else:
                out[name] = np.lib.format.open_memmap(path, mode="w+", dtype=np.int32, shape=(rows, row_len))
                out[name][:] = fill
        trained_tokens, doc, last_row = 0, 0, -1
        for i, k in enumerate(kept):
            s, e = starts[k], starts[k + 1]
            r, c = places[2 * i], places[2 * i + 1]
            doc = doc + 1 if r == last_row else 0
            last_row = r
            t = trained[s:e]
            out["tokens"][r, c:c + e - s] = ids[s:e]
            out["labels"][r, c:c + e - s] = np.where(t, ids[s:e], IGNORE_INDEX)
            out["docs"][r, c:c + e - s] = doc
            trained_tokens += int(t[1:].sum()) if c == 0 else int(t.sum())  # a row's first label is never a target
        for arr in out.values():
            arr.flush()
        return {"examples": len(kept), "rows": rows, "dropped": dropped, "trained_tokens": trained_tokens}


def _chat_inputs(mix_path: str, seq_len: int, seed: int) -> dict:
    opts = {k: v for k, v in _read_yaml(mix_path).items() if k != "sources"}
    return json.loads(json.dumps({"seq_len": seq_len, "seed": seed, "options": opts,
                                  "sources": [source_inputs(s) for s in load_mix(mix_path)]}, default=str))


def _start_chat(kind: str, mix_path: str, tok: GokuTokenizer, out_dir: str, seq_len: int, seed: int):
    """(info so far, None) to prepare ``out_dir``, or (None, saved info) when it holds this already."""
    sha, inputs = file_sha256(tok.path), _chat_inputs(mix_path, seq_len, seed)
    info_path = os.path.join(out_dir, "info.json")
    done = _already_prepared(info_path, sha, inputs)
    if done:
        print(f"[prepare] {kind}: already prepared the same way in {out_dir}; delete it to prepare it again",
              flush=True)
        return None, done
    if os.path.exists(info_path):
        os.remove(info_path)  # the files it describes are about to change; it is written again last
    os.makedirs(out_dir, exist_ok=True)
    return {"seq_len": seq_len, "tokenizer_sha256": sha, "inputs": inputs}, None


def prepare_sft(mix_path: str, tok: GokuTokenizer, out_dir: str, seq_len: int, seed: int = 0) -> dict:
    info, done = _start_chat("sft", mix_path, tok, out_dir, seq_len, seed)
    if done:
        return done
    row_len = seq_len + 1
    chats, order = _ChatTokens(), []
    for msgs, repeat in _items(mix_path, to_messages, seed):
        ids, labels = encode_sft_example(tok, msgs)
        order += [chats.add(ids[:row_len], labels[:row_len])] * repeat
    random.Random(seed).shuffle(order)
    train, val = _split(order, _read_yaml(mix_path))
    for split, part in (("train", train), ("val", val)):
        for key, value in chats.pack(part, row_len, tok.pad_id, out_dir, split).items():
            info[f"{split}_{key}"] = value
    save_json(info, os.path.join(out_dir, "info.json"))
    print(f"[prepare] sft: {info['train_examples']:,} train / {info['val_examples']:,} val conversations, "
          f"{info['train_rows']:,} packed rows", flush=True)
    return info


def to_pair(spec: SourceSpec, rec: dict):
    if spec.format == "chosen_rejected":
        c, r = _norm_messages(rec.get(spec.chosen_field)), _norm_messages(rec.get(spec.rejected_field))
        if not c or not r or c[-1]["role"] != "assistant" or r[-1]["role"] != "assistant":
            return None
        prompt, chosen, rejected = c[:-1], c[-1]["content"], r[-1]["content"]
    elif spec.format == "prompt_chosen_rejected":
        p, chosen, rejected = rec.get(spec.prompt_field), rec.get(spec.chosen_field), rec.get(spec.rejected_field)
        if not all(isinstance(x, str) for x in (p, chosen, rejected)):
            return None
        prompt = [{"role": "user", "content": p}]
    else:
        raise ValueError(f"source {spec.name!r}: format {spec.format!r} is not a preference format")
    if not prompt or chosen.strip() == rejected.strip():
        return None
    if spec.system_prompt and prompt[0]["role"] != "system":
        prompt = [{"role": "system", "content": spec.system_prompt}] + prompt
    return prompt, chosen, rejected


def prepare_dpo(mix_path: str, tok: GokuTokenizer, out_dir: str, seq_len: int, seed: int = 0) -> dict:
    info, done = _start_chat("dpo", mix_path, tok, out_dir, seq_len, seed)
    if done:
        return done
    opts = _read_yaml(mix_path)
    pairs = _collect(mix_path, to_pair, seed)
    train, val = _split(pairs, opts)
    for split, items in (("train", train), ("val", val)):
        flat: list[np.ndarray] = []
        index = []
        off = dropped = 0
        for prompt, chosen, rejected in items:
            enc = encode_preference_pair(tok, prompt, chosen, rejected, max_len=seq_len + 1)
            if enc is None:
                dropped += 1
                continue
            c, cs, r, rs = enc
            index.append((off, len(c), cs, off + len(c), len(r), rs))
            flat += [np.asarray(c, dtype=np.int32), np.asarray(r, dtype=np.int32)]
            off += len(c) + len(r)
        np.save(os.path.join(out_dir, f"{split}_flat.npy"),
                np.concatenate(flat) if flat else np.zeros(0, dtype=np.int32))
        np.save(os.path.join(out_dir, f"{split}_index.npy"), np.asarray(index, dtype=np.int64).reshape(-1, 6))
        info[f"{split}_pairs"] = len(index)
        info[f"{split}_dropped"] = dropped
    save_json(info, os.path.join(out_dir, "info.json"))
    print(f"[prepare] dpo: {info['train_pairs']:,} train / {info['val_pairs']:,} val pairs", flush=True)
    return info


def iter_mixture_text(mix_path: str, n_docs: int, seed: int = 0) -> Iterator[str]:
    """Documents for tokenizer training, drawn from each source in proportion to its weight."""
    specs = load_mix(mix_path)
    w = np.array([s.weight for s in specs], dtype=float)
    quotas = np.floor(w / w.sum() * n_docs).astype(int)
    for spec, quota in zip(specs, quotas):
        n = 0
        records = iter_records(spec, seed=seed)
        try:
            for rec in records:
                if n >= quota:
                    break
                text = rec.get(spec.text_field)
                if isinstance(text, str) and text:
                    yield text
                    n += 1
        finally:
            close_stream(records)
        print(f"[tokenizer] {spec.name}: {n:,} documents", flush=True)
