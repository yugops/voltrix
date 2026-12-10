"""
VOLTRIX BiLSTM training pipeline.

Purpose:
    Forecast renewable generation 5/10/15 minutes ahead from five-minute plant/weather history.

Design:
    - 12-step (60 minute) lookback
    - 3-step (15 minute) horizon
    - delta target so persistence is the zero-delta baseline
    - p10/p50/p90 quantiles using pinball loss
    - blocked seven-day train/validation/test assignment
    - scaler fitted on training rows only
    - evaluation against persistence
    - ramp-window metrics
    - 15-minute deficit-alert precision/recall/F1

This file is intentionally deterministic and explicit. The optimizer and Gemini layer
must not be mixed into the forecasting model.
"""

from __future__ import annotations

import argparse
import json
import os
import random
from dataclasses import dataclass

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

FEATURES = [
    "gen_mw", "solar_mw", "wind_mw", "ghi", "wind_speed", "cloud_cover",
    "temp", "h_sin", "h_cos", "d_sin", "d_cos"
]

LOOKBACK = 12
HORIZON = 3
QUANTILES = (0.10, 0.50, 0.90)
CAPACITY_MW = 250.0
IMPORT_LIMIT_MW = 350.0
RAMP_MW = 0.05 * CAPACITY_MW


@dataclass
class Split:
    X: np.ndarray
    Y: np.ndarray
    gen_now: np.ndarray
    future: np.ndarray
    demand_now: np.ndarray
    demand_fut: np.ndarray
    ts: pd.DatetimeIndex


