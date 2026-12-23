"""Losses. Everything returns sums, not means.

The trainer divides by the token (or pair) count of the whole global batch.
So every token counts equally however the batch is split across GPUs and
micro-batches, even when micro-batches hold different numbers of trained
tokens (as in chat fine-tuning).
"""

from __future__ import annotations

import torch
import torch.nn.functional as F

from ..data.conversations import IGNORE_INDEX


def lm_loss_sums(logits: torch.Tensor, labels: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """Sum of next-token cross-entropy and sum of z-loss (logsumexp^2) over labelled positions."""
    logits = logits.float()
    mask = labels != IGNORE_INDEX
    lse = torch.logsumexp(logits, dim=-1)
    target = logits.gather(-1, labels.clamp(min=0).unsqueeze(-1)).squeeze(-1)
    nll = (lse - target) * mask
    return nll.sum(), (lse.pow(2) * mask).sum()


def sequence_logps(logits: torch.Tensor, labels: torch.Tensor) -> torch.Tensor:
    """Per-sequence sum of log-probabilities of the labelled tokens: shape (B,)."""
    logits = logits.float()
    mask = labels != IGNORE_INDEX
    lse = torch.logsumexp(logits, dim=-1)
    target = logits.gather(-1, labels.clamp(min=0).unsqueeze(-1)).squeeze(-1)
    return ((target - lse) * mask).sum(-1)


def dpo_losses(policy_chosen: torch.Tensor, policy_rejected: torch.Tensor, ref_chosen: torch.Tensor,
               ref_rejected: torch.Tensor, beta: float):
    """Direct Preference Optimization. Returns (per-pair loss, per-pair accuracy, per-pair reward margin)."""
    margin = beta * ((policy_chosen - ref_chosen) - (policy_rejected - ref_rejected))
    return -F.logsigmoid(margin), (margin > 0).float(), margin.detach()
