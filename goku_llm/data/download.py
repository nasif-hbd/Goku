"""Download the Hugging Face sources of a data mix to local files.

    python -m goku_llm download --data goku_llm/configs/data/pretrain-mix.yaml --gb 10 --out data/raw

Each source is streamed into JSON Lines files (``part-00000.jsonl``, ...) of
about ``--part-mb`` megabytes. Only the fields training reads are kept, plus a
source's ``keep_fields`` (such as where each document came from). The size
budget is split between the sources by their mixture weights.

The output folder also gets ``mix.yaml``: the same mix, reading the downloaded
files. Point the tokenizer, ``prepare`` and a training config's ``data.mix`` at
it, and everything after the download works offline and repeatably.

Downloads resume. Run the same command again after an interruption and it
continues where it stopped. Run it with a larger ``--gb`` and it adds to what
is there.
"""

from __future__ import annotations

import datetime
import itertools
import json
import os
import shutil
import time

import yaml

from ..config import save_json
from .prepare import SourceSpec, _read_yaml, close_stream, iter_records, load_mix

PROGRESS = "progress.json"
_LOCATION_KEYS = ("hf_dataset", "hf_config", "hf_data_dir", "split", "filter", "keep_fields")
_FORMAT_FIELDS = {
    "text": ("text_field",),
    "messages": ("messages_field",),
    "instruction": ("instruction_field", "response_field"),
    "chosen_rejected": ("chosen_field", "rejected_field"),
    "prompt_chosen_rejected": ("prompt_field", "chosen_field", "rejected_field"),
}


def record_fields(spec: SourceSpec) -> tuple[list[str], list[str]]:
    """(fields training reads for this source's format, extra fields to keep)."""
    if spec.format not in _FORMAT_FIELDS:
        raise ValueError(f"source {spec.name!r}: unknown format {spec.format!r}")
    needed = [getattr(spec, a) for a in _FORMAT_FIELDS[spec.format]]
    return needed, [f for f in (spec.keep_fields or []) if f not in needed]


def _line(rec: dict, needed: list[str], keep: list[str]) -> bytes | None:
    """One record as a JSON line holding only the fields to keep; None if a needed field is missing or empty."""
    for f in needed:
        v = rec.get(f)
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
    out = {f: rec[f] for f in needed + keep if f in rec}
    return (json.dumps(out, ensure_ascii=False, default=str) + "\n").encode("utf-8", "replace")


class _Part:
    """One output file, written under a temporary name and published only when complete."""

    def __init__(self, path: str):
        self.path, self.tmp = path, path + ".tmp"
        self.f = open(self.tmp, "wb")
        self.size = self.docs = 0

    def write(self, line: bytes) -> None:
        self.f.write(line)
        self.size += len(line)
        self.docs += 1

    def publish(self) -> bool:
        """Keep the complete lines (an error can cut the last one short), then give the file its real name.

        Returns False for a file with no records. Raises OSError if the file cannot be saved.
        """
        try:
            self.f.flush()
            self.f.truncate(self.size)
            self.f.close()
        except OSError:
            self.discard()
            raise
        if self.docs == 0:
            os.remove(self.tmp)
            return False
        os.replace(self.tmp, self.path)
        return True

    def discard(self) -> None:
        try:
            self.f.close()
        except OSError:
            pass
        if os.path.exists(self.tmp):
            os.remove(self.tmp)


LOGIN_HINT = "If it is gated, log in with `hf auth login` and accept its terms on its page."
NETWORK_HINT = "Hugging Face could not be reached: check the internet connection, then run the same command again."
# Network failures, by class name too: the HTTP libraries under Hugging Face have their own (httpx, requests).
_NETWORK_ERRORS = {"ConnectionError", "TimeoutError", "ConnectError", "ConnectTimeout", "ReadTimeout",
                   "RemoteProtocolError", "NetworkError", "TransportError", "ProxyError"}


