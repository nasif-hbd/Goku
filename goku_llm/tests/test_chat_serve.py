import json

import pytest
import torch

from goku_llm.chat import ChatSession
from goku_llm.config import ModelConfig
from goku_llm.model import Transformer

from .helpers import make_tokenizer


@pytest.fixture(scope="module")
def setup(tmp_path_factory):
    tok = make_tokenizer(tmp_path_factory.mktemp("tok"))
    cfg = ModelConfig(vocab_size=tok.vocab_size, dim=32, n_layers=2, n_heads=4, n_kv_heads=2, head_dim=8,
                      ffn_dim=64, max_seq_len=96)
    m = Transformer(cfg)
    m.init_weights(seed=1)
    return m.eval(), tok


def test_session_streams_and_remembers_turns(setup):
    m, tok = setup
    s = ChatSession(m, tok, max_new_tokens=6, temperature=0)
    pieces = []
    reply = s.reply("hello there", on_text=pieces.append)
    assert "".join(pieces) == reply
    assert [x["role"] for x in s.messages] == ["user", "assistant"]
    s.reply("and again")
    assert len(s.messages) == 4


def test_session_drops_oldest_turns_when_context_is_full(setup):
    m, tok = setup
    s = ChatSession(m, tok, system="Be brief.", max_new_tokens=8, temperature=0)
    for i in range(12):
        s.reply(f"message number {i} the cat sat on the mat")
    prompt = s.prompt_ids()
    assert len(prompt) + s.max_new_tokens <= m.cfg.max_seq_len
    assert s.messages[0]["role"] == "system"
    assert "message number 11" in tok.decode(prompt)


def test_server_streams_a_reply(setup):
    from fastapi.testclient import TestClient

    from goku_llm.serve import create_app

    m, tok = setup
    client = TestClient(create_app(m, tok))
    page = client.get("/")
    assert page.status_code == 200 and "<html" in page.text.lower()
    r = client.post("/api/chat", json={"messages": [{"role": "user", "content": "hi"}], "max_tokens": 5,
                                       "temperature": 0})
    assert r.status_code == 200
    assert isinstance(r.text, str)
    bad = client.post("/api/chat", json={"messages": [{"role": "robot", "content": "hi"}]})
    assert bad.status_code == 400
