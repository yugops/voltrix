"""
End-to-End Pipeline and Operator Workflow Integration Tests.
"""

import pytest
from fastapi.testclient import TestClient
from backend.main import app


@pytest.fixture
def client():
    return TestClient(app)


def test_health_endpoint(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "cloud_ramp_deficit" in data["scenarios_available"]


def test_list_scenarios(client):
    response = client.get("/api/scenarios")
    assert response.status_code == 200
    scenarios = response.json()
    assert len(scenarios) >= 3


def test_full_pipeline_scenario_run(client):
    # Run Scenario 1 (Cloud ramp deficit)
    payload = {
        "scenario_id": "cloud_ramp_deficit",
        "beta": 1.0,
        "risk_mode": "balanced"
    }
    response = client.post("/api/pipeline/run", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert data["deficit_analysis"]["has_alert"] is True
    assert data["deficit_analysis"]["deficit_at_15min_mw"] == 40.0
    assert data["optimization_result"]["status"] == "optimal"
    assert data["optimization_result"]["total_covered_mw"] == 40.0
    assert len(data["explanation"]) > 0


def test_operator_approval_creates_audit_record(client):
    # 1. Run pipeline
    run_res = client.post("/api/pipeline/run", json={"scenario_id": "cloud_ramp_deficit", "beta": 1.0})
    pipeline_data = run_res.json()

    # 2. Approve
    decision_payload = {
        "submission": {
            "recommendation_id": pipeline_data["recommendation_id"],
            "action": "APPROVE",
            "operator_id": "operator_jane",
            "override_reason": None
        },
        "pipeline_data": pipeline_data
    }
    dec_res = client.post("/api/operator/decide", json=decision_payload)
    assert dec_res.status_code == 200
    assert dec_res.json()["status"] == "recorded"

    # 3. Verify in audit trail
    audit_res = client.get("/api/audit/records")
    assert audit_res.status_code == 200
    records = audit_res.json()
    assert len(records) > 0
    assert records[0]["operator_action"] == "APPROVE"
    assert records[0]["operator_id"] == "operator_jane"


def test_operator_override_requires_reason(client):
    run_res = client.post("/api/pipeline/run", json={"scenario_id": "cloud_ramp_deficit", "beta": 1.0})
    pipeline_data = run_res.json()

    # Override without reason should fail
    bad_payload = {
        "submission": {
            "recommendation_id": pipeline_data["recommendation_id"],
            "action": "OVERRIDE",
            "operator_id": "operator_jane",
            "override_reason": None
        },
        "pipeline_data": pipeline_data
    }
    bad_res = client.post("/api/operator/decide", json=bad_payload)
    assert bad_res.status_code == 400

    # Override with reason should succeed
    good_payload = {
        "submission": {
            "recommendation_id": pipeline_data["recommendation_id"],
            "action": "OVERRIDE",
            "operator_id": "operator_jane",
            "override_reason": "Process batch cannot tolerate pump trip",
            "override_allocation": {
                "hvac_mw": 20.0,
                "pumps_mw": 0.0,
                "rolling_mw": 0.0,
                "dgu_mw": 20.0
            }
        },
        "pipeline_data": pipeline_data
    }
    good_res = client.post("/api/operator/decide", json=good_payload)
    assert good_res.status_code == 200
    assert good_res.json()["action"] == "OVERRIDE"
