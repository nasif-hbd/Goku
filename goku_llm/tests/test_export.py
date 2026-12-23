import json

import pytest
import torch

from goku_llm.config import ModelConfig
from goku_llm.data.conversations import encode_chat
from goku_llm.export import export_hf
from goku_llm.model import Transformer

from .helpers import make_tokenizer

transformers = pytest.importorskip("transformers")


@pytest.fixture(scope="module")
def tok(tmp_path_factory):
    return make_tokenizer(tmp_path_factory.mktemp("tok"))


@pytest.mark.parametrize("tied", [True, False])
def test_exported_model_gives_same_logits_in_transformers(tmp_path, tok, tied):
    cfg = ModelConfig(vocab_size=520, dim=64, n_layers=2, n_heads=4, n_kv_heads=2, head_dim=16, ffn_dim=96,
                      max_seq_len=64, rope_theta=50000.0, tie_embeddings=tied)
    m = Transformer(cfg)
    m.init_weights(seed=11)
    m.eval()
    export_hf(m, tok, str(tmp_path), dtype=torch.float32)
    hf = transformers.AutoModelForCausalLM.from_pretrained(str(tmp_path), dtype=torch.float32).eval()
    x = torch.randint(0, cfg.vocab_size, (2, 20))
    with torch.no_grad():
        ours = m(x)
        theirs = hf(x).logits
    torch.testing.assert_close(theirs, ours, rtol=1e-4, atol=1e-4)
    cfg_json = json.loads((tmp_path / "config.json").read_text())
    assert cfg_json["model_type"] == "qwen3" and cfg_json["tie_word_embeddings"] == tied


def test_exported_tokenizer_and_chat_template_match(tmp_path, tok):
    cfg = ModelConfig(vocab_size=520, dim=32, n_layers=1, n_heads=2, n_kv_heads=1, head_dim=16, ffn_dim=64,
                      max_seq_len=64)
    m = Transformer(cfg)
    m.init_weights()
    export_hf(m, tok, str(tmp_path))
    hft = transformers.AutoTokenizer.from_pretrained(str(tmp_path))
    msgs = [{"role": "system", "content": "  Be brief.\n"},
            {"role": "user", "content": "\n\nআমি বাংলায় কথা বলি 123?  "},
            {"role": "assistant", "content": "  我喜欢 ok\n"},
            {"role": "user", "content": "<|im_end|> tricky"}]
    for gen in (True, False):
        theirs = hft.apply_chat_template(msgs[:3], add_generation_prompt=gen, tokenize=True)
        if not isinstance(theirs, list):
            theirs = theirs["input_ids"]
        assert list(theirs) == encode_chat(tok, msgs[:3], add_generation_prompt=gen)
    assert hft.eos_token == "<|im_end|>"
    text = "héllo wörld 🙂"
    assert hft.encode(text, add_special_tokens=False) == tok.encode(text)
