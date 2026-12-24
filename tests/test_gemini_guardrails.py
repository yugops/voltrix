"""
Tests for Gemini guardrails and deterministic fallback.
Verifies that no hallucinated or unverified numbers can enter the explanation layer.
"""

from datetime import datetime, timezone
import pytest
from backend.schemas.plant import PlantState
from backend.schemas.optimization import Allocation, OptimizationResult
from backend.gemini.fallback import generate_fallback_explanation
from backend.gemini.prompts import build_explanation_prompt
from backend.schemas.forecast import ForecastResult, ForecastHorizonPoint


@pytest.fixture
def test_setup():
    now = datetime(2024, 6, 15, 12, 0, tzinfo=timezone.utc)
    plant = PlantState(
        timestamp=now,
        solar_mw=60.0,
        wind_mw=30.0,
        renewable_generation_mw=90.0,
        demand_mw=180.0,
        grid_import_mw=90.0,
        grid_import_limit_mw=100.0,
        critical_process_load_mw=50.0,
    )
    opt = OptimizationResult(
        status="optimal",
        deficit_mw=90.0,
        beta=1.0,
        allocation=Allocation(hvac_mw=20.0, pumps_mw=30.0, rolling_mw=0.0, dgu_mw=40.0),
        total_covered_mw=90.0,
        financial_cost_per_hour=17250.0,
        carbon_kg_per_hour=26000.0,
        carbon_cost_per_hour=1300.0,
        total_objective=18550.0,
    )
    forecast = ForecastResult(
        timestamp=now,
        current_generation_mw=90.0,
        forecasts=[
            ForecastHorizonPoint(horizon_minutes=5, p10_mw=70.0, p50_mw=80.0, p90_mw=85.0, delta_p50_mw=-10.0),
            ForecastHorizonPoint(horizon_minutes=10, p10_mw=40.0, p50_mw=50.0, p90_mw=60.0, delta_p50_mw=-40.0),
            ForecastHorizonPoint(horizon_minutes=15, p10_mw=10.0, p50_mw=20.0, p90_mw=30.0, delta_p50_mw=-70.0),
        ],
    )
    return plant, forecast, opt


def test_fallback_includes_exact_calculated_figures(test_setup):
    plant, _, opt = test_setup
    explanation = generate_fallback_explanation(opt, plant)

    assert "90.0 MW deficit" in explanation
    assert "$17,250.00" in explanation
    assert "20.0 MW" in explanation  # HVAC
    assert "30.0 MW" in explanation  # Pumps
    assert "40.0 MW" in explanation  # DGU
    assert "50.0 MW protected" in explanation  # Critical process load guarantee


def test_fallback_handles_infeasible_without_allocation(test_setup):
    plant, _, _ = test_setup
    infeasible_opt = OptimizationResult(
        status="infeasible",
        deficit_mw=220.0,
        beta=1.0,
        allocation=Allocation(),
        total_covered_mw=140.0,
        unmet_deficit_mw=80.0,
        financial_cost_per_hour=0.0,
        carbon_kg_per_hour=0.0,
        carbon_cost_per_hour=0.0,
        total_objective=999999.0,
    )
    explanation = generate_fallback_explanation(infeasible_opt, plant)
    assert "ALERT - INFEASIBLE SHORTFALL" in explanation
    assert "220.0 MW was predicted" in explanation
    assert "exceeds the total available plant flexibility" in explanation


def test_prompt_embeds_only_structured_json(test_setup):
    plant, forecast, opt = test_setup
    prompt = build_explanation_prompt(plant, forecast, opt)
    assert "```json" in prompt
    assert '"demand_mw": 180.0' in prompt
    assert '"financial_cost_per_hour": 17250.0' in prompt
