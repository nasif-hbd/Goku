"""The Goku transformer.

A decoder-only, pre-norm transformer: RMSNorm, rotary position embeddings,
grouped-query attention with QK-norm, and SwiGLU feed-forward layers.

Module and parameter names deliberately match Hugging Face's
``Qwen3ForCausalLM`` (minus its leading ``model.``), so exporting is a rename
and the exported model runs in Transformers, vLLM and llama.cpp unchanged.
"""

from __future__ import annotations

import zlib

import torch
import torch.nn.functional as F
from torch import nn
from torch.utils.checkpoint import checkpoint

from .config import ModelConfig


class RMSNorm(nn.Module):
    def __init__(self, dim: int, eps: float):
        super().__init__()
        self.eps = eps
        self.weight = nn.Parameter(torch.ones(dim))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        dtype = x.dtype
        x = x.float()
        x = x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + self.eps)
        return self.weight * x.to(dtype)


def rope_cos_sin(head_dim: int, max_len: int, theta: float, device=None) -> tuple[torch.Tensor, torch.Tensor]:
    inv_freq = 1.0 / (theta ** (torch.arange(0, head_dim, 2, dtype=torch.int64, device=device).float() / head_dim))
    t = torch.arange(max_len, dtype=torch.float32, device=device)
    freqs = torch.outer(t, inv_freq)
    emb = torch.cat([freqs, freqs], dim=-1)
    return emb.cos(), emb.sin()


def _rotate_half(x: torch.Tensor) -> torch.Tensor:
    x1, x2 = x.chunk(2, dim=-1)
    return torch.cat([-x2, x1], dim=-1)


def apply_rope(x: torch.Tensor, cos: torch.Tensor, sin: torch.Tensor) -> torch.Tensor:
    """x: (B, H, T, D); cos/sin: (T, D). Computed in float32."""
    dtype = x.dtype
    x = x.float()
    return (x * cos + _rotate_half(x) * sin).to(dtype)


class KVCache:
    """Preallocated key/value cache for incremental decoding."""

    def __init__(self, n_layers: int, batch_size: int, n_kv_heads: int, max_len: int, head_dim: int,
                 device, dtype):
        shape = (batch_size, n_kv_heads, max_len, head_dim)
        self.k = [torch.zeros(shape, device=device, dtype=dtype) for _ in range(n_layers)]
        self.v = [torch.zeros(shape, device=device, dtype=dtype) for _ in range(n_layers)]
        self.max_len = max_len

    @classmethod
    def for_model(cls, model: "Transformer", batch_size: int, max_len: int | None = None) -> "KVCache":
        cfg = model.cfg
        p = model.embed_tokens.weight
        return cls(cfg.n_layers, batch_size, cfg.n_kv_heads, max_len or cfg.max_seq_len, cfg.head_dim,
                   p.device, p.dtype)

    def update(self, layer: int, k: torch.Tensor, v: torch.Tensor, start: int) -> tuple[torch.Tensor, torch.Tensor]:
        end = start + k.shape[2]
        if end > self.max_len:
            raise ValueError(f"KV cache overflow: {end} > {self.max_len}")
        self.k[layer][:, :, start:end] = k
        self.v[layer][:, :, start:end] = v
        return self.k[layer][:, :, :end], self.v[layer][:, :, :end]


class Attention(nn.Module):
    def __init__(self, cfg: ModelConfig, layer_idx: int):
        super().__init__()
        self.layer_idx = layer_idx
        self.n_heads, self.n_kv, self.hd = cfg.n_heads, cfg.n_kv_heads, cfg.head_dim
        self.q_proj = nn.Linear(cfg.dim, cfg.n_heads * cfg.head_dim, bias=False)
        self.k_proj = nn.Linear(cfg.dim, cfg.n_kv_heads * cfg.head_dim, bias=False)
        self.v_proj = nn.Linear(cfg.dim, cfg.n_kv_heads * cfg.head_dim, bias=False)
        self.o_proj = nn.Linear(cfg.n_heads * cfg.head_dim, cfg.dim, bias=False)
        self.q_norm = RMSNorm(cfg.head_dim, cfg.norm_eps)
        self.k_norm = RMSNorm(cfg.head_dim, cfg.norm_eps)

    def forward(self, x, cos, sin, doc_ids=None, kv_cache: KVCache | None = None, start_pos: int = 0):
        B, T, _ = x.shape
        q = self.q_norm(self.q_proj(x).view(B, T, self.n_heads, self.hd)).transpose(1, 2)
        k = self.k_norm(self.k_proj(x).view(B, T, self.n_kv, self.hd)).transpose(1, 2)
        v = self.v_proj(x).view(B, T, self.n_kv, self.hd).transpose(1, 2)
        q, k = apply_rope(q, cos, sin), apply_rope(k, cos, sin)

        if kv_cache is not None:
            k, v = kv_cache.update(self.layer_idx, k, v, start_pos)
        S = k.shape[2]

        if self.n_kv != self.n_heads:  # grouped-query attention: share each KV head across a group
            rep = self.n_heads // self.n_kv
            k = k[:, :, None].expand(B, self.n_kv, rep, S, self.hd).reshape(B, self.n_heads, S, self.hd)
            v = v[:, :, None].expand(B, self.n_kv, rep, S, self.hd).reshape(B, self.n_heads, S, self.hd)

        if doc_ids is not None:
            # Packed sequences: causal attention only within the same document.
            same = doc_ids[:, :, None] == doc_ids[:, None, :]
            causal = torch.ones(T, T, dtype=torch.bool, device=x.device).tril()
            out = F.scaled_dot_product_attention(q, k, v, attn_mask=(same & causal)[:, None])
        elif S == T:
            out = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        elif T == 1:
            out = F.scaled_dot_product_attention(q, k, v)
        else:  # a new chunk appended to a cache: query i sees keys up to start_pos + i
            mask = torch.ones(T, S, dtype=torch.bool, device=x.device).tril(diagonal=S - T)
            out = F.scaled_dot_product_attention(q, k, v, attn_mask=mask)
        return self.o_proj(out.transpose(1, 2).reshape(B, T, self.n_heads * self.hd))


