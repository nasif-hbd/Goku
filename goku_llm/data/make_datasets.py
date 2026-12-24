"""Make every dataset Goku's training reads, with one command.

    python -m goku_llm make-datasets --gb 10

Run it from the repository root, on the machine you train on (or one sharing its disk). In order it:

  1. downloads --gb of pretraining text (web pages, math, Python code) into data/raw;
  2. trains the tokenizer on it: tokenizer/goku.json;
  3. tokenises the text for pretraining into data/pretrain-10gb;
  4. downloads and packs the chat conversations for SFT into data/sft;
  5. downloads and tokenises the preference pairs for DPO into data/dpo.

These are the paths the training configs read (configs/pretrain-10b-10gb.yaml, sft-10b.yaml and dpo-10b.yaml).
Each step keeps what an earlier run made, so after an interruption or an error, run the same command again and
it carries on.
"""

from __future__ import annotations

import argparse
import glob
import json
import os

from ..config import RunConfig
from ..estimate import _fmt_tokens
from ..tokenizer import GokuTokenizer, train_tokenizer
from .download import _fmt_size, download_mix
from .prepare import iter_mixture_text, load_mix, prepare_dpo, prepare_pretrain, prepare_sft

_CONFIGS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "configs")
PRETRAIN_CONFIG = os.path.join(_CONFIGS, "pretrain-10b-10gb.yaml")
SFT_CONFIG = os.path.join(_CONFIGS, "sft-10b.yaml")
DPO_CONFIG = os.path.join(_CONFIGS, "dpo-10b.yaml")
PRETRAIN_MIX = os.path.join(_CONFIGS, "data", "pretrain-mix.yaml")
SFT_MIX = os.path.join(_CONFIGS, "data", "sft-mix.yaml")
DPO_MIX = os.path.join(_CONFIGS, "data", "dpo-mix.yaml")


def _say(msg: str) -> None:
    print(f"[make-datasets] {msg}", flush=True)


def _rel(path: str) -> str:
    rel = os.path.relpath(path)
    return path if rel.startswith("..") else rel


def make_datasets(gb: float = 10.0, workers: int | None = None, docs: int = 1_000_000, part_mb: float = 256.0,
                  pretrain_config: str = PRETRAIN_CONFIG, sft_config: str = SFT_CONFIG, dpo_config: str = DPO_CONFIG,
                  pretrain_mix: str = PRETRAIN_MIX, sft_mix: str = SFT_MIX, dpo_mix: str = DPO_MIX) -> None:
    pre, sft, dpo = (RunConfig.load(p) for p in (pretrain_config, sft_config, dpo_config))
    for cfg, path in ((sft, sft_config), (dpo, dpo_config)):
        if os.path.normpath(cfg.tokenizer) != os.path.normpath(pre.tokenizer):
            raise ValueError(f"{path} uses tokenizer {cfg.tokenizer} but {pretrain_config} uses {pre.tokenizer}: "
                             f"every training stage must use the same tokenizer")
    workers = workers or max(1, min(32, os.cpu_count() or 1))
    raw_dir = os.path.dirname(pre.data["mix"]) or "."

    _say(f"step 1 of 5: download {gb:g} GB of pretraining text into {raw_dir}")
    raw_mix = download_mix(pretrain_mix, raw_dir, gb, part_mb)

    _say(f"step 2 of 5: the tokenizer, {pre.tokenizer}")
    if os.path.exists(pre.tokenizer):
        _say(f"{pre.tokenizer} is already made; keeping it (the data and models are tied to it)")
    else:
        train_tokenizer(iter_mixture_text(raw_mix, docs), pre.model.vocab_size, pre.tokenizer, show_progress=True)
    tok = GokuTokenizer(pre.tokenizer)

    _say(f"step 3 of 5: tokenise the pretraining text into {pre.data['dir']}")
    prepare_pretrain(raw_mix, tok, pre.data["dir"], workers)

    _say(f"step 4 of 5: chat conversations for SFT into {sft.data['dir']}")
    sft_info = prepare_sft(sft_mix, tok, sft.data["dir"], sft.train.seq_len)

    _say(f"step 5 of 5: preference pairs for DPO into {dpo.data['dir']}")
    dpo_info = prepare_dpo(dpo_mix, tok, dpo.data["dir"], dpo.train.seq_len)

    raw_bytes = sum(os.path.getsize(p) for p in glob.glob(os.path.join(raw_dir, "*", "part-*.jsonl")))
    pre_tokens = 0
    for spec in load_mix(raw_mix):
        with open(os.path.join(pre.data["dir"], spec.name, "manifest.json")) as f:
            pre_tokens += json.load(f)["train_tokens"]
    rows = [("pretraining text", raw_dir, _fmt_size(raw_bytes)),
            ("tokenizer", pre.tokenizer, f"{tok.vocab_size:,} tokens"),
            ("pretraining tokens", pre.data["dir"], f"{_fmt_tokens(pre_tokens)} tokens to train on"),
            ("chat conversations", sft.data["dir"], f"{sft_info['train_examples']:,} for SFT"),
            ("preference pairs", dpo.data["dir"], f"{dpo_info['train_pairs']:,} for DPO")]
    _say("all datasets are made:")
    for what, where, size in rows:
        print(f"  {what:<20} {where:<24} {size}")

    def start_from(cfg: RunConfig, previous: RunConfig) -> str:
        final = os.path.join(previous.train.out_dir, "final")
        return "" if os.path.normpath(cfg.init_from or "") == os.path.normpath(final) else f" --set init_from={final}"

    _say("next, check the plan and train (8 GPUs here):")
    print(f"  python -m goku_llm estimate --config {_rel(pretrain_config)} --gpus 8 --dry-run")
    for stage, cfg, path, previous in (("pretrain", pre, pretrain_config, None), ("sft", sft, sft_config, pre),
                                       ("dpo", dpo, dpo_config, sft)):
        extra = start_from(cfg, previous) if previous else ""
        print(f"  torchrun --nproc_per_node 8 -m goku_llm {stage} --config {_rel(path)}{extra}")


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="goku_llm make-datasets", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--gb", type=float, default=10.0, help="pretraining text to download, in GB (default 10)")
    ap.add_argument("--workers", type=int, default=None,
                    help="tokenising processes (default: one per CPU core, at most 32)")
    ap.add_argument("--docs", type=int, default=1_000_000,
                    help="documents the tokenizer learns from (default 1,000,000; lower it if memory runs out)")
    a = ap.parse_args(argv)
    make_datasets(gb=a.gb, workers=a.workers, docs=a.docs)
