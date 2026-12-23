import math

import torch
import torch.nn.functional as F

from goku_llm.config import TrainConfig
from goku_llm.data.conversations import IGNORE_INDEX
from goku_llm.train.losses import dpo_losses, lm_loss_sums, sequence_logps
from goku_llm.train.schedule import lr_at


def test_lm_loss_matches_cross_entropy_and_ignores_masked_tokens():
    logits = torch.randn(2, 5, 11)
    labels = torch.randint(0, 11, (2, 5))
    labels[0, :2] = IGNORE_INDEX
    ce, z = lm_loss_sums(logits, labels)
    expected = F.cross_entropy(logits.view(-1, 11), labels.view(-1), ignore_index=IGNORE_INDEX, reduction="sum")
    torch.testing.assert_close(ce, expected)
    lse = torch.logsumexp(logits, -1)[labels != IGNORE_INDEX]
    torch.testing.assert_close(z, (lse ** 2).sum())


def test_sequence_logps_sum_only_labelled_tokens():
    logits = torch.randn(3, 4, 7)
    labels = torch.tensor([[1, 2, IGNORE_INDEX, IGNORE_INDEX], [IGNORE_INDEX, 3, 4, 5], [6] * 4])
    got = sequence_logps(logits, labels)
    lp = logits.log_softmax(-1)
    exp = torch.stack([lp[0, 0, 1] + lp[0, 1, 2], lp[1, 1, 3] + lp[1, 2, 4] + lp[1, 3, 5], lp[2, :, 6].sum()])
    torch.testing.assert_close(got, exp)


def test_dpo_loss_against_hand_computation():
    pc, pr = torch.tensor([-10.0]), torch.tensor([-12.0])
    rc, rr = torch.tensor([-11.0]), torch.tensor([-11.5])
    losses, acc, margin = dpo_losses(pc, pr, rc, rr, beta=0.1)
    z = 0.1 * ((-10.0 + 11.0) - (-12.0 + 11.5))  # 0.15
    assert math.isclose(losses.item(), -math.log(1 / (1 + math.exp(-z))), rel_tol=1e-6)
    assert acc.item() == 1.0 and math.isclose(margin.item(), z, rel_tol=1e-6)


def cfg(**kw):
    base = dict(lr=1.0, warmup_steps=10, decay_fraction=0.2, min_lr_ratio=0.1, decay_shape="linear")
    base.update(kw)
    return TrainConfig(**base)


def test_warmup_stable_decay():
    c = cfg()
    assert math.isclose(lr_at(1, 100, c), 0.1)
    assert math.isclose(lr_at(10, 100, c), 1.0)
    assert lr_at(50, 100, c) == 1.0 and lr_at(80, 100, c) == 1.0
    assert math.isclose(lr_at(90, 100, c), 0.55)
    assert math.isclose(lr_at(100, 100, c), 0.1)


def test_decay_shapes_end_at_min_and_are_monotone():
    for shape in ("sqrt", "linear", "cosine"):
        c = cfg(decay_shape=shape)
        lrs = [lr_at(s, 100, c) for s in range(10, 101)]
        assert all(a >= b - 1e-12 for a, b in zip(lrs, lrs[1:])), shape
        assert math.isclose(lrs[-1], 0.1)
