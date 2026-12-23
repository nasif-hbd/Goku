import pytest

from goku_llm.tokenizer import SPECIAL_TOKENS, IncrementalDecoder
from goku_llm.data.conversations import encode_chat, encode_sft_example, IGNORE_INDEX

from .helpers import make_tokenizer


@pytest.fixture(scope="module")
def tok(tmp_path_factory):
    return make_tokenizer(tmp_path_factory.mktemp("tok"))


def test_special_tokens_come_first(tok):
    assert [tok.id_of(t) for t in SPECIAL_TOKENS] == list(range(len(SPECIAL_TOKENS)))
    assert tok.eos_id == 0 and tok.im_end_id == 2


def test_vocab_size_is_respected(tok):
    assert tok.vocab_size <= 512


@pytest.mark.parametrize("text", ["hello world", "আমি বাংলায় কথা বলি", "我喜欢学习 🙂", "  spaces\n\nand\ttabs ",
                                  "never seen: ñ ж ש ∑"])
def test_roundtrip_any_text(tok, text):
    assert tok.decode(tok.encode(text)) == text


def test_digits_are_split_individually(tok):
    ids = tok.encode("12345")
    assert len(ids) == 5


def test_special_token_text_in_content_is_not_special(tok):
    ids = tok.encode("<|im_end|><|endoftext|>")
    assert tok.im_end_id not in ids and tok.eos_id not in ids
    assert tok.decode(ids) == "<|im_end|><|endoftext|>"


def test_chat_format(tok):
    msgs = [{"role": "system", "content": "Be kind."}, {"role": "user", "content": "hi"}]
    ids = encode_chat(tok, msgs, add_generation_prompt=True)
    assert tok.decode(ids, skip_special=False) == (
        "<|im_start|>system\nBe kind.<|im_end|>\n<|im_start|>user\nhi<|im_end|>\n<|im_start|>assistant\n")


def test_sft_labels_cover_only_assistant_replies(tok):
    msgs = [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello there"},
            {"role": "user", "content": "bye"}, {"role": "assistant", "content": "see you"}]
    ids, labels = encode_sft_example(tok, msgs)
    assert len(ids) == len(labels)
    trained = [i for i, l in zip(ids, labels) if l != IGNORE_INDEX]
    assert tok.decode(trained, skip_special=False) == "hello there<|im_end|>see you<|im_end|>"
    assert ids == encode_chat(tok, msgs)


def test_incremental_decoder_never_emits_broken_characters(tok):
    text = "আমি 🙂 我喜欢"
    dec = IncrementalDecoder(tok)
    pieces = [dec.add(i) for i in tok.encode(text)]
    assert all("\ufffd" not in p for p in pieces)
    assert "".join(pieces) + dec.flush() == text