def _is_network_error(e: BaseException | None) -> bool:
    seen = 0
    while e is not None and seen < 10:  # the error itself, then what caused it
        if isinstance(e, (ConnectionError, TimeoutError)) or _NETWORK_ERRORS & {c.__name__ for c in type(e).__mro__}:
            return True
        e, seen = e.__cause__ or e.__context__, seen + 1
    return False


def _needs_login(e: BaseException) -> bool:
    text = str(e).lower()
    return any(w in text for w in ("401", "403", "gated", "authenticat", "unauthorized", "forbidden"))


def _open_error(spec: SourceSpec, e: Exception) -> RuntimeError:
    hint = NETWORK_HINT if _is_network_error(e) and not _needs_login(e) else LOGIN_HINT
    return RuntimeError(f"could not open Hugging Face dataset {spec.hf_dataset!r} for source {spec.name!r}. "
                        f"{hint} ({type(e).__name__}: {e})")


def check_sources(specs: list[SourceSpec]) -> None:
    """Read the first record of each source.

    A dataset that cannot be opened (gated, misspelt, offline) or a field name its records lack then stops a
    download at once, not hours into it.
    """
    problems = []
    for spec in specs:
        needed, _ = record_fields(spec)
        records = None
        try:
            records = iter_records(spec)
            rec = next(records, None)
        except Exception as e:
            problems.append(str(_open_error(spec, e)))
            continue
        finally:
            close_stream(records)
        if rec is None:
            problems.append(f"source {spec.name!r}: {spec.hf_dataset!r} has no records"
                            + (" that pass its filter" if spec.filter else ""))
            continue
        missing = [f for f in needed if f not in rec]
        if missing:
            problems.append(f"source {spec.name!r}: its records have no field {missing[0]!r}; they have "
                            f"{', '.join(repr(k) for k in sorted(rec))}. Fix the field name in the mix.")
    if problems:
        raise RuntimeError("\n".join(problems))


def _fmt_size(n: float) -> str:
    if n >= 1e9:
        return f"{n / 1e9:.2f} GB"
    return f"{n / 1e6:.0f} MB" if n >= 1e6 else f"{n / 1e3:.0f} KB"


def _fmt_time(seconds: float) -> str:
    seconds = int(seconds)
    if seconds >= 3600:
        return f"{seconds // 3600}h {seconds % 3600 // 60}m"
    return f"{seconds // 60}m {seconds % 60:02d}s"


def _load_state(sdir: str, origin: dict, name: str) -> dict:
    path = os.path.join(sdir, PROGRESS)
    if os.path.exists(path):
        with open(path) as f:
            state = json.load(f)
        if state.get("origin") == origin:
            return state
        print(f"[download] {name}: the source changed since the last download; starting it again", flush=True)
        shutil.rmtree(sdir)
    return {"origin": origin, "read": 0, "docs": 0, "bytes": 0, "parts": [], "exhausted": False}


def _tidy(sdir: str, parts: list[str]) -> None:
    """Remove files a crash left behind: unfinished parts, and parts the progress file does not list."""
    for f in os.listdir(sdir):
        if f.endswith(".tmp") or (f.startswith("part-") and f not in parts):
            os.remove(os.path.join(sdir, f))


def _complete(state: dict, budget: float | None, limit: int = 0, more_bytes: int = 0, more_docs: int = 0) -> bool:
    """Whether a source needs no more records: it has run out, or holds its budget or its max_examples."""
    return (state["exhausted"] or (budget is not None and state["bytes"] + more_bytes >= budget)
            or (bool(limit) and state["docs"] + more_docs >= limit))


