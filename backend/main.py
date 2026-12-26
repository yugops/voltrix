"""
VOLTRIX FastAPI Application.
Implements the human-in-the-loop decision pipeline:
Telemetry -> Forecast -> Deficit -> LP Optimization -> Gemini Copilot -> Operator Action -> Audit Log
"""

from __future__ import annotations
import os
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Body, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from backend.schemas.plant import PlantState
from backend.schemas.forecast import ForecastResult
from backend.schemas.optimization import Allocation, CostParameters, OptimizationResult, MachineAllocation
from backend.schemas.decision import (
    OperatorAction,
    DecisionSubmission,
    AuditRecord,
)
from backend.forecasting.service import ForecastService
from backend.deficit.analyzer import analyze_deficit, DeficitAnalysisResult
from backend.optimization.solver import solve_dispatch
from backend.gemini.client import GeminiCopilot
from backend.audit.repository import AuditRepository
from backend.simulator.scenarios import get_all_scenarios, SimulationScenario
from backend.simulator.registry import MACHINE_REGISTRY, SOURCE_REGISTRY
from backend.simulator.dynamic_scenario import (
    DynamicScenario,
    generate_gemini_scenario,
    validate_dynamic_scenario,
    scenario_to_plant_state,
    build_circuit_topology,
    compute_machine_deficit_breakdown,
)
from backend.optimization.plan_evaluator import (
    compare_all_plans,
    evaluate_plan_metrics,
    AlternativePlansComparison,
    PlanMetrics,
)

load_dotenv()

