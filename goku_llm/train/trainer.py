"""The training loop shared by pretraining, chat fine-tuning (SFT) and preference tuning (DPO).

Launch with torchrun for one or many GPUs:

    torchrun --nproc_per_node 8 -m goku_llm pretrain --config goku_llm/configs/pretrain-10b.yaml

For several nodes, run the same command on each node with --nnodes, --node_rank
and --rdzv_endpoint (see the README).
"""

from __future__ import annotations

import json
import math
import os
import signal
import statistics
import time
from collections import deque

import torch
import torch.distributed as dist

from ..config import RunConfig, save_json
from ..estimate import flops_per_token
from ..generate import generate
from ..tokenizer import GokuTokenizer
from . import dist as gdist
from .checkpoint import Checkpointer, load_model_weights, param_checksum, save_model
from .schedule import lr_at
from .tasks import make_task


class TrainingDiverged(RuntimeError):
    pass


class SpikeGuard:
    """Skips updates from steps with a non-finite or spiking loss, and stops a run that keeps doing it."""

    def __init__(self, factor: float, window: int, min_history: int, max_consecutive: int):
        self.factor, self.min_history, self.max_consecutive = factor, min_history, max_consecutive
        self.history: deque[float] = deque(maxlen=window)
        self.consecutive = 0
        self.total_skipped = 0

    def check(self, loss: float, grad_norm: float) -> str:
        if not (math.isfinite(loss) and math.isfinite(grad_norm)):
            verdict = "nonfinite"
        elif self.factor > 0 and len(self.history) >= self.min_history and \
                loss > self.factor * statistics.median(self.history):
            verdict = "spike"
        else:
            verdict = "ok"
        if verdict == "ok":
            self.history.append(loss)
            self.consecutive = 0
        else:
            self.consecutive += 1
            self.total_skipped += 1
            if self.consecutive > self.max_consecutive:
                raise TrainingDiverged(
                    f"{self.consecutive} steps in a row were skipped ({verdict}). The run has diverged: resume from "
                    "an earlier checkpoint (delete the later step_* directories) with a lower train.lr.")
        return verdict

    def state_dict(self) -> dict:
        return {"history": list(self.history), "total_skipped": self.total_skipped}

    def load_state_dict(self, s: dict) -> None:
        self.history.extend(s.get("history", []))
        self.total_skipped = int(s.get("total_skipped", 0))


class _Stopper:
    """Turns SIGTERM/SIGUSR1 (preemption, scancel, docker stop) into 'save a checkpoint and exit cleanly'."""

    def __init__(self):
        self.requested = False
        self._old = {}
        for sig in (signal.SIGTERM, signal.SIGUSR1):
            try:
                self._old[sig] = signal.signal(sig, self._handle)
            except ValueError:  # not the main thread
                pass

    def _handle(self, *_):
        self.requested = True

    def restore(self):
        for sig, h in self._old.items():
            signal.signal(sig, h)


def _fmt_eta(seconds: float) -> str:
    if not math.isfinite(seconds):
        return "?"
    d, rem = divmod(int(seconds), 86400)
    h, rem = divmod(rem, 3600)
    return f"{d}d {h}h" if d else f"{h}h {rem // 60}m"


