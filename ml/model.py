"""
Quantile BiLSTM model architecture for short-horizon probabilistic forecasting.
"""

import torch
import torch.nn as nn

HORIZON = 3
QUANTILES = (0.10, 0.50, 0.90)


class QuantileBiLSTM(nn.Module):
    def __init__(
        self,
        n_features: int = 11,
        hidden: int = 64,
        layers: int = 2,
        dropout: float = 0.10,
    ):
        super().__init__()
        self.n_features = n_features
        self.hidden = hidden
        self.layers = layers
        self.bilstm = nn.LSTM(
            input_size=n_features,
            hidden_size=hidden,
            num_layers=layers,
            batch_first=True,
            dropout=dropout if layers > 1 else 0.0,
            bidirectional=True,
        )
        self.norm = nn.LayerNorm(hidden * 2)
        self.head = nn.Sequential(
            nn.Linear(hidden * 2, hidden),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden, HORIZON * len(QUANTILES)),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        out, _ = self.bilstm(x)
        last = self.norm(out[:, -1, :])
        raw = self.head(last)
        return raw.view(-1, HORIZON, len(QUANTILES))
