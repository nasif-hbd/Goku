"""Text generation with a key/value cache and the usual sampling controls."""

from __future__ import annotations

from collections.abc import Callable, Iterable

import torch

from .model import KVCache, Transformer


def _sample(logits: torch.Tensor, history: list[int], temperature: float, top_p: float, top_k: int,
            repetition_penalty: float, gen: torch.Generator | None) -> int:
    logits = logits.float().clone()
    if repetition_penalty != 1.0 and history:
        idx = torch.tensor(sorted(set(history)), device=logits.device)
        vals = logits[idx]
        logits[idx] = torch.where(vals > 0, vals / repetition_penalty, vals * repetition_penalty)
    if temperature <= 0:
        return int(logits.argmax())
    logits = logits / temperature
    if top_k > 0:
        kth = torch.topk(logits, min(top_k, logits.numel())).values[-1]
        logits[logits < kth] = float("-inf")
    probs = torch.softmax(logits, dim=-1)
    if 0 < top_p < 1:
        sorted_p, order = probs.sort(descending=True)
        drop = sorted_p.cumsum(-1) - sorted_p > top_p  # keep the smallest set reaching top_p
        sorted_p[drop] = 0
        probs = torch.zeros_like(probs).scatter(0, order, sorted_p)
        probs = probs / probs.sum()
    return int(torch.multinomial(probs.cpu(), 1, generator=gen))


@torch.no_grad()
def generate(model: Transformer, prompt_ids: list[int], max_new_tokens: int = 256, temperature: float = 0.7,
             top_p: float = 0.9, top_k: int = 0, repetition_penalty: float = 1.0, stop_ids: Iterable[int] = (),
             seed: int | None = None, cache_dtype: torch.dtype | None = None,
             sync: Callable[[int], int] | None = None, on_token: Callable[[int], None] | None = None) -> list[int]:
    """Generate up to ``max_new_tokens`` after ``prompt_ids``; returns the new tokens (including a stop token).

    ``sync`` lets every GPU of a sharded model agree on each chosen token, so they all run the same steps.
    """
    max_len = model.cfg.max_seq_len
    max_new_tokens = min(max_new_tokens, max_len - 1)
    prompt_ids = list(prompt_ids)[-(max_len - max_new_tokens):]
    if not prompt_ids:
        raise ValueError("empty prompt")
    stop = set(stop_ids)
    device = model.embed_tokens.weight.device
    dtype = cache_dtype or model.embed_tokens.weight.dtype
    cfg = model.cfg
    cache = KVCache(cfg.n_layers, 1, cfg.n_kv_heads, len(prompt_ids) + max_new_tokens, cfg.head_dim, device, dtype)
    gen = torch.Generator().manual_seed(seed) if seed is not None else None

    logits = model(torch.tensor([prompt_ids], device=device), kv_cache=cache, start_pos=0)[0, -1]
    pos = len(prompt_ids)
    history = list(prompt_ids)
    out: list[int] = []
    for _ in range(max_new_tokens):
        nxt = _sample(logits, history, temperature, top_p, top_k, repetition_penalty, gen)
        if sync is not None:
            nxt = sync(nxt)
        out.append(nxt)
        history.append(nxt)
        if on_token is not None:
            on_token(nxt)
        if nxt in stop or len(out) == max_new_tokens:
            break
        logits = model(torch.tensor([[nxt]], device=device), kv_cache=cache, start_pos=pos)[0, -1]
        pos += 1
    return out
