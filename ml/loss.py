"""
Quantile Pinball loss for training probabilistic interval models.
"""

import torch
from .model import QUANTILES


def pinball_loss(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    """
    Computes average pinball loss across horizons and quantiles (p10, p50, p90).
    pred: (batch, horizon, n_quantiles)
    target: (batch, horizon)
    """
    q = torch.tensor(QUANTILES, device=pred.device).view(1, 1, -1)
    diff = target.unsqueeze(-1) - pred
    return torch.maximum(q * diff, (q - 1.0) * diff).mean()
