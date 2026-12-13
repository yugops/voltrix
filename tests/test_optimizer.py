"""
Tests for VOLTRIX LP Optimizer.
Verifies constraints, order of merit, arithmetic correctness, beta sensitivity, and infeasibility handling.
"""

import pytest
from datetime import datetime, timezone
from backend.schemas.plant import PlantState
from backend.schemas.optimization import CostParameters
from backend.optimization.solver import solve_dispatch


@pytest.fixture
def default_plant():
    return PlantState(
        timestamp=datetime.now(timezone.utc),
        solar_mw=60.0,
        wind_mw=30.0,
        renewable_generation_mw=90.0,
        demand_mw=180.0,
        grid_import_mw=90.0,
        grid_import_limit_mw=100.0,
        dgu_available_mw=80.0,
        hvac_shed_capacity_mw=20.0,
        pump_shed_capacity_mw=30.0,
        rolling_mill_shed_capacity_mw=50.0,
        critical_process_load_mw=50.0,
    )


def test_zero_deficit(default_plant):
    res = solve_dispatch(0.0, default_plant, beta=1.0)
    assert res.status == "optimal"
    assert res.total_covered_mw == 0.0
    assert res.total_objective == 0.0


def test_merit_order_beta_zero(default_plant):
    """
    At beta=0 (pure financial):
    HVAC ($150) < Pumps ($167) < DGU ($231) < Rolling Mill ($300).
    For a 90 MW deficit:
    HVAC takes 20 MW, Pumps takes 30 MW, DGU takes 40 MW. Total = 90 MW.
    Exact financial cost: 20*150 + 30*167 + 40*231 = 3000 + 5010 + 9240 = 17,250.
    """
    res = solve_dispatch(90.0, default_plant, beta=0.0)
    assert res.status == "optimal"
    assert res.allocation.hvac_mw == 20.0
    assert res.allocation.pumps_mw == 30.0
    assert res.allocation.rolling_mw == 0.0
    assert res.allocation.dgu_mw == 40.0
    assert res.financial_cost_per_hour == 17250.0
    assert res.carbon_cost_per_hour == 0.0
    assert res.total_objective == 17250.0


def test_beta_sensitivity_prefers_clean_shedding(default_plant):
    """
    At beta=5.0:
    DGU effective cost becomes 231 + 5 * (650 * 0.05) = 231 + 162.5 = $393.5/MWh.
    Rolling mill interruption is $300/MWh with 0 direct emissions.
    The optimizer should prioritize rolling mill shedding over dirty DGU generation!
    """
    res = solve_dispatch(90.0, default_plant, beta=5.0)
    assert res.status == "optimal"
    assert res.allocation.hvac_mw == 20.0
    assert res.allocation.pumps_mw == 30.0
    # Rolling mill should be chosen before DGU
    assert res.allocation.rolling_mw == 40.0
    assert res.allocation.dgu_mw == 0.0
    assert res.carbon_kg_per_hour == 0.0


def test_capacity_limits_honored(default_plant):
    res = solve_dispatch(45.0, default_plant, beta=1.0)
    assert res.status == "optimal"
    assert res.allocation.hvac_mw <= default_plant.hvac_shed_capacity_mw
    assert res.allocation.pumps_mw <= default_plant.pump_shed_capacity_mw
    assert res.allocation.rolling_mw <= default_plant.rolling_mill_shed_capacity_mw
    assert res.allocation.dgu_mw <= default_plant.dgu_available_mw
    assert pytest.approx(res.total_covered_mw, abs=1e-2) == 45.0


def test_infeasible_deficit_fails_cleanly(default_plant):
    """
    Total available capacity is 20 + 30 + 50 + 80 = 180 MW.
    A deficit of 200 MW must fail loudly and return infeasible status without hallucinated numbers.
    """
    res = solve_dispatch(200.0, default_plant, beta=1.0)
    assert res.status == "infeasible"
    assert res.unmet_deficit_mw == 20.0
    assert "exceeds total available plant flexibility" in res.infeasibility_reason


def test_zero_dgu_capacity_edge_case(default_plant):
    default_plant.dgu_available_mw = 0.0
    res = solve_dispatch(40.0, default_plant, beta=0.0)
    assert res.status == "optimal"
    assert res.allocation.dgu_mw == 0.0
    assert res.allocation.hvac_mw == 20.0
    assert res.allocation.pumps_mw == 20.0


def test_zero_hvac_capacity_edge_case(default_plant):
    default_plant.hvac_shed_capacity_mw = 0.0
    res = solve_dispatch(40.0, default_plant, beta=0.0)
    assert res.status == "optimal"
    assert res.allocation.hvac_mw == 0.0
    assert res.allocation.pumps_mw == 30.0
    assert res.allocation.dgu_mw == 10.0
