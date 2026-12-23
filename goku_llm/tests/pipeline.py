"""Build a complete miniature pipeline (tokenizer, data, configs) in a temp directory."""
import json
import os
import random

import yaml

from goku_llm.data.prepare import prepare_dpo, prepare_pretrain, prepare_sft

from .helpers import corpus, make_tokenizer

TINY_MODEL = dict(vocab_size=512, dim=64, n_layers=2, n_heads=4, n_kv_heads=2, head_dim=16, ffn_dim=128,
                  max_seq_len=64, rope_theta=10000.0, tie_embeddings=True)


def build(tmp, n_docs=400):
    tmp = str(tmp)
    tok = make_tokenizer(__import__("pathlib").Path(tmp))
    with open(os.path.join(tmp, "docs.jsonl"), "w") as f:
        for t in corpus(n_docs, seed=1):
            f.write(json.dumps({"text": t}) + "\n")
    mix = os.path.join(tmp, "mix.yaml")
    yaml.safe_dump({"sources": [{"name": "web", "files": [os.path.join(tmp, "docs.jsonl")], "weight": 1.0,
                                 "val_tokens": 2000}]}, open(mix, "w"))
    prepare_pretrain(mix, tok, os.path.join(tmp, "pre"))

    rng = random.Random(0)
    with open(os.path.join(tmp, "chat.jsonl"), "w") as f:
        for i in range(80):
            a, b = rng.randint(1, 9), rng.randint(1, 9)
            f.write(json.dumps({"messages": [{"role": "user", "content": f"add {a} and {b}"},
                                             {"role": "assistant", "content": f"{a} + {b} = {a + b}"}]}) + "\n")
    sft_mix = os.path.join(tmp, "sft.yaml")
    yaml.safe_dump({"val_fraction": 0.1, "sources": [
        {"name": "chat", "files": [os.path.join(tmp, "chat.jsonl")], "format": "messages"},
        {"name": "identity", "generator": "identity", "count": 20}]}, open(sft_mix, "w"))
    prepare_sft(sft_mix, tok, os.path.join(tmp, "sft"), seq_len=32)

    with open(os.path.join(tmp, "prefs.jsonl"), "w") as f:
        for i in range(48):
            a, b = rng.randint(1, 9), rng.randint(1, 9)
            p = {"role": "user", "content": f"add {a} and {b}"}
            f.write(json.dumps({"chosen": [p, {"role": "assistant", "content": f"{a} + {b} = {a + b}"}],
                                "rejected": [p, {"role": "assistant", "content": "the cat sat"}]}) + "\n")
    dpo_mix = os.path.join(tmp, "dpo.yaml")
    yaml.safe_dump({"val_fraction": 0.25, "sources": [
        {"name": "prefs", "files": [os.path.join(tmp, "prefs.jsonl")], "format": "chosen_rejected"}]},
        open(dpo_mix, "w"))
    prepare_dpo(dpo_mix, tok, os.path.join(tmp, "dpo"), seq_len=32)
    return tok


def write_config(tmp, stage, out, **train):
    tmp = str(tmp)
    t = dict(out_dir=os.path.join(tmp, out), seq_len=32, global_batch_size=8, micro_batch_size=2, total_steps=30,
             lr=3e-3, warmup_steps=5, decay_fraction=0.2, dtype="float32", compile=False,
             activation_checkpointing=True, log_every=5, eval_every=10, eval_batches=2, sample_every=15,
             sample_tokens=8, ckpt_every=10, keep_last=2, keep_every=0, spike_factor=0.0)
    t.update(train)
    cfg = {"stage": stage, "model": TINY_MODEL, "tokenizer": os.path.join(tmp, "tok.json"), "train": t}
    if stage == "pretrain":
        cfg["data"] = {"mix": os.path.join(tmp, "mix.yaml"), "dir": os.path.join(tmp, "pre")}
    elif stage == "sft":
        cfg["data"] = {"dir": os.path.join(tmp, "sft")}
    else:
        cfg["data"] = {"dir": os.path.join(tmp, "dpo")}
        cfg["dpo"] = {"beta": 0.1}
    path = os.path.join(tmp, f"{out}.yaml")
    yaml.safe_dump(cfg, open(path, "w"))
    return path