app = FastAPI(
    title="VOLTRIX Decision Support System",
    description="Human-in-the-loop industrial energy deficit forecasting and LP optimization",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Core services
forecast_service = ForecastService()
gemini_copilot = GeminiCopilot()
audit_repo = AuditRepository(db_path=os.getenv("AUDIT_DB_PATH", "data/audit.db"))
scenarios_db = get_all_scenarios()

# Mount frontend
if os.path.exists("frontend/dist/assets"):
    app.mount("/assets", StaticFiles(directory="frontend/dist/assets"), name="assets")
if os.path.exists("frontend/dist"):
    app.mount("/static", StaticFiles(directory="frontend/dist"), name="dist_static")
elif os.path.exists("frontend"):
    app.mount("/static", StaticFiles(directory="frontend"), name="static")

@app.get("/")
def serve_index():
    if os.path.exists("frontend/dist/index.html"):
        return FileResponse("frontend/dist/index.html")
    if os.path.exists("frontend/index.html"):
        return FileResponse("frontend/index.html")
    return {"message": "VOLTRIX API running. Frontend index.html not found."}

@app.get("/style.css")
def serve_css():
    if os.path.exists("frontend/style.css"):
        return FileResponse("frontend/style.css")
    return {"message": "style.css not found"}

@app.get("/app.js")
def serve_js():
    if os.path.exists("frontend/app.js"):
        return FileResponse("frontend/app.js")
    return {"message": "app.js not found"}


# Request / Response Models
class RunScenarioRequest(BaseModel):
    scenario_id: str
    beta: float = Field(1.0, ge=0.0, description="Carbon/ESG weighting factor.")
    risk_mode: str = Field("balanced", description="'conservative' (p10), 'balanced' (p50), or 'optimistic' (p90).")


class CustomRunRequest(BaseModel):
    plant_state: PlantState
    forecast: ForecastResult
    beta: float = Field(1.0, ge=0.0)
    risk_mode: str = Field("balanced")


class CopilotQueryRequest(BaseModel):
    query: str
    plant_state: PlantState
    optimization_result: OptimizationResult


class FullPipelineResponse(BaseModel):
    recommendation_id: str
    scenario_id: Optional[str]
    timestamp: datetime
    plant_state: PlantState
    forecast: ForecastResult
    deficit_analysis: DeficitAnalysisResult
    optimization_result: OptimizationResult
    explanation: str
    is_gemini_fallback: bool


class DynamicPipelineResponse(BaseModel):
    recommendation_id: str
    scenario: DynamicScenario
    plant_state: PlantState
    forecast: ForecastResult
    deficit_analysis: DeficitAnalysisResult
    optimization_result: OptimizationResult
    alternative_plans: AlternativePlansComparison
    explanation: str
    is_gemini_fallback: bool
    machine_breakdown: List[MachineAllocation] = Field(default_factory=list)


class GenerateScenarioPayload(BaseModel):
    preferred_index: Optional[int] = None
    prompt_seed: Optional[int] = None


class DynamicPipelineRunRequest(BaseModel):
    scenario: DynamicScenario
    beta: float = Field(1.0, ge=0.0)
    risk_mode: str = Field("balanced")


class CalculatePlanRequest(BaseModel):
    scenario: DynamicScenario
    allocation: Allocation
    beta: float = Field(1.0, ge=0.0)
    deficit_mw: Optional[float] = None


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "system": "VOLTRIX Decision Support System",
        "model_loaded": forecast_service.model is not None,
        "gemini_api_configured": gemini_copilot.api_key is not None,
        "scenarios_available": list(scenarios_db.keys()),
        "time_utc": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/scenarios", response_model=List[SimulationScenario])
def list_scenarios():
    return list(scenarios_db.values())


@app.get("/api/scenarios/{scenario_id}", response_model=SimulationScenario)
def get_scenario(scenario_id: str):
    if scenario_id not in scenarios_db:
        raise HTTPException(status_code=404, detail="Scenario not found")
    return scenarios_db[scenario_id]


@app.post("/api/pipeline/run", response_model=FullPipelineResponse)
def run_scenario_pipeline(req: RunScenarioRequest):
    if req.scenario_id not in scenarios_db:
        raise HTTPException(status_code=404, detail="Scenario not found")

    scenario = scenarios_db[req.scenario_id]
    plant_state = scenario.plant_state
    forecast = scenario.forecast

    # 1. Deficit quantification
    deficit_analysis = analyze_deficit(
        plant_state=plant_state,
        forecast=forecast,
        risk_mode=req.risk_mode,
    )

    # Shortfall at 15-minute horizon
    deficit_to_solve = deficit_analysis.deficit_at_15min_mw

    # 2. Deterministic LP Optimization
    opt_result = solve_dispatch(
        deficit_mw=deficit_to_solve,
        plant_state=plant_state,
        beta=req.beta,
    )

    # 3. Gemini Copilot explanation (strictly bounded by opt_result)
    explanation, is_fallback = gemini_copilot.explain_recommendation(
        plant_state=plant_state,
        forecast=forecast,
        optimization_result=opt_result,
    )

    return FullPipelineResponse(
        recommendation_id=str(uuid.uuid4()),
        scenario_id=req.scenario_id,
        timestamp=datetime.now(timezone.utc),
        plant_state=plant_state,
        forecast=forecast,
        deficit_analysis=deficit_analysis,
        optimization_result=opt_result,
        explanation=explanation,
        is_gemini_fallback=is_fallback,
    )


@app.post("/api/pipeline/custom", response_model=FullPipelineResponse)
def run_custom_pipeline(req: CustomRunRequest):
    deficit_analysis = analyze_deficit(
        plant_state=req.plant_state,
        forecast=req.forecast,
        risk_mode=req.risk_mode,
    )

    opt_result = solve_dispatch(
        deficit_mw=deficit_analysis.deficit_at_15min_mw,
        plant_state=req.plant_state,
        beta=req.beta,
    )

    explanation, is_fallback = gemini_copilot.explain_recommendation(
        plant_state=req.plant_state,
        forecast=req.forecast,
        optimization_result=opt_result,
    )

    return FullPipelineResponse(
        recommendation_id=str(uuid.uuid4()),
        scenario_id=None,
        timestamp=datetime.now(timezone.utc),
        plant_state=req.plant_state,
        forecast=req.forecast,
        deficit_analysis=deficit_analysis,
        optimization_result=opt_result,
        explanation=explanation,
        is_gemini_fallback=is_fallback,
    )


@app.post("/api/operator/decide")
def submit_operator_decision(submission: DecisionSubmission, pipeline_data: FullPipelineResponse):
    """
    Submits operator decision (APPROVE, REJECT, OVERRIDE) and commits an immutable audit record.
    """
    if submission.action in (OperatorAction.OVERRIDE, OperatorAction.REJECT) and not submission.override_reason:
        raise HTTPException(
            status_code=400,
            detail="A recorded justification/reason is required for OVERRIDE or REJECT actions."
        )

    final_alloc = pipeline_data.optimization_result.allocation
    if submission.action == OperatorAction.OVERRIDE and submission.override_allocation:
        final_alloc = submission.override_allocation

    record = AuditRecord(
        record_id=str(uuid.uuid4()),
        timestamp=datetime.now(timezone.utc),
        plant_state=pipeline_data.plant_state,
        forecast=pipeline_data.forecast,
        predicted_deficit_mw=pipeline_data.deficit_analysis.deficit_at_15min_mw,
        beta=pipeline_data.optimization_result.beta,
        optimization_result=pipeline_data.optimization_result,
        explanation_text=pipeline_data.explanation,
        is_gemini_fallback=pipeline_data.is_gemini_fallback,
        operator_action=submission.action,
        operator_id=submission.operator_id,
        operator_reason=submission.override_reason,
        final_executed_allocation=final_alloc,
    )

    record_id = audit_repo.append(record)
    return {
        "status": "recorded",
        "record_id": record_id,
        "action": submission.action,
        "timestamp": record.timestamp.isoformat(),
        "final_allocation": final_alloc.model_dump(),
    }


@app.get("/api/audit/records", response_model=List[AuditRecord])
def get_audit_trail(limit: int = 50):
    return audit_repo.list_records(limit=limit)


@app.post("/api/copilot/query")
def copilot_qa(req: CopilotQueryRequest):
    answer = gemini_copilot.answer_operator_query(
        query=req.query,
        plant_state=req.plant_state,
        optimization_result=req.optimization_result,
    )
    return {"query": req.query, "answer": answer}


# ---------------------------------------------------------------------------
# Section 7 & 8: Registries Endpoint
# ---------------------------------------------------------------------------
@app.get("/api/registries")
def get_registries():
    return {
        "machines": {k: v.model_dump() for k, v in MACHINE_REGISTRY.items()},
        "sources": {k: v.model_dump() for k, v in SOURCE_REGISTRY.items()},
    }


# ---------------------------------------------------------------------------
# Section 5 & 6: Structured Scenario Generation & Deterministic Validation
# ---------------------------------------------------------------------------
@app.post("/api/scenario/generate", response_model=DynamicScenario)
@app.get("/api/scenario/generate", response_model=DynamicScenario)
def api_generate_scenario(payload: Optional[GenerateScenarioPayload] = None):
    pref_idx = payload.preferred_index if payload else None
    scenario = generate_gemini_scenario(preferred_index=pref_idx)
    return scenario


@app.post("/api/ai/generate-scenario")
async def api_ai_generate_scenario(request: Request):
    """
    Endpoint for frontend AiScenarioGeneratorModal.
    Returns rich GeminiScenario structure so the modal never 404s.
    """
    try:
        body = await request.json()
    except Exception:
        body = {}

    pref_idx = body.get("seed", 0) % 3 if isinstance(body, dict) else 0
    sc = generate_gemini_scenario(preferred_index=pref_idx)

    components = []
    for s in sc.sources:
        cat = s.type.lower()
        if "solar" in cat:
            cat_name = "solar"
        elif "wind" in cat:
            cat_name = "wind"
        elif "generator" in cat or "dgu" in cat:
            cat_name = "dgu"
        elif "battery" in cat or "bess" in cat:
            cat_name = "bess"
        else:
            cat_name = "grid"

        components.append({
            "id": s.id,
            "name": s.name,
            "energyRole": "generation",
            "category": cat_name,
            "capacityMW": float(s.capacity_mw),
            "currentPowerMW": float(s.capacity_mw * 0.7 if cat_name != "dgu" else 0.0),
            "status": "ONLINE" if cat_name != "dgu" else "STANDBY",
            "critical": cat_name == "grid",
            "shedCapacityMW": 0.0,
        })

    for m in sc.machines:
        components.append({
            "id": m.id,
            "name": m.name,
            "energyRole": "consumption",
            "category": m.type.lower(),
            "capacityMW": float(m.maximum_mw),
            "currentPowerMW": float(m.required_mw),
            "status": "ONLINE",
            "critical": bool(m.is_critical),
            "shedCapacityMW": float(max(0.0, m.required_mw - m.minimum_mw)),
        })

    events = []
    if sc.event:
        events.append({
            "timeOffsetMinutes": 5,
            "eventType": "GENERATION_DROP" if "generation" in sc.event.type else "DEMAND_INCREASE",
            "targetComponentId": sc.event.target,
            "value": float(sc.event.to_mw),
            "description": f"Event on {sc.event.target}: from {sc.event.from_mw} MW to {sc.event.to_mw} MW",
        })

    return {
        "factory": {
            "name": sc.scenario.name,
            "type": "Industrial Manufacturing",
            "description": sc.scenario.description,
            "shift": "Primary Production Run",
            "locationDescription": "Grid Interconnected Industrial Complex",
        },
        "components": components,
        "initialState": {
            "gridImportLimitMW": float(sc.constraints.grid_import_limit_mw),
            "totalDemandMW": float(sum(m.required_mw for m in sc.machines)),
            "policyBeta": 1.0,
            "simulationDurationMinutes": int(sc.scenario.duration_minutes),
        },
        "events": events,
        "metadata": {
            "scenarioSeed": int(body.get("seed", 42) if isinstance(body, dict) else 42),
            "difficulty": "NORMAL",
            "severity": "WARNING",
            "generatedBy": "Google Gemini 1.5 Flash (Backend Grounded)",
            "situationTitle": sc.scenario.name,
            "situationDescription": sc.scenario.description,
            "whyThisScenario": "Tests plant resilience under sudden renewable generation drops and critical load preservation.",
        },
    }



@app.post("/api/scenario/validate")
async def api_validate_scenario(request: Request):
    data = await request.json()
    valid, errors, validated_scenario = validate_dynamic_scenario(data)
    return {
        "valid": valid,
        "errors": errors,
        "scenario": validated_scenario.model_dump() if validated_scenario else None,
    }


# ---------------------------------------------------------------------------
# Section 12-17: Full Dynamic Pipeline Execution
# ---------------------------------------------------------------------------
@app.post("/api/pipeline/dynamic_run", response_model=DynamicPipelineResponse)
def run_dynamic_pipeline(req: DynamicPipelineRunRequest):
    # 1. Deterministic validation
    valid, errors, sc = validate_dynamic_scenario(req.scenario.model_dump())
    if not valid or sc is None:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid scenario configuration: {'; '.join(errors)}"
        )

    # 2. Scenario -> Telemetry (PlantState)
    plant_state = scenario_to_plant_state(sc)

    # 3. BiLSTM Probabilistic Forecast with persistence fallback
    # If the scenario event modifies generation, reflect it into the forecast trajectory
    forecast = forecast_service.predict_from_plant_state(plant_state)

    # 4. Deficit Analysis
    # If an event targets generation or demand, adjust forecast horizon point 15
    if sc.event.type == "generation_drop":
        drop_mw = max(0.0, sc.event.from_mw - sc.event.to_mw)
        # Update point at 15m to reflect the anticipated generation drop
        for pt in forecast.forecasts:
            if pt.horizon_minutes == 15:
                pt.p50_mw = max(10.0, round(pt.p50_mw - drop_mw, 2))
                pt.p10_mw = max(5.0, round(pt.p10_mw - drop_mw * 1.1, 2))
                pt.p90_mw = max(15.0, round(pt.p90_mw - drop_mw * 0.9, 2))
                pt.delta_p50_mw = round(pt.p50_mw - plant_state.renewable_generation_mw, 2)

    deficit_analysis = analyze_deficit(
        plant_state=plant_state,
        forecast=forecast,
        risk_mode=req.risk_mode,
    )

    deficit_to_solve = deficit_analysis.deficit_at_15min_mw

    # 5. Authoritative LP Solver
    opt_result = solve_dispatch(
        deficit_mw=deficit_to_solve,
        plant_state=plant_state,
        beta=req.beta,
    )

    # Compute machine-by-machine power need and deficits
    mach_breakdown = compute_machine_deficit_breakdown(sc, opt_result.allocation)
    opt_result.machine_allocations = mach_breakdown

    # 6. Alternative Plans (VOLTRIX LP vs Greedy Baseline vs Generator Heavy)
    alt_plans = compare_all_plans(
        voltrix_opt=opt_result,
        deficit_mw=deficit_to_solve,
        plant_state=plant_state,
        beta=req.beta,
        fuel_remaining_liters=sc.constraints.fuel_remaining_liters,
        consumption_rate_lph_per_mw=sc.constraints.fuel_consumption_rate_lph_per_mw,
    )

    # 7. Generator Telemetry & Gemini Explanation with Token Cache
    gen_load = opt_result.allocation.dgu_mw
    gen_info = {
        "generator_load_mw": gen_load,
        "status": f"ACTIVE ({gen_load:.1f} MW)" if gen_load > 0.05 else "STANDBY (0.0 MW)",
        "runtime_minutes": alt_plans.voltrix_lp.generator_runtime_minutes,
        "runtime_hours": round(alt_plans.voltrix_lp.generator_runtime_minutes / 60.0, 1),
        "emissions_kg_per_hour": alt_plans.voltrix_lp.carbon_kg_per_hour,
    }

    cache_key = f"{sc.id}_{int(deficit_to_solve)}_{int(req.beta * 10)}_{opt_result.status}"
    explanation, is_fallback = gemini_copilot.explain_recommendation(
        plant_state=plant_state,
        forecast=forecast,
        optimization_result=opt_result,
        cache_key=cache_key,
        machine_breakdown=[m.model_dump() for m in mach_breakdown],
        generator_info=gen_info,
    )

    return DynamicPipelineResponse(
        recommendation_id=str(uuid.uuid4()),
        scenario=sc,
        plant_state=plant_state,
        forecast=forecast,
        deficit_analysis=deficit_analysis,
        optimization_result=opt_result,
        alternative_plans=alt_plans,
        explanation=explanation,
        is_gemini_fallback=is_fallback,
        machine_breakdown=mach_breakdown,
    )


