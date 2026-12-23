import pytest
import torch

from goku_llm.config import MODEL_PRESETS, ModelConfig, count_params
from goku_llm.model import KVCache, Transformer


def tiny(**kw):
    base = dict(vocab_size=97, dim=64, n_layers=2, n_heads=4, n_kv_heads=2,
                head_dim=16, ffn_dim=128, max_seq_len=64)
    base.update(kw)
    return ModelConfig(**base)


def build(cfg, seed=0):
    m = Transformer(cfg)
    m.init_weights(seed=seed)
    return m.eval()


def test_forward_shape():
    cfg = tiny()
    m = build(cfg)
    x = torch.randint(0, cfg.vocab_size, (3, 10))
    assert m(x).shape == (3, 10, cfg.vocab_size)


def test_future_tokens_do_not_change_past_logits():
    cfg = tiny()
    m = build(cfg)
    x = torch.randint(0, cfg.vocab_size, (1, 12))
    y = x.clone()
    y[0, 8:] = (y[0, 8:] + 5) % cfg.vocab_size
    with torch.no_grad():
        a, b = m(x), m(y)
    torch.testing.assert_close(a[:, :8], b[:, :8])
    assert not torch.allclose(a[:, 8:], b[:, 8:])


def test_kv_cache_decode_matches_full_forward():
    cfg = tiny()
    m = build(cfg)
    x = torch.randint(0, cfg.vocab_size, (2, 11))
    with torch.no_grad():
        full = m(x)
        cache = KVCache.for_model(m, batch_size=2, max_len=16)
        # prefill 6 tokens, then a 3-token chunk, then one token at a time
        outs = [m(x[:, :6], kv_cache=cache, start_pos=0),
                m(x[:, 6:9], kv_cache=cache, start_pos=6)]
        for t in range(9, 11):
            outs.append(m(x[:, t:t + 1], kv_cache=cache, start_pos=t))
    torch.testing.assert_close(torch.cat(outs, dim=1), full, rtol=1e-4, atol=1e-4)


def test_doc_ids_isolate_packed_documents():
    cfg = tiny()
    m = build(cfg)
    doc2 = torch.randint(0, cfg.vocab_size, (1, 5))
    a = torch.cat([torch.randint(0, cfg.vocab_size, (1, 7)), doc2], dim=1)
    b = torch.cat([torch.randint(0, cfg.vocab_size, (1, 7)), doc2], dim=1)
    ids = torch.tensor([[0] * 7 + [1] * 5])
    with torch.no_grad():
        la = m(a, doc_ids=ids)
        lb = m(b, doc_ids=ids)
        alone = m(doc2)
    torch.testing.assert_close(la[:, 7:], lb[:, 7:], rtol=1e-4, atol=1e-4)
    torch.testing.assert_close(la[:, 7:], alone, rtol=1e-4, atol=1e-4)


def test_init_is_deterministic_and_seed_dependent():
    cfg = tiny()
    a, b, c = build(cfg, 1), build(cfg, 1), build(cfg, 2)
    for (n, p), q, r in zip(a.named_parameters(), b.parameters(), c.parameters()):
        assert torch.equal(p, q), n
    assert not torch.equal(a.layers[0].mlp.up_proj.weight, c.layers[0].mlp.up_proj.weight)


def test_output_projections_use_scaled_init():
    cfg = tiny(dim=256, ffn_dim=512, n_layers=8, head_dim=64)
    m = build(cfg)
    std_in = m.layers[0].mlp.up_proj.weight.std().item()
    std_out = m.layers[0].mlp.down_proj.weight.std().item()
    assert abs(std_in - cfg.init_std) < 0.002
    assert abs(std_out - cfg.init_std / (2 * cfg.n_layers) ** 0.5) < 0.001


def test_tied_embeddings_share_weight():
    m = build(tiny(tie_embeddings=True))
    assert m.lm_head.weight is m.embed_tokens.weight


def test_goku_10b_parameter_count():
    cfg = MODEL_PRESETS["goku-10b"]
    with torch.device("meta"):
        m = Transformer(cfg)
    n = sum(p.numel() for p in m.parameters())
    assert n == count_params(cfg)
    assert 10.0e9 < n < 10.3e9


def test_config_rejects_bad_shapes():
    with pytest.raises(ValueError):
        tiny(n_heads=4, n_kv_heads=3)
    with pytest.raises(ValueError):
        ModelConfig.from_dict({"dim": 64, "not_a_field": 1})