def seed_everything(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def load_data(path: str) -> pd.DataFrame:
    df = pd.read_csv(path, parse_dates=["timestamp"])
    df = df.sort_values("timestamp").set_index("timestamp")

    if df.index.has_duplicates:
        raise ValueError("Duplicate timestamps found.")

    diffs = df.index.to_series().diff().dropna()
    if not (diffs == pd.Timedelta(minutes=5)).all():
        bad = diffs[diffs != pd.Timedelta(minutes=5)].head()
        raise ValueError(f"Dataset is not strictly 5-minute cadence. Examples: {bad}")

    required = set(FEATURES + ["demand_mw"])
    missing = required.difference(df.columns)
    if missing:
        raise ValueError(f"Missing columns: {sorted(missing)}")

    if df[FEATURES + ["demand_mw"]].isna().any().any():
        raise ValueError("NaNs found in required model columns.")

    # Dataset invariants. Small rounding tolerance is allowed.
    if not np.allclose(df["gen_mw"], df["solar_mw"] + df["wind_mw"], atol=0.01):
        raise ValueError("gen_mw is inconsistent with solar_mw + wind_mw.")

    if not np.allclose(
        df["net_load_mw"], df["demand_mw"] - df["gen_mw"], atol=0.01
    ):
        raise ValueError("net_load_mw is inconsistent with demand_mw - gen_mw.")

    # Time encodings are generated from the timestamp, not supplied as data.
    hour = df.index.hour.to_numpy() + df.index.minute.to_numpy() / 60.0
    doy = df.index.dayofyear.to_numpy()

    df["h_sin"] = np.sin(2 * np.pi * hour / 24.0)
    df["h_cos"] = np.cos(2 * np.pi * hour / 24.0)
    df["d_sin"] = np.sin(2 * np.pi * doy / 365.25)
    df["d_cos"] = np.cos(2 * np.pi * doy / 365.25)

    return df


def make_windows(df: pd.DataFrame, block_days: int = 7):
    n = len(df)
    steps_per_block = block_days * 288

    feat = df[FEATURES].to_numpy(dtype=np.float32)
    gen = df["gen_mw"].to_numpy(dtype=np.float32)
    demand = df["demand_mw"].to_numpy(dtype=np.float32)

    row_block = np.arange(n) // steps_per_block
    role_of_block = np.where(
        row_block % 6 == 5, 2, np.where(row_block % 6 == 2, 1, 0)
    )

    train_rows = role_of_block == 0
    mu = feat[train_rows].mean(axis=0)
    sd = feat[train_rows].std(axis=0)
    sd = np.where(sd < 1e-6, 1.0, sd)
    feat_s = (feat - mu) / sd

    Xs, Ys, now_list, future_list, dn_list, df_list, ts_list, role_list = [], [], [], [], [], [], [], []

    for start in range(n - LOOKBACK - HORIZON + 1):
        now = start + LOOKBACK - 1
        end = now + HORIZON

        # Do not allow a window to cross a split block.
        if row_block[start] != row_block[end]:
            continue

        role = role_of_block[now]

        Xs.append(feat_s[start:now + 1])
        gen_now = gen[now]
        future = gen[now + 1:end + 1]

        # Delta target: persistence is zero.
        Ys.append((future - gen_now) / CAPACITY_MW)

        now_list.append(gen_now)
        future_list.append(future)
        dn_list.append(demand[now])
        df_list.append(demand[now + HORIZON])
        ts_list.append(df.index[now])
        role_list.append(role)

    X = np.asarray(Xs, dtype=np.float32)
    Y = np.asarray(Ys, dtype=np.float32)

    result = {"scaler": {"mean": mu.tolist(), "std": sd.tolist()}}

    for name, role in (("train", 0), ("val", 1), ("test", 2)):
        m = np.asarray(role_list) == role
        result[name] = Split(
            X=X[m],
            Y=Y[m],
            gen_now=np.asarray(now_list, dtype=np.float32)[m],
            future=np.asarray(future_list, dtype=np.float32)[m],
            demand_now=np.asarray(dn_list, dtype=np.float32)[m],
            demand_fut=np.asarray(df_list, dtype=np.float32)[m],
            ts=pd.DatetimeIndex(np.asarray(ts_list)[m]),
        )

    return result


class QuantileBiLSTM(nn.Module):
    def __init__(self, n_features: int, hidden: int = 64, layers: int = 2, dropout: float = 0.10):
        super().__init__()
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


def pinball_loss(pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    q = torch.tensor(QUANTILES, device=pred.device).view(1, 1, -1)
    diff = target.unsqueeze(-1) - pred
    return torch.maximum(q * diff, (q - 1.0) * diff).mean()


def predict(model, X: np.ndarray, device: torch.device) -> np.ndarray:
    model.eval()
    outputs = []

    with torch.no_grad():
        for start in range(0, len(X), 4096):
            xb = torch.from_numpy(X[start:start + 4096]).float().to(device)
            # Sorting guarantees p10 <= p50 <= p90 in the displayed result.
            outputs.append(torch.sort(model(xb), dim=-1).values.cpu().numpy())

    return np.concatenate(outputs, axis=0)


def evaluate(split: Split, q_delta: np.ndarray):
    now = split.gen_now
    future = split.future

    p10 = now[:, None] + q_delta[..., 0] * CAPACITY_MW
    p50 = now[:, None] + q_delta[..., 1] * CAPACITY_MW
    p90 = now[:, None] + q_delta[..., 2] * CAPACITY_MW
    persistence = np.repeat(now[:, None], HORIZON, axis=1)

    ramp = np.abs(future[:, -1] - now) > RAMP_MW
    err = p50 - future
    err_p = persistence - future

    def metric_block(mask):
        out = {}
        for k in range(HORIZON):
            m = np.abs(err[mask, k]).mean()
            p = np.abs(err_p[mask, k]).mean()
            out[f"h{(k + 1) * 5}min"] = {
                "mae_bilstm": float(m),
                "mae_persistence": float(p),
                "rmse_bilstm": float(np.sqrt(np.mean(err[mask, k] ** 2))),
                "rmse_persistence": float(np.sqrt(np.mean(err_p[mask, k] ** 2))),
                "mae_skill_vs_persistence": float(1.0 - m / p) if p else 0.0,
            }
        return out

    actual_deficit = (split.demand_fut - future[:, -1]) > IMPORT_LIMIT_MW

    def prf(alert):
        tp = int(np.sum(alert & actual_deficit))
        fp = int(np.sum(alert & ~actual_deficit))
        fn = int(np.sum(~alert & actual_deficit))
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        return {
            "precision": precision,
            "recall": recall,
            "f1": f1,
            "tp": tp,
            "fp": fp,
            "fn": fn,
        }

    return {
        "n_test_windows": int(len(now)),
        "ramp_share": float(ramp.mean()),
        "all_windows": metric_block(np.ones(len(now), dtype=bool)),
        "ramp_windows_only": metric_block(ramp),
        "coverage_p10_p90_15min": float(
            np.mean((future[:, -1] >= p10[:, -1]) & (future[:, -1] <= p90[:, -1]))
        ),
        "deficit_alert_15min": {
            "actual_deficit_rate": float(actual_deficit.mean()),
            "persistence": prf((split.demand_now - persistence[:, -1]) > IMPORT_LIMIT_MW),
            "bilstm_p50": prf((split.demand_now - p50[:, -1]) > IMPORT_LIMIT_MW),
            "bilstm_p10_conservative": prf((split.demand_now - p10[:, -1]) > IMPORT_LIMIT_MW),
        },
    }, (p10, p50, p90, persistence)


def train_model(data, epochs=25, batch_size=512, lr=2e-3, seed=42):
    seed_everything(seed)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print("device:", device)

    model = QuantileBiLSTM(len(FEATURES)).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)

    train_ds = TensorDataset(
        torch.from_numpy(data["train"].X).float(),
        torch.from_numpy(data["train"].Y).float(),
    )
    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True)

    Xv = torch.from_numpy(data["val"].X).float().to(device)
    Yv = torch.from_numpy(data["val"].Y).float().to(device)

    best_loss = float("inf")
    best_state = None
    bad_epochs = 0
    patience = 5

    for epoch in range(1, epochs + 1):
        model.train()
        running = 0.0
        seen = 0

        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)

            optimizer.zero_grad(set_to_none=True)
            loss = pinball_loss(model(xb), yb)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()

            running += loss.item() * len(xb)
            seen += len(xb)

        model.eval()
        with torch.no_grad():
            val_loss = pinball_loss(model(Xv), Yv).item()

        train_loss = running / max(seen, 1)
        print(f"epoch {epoch:02d} | train={train_loss:.6f} | val={val_loss:.6f}")

        if val_loss < best_loss - 1e-6:
            best_loss = val_loss
            bad_epochs = 0
            best_state = {
                k: v.detach().cpu().clone()
                for k, v in model.state_dict().items()
            }
        else:
            bad_epochs += 1
            if bad_epochs >= patience:
                print("early stopping")
                break

    if best_state is None:
        raise RuntimeError("Training produced no valid checkpoint.")

    model.load_state_dict(best_state)
    return model, device


