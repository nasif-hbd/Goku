"""Talk to a trained model in the terminal.

    python -m goku_llm chat --model runs/goku-10b-dpo/final --device cuda

Commands inside the chat: /reset starts over, /system <text> sets a system
prompt, /quit exits.
"""

from __future__ import annotations

import argparse
import sys

import torch

from .data.conversations import encode_chat
from .generate import generate
from .tokenizer import GokuTokenizer, IncrementalDecoder


class ChatSession:
    def __init__(self, model, tok: GokuTokenizer, system: str | None = None, max_new_tokens: int = 512,
                 temperature: float = 0.7, top_p: float = 0.9, top_k: int = 0, repetition_penalty: float = 1.0):
        self.model, self.tok = model, tok
        self.max_new_tokens = min(max_new_tokens, model.cfg.max_seq_len // 2)
        self.sampling = dict(temperature=temperature, top_p=top_p, top_k=top_k,
                             repetition_penalty=repetition_penalty)
        self.messages: list[dict] = []
        self.set_system(system)

    def set_system(self, system: str | None) -> None:
        self.messages = [m for m in self.messages if m["role"] != "system"]
        if system:
            self.messages.insert(0, {"role": "system", "content": system})

    def reset(self) -> None:
        self.messages = [m for m in self.messages if m["role"] == "system"]

    def prompt_ids(self) -> list[int]:
        """The conversation as a prompt, dropping the oldest turns (never the system prompt) until it fits."""
        budget = self.model.cfg.max_seq_len - self.max_new_tokens
        msgs = list(self.messages)
        while True:
            ids = encode_chat(self.tok, msgs, add_generation_prompt=True)
            first = 1 if msgs and msgs[0]["role"] == "system" else 0
            if len(ids) <= budget or len(msgs) - first <= 1:
                return ids[-budget:]
            del msgs[first]

    def reply(self, text: str, on_text=None) -> str:
        self.messages.append({"role": "user", "content": text})
        dec = IncrementalDecoder(self.tok)
        parts: list[str] = []

        def on_token(t: int) -> None:
            if t in (self.tok.im_end_id, self.tok.eos_id):
                return
            piece = dec.add(t)
            if piece:
                parts.append(piece)
                if on_text:
                    on_text(piece)

        generate(self.model, self.prompt_ids(), max_new_tokens=self.max_new_tokens,
                 stop_ids={self.tok.im_end_id, self.tok.eos_id}, on_token=on_token, **self.sampling)
        tail = dec.flush()
        if tail:
            parts.append(tail)
            if on_text:
                on_text(tail)
        answer = "".join(parts)
        self.messages.append({"role": "assistant", "content": answer})
        return answer


def pick_device(name: str) -> str:
    if name == "auto":
        if torch.cuda.is_available():
            return "cuda"
        if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            return "mps"
        return "cpu"
    return name


def pick_dtype(name: str, device: str) -> torch.dtype:
    if name == "auto":
        return torch.bfloat16 if device == "cuda" else torch.float32
    return getattr(torch, name)


def add_model_args(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("--model", required=True, help="a run's final/ directory")
    ap.add_argument("--device", default="auto", help="auto, cuda, mps or cpu")
    ap.add_argument("--dtype", default="auto", choices=["auto", "bfloat16", "float16", "float32"])


def main(argv: list[str] | None = None) -> None:
    from .load import load_model

    ap = argparse.ArgumentParser(prog="goku_llm chat", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    add_model_args(ap)
    ap.add_argument("--system", default=None, help="system prompt")
    ap.add_argument("--max-new-tokens", type=int, default=512)
    ap.add_argument("--temperature", type=float, default=0.7)
    ap.add_argument("--top-p", type=float, default=0.9)
    ap.add_argument("--top-k", type=int, default=0)
    ap.add_argument("--repetition-penalty", type=float, default=1.0)
    a = ap.parse_args(argv)
    device = pick_device(a.device)
    model, tok = load_model(a.model, device=device, dtype=pick_dtype(a.dtype, device))
    s = ChatSession(model, tok, a.system, a.max_new_tokens, a.temperature, a.top_p, a.top_k, a.repetition_penalty)
    print("Goku is ready. /reset to start over, /system <text> to set a system prompt, /quit to exit.\n")
    while True:
        try:
            text = input("you> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            return
        if not text:
            continue
        if text in ("/quit", "/exit"):
            return
        if text == "/reset":
            s.reset()
            print("(conversation cleared)\n")
            continue
        if text.startswith("/system"):
            s.set_system(text[len("/system"):].strip() or None)
            print("(system prompt set)\n")
            continue
        sys.stdout.write("goku> ")
        s.reply(text, on_text=lambda p: (sys.stdout.write(p), sys.stdout.flush()))
        sys.stdout.write("\n\n")