def run_training(cfg: RunConfig, stop_after: int | None = None, smoke: bool = False) -> list[dict]:
    """Train one stage. Resumes automatically from the latest checkpoint in ``train.out_dir``.

    Returns this invocation's per-step records (identical on every rank).
    """
    t = cfg.train
    ctx = gdist.setup(t.hsdp_shard_size)
    stopper = _Stopper()
    wandb_run = None
    try:
        torch.manual_seed(t.seed)
        tok = GokuTokenizer(cfg.tokenizer)
        if tok.vocab_size > cfg.model.vocab_size:
            raise ValueError(f"tokenizer has {tok.vocab_size} tokens but model.vocab_size is {cfg.model.vocab_size}")
        if t.seq_len > cfg.model.max_seq_len:
            raise ValueError(f"train.seq_len {t.seq_len} exceeds model.max_seq_len {cfg.model.max_seq_len}")
        task = make_task(cfg, tok, ctx)
        total = task.total_steps
        model = gdist.build_model(cfg.model, t, ctx)
        opt = gdist.make_optimizer(model, t, ctx.device)
        ckpt = Checkpointer(os.path.join(t.out_dir, "checkpoints"), t.keep_last, t.keep_every, ctx.is_main,
                            ctx.barrier)
        guard = SpikeGuard(t.spike_factor, t.spike_window, t.spike_min_history, t.max_consecutive_skips)
        cdtype = gdist.compute_dtype(t)
        log = _Logger(t.out_dir, ctx.is_main)

        start = 0
        latest = ckpt.latest()
        if latest:
            ckpt.load(latest, model, opt)
            with open(os.path.join(latest, "meta.json")) as f:
                meta = json.load(f)
            start = int(meta["step"])
            task.load_state_dict(meta.get("task", {}))
            guard.load_state_dict(meta.get("guard", {}))
            log.info(f"resumed from {latest} (step {start})")
        elif cfg.init_from:
            load_model_weights(model, cfg.init_from)
            log.info(f"initialised weights from {cfg.init_from}")
        task.prepare(model, resumed=bool(latest))

        if ctx.is_main:
            os.makedirs(t.out_dir, exist_ok=True)
            save_json(cfg.to_dict(), os.path.join(t.out_dir, "config.json"))
            if t.wandb_project:
                import wandb

                wandb_run = wandb.init(project=t.wandb_project, config=cfg.to_dict(), resume="allow",
                                       id=os.path.basename(os.path.abspath(t.out_dir)))
        n_params = sum(p.numel() for p in model.parameters())
        log.info(f"stage={cfg.stage} params={n_params / 1e6:,.1f}M gpus={ctx.world} device={ctx.device.type} "
                 f"steps={total} global_batch={t.global_batch_size} {task.unit}/step "
                 f"micro_batch={t.micro_batch_size} seq_len={t.seq_len} dtype={t.dtype}")
        for w in task.warnings:
            log.info(f"WARNING: {w}")
        fpt = flops_per_token(cfg.model, t.seq_len)

        def sync(tok_id: int) -> int:
            x = torch.tensor([tok_id], device=ctx.device)
            dist.broadcast(x, src=0)
            return int(x.item())

        def meta_for(step: int) -> dict:
            return {"step": step, "stage": cfg.stage, "task": task.state_dict(), "guard": guard.state_dict(),
                    "time": time.time()}

        history: list[dict] = []
        model.train()
        step_time_ema = None
        t_last = time.perf_counter()
        tokens_since = 0
        for step in range(start + 1, total + 1):
            if stop_after is not None and step > stop_after:
                break
            lr = lr_at(step, total, t)
            for g in opt.param_groups:
                g["lr"] = lr
            t0 = time.perf_counter()
            mbs = task.micro_batches(step)
            counts = gdist.all_reduce_sum([sum(mb["count"] for mb in mbs), sum(mb["n_tokens"] for mb in mbs)],
                                          ctx.device)
            global_count, step_tokens = float(counts[0]), float(counts[1])
            sums = None
            for mb in mbs:
                loss_sum, report_sum, extra = task.loss(model, mb)
                (loss_sum * (ctx.world / max(global_count, 1.0))).backward()
                vals = torch.stack([report_sum.detach().double(), *[v.detach().double() for v in extra.values()]])
                sums = vals if sums is None else sums + vals
            dist.all_reduce(sums)
            loss = float(sums[0]) / max(global_count, 1.0)
            extras = {k: float(v) / max(global_count, 1.0) for k, v in zip(extra.keys(), sums[1:])}
            gn = torch.nn.utils.clip_grad_norm_(model.parameters(), t.grad_clip if t.grad_clip > 0 else float("inf"),
                                                foreach=True)
            grad_norm = float(gn.full_tensor() if hasattr(gn, "full_tensor") else gn)
            verdict = guard.check(loss, grad_norm)
            if verdict == "ok":
                opt.step()
            opt.zero_grad(set_to_none=True)

            dt = time.perf_counter() - t0
            step_time_ema = dt if step_time_ema is None else 0.9 * step_time_ema + 0.1 * dt
            tokens_since += step_tokens
            rec = {"step": step, "loss": loss, "lr": lr, "grad_norm": grad_norm, "skipped": verdict != "ok",
                   **extras}
            history.append(rec)

            if verdict != "ok" or step % t.log_every == 0 or step == total or step == start + 1:
                now = time.perf_counter()
                tps = tokens_since / max(now - t_last, 1e-9)
                t_last, tokens_since = now, 0
                rec["tokens_per_sec"] = tps
                rec["mfu"] = tps * fpt / (t.gpu_peak_tflops * 1e12 * ctx.world) if ctx.device.type == "cuda" else 0.0
                gpu_txt = ""
                if ctx.device.type == "cuda":
                    gpu_txt = f" | mfu {rec['mfu']:.1%} | mem {torch.cuda.max_memory_allocated() / 1e9:.1f}GB"
                extra_txt = "".join(f" | {k} {v:.3f}" for k, v in extras.items())
                log.info(f"step {step}/{total} | loss {loss:.4f}{extra_txt} | lr {lr:.2e} | gnorm {grad_norm:.2f} | "
                         f"tok/s {tps:,.0f}{gpu_txt} | eta {_fmt_eta((total - step) * step_time_ema)}"
                         + (f" | SKIPPED ({verdict})" if verdict != "ok" else ""))
                log.metrics(rec, wandb_run)

            pause_start = time.perf_counter()  # eval, samples and checkpoints are kept out of tokens/s
            if t.eval_every and (step % t.eval_every == 0 or step == total):
                model.eval()
                ev = task.evaluate(model)
                model.train()
                if ev:
                    log.info(f"eval step {step}: " + " | ".join(f"{k} {v:.4f}" for k, v in ev.items()))
                    log.metrics({"step": step, **ev}, wandb_run)

            if t.sample_every and t.sample_prompts and (step % t.sample_every == 0 or step == total):
                _samples(model, task, tok, t, cdtype, sync, log, step)

            stop_now = _agree(stopper.requested, ctx.device)
            if (t.ckpt_every and step % t.ckpt_every == 0) or step == total or stop_now or step == stop_after:
                before = param_checksum(model) if smoke else None
                path = ckpt.save(step, model, opt, meta_for(step))
                log.info(f"saved checkpoint {path}")
                if smoke:
                    ckpt.load(path, model, opt)
                    after = param_checksum(model)
                    ok = abs(before - after) <= 1e-6 * max(1.0, abs(before))
                    log.info(f"smoke: checkpoint round-trip {'OK' if ok else 'MISMATCH'} ({before:.6g} vs {after:.6g})")
                    if not ok:
                        raise RuntimeError("checkpoint round-trip mismatch")
            if stop_now:
                log.info("stop requested: checkpoint saved, exiting")
                return history
            t_last += time.perf_counter() - pause_start

        if history and history[-1]["step"] == total:
            final = os.path.join(t.out_dir, "final")
            save_model(final, model, meta_for(total), ctx.is_main, ctx.barrier)
            if ctx.is_main:
                save_json({"model": cfg.model.to_dict(), "stage": cfg.stage, "tokenizer": "tokenizer.json"},
                          os.path.join(final, "config.json"))
                tok.save(final)
            ctx.barrier()
            log.info(f"finished: model saved to {final}")
        return history
    finally:
        stopper.restore()
        if wandb_run is not None:
            wandb_run.finish()
        ctx.close()