def _download_source(spec: SourceSpec, origin: dict, sdir: str, budget: float | None, part_bytes: float) -> dict:
    state = _load_state(sdir, origin, spec.name)
    os.makedirs(sdir, exist_ok=True)
    _tidy(sdir, state["parts"])
    def enough(more_bytes: int = 0, more_docs: int = 0) -> bool:
        return _complete(state, budget, spec.max_examples, more_bytes, more_docs)

    if enough():
        print(f"[download] {spec.name}: already downloaded ({_fmt_size(state['bytes'])}, "
              f"{state['docs']:,} records)", flush=True)
        return state

    needed, keep = record_fields(spec)
    where = spec.hf_dataset + (f" ({spec.hf_config})" if spec.hf_config else "")
    print(f"[download] {spec.name}: streaming {where} into {sdir}", flush=True)
    consumed = state["read"]  # records taken from the stream so far (saved or skipped as empty)
    part: _Part | None = None

    def close_part() -> None:
        """Publish the open file and record progress. If it cannot be saved, its records are read again next time."""
        nonlocal part, consumed
        p, part = part, None
        if p is not None:
            try:
                kept = p.publish()
            except OSError:
                consumed = state["read"]  # roll back to the last saved file, then stop
                raise
            if kept:
                state["parts"].append(os.path.basename(p.path))
                state["docs"] += p.docs
                state["bytes"] += p.size
        state["read"] = consumed
        save_json(state, os.path.join(sdir, PROGRESS))

    started = False
    records = None
    try:
        records = iter_records(spec)
        if consumed:
            print(f"[download] {spec.name}: skipping the {consumed:,} records already saved", flush=True)
            for _ in itertools.islice(records, consumed):
                started = True
        t0 = last = time.time()
        start_bytes = state["bytes"]
        for rec in records:
            started = True
            line = _line(rec, needed, keep)
            if line is not None:
                if part is None:
                    part = _Part(os.path.join(sdir, f"part-{len(state['parts']):05d}.jsonl"))
                part.write(line)
            consumed += 1
            if part is None:
                continue
            open_bytes, open_docs = part.size, part.docs
            if open_bytes >= part_bytes:
                close_part()
                open_bytes = open_docs = 0
            if enough(open_bytes, open_docs):
                break
            now = time.time()
            if now - last >= 5:
                last = now
                have = state["bytes"] + open_bytes
                rate = (have - start_bytes) / max(now - t0, 1e-9)
                msg = f"[download] {spec.name}: {_fmt_size(have)}"
                if budget is not None:
                    msg += (f" of {_fmt_size(budget)}, {rate / 1e6:.0f} MB/s, "
                            f"about {_fmt_time((budget - have) / max(rate, 1.0))} left")
                else:
                    msg += f", {rate / 1e6:.0f} MB/s"
                print(msg, flush=True)
        else:
            state["exhausted"] = True
    except Exception as e:
        if not started:
            raise _open_error(spec, e) from e
        raise
    finally:
        close_part()  # keeps every complete record so far, so running the command again continues from here
        close_stream(records)
    print(f"[download] {spec.name}: {_fmt_size(state['bytes'])}, {state['docs']:,} records"
          + (" (the whole dataset)" if state["exhausted"] else ""), flush=True)
    return state


