"""Chat formatting (ChatML) shared by SFT, DPO, chat, serving and export.

    <|im_start|>system
    You are helpful.<|im_end|>
    <|im_start|>user
    Hi<|im_end|>
    <|im_start|>assistant
    Hello!<|im_end|>

Special tokens are inserted by id; message text is encoded as plain text.
Message text is trimmed of surrounding whitespace, as the exported chat
template does. That way our token ids and those of Hugging Face's
``apply_chat_template`` are always identical (the export test checks this).
"""

from __future__ import annotations

from ..tokenizer import GokuTokenizer

IGNORE_INDEX = -100
ROLES = ("system", "user", "assistant")

# Jinja chat template written into exported Hugging Face tokenizers. It must
# produce exactly what encode_chat produces; the export test checks this.
CHAT_TEMPLATE = (
    "{% for message in messages %}"
    "{{ '<|im_start|>' + message['role'] + '\n' + (message['content'] | trim) + '<|im_end|>' + '\n' }}"
    "{% endfor %}"
    "{% if add_generation_prompt %}{{ '<|im_start|>assistant\n' }}{% endif %}"
)


def _check(messages: list[dict]) -> None:
    if not messages:
        raise ValueError("empty conversation")
    for m in messages:
        if m.get("role") not in ROLES:
            raise ValueError(f"unknown role {m.get('role')!r}; expected one of {ROLES}")
        if not isinstance(m.get("content"), str):
            raise ValueError("message content must be a string")


def _header(tok: GokuTokenizer, role: str) -> list[int]:
    return [tok.im_start_id] + tok.encode(role + "\n")


def encode_chat(tok: GokuTokenizer, messages: list[dict], add_generation_prompt: bool = False) -> list[int]:
    _check(messages)
    nl = tok.encode("\n")
    ids: list[int] = []
    for m in messages:
        ids += _header(tok, m["role"]) + tok.encode(m["content"].strip()) + [tok.im_end_id] + nl
    if add_generation_prompt:
        ids += _header(tok, "assistant")
    return ids


def encode_sft_example(tok: GokuTokenizer, messages: list[dict]) -> tuple[list[int], list[int]]:
    """Token ids plus labels that train only on assistant replies (and their closing <|im_end|>)."""
    _check(messages)
    nl = tok.encode("\n")
    ids: list[int] = []
    labels: list[int] = []
    for m in messages:
        head = _header(tok, m["role"])
        body = tok.encode(m["content"].strip()) + [tok.im_end_id]
        ids += head + body + nl
        if m["role"] == "assistant":
            labels += [IGNORE_INDEX] * len(head) + body + [IGNORE_INDEX] * len(nl)
        else:
            labels += [IGNORE_INDEX] * (len(head) + len(body) + len(nl))
    return ids, labels


def encode_preference_pair(tok: GokuTokenizer, prompt: list[dict], chosen: str, rejected: str,
                           max_len: int) -> tuple[list[int], int, list[int], int] | None:
    """Encode prompt+chosen and prompt+rejected. Returns (chosen_ids, chosen_start, rejected_ids, rejected_start).

    ``*_start`` is the index of the first response token. Over-long prompts are cut from the left
    (oldest context first); a pair whose response alone does not fit is dropped (None).
    """
    p = encode_chat(tok, prompt, add_generation_prompt=True)
    c = tok.encode(chosen.strip()) + [tok.im_end_id]
    r = tok.encode(rejected.strip()) + [tok.im_end_id]
    longest = max(len(c), len(r))
    if longest >= max_len - 8:
        return None
    if len(p) + longest > max_len:
        p = p[len(p) + longest - max_len:]
    return p + c, len(p), p + r, len(p)