def _agree(flag: bool, device) -> bool:
    x = torch.tensor([1.0 if flag else 0.0], device=device)
    dist.all_reduce(x, op=dist.ReduceOp.MAX)
    return bool(x.item() > 0)


def _samples(model, task, tok, t, cdtype, sync, log, step) -> None:
    model.eval()
    stance = torch.compiler.set_stance("force_eager") if hasattr(torch.compiler, "set_stance") else None
    try:
        if stance is not None:
            stance.__enter__()
        for prompt in t.sample_prompts:
            ids = task.sample_prompt(prompt)
            out = generate(model, ids, max_new_tokens=t.sample_tokens, temperature=0.0, cache_dtype=cdtype,
                           sync=sync, stop_ids={tok.im_end_id, tok.eos_id})
            log.info(f"sample step {step}: {prompt!r} -> {tok.decode(out)!r}")
    finally:
        if stance is not None:
            stance.__exit__(None, None, None)
        model.train()


class _Logger:
    def __init__(self, out_dir: str, is_main: bool):
        self.is_main = is_main
        self.path = os.path.join(out_dir, "metrics.jsonl")
        if is_main:
            os.makedirs(out_dir, exist_ok=True)

    def info(self, msg: str) -> None:
        if self.is_main:
            print(f"[goku {time.strftime('%H:%M:%S')}] {msg}", flush=True)

    def metrics(self, rec: dict, wandb_run=None) -> None:
        if not self.is_main:
            return
        with open(self.path, "a") as f:
            f.write(json.dumps(rec) + "\n")
        if wandb_run is not None:
            wandb_run.log({k: v for k, v in rec.items() if k != "step"}, step=rec["step"])