class MLP(nn.Module):
    def __init__(self, cfg: ModelConfig):
        super().__init__()
        self.gate_proj = nn.Linear(cfg.dim, cfg.ffn_dim, bias=False)
        self.up_proj = nn.Linear(cfg.dim, cfg.ffn_dim, bias=False)
        self.down_proj = nn.Linear(cfg.ffn_dim, cfg.dim, bias=False)

    def forward(self, x):
        return self.down_proj(F.silu(self.gate_proj(x)) * self.up_proj(x))


class Block(nn.Module):
    def __init__(self, cfg: ModelConfig, layer_idx: int):
        super().__init__()
        self.input_layernorm = RMSNorm(cfg.dim, cfg.norm_eps)
        self.self_attn = Attention(cfg, layer_idx)
        self.post_attention_layernorm = RMSNorm(cfg.dim, cfg.norm_eps)
        self.mlp = MLP(cfg)
        self.gradient_checkpointing = False

    def _forward(self, x, cos, sin, doc_ids, kv_cache, start_pos):
        h = x + self.self_attn(self.input_layernorm(x), cos, sin, doc_ids, kv_cache, start_pos)
        return h + self.mlp(self.post_attention_layernorm(h))

    def forward(self, x, cos, sin, doc_ids=None, kv_cache=None, start_pos: int = 0):
        if self.gradient_checkpointing and self.training and kv_cache is None:
            return checkpoint(self._forward, x, cos, sin, doc_ids, None, 0, use_reentrant=False)
        return self._forward(x, cos, sin, doc_ids, kv_cache, start_pos)


class Transformer(nn.Module):
    def __init__(self, cfg: ModelConfig):
        super().__init__()
        self.cfg = cfg
        self.embed_tokens = nn.Embedding(cfg.vocab_size, cfg.dim)
        self.layers = nn.ModuleList([Block(cfg, i) for i in range(cfg.n_layers)])
        self.norm = RMSNorm(cfg.dim, cfg.norm_eps)
        self.lm_head = nn.Linear(cfg.dim, cfg.vocab_size, bias=False)
        if cfg.tie_embeddings:
            self.lm_head.weight = self.embed_tokens.weight
        cos, sin = rope_cos_sin(cfg.head_dim, cfg.max_seq_len, cfg.rope_theta)
        self.register_buffer("rope_cos", cos, persistent=False)
        self.register_buffer("rope_sin", sin, persistent=False)

    def set_gradient_checkpointing(self, enabled: bool) -> None:
        for layer in self.layers:
            layer.gradient_checkpointing = enabled

    @torch.no_grad()
    def init_weights(self, seed: int = 0) -> None:
        """Initialise every parameter deterministically from ``seed``.

        Each parameter draws from its own generator seeded by (seed, name), and
        the full tensor is generated before slicing out this rank's shard. The
        result is therefore identical whatever the GPU count or sharding, and
        safe to call on a model materialised from the meta device.
        """
        device = self.embed_tokens.weight.device
        cos, sin = rope_cos_sin(self.cfg.head_dim, self.cfg.max_seq_len, self.cfg.rope_theta, device=device)
        self.rope_cos.copy_(cos)
        self.rope_sin.copy_(sin)

        std = self.cfg.init_std
        out_std = std / (2 * self.cfg.n_layers) ** 0.5
        for name, p in self.named_parameters():
            if name.endswith("norm.weight"):
                fill = lambda shape, g: torch.ones(shape, device=g.device)  # noqa: E731
            else:
                s = out_std if name.endswith(("o_proj.weight", "down_proj.weight")) else std
                fill = lambda shape, g, s=s: torch.randn(shape, generator=g, device=g.device) * s  # noqa: E731
            gen = torch.Generator(device=device).manual_seed((seed * 1_000_003 + zlib.crc32(name.encode())) % 2**63)
            _fill_param(p, fill, gen)

    def forward(self, input_ids: torch.Tensor, doc_ids: torch.Tensor | None = None,
                kv_cache: KVCache | None = None, start_pos: int = 0) -> torch.Tensor:
        T = input_ids.shape[1]
        if start_pos + T > self.cfg.max_seq_len:
            raise ValueError(f"sequence length {start_pos + T} exceeds max_seq_len {self.cfg.max_seq_len}")
        x = self.embed_tokens(input_ids)
        cos = self.rope_cos[start_pos:start_pos + T]
        sin = self.rope_sin[start_pos:start_pos + T]
        for layer in self.layers:
            x = layer(x, cos, sin, doc_ids, kv_cache, start_pos)
        return self.lm_head(self.norm(x))


def _fill_param(p: torch.Tensor, fill, gen: torch.Generator) -> None:
    full = fill(tuple(p.shape), gen).to(p.dtype)
    try:
        from torch.distributed.tensor import DTensor, distribute_tensor
    except ImportError:  # pragma: no cover
        DTensor = ()
    if isinstance(p, DTensor):
        full = distribute_tensor(full, p.device_mesh, p.placements, src_data_rank=None)
    p.copy_(full)
