import json
import math
import os
import socket

import pytest
import torch
import torch.multiprocessing as mp

from goku_llm.config import RunConfig
from goku_llm.generate import generate
from goku_llm.load import load_model
from goku_llm.train.trainer import SpikeGuard, TrainingDiverged, run_training

from .pipeline import build, write_config


@pytest.fixture(scope="module")
def tmp(tmp_path_factory):
    d = tmp_path_factory.mktemp("pipe")
    build(d)
    return d


def losses(history):
    return [h["loss"] for h in history]


def test_pretraining_learns(tmp):
    hist = run_training(RunConfig.load(write_config(tmp, "pretrain", "pre_a", total_steps=40)))
    assert len(hist) == 40
    first, last = sum(losses(hist)[:3]) / 3, sum(losses(hist)[-3:]) / 3
    assert last < first - 1.5, (first, last)
    out = tmp / "pre_a"
    assert (out / "final" / "config.json").exists() and (out / "final" / "tokenizer.json").exists()
    metrics = [json.loads(l) for l in open(out / "metrics.jsonl")]
    assert any("val/web" in m for m in metrics)
    kept = sorted(os.listdir(out / "checkpoints"))
    assert kept == ["step_000000030", "step_000000040"]  # keep_last=2


def test_resume_reproduces_uninterrupted_run(tmp):
    full = run_training(RunConfig.load(write_config(tmp, "pretrain", "pre_full", total_steps=20)))
    cfg = RunConfig.load(write_config(tmp, "pretrain", "pre_crash", total_steps=20))
    first = run_training(cfg, stop_after=10)
    assert len(first) == 10
    second = run_training(cfg)  # resumes from step 10
    assert [h["step"] for h in second] == list(range(11, 21))
    assert losses(first) + losses(second) == pytest.approx(losses(full), rel=1e-6, abs=1e-6)


def _worker(rank, world, port, cfg_path, q):
    os.environ.update(MASTER_ADDR="127.0.0.1", MASTER_PORT=str(port), RANK=str(rank), WORLD_SIZE=str(world),
                      LOCAL_RANK=str(rank))
    torch.set_num_threads(1)
    hist = run_training(RunConfig.load(cfg_path))
    if rank == 0:
        q.put(losses(hist))


def _free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def test_two_gpus_match_one_gpu(tmp):
    one = losses(run_training(RunConfig.load(write_config(tmp, "pretrain", "pre_one", total_steps=8, eval_every=0,
                                                          sample_every=0))))
    path = write_config(tmp, "pretrain", "pre_two", total_steps=8, eval_every=0, sample_every=0)
    ctx = mp.get_context("spawn")
    q = ctx.SimpleQueue()
    port = _free_port()
    procs = [ctx.Process(target=_worker, args=(r, 2, port, path, q)) for r in range(2)]
    for p in procs:
        p.start()
    for p in procs:
        p.join(timeout=300)
        assert p.exitcode == 0
    two = q.get()
    assert two == pytest.approx(one, rel=1e-4)


def test_sft_then_dpo_then_chat(tmp):
    pre = tmp / "pre_a" / "final"
    if not pre.exists():
        run_training(RunConfig.load(write_config(tmp, "pretrain", "pre_a", total_steps=40)))
    sft_cfg = RunConfig.load(write_config(tmp, "sft", "sft_a", total_steps=30, lr=1e-3))
    sft_cfg.init_from = str(pre)
    sft = run_training(sft_cfg)
    assert losses(sft)[-1] < losses(sft)[0]

    dpo_cfg = RunConfig.load(write_config(tmp, "dpo", "dpo_a", total_steps=12, lr=5e-4, global_batch_size=4,
                                          micro_batch_size=2, warmup_steps=2))
    dpo_cfg.init_from = str(tmp / "sft_a" / "final")
    dpo = run_training(dpo_cfg)
    assert all(math.isfinite(l) for l in losses(dpo))
    assert dpo[0]["loss"] == pytest.approx(math.log(2), abs=1e-4)  # policy == reference at the start
    assert dpo[-1]["loss"] < math.log(2)
    assert os.path.exists(tmp / "dpo_a" / "ref_logps_train.npy")

    model, tok = load_model(str(tmp / "dpo_a" / "final"))
    from goku_llm.data.conversations import encode_chat
    ids = encode_chat(tok, [{"role": "user", "content": "add 2 and 3"}], add_generation_prompt=True)
    out = generate(model, ids, max_new_tokens=12, temperature=0, stop_ids={tok.im_end_id})
    assert len(out) >= 1


