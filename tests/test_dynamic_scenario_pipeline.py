"""
Tests for Dynamic Scenario Generator, Deterministic Validator,
and Full Dynamic Pipeline Loop (Sections 5-17 & 35-39).
"""

import pytest
from fastapi.testclient import TestClient
from backend.main import app
from backend.simulator.dynamic_scenario import get_deterministic_scenario


@pytest.fixture
def client():
    return TestClient(app)


def test_registries_endpoint(client):
    res = client.get("/api/registries")
    assert res.status_code == 200
    data = res.json()
    assert "HVAC" in data["machines"]
    assert "PUMP" in data["machines"]
    assert "ROLLING_MILL" in data["machines"]
    assert "SOLAR" in data["sources"]
    assert "DIESEL_GENERATOR" in data["sources"]


def test_scenario_generation_and_validation(client):
    # 1. Generate scenario
    gen_res = client.post("/api/scenario/generate", json={"preferred_index": 0})
    assert gen_res.status_code == 200
    scenario = gen_res.json()
    assert "sources" in scenario
    assert "machines" in scenario
    assert len(scenario["sources"]) >= 2
    assert len(scenario["machines"]) >= 2

    # 2. Validate valid scenario
    val_res = client.post("/api/scenario/validate", json=scenario)
    assert val_res.status_code == 200
    val_data = val_res.json()
    assert val_data["valid"] is True
    assert len(val_data["errors"]) == 0

    # 3. Validation rejection of invalid physics (e.g. negative capacity)
    bad_scenario = dict(scenario)
    bad_scenario["machines"] = [dict(scenario["machines"][0])]
    bad_scenario["machines"][0]["minimum_mw"] = 100.0
    bad_scenario["machines"][0]["required_mw"] = 10.0  # min > req violates bounds
    bad_val = client.post("/api/scenario/validate", json=bad_scenario)
    assert bad_val.status_code == 200
    assert bad_val.json()["valid"] is False
    assert len(bad_val.json()["errors"]) > 0


def test_dynamic_pipeline_run(client):
    sc = get_deterministic_scenario(0).model_dump()
    payload = {
        "scenario": sc,
        "beta": 1.5,
        "risk_mode": "balanced",
    }
    res = client.post("/api/pipeline/dynamic_run", json=payload)
    assert res.status_code == 200
    data = res.json()

    assert "recommendation_id" in data
    assert "deficit_analysis" in data
    assert "optimization_result" in data
    assert "alternative_plans" in data
    assert len(data["explanation"]) > 0

    # Check alternative plans
    alts = data["alternative_plans"]
    assert alts["voltrix_lp"]["status"] in ("optimal", "feasible")
    assert alts["greedy_merit_order"]["name"] == "GREEDY BASELINE"
    assert alts["generator_heavy"]["name"] == "GENERATOR-HEAVY PLAN"


def test_calculate_operator_plan(client):
    sc = get_deterministic_scenario(0).model_dump()

    # Valid operator allocation
    valid_payload = {
        "scenario": sc,
        "allocation": {
            "hvac_mw": 10.0,
            "pumps_mw": 10.0,
            "rolling_mw": 0.0,
            "dgu_mw": 20.0,
        },
        "beta": 1.0,
        "deficit_mw": 40.0,
    }
    res = client.post("/api/calculate/plan", json=valid_payload)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "valid"
    assert data["user_plan"]["is_feasible"] is True
    assert data["user_plan"]["total_covered_mw"] == 40.0
    assert data["user_plan"]["financial_cost_per_hour"] > 0
    assert data["user_plan"]["generator_runtime_minutes"] > 0

    # Invalid operator allocation exceeding capacity
    invalid_payload = {
        "scenario": sc,
        "allocation": {
            "hvac_mw": 200.0,  # exceeds HVAC shed capacity
            "pumps_mw": 0.0,
            "rolling_mw": 0.0,
            "dgu_mw": 0.0,
        },
        "beta": 1.0,
        "deficit_mw": 40.0,
    }
    inv_res = client.post("/api/calculate/plan", json=invalid_payload)
    assert inv_res.status_code == 200
    inv_data = inv_res.json()
    assert inv_data["status"] == "invalid"
    assert inv_data["user_plan"]["is_feasible"] is False
    assert len(inv_data["user_plan"]["violations"]) > 0
