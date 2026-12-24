import json
import os
import subprocess
import sys
import textwrap
import time

import pytest
import yaml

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
    listed = {line.split()[0] for line in out.splitlines() if line.startswith("  ")}
    assert {"make-datasets", "download", "tokenizer", "prepare", "pretrain", "sft", "dpo", "chat", "serve", "export",
            "estimate", "eval"} <= listed
    assert "--gb" in cli("make-datasets", "--help").stdout


def test_estimate_for_the_10b_config():
    out = cli("estimate", "--config", os.path.join(CONFIGS, "pretrain-10b.yaml"), "--gpus", "8", "--dry-run",
              cwd=ROOT).stdout
    assert "10.13B" in out and "dry run: OK" in out


def test_estimate_warns_when_gpus_are_too_small():
    out = cli("estimate", "--model", "goku-10b", "--gpus", "2", "--gpu", "rtx4090").stdout
    assert "WARNING" in out


@pytest.mark.parametrize("name", ["pretrain-10b", "pretrain-10b-10gb", "sft-10b", "dpo-10b", "test/pretrain",
                                  "test/sft", "test/dpo"])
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


def test_download_through_the_command_line(tmp_path):
    pytest.importorskip("datasets")
    hub = tmp_path / "hub"
    hub.mkdir()
    (hub / "a.jsonl").write_text("".join(json.dumps({"text": f"document number {i}"}) + "\n" for i in range(50)))
    mix = tmp_path / "mix.yaml"
    mix.write_text(yaml.safe_dump({"sources": [{"name": "web", "hf_dataset": "json", "hf_data_dir": str(hub)}]}))
    out = cli("download", "--data", str(mix), "--gb", "0", "--out", "data/raw", cwd=str(tmp_path)).stdout
    assert "50 records (the whole dataset)" in out
    assert yaml.safe_load(open(tmp_path / "data" / "raw" / "mix.yaml"))["sources"][0]["files"] == [
        "data/raw/web/part-*.jsonl"]


def _run_config(tmp_path, stage="pretrain", **train):
    from goku_llm.config import RunConfig

    (tmp_path / "a.jsonl").write_text("x" * 44_000)
    mix = tmp_path / "mix.yaml"
    mix.write_text(yaml.safe_dump({"sources": [{"name": "web", "files": [str(tmp_path / "a.jsonl")]}]}))
    data = {"mix": str(mix), "dir": str(tmp_path / "pre")} if stage == "pretrain" else {"dir": str(tmp_path / "pre")}
    cfg = tmp_path / "run.yaml"
    cfg.write_text(yaml.safe_dump({"stage": stage, "model": "goku-test", "tokenizer": "t.json", "data": data,
                                   "train": {"seq_len": 128, **train}}))
    return RunConfig.load(str(cfg))


def test_estimate_counts_the_tokens_of_a_run_measured_in_passes(tmp_path):
    from goku_llm.estimate import BYTES_PER_TOKEN, tokens_for_run

    run = _run_config(tmp_path, epochs=2)
    tokens, how = tokens_for_run(run)
    assert tokens == pytest.approx(2 * 44_000 / BYTES_PER_TOKEN) and "exact once prepared" in how
    os.makedirs(tmp_path / "pre" / "web")
    json.dump({"train_tokens": 12_345}, open(tmp_path / "pre" / "web" / "manifest.json", "w"))
    assert tokens_for_run(run) == (2 * 12_345, "train.epochs x the prepared tokens")


def test_estimate_of_a_chat_run_uses_its_prepared_data(tmp_path):
    from goku_llm.estimate import tokens_for_run

    run = _run_config(tmp_path, stage="sft", epochs=3)
    tokens, how = tokens_for_run(run)
    assert tokens is None and "prepare-sft" in how
    os.makedirs(tmp_path / "pre")
    json.dump({"train_rows": 1000}, open(tmp_path / "pre" / "info.json", "w"))
    assert tokens_for_run(run)[0] == 3 * 1000 * 128


def test_estimate_refuses_to_guess_a_run_length(tmp_path):
    run_path = tmp_path / "run.yaml"
    _run_config(tmp_path, stage="sft", epochs=1)
    r = cli("estimate", "--config", str(run_path), check=False)
    assert r.returncode != 0 and "--tokens" in r.stderr


def test_estimate_explains_a_mix_that_is_not_downloaded_yet(tmp_path):
    r = cli("estimate", "--config", os.path.join(CONFIGS, "pretrain-10b-10gb.yaml"), cwd=str(tmp_path), check=False)
    assert r.returncode != 0 and "run `download` first" in r.stderr and "Traceback" not in r.stderr


def test_a_data_command_ends_even_if_a_library_thread_is_still_busy(tmp_path):
    # Arrow can still be reading a closed Hugging Face file on its own threads when a command ends, and on Python
    # 3.13 waiting for those threads at exit never ends. A thread that never ends stands in for them here.
    script = tmp_path / "busy.py"
    script.write_text(textwrap.dedent("""
        import threading, time
        from goku_llm import __main__ as m

        def download(argv):
            threading.Thread(target=time.sleep, args=(600,)).start()
            print("the data is saved", flush=True)

        m.COMMANDS["download"] = download
        m.main(["download"])
    """))
    t = time.time()
    r = subprocess.run([sys.executable, str(script)], env=dict(os.environ, PYTHONPATH=ROOT), capture_output=True,
                       text=True, timeout=120)
    assert (r.returncode, r.stdout.strip()) == (0, "the data is saved") and time.time() - t < 60


def test_a_data_command_that_fails_still_says_why_and_how_it_ended(tmp_path):
    r = cli("download", "--data", str(tmp_path / "missing.yaml"), "--out", str(tmp_path / "raw"), check=False)
    assert r.returncode == 1 and "missing.yaml" in r.stderr
    assert cli("download", check=False).returncode == 2  # a usage mistake, as argparse reports it
