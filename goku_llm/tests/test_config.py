import pytest

from goku_llm.config import RunConfig, TrainConfig
from goku_llm.data.prepare import SourceSpec, load_mix


def test_scientific_notation_strings_become_numbers():
    # PyYAML reads `1e-4` and `2e9` as strings; configs must still get numbers.
    t = TrainConfig.from_dict({"lr": "1e-4", "total_tokens": "2e9", "warmup_steps": "100"})
    assert t.lr == 1e-4 and t.total_tokens == 2e9 and t.warmup_steps == 100


def test_unknown_train_key_is_an_error():
    with pytest.raises(ValueError, match="lrr"):
        TrainConfig.from_dict({"lrr": 1})


def test_mix_numbers_are_coerced(tmp_path):
    p = tmp_path / "m.yaml"
    p.write_text("sources:\n  - name: a\n    files: [x.jsonl]\n    max_tokens: 1e9\n    weight: 0.5\n")
    (s,) = load_mix(str(p))
    assert s.max_tokens == 1e9 and isinstance(s, SourceSpec)


def test_overrides_apply(tmp_path):
    p = tmp_path / "c.yaml"
    p.write_text("stage: pretrain\nmodel: goku-test\ntokenizer: t.json\ndata: {mix: m.yaml, dir: d}\n"
                 "train: {lr: 3.0e-4}\n")
    c = RunConfig.load(str(p), ["train.lr=1e-5", "model.n_layers=2", "train.out_dir=runs/x"])
    assert c.train.lr == 1e-5 and c.model.n_layers == 2 and c.train.out_dir == "runs/x"
    assert c.model.dim == 256  # rest of the preset kept