# ---------------------------------------------------------------------------
# Section 35-37: Manual Operator Plan Calculation
# ---------------------------------------------------------------------------
@app.post("/api/calculate/plan")
def calculate_operator_plan(req: CalculatePlanRequest):
    """
    Authoritatively evaluates operator manual setpoints against hard constraints.
    Returns comparison between user plan, VOLTRIX plan, and greedy baseline.
    """
    valid, errors, sc = validate_dynamic_scenario(req.scenario.model_dump())
    if not valid or sc is None:
        raise HTTPException(status_code=400, detail=f"Invalid scenario: {'; '.join(errors)}")

    plant_state = scenario_to_plant_state(sc)

    # Determine deficit
    deficit_mw = req.deficit_mw
    if deficit_mw is None:
        forecast = forecast_service.predict_from_plant_state(plant_state)
        def_res = analyze_deficit(plant_state=plant_state, forecast=forecast)
        deficit_mw = def_res.deficit_at_15min_mw

    # Authoritative LP baseline
    opt_result = solve_dispatch(
        deficit_mw=deficit_mw,
        plant_state=plant_state,
        beta=req.beta,
    )

    # Compare user plan vs alternatives
    comparison = compare_all_plans(
        voltrix_opt=opt_result,
        deficit_mw=deficit_mw,
        plant_state=plant_state,
        user_allocation=req.allocation,
        beta=req.beta,
        fuel_remaining_liters=sc.constraints.fuel_remaining_liters,
        consumption_rate_lph_per_mw=sc.constraints.fuel_consumption_rate_lph_per_mw,
    )

    return {
        "status": "valid" if comparison.user_plan and comparison.user_plan.is_feasible else "invalid",
        "user_plan": comparison.user_plan.model_dump() if comparison.user_plan else None,
        "voltrix_lp": comparison.voltrix_lp.model_dump(),
        "greedy_merit_order": comparison.greedy_merit_order.model_dump(),
        "generator_heavy": comparison.generator_heavy.model_dump(),
        "comparison": comparison.model_dump(),
    }