def save_artifacts(out_dir, model, data, metrics, bands):
    os.makedirs(out_dir, exist_ok=True)

    torch.save(
        {
            "state_dict": model.state_dict(),
            "features": FEATURES,
            "lookback": LOOKBACK,
            "horizon": HORIZON,
            "quantiles": QUANTILES,
            "capacity_mw": CAPACITY_MW,
            "import_limit_mw": IMPORT_LIMIT_MW,
            "scaler": data["scaler"],
        },
        os.path.join(out_dir, "bilstm.pt"),
    )

    with open(os.path.join(out_dir, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    p10, p50, p90, persistence = bands
    test = data["test"]

    pd.DataFrame({
        "timestamp": test.ts,
        "gen_now_mw": test.gen_now,
        "gen_actual_15min": test.future[:, -1],
        "persistence_15min": persistence[:, -1],
        "p10_15min": p10[:, -1],
        "p50_15min": p50[:, -1],
        "p90_15min": p90[:, -1],
        "demand_now_mw": test.demand_now,
        "demand_actual_15min": test.demand_fut,
    }).round(4).to_csv(
        os.path.join(out_dir, "test_predictions.csv"), index=False
    )

    try:
        import matplotlib.pyplot as plt

        score = np.abs(test.future[:, -1] - test.gen_now)
        center = int(np.argmax(pd.Series(score).rolling(288).sum().fillna(0).to_numpy()))
        start = max(center - 288, 0)
        end = min(center + 1, len(test.ts))

        x = test.ts[start:end]
        fig, ax = plt.subplots(figsize=(12, 4))
        ax.plot(x, test.future[start:end, -1], label="actual t+15")
        ax.plot(x, persistence[start:end, -1], label="persistence")
        ax.plot(x, p50[start:end, -1], label="BiLSTM p50")
        ax.fill_between(
            x,
            p10[start:end, -1],
            p90[start:end, -1],
            alpha=0.20,
            label="p10-p90",
        )
        ax.set_ylabel("renewable generation (MW)")
        ax.set_title("VOLTRIX BiLSTM: 15-minute-ahead held-out forecast")
        ax.legend()
        fig.tight_layout()
        fig.savefig(os.path.join(out_dir, "forecast_plot.png"), dpi=140)
        plt.close(fig)
    except Exception as exc:
        print("plot skipped:", exc)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", default="data/raw/voltrix_5min.csv")
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--batch", type=int, default=512)
    parser.add_argument("--lr", type=float, default=2e-3)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", default="ml/artifacts")
    args = parser.parse_args()

    df = load_data(args.csv)
    data = make_windows(df)

    print({
        split: len(data[split].X)
        for split in ("train", "val", "test")
    })

    model, device = train_model(
        data,
        epochs=args.epochs,
        batch_size=args.batch,
        lr=args.lr,
        seed=args.seed,
    )

    q_delta = predict(model, data["test"].X, device)
    metrics, bands = evaluate(data["test"], q_delta)
    save_artifacts(args.out, model, data, metrics, bands)

    h15 = metrics["all_windows"]["h15min"]
    ramp15 = metrics["ramp_windows_only"]["h15min"]

    print(
        f"15-min MAE all: BiLSTM={h15['mae_bilstm']:.3f} MW | "
        f"persistence={h15['mae_persistence']:.3f} MW | "
        f"skill={100*h15['mae_skill_vs_persistence']:+.2f}%"
    )
    print(
        f"15-min MAE ramps: BiLSTM={ramp15['mae_bilstm']:.3f} MW | "
        f"persistence={ramp15['mae_persistence']:.3f} MW | "
        f"skill={100*ramp15['mae_skill_vs_persistence']:+.2f}%"
    )
    print(
        "p10-p90 coverage:",
        metrics["coverage_p10_p90_15min"],
    )
    print(
        "deficit alert F1:",
        metrics["deficit_alert_15min"]["bilstm_p50"]["f1"],
    )


if __name__ == "__main__":
    main()
