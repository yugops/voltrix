"""
Tests for Deficit Analyzer.
"""

from datetime import datetime, timezone
import pytest
from backend.schemas.plant import PlantState
from backend.schemas.forecast import ForecastResult, ForecastHorizonPoint
from backend.deficit.analyzer import analyze_deficit, compute_step_deficit


@pytest.fixture
def sample_data():
    now = datetime(2024, 6, 15, 12, 0, tzinfo=timezone.utc)
    plant = PlantState(
        timestamp=now,
        solar_mw=50.0,
        wind_mw=30.0,
        renewable_generation_mw=80.0,
        demand_mw=180.0,
        grid_import_mw=100.0,
        grid_import_limit_mw=100.0,
    )
    forecast = ForecastResult(
        timestamp=now,
        current_generation_mw=80.0,
        forecasts=[
            ForecastHorizonPoint(horizon_minutes=5, p10_mw=65.0, p50_mw=70.0, p90_mw=75.0, delta_p50_mw=-10.0),
            ForecastHorizonPoint(horizon_minutes=10, p10_mw=50.0, p50_mw=55.0, p90_mw=60.0, delta_p50_mw=-25.0),
            ForecastHorizonPoint(horizon_minutes=15, p10_mw=35.0, p50_mw=40.0, p90_mw=45.0, delta_p50_mw=-40.0),
        ],
    )
    return plant, forecast


def test_deficit_balanced_mode(sample_data):
    plant, forecast = sample_data
    res = analyze_deficit(plant, forecast, risk_mode="balanced")

    # At 15 min: demand=180, gen(p50)=40 -> net_load=140. Import limit=100 -> deficit=40 MW
    assert res.has_alert is True
    assert res.deficit_at_15min_mw == 40.0
    assert res.quantiles_at_15min["p50_deficit_mw"] == 40.0
    # p10 gen = 35 -> deficit = 45 MW
    assert res.quantiles_at_15min["p10_deficit_mw"] == 45.0
    # p90 gen = 45 -> deficit = 35 MW
    assert res.quantiles_at_15min["p90_deficit_mw"] == 35.0


def test_deficit_zero_when_within_import_limit(sample_data):
    plant, forecast = sample_data
    # Increase import limit to 200 MW
    plant.grid_import_limit_mw = 200.0
    res = analyze_deficit(plant, forecast, risk_mode="balanced")
    assert res.has_alert is False
    assert res.deficit_at_15min_mw == 0.0