def test_load_model_in_bfloat16(tmp):
    model, tok = load_model(str(tmp / "pre_a" / "final"), dtype=torch.bfloat16)
    assert model.embed_tokens.weight.dtype == torch.bfloat16
    ref, _ = load_model(str(tmp / "pre_a" / "final"))
    torch.testing.assert_close(model.embed_tokens.weight.float(), ref.embed_tokens.weight, rtol=1e-2, atol=1e-2)


def test_spike_guard():
    g = SpikeGuard(factor=1.5, window=10, min_history=3, max_consecutive=2)
    for l in (3.0, 2.9, 2.8):
        assert g.check(l, 1.0) == "ok"
    assert g.check(10.0, 1.0) == "spike"
    assert g.check(float("nan"), 1.0) == "nonfinite"
    with pytest.raises(TrainingDiverged):
        g.check(2.8, float("inf"))
    g2 = SpikeGuard(factor=1.5, window=10, min_history=3, max_consecutive=2)
    g2.load_state_dict(json.loads(json.dumps(g.state_dict())))
    assert g2.history == g.history


def test_validation_loss_is_pure_cross_entropy(tmp):
    """The z-loss term trains the model but must never leak into reported validation loss."""
    from goku_llm.eval import validation_loss

    cfg = RunConfig.load(write_config(tmp, "pretrain", "pre_z", total_steps=3, z_loss=1.0, eval_every=3,
                                      sample_every=0, eval_batches=2))
    run_training(cfg)
    logged = [json.loads(l) for l in open(tmp / "pre_z" / "metrics.jsonl") if "val/web" in l][-1]["val/web"]
    model, _ = load_model(str(tmp / "pre_z" / "final"))
    direct = validation_loss(model, cfg.data["mix"], cfg.data["dir"], seq_len=32, batches=2, batch_size=2)["web"]
    assert logged == pytest.approx(direct, rel=1e-5)


def _pretrain_task(tmp, **train):
    import types

    from goku_llm.tokenizer import GokuTokenizer
    from goku_llm.train.tasks import make_task

    cfg = RunConfig.load(write_config(tmp, "pretrain", "guard", **train))
    ctx = types.SimpleNamespace(rank=0, world=1, device=torch.device("cpu"))
    return make_task(cfg, GokuTokenizer(cfg.tokenizer), ctx)


def _prepared_tokens(tmp):
    return json.load(open(tmp / "pre" / "web" / "manifest.json"))["train_tokens"]


def test_pretrain_length_can_be_given_in_passes_over_the_data(tmp):
    task = _pretrain_task(tmp, total_steps=0, epochs=2)
    assert task.total_steps == math.ceil(2 * _prepared_tokens(tmp) / (8 * 32))
    assert task.warnings == []


def test_warns_when_the_data_would_be_repeated_more_than_four_times(tmp):
    task = _pretrain_task(tmp, total_steps=0, epochs=6)
    assert len(task.warnings) == 1 and "'web'" in task.warnings[0] and "6 times" in task.warnings[0]


def test_refuses_to_repeat_the_data_too_often(tmp):
    with pytest.raises(ValueError, match="max_data_passes"):
        _pretrain_task(tmp, total_steps=0, epochs=40)
    assert _pretrain_task(tmp, total_steps=0, epochs=40, max_data_passes=100).warnings  # a deliberate choice


def test_the_trainer_prints_task_warnings(tmp, capsys):
    run_training(RunConfig.load(write_config(tmp, "pretrain", "warned", total_steps=0, epochs=6, ckpt_every=0,
                                             eval_every=0, sample_every=0)), stop_after=1)
    assert "WARNING: source 'web' will be read about 6 times" in capsys.readouterr().out
