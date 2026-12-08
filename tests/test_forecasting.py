"""
Tests for Forecasting contract and Dataset integrity.
Verifies no data leakage, persistence baseline comparison, and physical invariants.
"""

from datetime import datetime, timezone
import pytest
import numpy as np
from ml.dataset import validate_and_load_csv, create_blocked_splits
from backend.forecasting.service import ForecastService
from backend.schemas.plant import PlantState


def test_dataset_invariants():
    df = validate_and_load_csv("data/raw/voltrix_5min.csv")
    assert len(df) == 105397
    assert (df["gen_mw"] >= 0).all()
    assert (df["demand_mw"] > 0).all()


def test_blocked_splits_no_leakage():
    df = validate_and_load_csv("data/raw/voltrix_5min.csv")
    splits = create_blocked_splits(df)

    assert "train" in splits
    assert "val" in splits
    assert "test" in splits

    # Train scaler mean & std must exist
    assert "mean" in splits["scaler"]
    assert "std" in splits["scaler"]

    # Timestamps in test set must be strictly non-overlapping with train
    train_ts = set(splits["train"].ts)
    test_ts = set(splits["test"].ts)
    assert len(train_ts.intersection(test_ts)) == 0


def test_persistence_baseline_fallback():
    service = ForecastService()
    now = datetime(2024, 6, 15, 12, 0, tzinfo=timezone.utc)
    plant = PlantState(
        timestamp=now,
        solar_mw=40.0,
        wind_mw=20.0,
        renewable_generation_mw=60.0,
        demand_mw=150.0,
        grid_import_mw=90.0,
    )

    res = service.predict_from_plant_state(plant)
    assert len(res.forecasts) == 3
    assert res.current_generation_mw == 60.0
    # On persistence fallback: delta is zero at t+5, t+10, t+15
    for pt in res.forecasts:
        assert pt.p50_mw == 60.0
        assert pt.delta_p50_mw == 0.0
        assert pt.p10_mw <= pt.p50_mw <= pt.p90_mw


def test_bilstm_inference_quantiles():
    service = ForecastService()
    now = datetime(2024, 6, 15, 12, 0, tzinfo=timezone.utc)
    plant = PlantState(
        timestamp=now,
        solar_mw=45.0,
        wind_mw=25.0,
        renewable_generation_mw=70.0,
        demand_mw=160.0,
        grid_import_mw=90.0,
    )

    if service.model is not None and service.scaler is not None:
        history = np.zeros((12, 11), dtype=np.float32)
        history[:, 0] = 70.0
        res = service.predict_from_plant_state(plant, history_window=history)
        assert res.is_fallback is False
        assert len(res.forecasts) == 3
        for pt in res.forecasts:
            # Physical quantiles must be monotonic: p10 <= p50 <= p90
            assert pt.p10_mw <= pt.p50_mw <= pt.p90_mw
            # Deltas must match p50 - current
            assert abs(pt.delta_p50_mw - (pt.p50_mw - 70.0)) < 0.05

