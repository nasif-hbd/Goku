import json
import os

import pytest
import yaml

pytest.importorskip("datasets")

from goku_llm.config import RunConfig  # noqa: E402
from goku_llm.data.make_datasets import make_datasets  # noqa: E402
from goku_llm.estimate import tokens_for_run  # noqa: E402
from goku_llm.tokenizer import GokuTokenizer  # noqa: E402

from .helpers import hub_source  # noqa: E402


def _talk(i):
    return [{"role": "user", "content": f"what is {i} plus {i}?"},
            {"role": "assistant", "content": f"{i} plus {i} is {2 * i}."}]


def _setup(tmp_path):
    """Hub-like sources for every stage, and run configs (paths relative to tmp_path) that read what is made."""
    pairs = [{"chosen": _talk(i), "rejected": _talk(i)[:1] + [{"role": "assistant", "content": "no idea"}]}
             for i in range(30)]
    mixes = {}
    for name, sources in (
        ("pretrain", [hub_source(tmp_path, "web", 1500, weight=0.8, keep_fields=["url"]),
                      hub_source(tmp_path, "math", 1500, weight=0.2)]),
        ("sft", [hub_source(tmp_path, "chat", records=[{"messages": _talk(i)} for i in range(60)], format="messages"),
                 {"name": "identity", "generator": "identity", "count": 20}]),
        ("dpo", [hub_source(tmp_path, "prefs", records=pairs, format="chosen_rejected")]),
    ):
        p = tmp_path / f"{name}-mix.yaml"
        p.write_text(yaml.safe_dump({"val_fraction": 0.1, "sources": sources}, sort_keys=False))
        mixes[name] = str(p)
    configs = {}
    for stage, data, seq, init in (("pretrain", {"mix": "data/raw/mix.yaml", "dir": "data/pretrain"}, 32, None),
                                   ("sft", {"dir": "data/sft"}, 64, "runs/the-long-run/final"),
                                   ("dpo", {"dir": "data/dpo"}, 64, "runs/sft/final")):
        cfg = {"stage": stage, "model": "goku-test", "tokenizer": "tokenizer/goku.json", "data": data,
               "train": {"out_dir": f"runs/{stage}", "seq_len": seq, "global_batch_size": 8, "micro_batch_size": 8,
                         "epochs": 1}}
        if init:
            cfg["init_from"] = init
        p = tmp_path / f"{stage}.yaml"
        p.write_text(yaml.safe_dump(cfg, sort_keys=False))
        configs[stage] = str(p)
    return dict(pretrain_config=configs["pretrain"], sft_config=configs["sft"], dpo_config=configs["dpo"],
                pretrain_mix=mixes["pretrain"], sft_mix=mixes["sft"], dpo_mix=mixes["dpo"])


def _stamps(root):
    out = {}
    for d, _, files in os.walk(root):
        for f in files:
            p = os.path.join(d, f)
            if p != os.path.join("data", "raw", "mix.yaml"):  # rewritten each time, unchanged
                out[p] = os.stat(p).st_mtime_ns
    return out


def test_one_command_makes_every_dataset_the_training_configs_read(tmp_path, monkeypatch, capsys):
    paths = _setup(tmp_path)
    monkeypatch.chdir(tmp_path)
    make_datasets(gb=0.0004, workers=2, docs=2000, part_mb=0.05, **paths)
    out = capsys.readouterr().out

    assert GokuTokenizer("tokenizer/goku.json").vocab_size <= 4096  # the model's vocabulary
    tokens, how = tokens_for_run(RunConfig.load(paths["pretrain_config"]))
    assert tokens > 0 and "prepared" in how
    for d in ("data/sft", "data/dpo"):
        assert json.load(open(os.path.join(d, "info.json")))["seq_len"] == 64
    assert "torchrun" in out and "--set init_from=runs/pretrain/final" in out  # chat training starts from this run

    before = _stamps("data") | _stamps("tokenizer")
    make_datasets(gb=0.0004, workers=2, docs=2000, part_mb=0.05, **paths)
    again = capsys.readouterr().out
    assert again.count("already") >= 7  # 2 downloads, the tokenizer, 2 prepared sources, chat, preferences
    assert _stamps("data") | _stamps("tokenizer") == before


def test_the_training_configs_must_share_one_tokenizer(tmp_path, monkeypatch):
    paths = _setup(tmp_path)
    monkeypatch.chdir(tmp_path)
    cfg = yaml.safe_load(open(paths["sft_config"]))
    cfg["tokenizer"] = "tokenizer/other.json"
    open(paths["sft_config"], "w").write(yaml.safe_dump(cfg))
    with pytest.raises(ValueError, match="tokenizer/other.json"):
        make_datasets(gb=0.0004, **paths)
    assert not os.path.exists("data")  # stopped before downloading anything
