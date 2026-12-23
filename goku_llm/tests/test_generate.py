import torch

from goku_llm.config import ModelConfig
from goku_llm.generate import generate
from goku_llm.model import Transformer


def model():
    cfg = ModelConfig(vocab_size=50, dim=32, n_layers=2, n_heads=4, n_kv_heads=2, head_dim=8, ffn_dim=64,
                      max_seq_len=64)
    m = Transformer(cfg)
    m.init_weights(seed=3)
    return m.eval()


def greedy_without_cache(m, prompt, n):
    ids = list(prompt)
    for _ in range(n):
        with torch.no_grad():
            ids.append(int(m(torch.tensor([ids]))[0, -1].argmax()))
    return ids[len(prompt):]


def test_greedy_generation_matches_full_recompute():
    m = model()
    out = generate(m, [1, 2, 3], max_new_tokens=10, temperature=0)
    assert out == greedy_without_cache(m, [1, 2, 3], 10)


def test_generation_stops_at_stop_token():
    m = model()
    free = generate(m, [4, 5], max_new_tokens=10, temperature=0)
    stop = free[3]
    out = generate(m, [4, 5], max_new_tokens=10, temperature=0, stop_ids={stop})
    assert out == free[:free.index(stop) + 1]


def test_sampling_is_reproducible_with_seed_and_streams_tokens():
    m = model()
    seen = []
    a = generate(m, [7], max_new_tokens=12, temperature=1.0, top_p=0.9, top_k=20, seed=5, on_token=seen.append)
    b = generate(m, [7], max_new_tokens=12, temperature=1.0, top_p=0.9, top_k=20, seed=5)
    assert a == b == seen


def test_long_prompt_is_trimmed_to_fit_context():
    m = model()
    out = generate(m, list(range(1, 50)) * 2, max_new_tokens=8, temperature=0)
    assert len(out) == 8
