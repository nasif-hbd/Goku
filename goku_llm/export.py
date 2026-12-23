"""Export a trained model to Hugging Face format (Qwen3ForCausalLM layout).

    python -m goku_llm export --model runs/goku-10b-dpo/final --out exports/goku-10b

The exported folder loads with ``transformers.AutoModelForCausalLM`` and runs in
vLLM (``vllm serve exports/goku-10b``). llama.cpp's ``convert_hf_to_gguf.py``
can convert it to GGUF for laptops and phones. The chat template is included,
so ``apply_chat_template`` produces exactly the format Goku was trained on.
"""

from __future__ import annotations

import argparse
import json
import os

import torch

from .data.conversations import CHAT_TEMPLATE
from .model import Transformer
from .tokenizer import EOS, IM_END, IM_START, PAD, GokuTokenizer

MAX_SHARD_BYTES = 4 * 1024 ** 3


def hf_config(model: Transformer, tok: GokuTokenizer, dtype: torch.dtype) -> dict:
    c = model.cfg
    dt = str(dtype).replace("torch.", "")
    return {
        "architectures": ["Qwen3ForCausalLM"],
        "model_type": "qwen3",
        "vocab_size": c.vocab_size,
        "hidden_size": c.dim,
        "intermediate_size": c.ffn_dim,
        "num_hidden_layers": c.n_layers,
        "num_attention_heads": c.n_heads,
        "num_key_value_heads": c.n_kv_heads,
        "head_dim": c.head_dim,
        "hidden_act": "silu",
        "max_position_embeddings": c.max_seq_len,
        "rms_norm_eps": c.norm_eps,
        "rope_theta": c.rope_theta,  # read by older Transformers, vLLM and llama.cpp
        "rope_parameters": {"rope_type": "default", "rope_theta": c.rope_theta},  # Transformers >= 5
        "rope_scaling": None,
        "tie_word_embeddings": c.tie_embeddings,
        "attention_bias": False,
        "attention_dropout": 0.0,
        "use_sliding_window": False,
        "sliding_window": None,
        "max_window_layers": c.n_layers,
        "initializer_range": c.init_std,
        "use_cache": True,
        "torch_dtype": dt,
        "dtype": dt,
        "bos_token_id": None,
        "eos_token_id": tok.im_end_id,
        "pad_token_id": tok.pad_id,
    }


def export_hf(model: Transformer, tok: GokuTokenizer, out_dir: str, dtype: torch.dtype = torch.bfloat16) -> None:
    from safetensors.torch import save_file

    os.makedirs(out_dir, exist_ok=True)
    tensors = {}
    for name, t in model.state_dict().items():
        if name == "lm_head.weight":
            if model.cfg.tie_embeddings:
                continue
            key = name
        else:
            key = "model." + name
        tensors[key] = t.detach().to("cpu", dtype).contiguous().clone()

    shards: list[dict[str, torch.Tensor]] = [{}]
    size = 0
    for k, t in tensors.items():
        nbytes = t.numel() * t.element_size()
        if shards[-1] and size + nbytes > MAX_SHARD_BYTES:
            shards.append({})
            size = 0
        shards[-1][k] = t
        size += nbytes
    if len(shards) == 1:
        save_file(shards[0], os.path.join(out_dir, "model.safetensors"), metadata={"format": "pt"})
    else:
        weight_map = {}
        for i, shard in enumerate(shards, 1):
            fname = f"model-{i:05d}-of-{len(shards):05d}.safetensors"
            save_file(shard, os.path.join(out_dir, fname), metadata={"format": "pt"})
            weight_map.update({k: fname for k in shard})
        total = sum(t.numel() * t.element_size() for t in tensors.values())
        with open(os.path.join(out_dir, "model.safetensors.index.json"), "w") as f:
            json.dump({"metadata": {"total_size": total}, "weight_map": weight_map}, f, indent=2)

    def dump(obj, name):
        with open(os.path.join(out_dir, name), "w") as f:
            json.dump(obj, f, indent=2, ensure_ascii=False)

    dump(hf_config(model, tok, dtype), "config.json")
    dump({"eos_token_id": [tok.im_end_id, tok.eos_id], "pad_token_id": tok.pad_id, "do_sample": True,
          "temperature": 0.7, "top_p": 0.9, "max_new_tokens": 1024}, "generation_config.json")
    tok.save(out_dir)
    dump({
        "tokenizer_class": "PreTrainedTokenizerFast",
        "eos_token": IM_END,
        "pad_token": PAD,
        "bos_token": None,
        "unk_token": None,
        "additional_special_tokens": [IM_START, IM_END, EOS],
        "chat_template": CHAT_TEMPLATE,
        "model_max_length": model.cfg.max_seq_len,
        "clean_up_tokenization_spaces": False,
    }, "tokenizer_config.json")
    dump({"eos_token": IM_END, "pad_token": PAD, "additional_special_tokens": [IM_START, IM_END, EOS]},
         "special_tokens_map.json")


def main(argv: list[str] | None = None) -> None:
    from .load import load_model

    ap = argparse.ArgumentParser(prog="goku_llm export", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True, help="a run's final/ directory (or a checkpoint with config.json)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--dtype", default="bfloat16", choices=["bfloat16", "float16", "float32"])
    a = ap.parse_args(argv)
    dtype = getattr(torch, a.dtype)
    model, tok = load_model(a.model, dtype=dtype)
    export_hf(model, tok, a.out, dtype=dtype)
    print(f"exported to {a.out}")