def download_mix(mix_path: str, out_dir: str, gb: float = 10.0, part_mb: float = 256.0,
                 only: list[str] | None = None) -> str:
    """Download the mix's Hugging Face sources into ``out_dir``; return the path of the new mix file there.

    ``gb`` is the total size (10^9 bytes) to download, split between sources by weight (0 = everything).
    """
    raw = _read_yaml(mix_path)
    specs = load_mix(mix_path)
    raw_sources = {s["name"]: s for s in raw["sources"]}
    hub = [s for s in specs if s.hf_dataset is not None and s.weight > 0]
    total_w = sum(s.weight for s in hub)
    budgets = {s.name: (gb * 1e9 * s.weight / total_w if gb > 0 else None) for s in hub}
    wanted = [s for s in hub if not only or s.name in only]
    if only:
        unknown = sorted(set(only) - {s.name for s in hub})
        if unknown:
            raise ValueError(f"--only: {unknown} are not Hugging Face sources of {mix_path}")
    os.makedirs(out_dir, exist_ok=True)

    origins = {}
    need = 0.0
    pending = []  # sources with more to download
    for s in wanted:
        needed, keep = record_fields(s)
        origin = {k: raw_sources[s.name].get(k) for k in _LOCATION_KEYS}
        origin["fields"] = needed + keep
        origins[s.name] = origin
        p = os.path.join(out_dir, s.name, PROGRESS)
        st = None
        if os.path.exists(p):
            with open(p) as f:
                st = json.load(f)
            if st.get("origin") != origin:
                st = None
        if st and _complete(st, budgets[s.name], s.max_examples):
            continue
        pending.append(s)
        if budgets[s.name] is not None:
            need += max(0.0, budgets[s.name] - (st["bytes"] if st else 0))
    free = shutil.disk_usage(out_dir).free
    if need and free < need * 1.05 + 100e6:
        raise RuntimeError(f"not enough disk space in {out_dir}: the download needs about {need / 1e9:.1f} GB "
                           f"more and {free / 1e9:.1f} GB is free. Free some space or choose a smaller --gb.")
    if pending:
        print(f"[download] checking that {', '.join(s.name for s in pending)} can be read", flush=True)
        check_sources(pending)

    for s in wanted:
        _download_source(s, origins[s.name], os.path.join(out_dir, s.name), budgets[s.name], part_mb * 1e6)

    new_path = os.path.join(out_dir, "mix.yaml")
    _write_mix(new_path, raw, specs, out_dir, mix_path)
    total = sum(_state_bytes(out_dir, s.name) for s in hub)
    print(f"[download] done: {_fmt_size(total)} in {out_dir}. Use {new_path} as the data mix from now on.",
          flush=True)
    return new_path


def _state_bytes(out_dir: str, name: str) -> int:
    p = os.path.join(out_dir, name, PROGRESS)
    if not os.path.exists(p):
        return 0
    with open(p) as f:
        return int(json.load(f)["bytes"])


def _write_mix(path: str, raw: dict, specs: list[SourceSpec], out_dir: str, origin_path: str) -> None:
    lines = [f"# Written by `python -m goku_llm download` on {datetime.date.today().isoformat()} from {origin_path}.",
             "# The same sources, reading the files downloaded next to this file. Use it as the data mix",
             "# for the tokenizer, `prepare` and the training config (data.mix).", ""]
    top = {k: v for k, v in raw.items() if k != "sources"}
    if top:
        lines += [yaml.safe_dump(top, sort_keys=False, allow_unicode=True).rstrip(), ""]
    lines.append("sources:")
    raw_sources = {s["name"]: s for s in raw["sources"]}
    for spec in specs:
        src = dict(raw_sources[spec.name])
        sdir = os.path.join(out_dir, spec.name)
        state = None
        if spec.hf_dataset is not None and os.path.exists(os.path.join(sdir, PROGRESS)):
            with open(os.path.join(sdir, PROGRESS)) as f:
                state = json.load(f)
        if spec.hf_dataset is not None and spec.weight <= 0:
            continue  # switched off in the mix
        if state and state["parts"]:
            where = spec.hf_dataset + (f" ({spec.hf_config})" if spec.hf_config else "")
            note = f"{spec.name}: {_fmt_size(state['bytes'])}, {state['docs']:,} records downloaded from {where}"
            if state["exhausted"]:
                note += ", the whole dataset"
            rest = {k: v for k, v in src.items() if k not in _LOCATION_KEYS and k != "name"}
            src = {"name": spec.name, "files": [os.path.join(sdir, "part-*.jsonl")], **rest}
        elif spec.hf_dataset is not None:
            note = f"{spec.name}: not downloaded, so still streamed from Hugging Face"
        else:
            note = f"{spec.name}: unchanged"
        lines.append(f"  # {note}")
        lines += ["  " + l for l in yaml.safe_dump([src], sort_keys=False, allow_unicode=True).rstrip().splitlines()]
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    os.replace(tmp, path)
