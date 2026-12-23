import os
import subprocess
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CONFIGS = os.path.join(ROOT, "goku_llm", "configs")


def cli(*args, cwd=None, stdin=None, check=True):
    env = dict(os.environ, PYTHONPATH=ROOT, OMP_NUM_THREADS="2")
    r = subprocess.run([sys.executable, "-m", "goku_llm", *args], cwd=cwd, env=env, input=stdin,
                       capture_output=True, text=True, timeout=600)
    if check and r.returncode != 0:
        raise AssertionError(f"goku_llm {' '.join(args)} failed:\n{r.stdout}\n{r.stderr}")
    return r


def test_help_lists_every_stage():
    out = cli("--help").stdout
    for cmd in ("tokenizer", "prepare", "pretrain", "sft", "dpo", "chat", "serve", "export", "estimate", "eval"):
        assert cmd in out


def test_estimate_for_the_10b_config():
    out = cli("estimate", "--config", os.path.join(CONFIGS, "pretrain-10b.yaml"), "--gpus", "8", "--dry-run",
              cwd=ROOT).stdout
    assert "10.13B" in out and "dry run: OK" in out


def test_estimate_warns_when_gpus_are_too_small():
    out = cli("estimate", "--model", "goku-10b", "--gpus", "2", "--gpu", "rtx4090").stdout
    assert "WARNING" in out


@pytest.mark.parametrize("name", ["pretrain-10b", "sft-10b", "dpo-10b", "test/pretrain", "test/sft", "test/dpo"])
def test_shipped_configs_load(name):
    from goku_llm.config import RunConfig

    c = RunConfig.load(os.path.join(CONFIGS, name + ".yaml"))
    assert c.train.seq_len <= c.model.max_seq_len


def test_whole_pipeline_through_the_command_line(tmp_path):
    d = str(tmp_path)
    cfg = lambda n: os.path.join(CONFIGS, n)  # noqa: E731
    cli("sample-data", "--out", "data/sample", cwd=d)
    cli("tokenizer", "--data", cfg("data/sample-pretrain.yaml"), "--vocab-size", "4096", "--docs", "3000",
        "--out", "tokenizer/sample.json", cwd=d)
    cli("prepare", "--data", cfg("data/sample-pretrain.yaml"), "--tokenizer", "tokenizer/sample.json",
        "--out", "data/sample/pretrain", cwd=d)
    mix = "data.mix=" + cfg("data/sample-pretrain.yaml")  # configs use repo-root paths; this test runs elsewhere
    cli("pretrain", "--config", cfg("test/pretrain.yaml"), "--set", mix, "--set", "train.total_steps=12",
        "--set", "train.eval_every=6", "--set", "train.sample_every=12", cwd=d)
    cli("prepare-sft", "--data", cfg("data/sample-sft.yaml"), "--tokenizer", "tokenizer/sample.json",
        "--out", "data/sample/sft", "--seq-len", "128", cwd=d)
    cli("sft", "--config", cfg("test/sft.yaml"), "--set", "train.epochs=0", "--set", "train.total_steps=8", cwd=d)
    cli("prepare-dpo", "--data", cfg("data/sample-dpo.yaml"), "--tokenizer", "tokenizer/sample.json",
        "--out", "data/sample/dpo", "--seq-len", "128", cwd=d)
    out = cli("dpo", "--config", cfg("test/dpo.yaml"), "--set", "train.epochs=0", "--set", "train.total_steps=4",
              cwd=d).stdout
    assert "finished: model saved to runs/test-dpo/final" in out

    smoke = cli("pretrain", "--config", cfg("test/pretrain.yaml"), "--set", mix, "--smoke", cwd=d).stdout
    assert "checkpoint round-trip OK" in smoke

    ev = cli("eval", "--model", "runs/test/final", "--data", cfg("data/sample-pretrain.yaml"),
             "--data-dir", "data/sample/pretrain", "--batches", "2", cwd=d).stdout
    assert "perplexity" in ev

    chat = cli("chat", "--model", "runs/test-dpo/final", "--temperature", "0", "--max-new-tokens", "8", cwd=d,
               stdin="What is the capital of Japan?\n/reset\n/quit\n").stdout
    assert "goku>" in chat and "conversation cleared" in chat

    cli("export", "--model", "runs/test-dpo/final", "--out", "exports/test", cwd=d)
    assert os.path.exists(os.path.join(d, "exports/test/model.safetensors"))

    bad = cli("sft", "--config", cfg("test/pretrain.yaml"), cwd=d, check=False)
    assert bad.returncode != 0 and "is a pretrain config" in bad.stderr
