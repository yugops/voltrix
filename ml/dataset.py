"""
Voltrix ML Dataset and Preprocessing.
Enforces non-negotiable data invariants, 5-minute cadence verification,
and leak-free blocked temporal splits.
"""

from __future__ import annotations
from dataclasses import dataclass
from typing import Dict, Tuple
import numpy as np
import pandas as pd

FEATURES = [
    "gen_mw", "solar_mw", "wind_mw", "ghi", "wind_speed", "cloud_cover",
    "temp", "h_sin", "h_cos", "d_sin", "d_cos"
]

LOOKBACK = 12   # 12 * 5min = 60 minutes
HORIZON = 3     # 3 * 5min = 15 minutes
CAPACITY_MW = 250.0
IMPORT_LIMIT_MW = 350.0


@dataclass
class DatasetSplit:
    X: np.ndarray
    Y: np.ndarray
    gen_now: np.ndarray
    future: np.ndarray
    demand_now: np.ndarray
    demand_fut: np.ndarray
    ts: pd.DatetimeIndex


def validate_and_load_csv(path: str) -> pd.DataFrame:
    """
    Loads raw CSV and asserts data integrity and physical invariants.
    Fails loudly on any anomaly.
    """
    df = pd.read_csv(path, parse_dates=["timestamp"])
    df = df.sort_values("timestamp").set_index("timestamp")

    if df.index.has_duplicates:
        raise ValueError("Data validation failed: Duplicate timestamps found.")

    diffs = df.index.to_series().diff().dropna()
    if not (diffs == pd.Timedelta(minutes=5)).all():
        bad = diffs[diffs != pd.Timedelta(minutes=5)].head()
        raise ValueError(f"Data validation failed: Cadence is not strictly 5 minutes. Bad: {bad}")

    base_required = ["gen_mw", "solar_mw", "wind_mw", "ghi", "wind_speed", "cloud_cover", "temp", "demand_mw"]
    missing = set(base_required).difference(df.columns)
    if missing:
        raise ValueError(f"Data validation failed: Missing required columns: {sorted(missing)}")

    if df[base_required].isna().any().any():
        raise ValueError("Data validation failed: NaNs present in required columns.")

    # Invariant: gen ≈ solar + wind
    if not np.allclose(df["gen_mw"], df["solar_mw"] + df["wind_mw"], atol=0.05):
        raise ValueError("Physical invariant violated: gen_mw != solar_mw + wind_mw.")

    # Time encodings derived deterministically from timestamp
    hour = df.index.hour.to_numpy() + df.index.minute.to_numpy() / 60.0
    doy = df.index.dayofyear.to_numpy()
    df["h_sin"] = np.sin(2.0 * np.pi * hour / 24.0)
    df["h_cos"] = np.cos(2.0 * np.pi * hour / 24.0)
    df["d_sin"] = np.sin(2.0 * np.pi * doy / 365.25)
    df["d_cos"] = np.cos(2.0 * np.pi * doy / 365.25)

    return df


def create_blocked_splits(df: pd.DataFrame) -> Dict[str, any]:
    """
    Constructs rolling lookback windows and partitions into blocked 7-day train/val/test splits.
    Guarantees no data leakage: scaler is fit ONLY on training data.
    """
    N = len(df)
    vals = df[FEATURES].to_numpy(dtype=np.float32)
    gen = df["gen_mw"].to_numpy(dtype=np.float32)
    demand = df["demand_mw"].to_numpy(dtype=np.float32)

    # 7-day blocks: 4 weeks train (0), 1 week val (1), 1 week test (2)
    steps_per_week = 7 * 24 * 12
    block_id = (np.arange(N) // steps_per_week) % 6
    split_role = np.where(block_id < 4, 0, np.where(block_id == 4, 1, 2))

    train_mask = split_role == 0
    mu = vals[train_mask].mean(axis=0)
    sd = vals[train_mask].std(axis=0)
    sd = np.where(sd < 1e-4, 1.0, sd)

    vals_norm = (vals - mu) / sd

    Xs, Ys, now_list, future_list = [], [], [], []
    dn_list, df_list, ts_list, role_list = [], [], [], []

    for now in range(LOOKBACK - 1, N - HORIZON):
        win_role = split_role[now - LOOKBACK + 1 : now + HORIZON + 1]
        role = win_role[-1]
        if not np.all(win_role == role):
            # Window crosses split boundary -> drop to eliminate leakage
            continue

        x_win = vals_norm[now - LOOKBACK + 1 : now + 1]
        g_now = gen[now]
        g_fut = gen[now + 1 : now + HORIZON + 1]
        delta = (g_fut - g_now) / CAPACITY_MW

        Xs.append(x_win)
        Ys.append(delta)
        now_list.append(g_now)
        future_list.append(g_fut)
        dn_list.append(demand[now])
        df_list.append(demand[now + HORIZON])
        ts_list.append(df.index[now])
        role_list.append(role)

    X = np.asarray(Xs, dtype=np.float32)
    Y = np.asarray(Ys, dtype=np.float32)

    result = {
        "scaler": {"mean": mu.tolist(), "std": sd.tolist()}
    }

    for name, r in (("train", 0), ("val", 1), ("test", 2)):
        m = np.asarray(role_list) == r
        result[name] = DatasetSplit(
            X=X[m],
            Y=Y[m],
            gen_now=np.asarray(now_list, dtype=np.float32)[m],
            future=np.asarray(future_list, dtype=np.float32)[m],
            demand_now=np.asarray(dn_list, dtype=np.float32)[m],
            demand_fut=np.asarray(df_list, dtype=np.float32)[m],
            ts=pd.DatetimeIndex(np.asarray(ts_list)[m]),
        )

    return result
