"""
Plan Evaluator and Alternative Plans Engine for VOLTRIX.
Evaluates operator plans, deterministic greedy merit-order baseline,
and generator-heavy alternatives against authoritative physical constraints.
All calculations are strictly deterministic and backend-authoritative.
"""

from __future__ import annotations
from typing import Dict, List, Optional, Any
from pydantic import BaseModel, Field

from backend.schemas.plant import PlantState
from backend.schemas.optimization import Allocation, CostParameters, OptimizationResult


class PlanMetrics(BaseModel):
    name: str
    allocation: Allocation
    status: str  # "optimal", "feasible", "infeasible", "valid_override", "constraint_violation"
    total_covered_mw: float
    deficit_mw: float
    unmet_deficit_mw: float
    financial_cost_per_hour: float
    carbon_kg_per_hour: float
    carbon_cost_per_hour: float
    total_objective: float
    generator_runtime_minutes: float
    curtailment_mw: float
    generator_mw: float
    is_feasible: bool
    violations: List[str] = []


class AlternativePlansComparison(BaseModel):
    deficit_mw: float
    beta: float
    voltrix_lp: PlanMetrics
    greedy_merit_order: PlanMetrics
    generator_heavy: PlanMetrics
    user_plan: Optional[PlanMetrics] = None


def evaluate_plan_metrics(
    name: str,
    allocation: Allocation,
    deficit_mw: float,
    plant_state: PlantState,
    beta: float = 1.0,
    costs: Optional[CostParameters] = None,
    fuel_remaining_liters: float = 15000.0,
    consumption_rate_lph_per_mw: float = 240.0,
) -> PlanMetrics:
    """
    Evaluates any candidate power allocation against hard physical constraints
    and deterministically calculates cost, carbon, runtime, and feasibility.
    """
    if costs is None:
        costs = CostParameters()

    violations: List[str] = []

    # 1. Capacity constraints
    if allocation.hvac_mw > plant_state.hvac_shed_capacity_mw + 0.05:
        violations.append(
            f"HVAC curtailment ({allocation.hvac_mw:.1f} MW) exceeds maximum shedding capacity ({plant_state.hvac_shed_capacity_mw:.1f} MW)"
        )
    if allocation.pumps_mw > plant_state.pump_shed_capacity_mw + 0.05:
        violations.append(
            f"Pumps curtailment ({allocation.pumps_mw:.1f} MW) exceeds maximum shedding capacity ({plant_state.pump_shed_capacity_mw:.1f} MW)"
        )
    if allocation.rolling_mw > plant_state.rolling_mill_shed_capacity_mw + 0.05:
        violations.append(
            f"Rolling mill curtailment ({allocation.rolling_mw:.1f} MW) exceeds maximum shedding capacity ({plant_state.rolling_mill_shed_capacity_mw:.1f} MW)"
        )
    if allocation.dgu_mw > plant_state.dgu_available_mw + 0.05:
        violations.append(
            f"Generator dispatch ({allocation.dgu_mw:.1f} MW) exceeds available generator capacity ({plant_state.dgu_available_mw:.1f} MW)"
        )

    # 2. Critical load constraint
    total_shed = allocation.hvac_mw + allocation.pumps_mw + allocation.rolling_mw
    retained_load = plant_state.demand_mw - total_shed
    if retained_load < plant_state.critical_process_load_mw - 0.05:
        violations.append(
            f"Total shedding ({total_shed:.1f} MW) infringes on critical non-sheddable process load ({plant_state.critical_process_load_mw:.1f} MW)"
        )

    # 3. Deficit coverage
    total_covered = round(total_shed + allocation.dgu_mw, 2)
    unmet = max(0.0, round(deficit_mw - total_covered, 2))
    if unmet > 0.05 and deficit_mw > 0:
        violations.append(f"Allocation covers only {total_covered:.1f} MW of required {deficit_mw:.1f} MW deficit (short by {unmet:.1f} MW)")

    # 4. Deterministic Financial Cost
    fin_cost = round(
        allocation.hvac_mw * costs.hvac_cost_per_mwh +
        allocation.pumps_mw * costs.pump_cost_per_mwh +
        allocation.rolling_mw * costs.rolling_cost_per_mwh +
        allocation.dgu_mw * costs.dgu_cost_per_mwh,
        2
    )

    # 5. Deterministic Carbon and ESG cost
    carbon_kg = round(allocation.dgu_mw * costs.dgu_carbon_kg_per_mwh, 2)
    carbon_cost = round(beta * carbon_kg * costs.carbon_price_per_kg, 2)
    delay_penalty = costs.dgu_delay_penalty_per_hour if allocation.dgu_mw > 0.05 else 0.0
    total_obj = round(fin_cost + carbon_cost + delay_penalty, 2)

    # 6. Deterministic Generator Runtime (minutes)
    # Section 41: runtime = fuel_remaining / consumption_rate
    # Grounded in physical generator fuel burn: idle baseline + variable load burn
    if allocation.dgu_mw > 0.05:
        hourly_fuel_burn = max(80.0, consumption_rate_lph_per_mw * allocation.dgu_mw)
        runtime_hours = fuel_remaining_liters / hourly_fuel_burn
        # Standard industrial fuel tank autonomy strictly caps continuous runtime to realistic bounds (0.5h to 24.0h)
        runtime_hours = min(24.0, max(0.5, runtime_hours))
        generator_runtime_min = round(runtime_hours * 60.0, 1)
    else:
        # Generator standby: fuel reserve is 100% intact (~12.0 hours rated emergency autonomy)
        generator_runtime_min = 720.0

    is_feasible = len(violations) == 0

    return PlanMetrics(
        name=name,
        allocation=allocation,
        status="feasible" if is_feasible else "constraint_violation",
        total_covered_mw=total_covered,
        deficit_mw=round(deficit_mw, 2),
        unmet_deficit_mw=unmet,
        financial_cost_per_hour=fin_cost,
        carbon_kg_per_hour=carbon_kg,
        carbon_cost_per_hour=carbon_cost,
        total_objective=total_obj if is_feasible else total_obj + 999999.0,
        generator_runtime_minutes=generator_runtime_min,
        curtailment_mw=round(total_shed, 2),
        generator_mw=round(allocation.dgu_mw, 2),
        is_feasible=is_feasible,
        violations=violations,
    )


def compute_greedy_merit_order_baseline(
    deficit_mw: float,
    plant_state: PlantState,
    beta: float = 1.0,
    costs: Optional[CostParameters] = None,
    fuel_remaining_liters: float = 15000.0,
    consumption_rate_lph_per_mw: float = 240.0,
) -> PlanMetrics:
    """
    Section 39: GREEDY MERIT-ORDER BASELINE.
    Sorts eligible resources strictly by effective marginal cost and allocates sequentially.
    """
    if costs is None:
        costs = CostParameters()

    if deficit_mw <= 0.001:
        return evaluate_plan_metrics(
            name="GREEDY BASELINE",
            allocation=Allocation(),
            deficit_mw=0.0,
            plant_state=plant_state,
            beta=beta,
            costs=costs,
            fuel_remaining_liters=fuel_remaining_liters,
            consumption_rate_lph_per_mw=consumption_rate_lph_per_mw,
        )

    # 1. Calculate effective cost for each resource: financial + beta * carbon
    resources = [
        {
            "name": "hvac",
            "capacity": plant_state.hvac_shed_capacity_mw,
            "cost": costs.hvac_cost_per_mwh + beta * (costs.shed_carbon_kg_per_mwh * costs.carbon_price_per_kg),
        },
        {
            "name": "pumps",
            "capacity": plant_state.pump_shed_capacity_mw,
            "cost": costs.pump_cost_per_mwh + beta * (costs.shed_carbon_kg_per_mwh * costs.carbon_price_per_kg),
        },
        {
            "name": "rolling",
            "capacity": plant_state.rolling_mill_shed_capacity_mw,
            "cost": costs.rolling_cost_per_mwh + beta * (costs.shed_carbon_kg_per_mwh * costs.carbon_price_per_kg),
        },
        {
            "name": "dgu",
            "capacity": plant_state.dgu_available_mw,
            "cost": costs.dgu_cost_per_mwh + beta * (costs.dgu_carbon_kg_per_mwh * costs.carbon_price_per_kg),
        },
    ]

    # 2. Sort eligible resources by effective cost (cheapest first)
    resources.sort(key=lambda r: r["cost"])

    # 3. Allocate sequentially respecting capacities
    needed = deficit_mw
    alloc_map = {"hvac": 0.0, "pumps": 0.0, "rolling": 0.0, "dgu": 0.0}

    for res in resources:
        take = min(res["capacity"], needed)
        alloc_map[res["name"]] = round(take, 2)
        needed = max(0.0, needed - take)
        if needed <= 0.001:
            break

    greedy_alloc = Allocation(
        hvac_mw=alloc_map["hvac"],
        pumps_mw=alloc_map["pumps"],
        rolling_mw=alloc_map["rolling"],
        dgu_mw=alloc_map["dgu"],
    )

    return evaluate_plan_metrics(
        name="GREEDY BASELINE",
        allocation=greedy_alloc,
        deficit_mw=deficit_mw,
        plant_state=plant_state,
        beta=beta,
        costs=costs,
        fuel_remaining_liters=fuel_remaining_liters,
        consumption_rate_lph_per_mw=consumption_rate_lph_per_mw,
    )


def compute_generator_heavy_plan(
    deficit_mw: float,
    plant_state: PlantState,
    beta: float = 1.0,
    costs: Optional[CostParameters] = None,
    fuel_remaining_liters: float = 15000.0,
    consumption_rate_lph_per_mw: float = 240.0,
) -> PlanMetrics:
    """
    Section 38: GENERATOR-HEAVY PLAN.
    Dispatches thermal generator first to avoid cutting industrial machine loads.
    """
    if costs is None:
        costs = CostParameters()

    if deficit_mw <= 0.001:
        return evaluate_plan_metrics(
            name="GENERATOR-HEAVY PLAN",
            allocation=Allocation(),
            deficit_mw=0.0,
            plant_state=plant_state,
            beta=beta,
            costs=costs,
        )

    # 1. Dispatch generator first
    dgu_take = min(plant_state.dgu_available_mw, deficit_mw)
    remaining = max(0.0, deficit_mw - dgu_take)

    # 2. Fill remaining shortfall with lowest-impact sheddable loads (HVAC -> Pumps -> Rolling)
    hvac_take = min(plant_state.hvac_shed_capacity_mw, remaining)
    remaining = max(0.0, remaining - hvac_take)

    pump_take = min(plant_state.pump_shed_capacity_mw, remaining)
    remaining = max(0.0, remaining - pump_take)

    rolling_take = min(plant_state.rolling_mill_shed_capacity_mw, remaining)

    alloc = Allocation(
        hvac_mw=round(hvac_take, 2),
        pumps_mw=round(pump_take, 2),
        rolling_mw=round(rolling_take, 2),
        dgu_mw=round(dgu_take, 2),
    )

    return evaluate_plan_metrics(
        name="GENERATOR-HEAVY PLAN",
        allocation=alloc,
        deficit_mw=deficit_mw,
        plant_state=plant_state,
        beta=beta,
        costs=costs,
        fuel_remaining_liters=fuel_remaining_liters,
        consumption_rate_lph_per_mw=consumption_rate_lph_per_mw,
    )


def compare_all_plans(
    voltrix_opt: OptimizationResult,
    deficit_mw: float,
    plant_state: PlantState,
    user_allocation: Optional[Allocation] = None,
    beta: float = 1.0,
    costs: Optional[CostParameters] = None,
    fuel_remaining_liters: float = 15000.0,
    consumption_rate_lph_per_mw: float = 240.0,
) -> AlternativePlansComparison:
    """
    Section 38: Generates complete deterministic comparison across 4 plans:
    1. VOLTRIX LP PLAN
    2. GREEDY MERIT-ORDER BASELINE
    3. GENERATOR-HEAVY PLAN
    4. USER PLAN (if provided)
    """
    voltrix_metrics = evaluate_plan_metrics(
        name="VOLTRIX LP PLAN",
        allocation=voltrix_opt.allocation,
        deficit_mw=deficit_mw,
        plant_state=plant_state,
        beta=beta,
        costs=costs,
        fuel_remaining_liters=fuel_remaining_liters,
        consumption_rate_lph_per_mw=consumption_rate_lph_per_mw,
    )

    greedy_metrics = compute_greedy_merit_order_baseline(
        deficit_mw=deficit_mw,
        plant_state=plant_state,
        beta=beta,
        costs=costs,
        fuel_remaining_liters=fuel_remaining_liters,
        consumption_rate_lph_per_mw=consumption_rate_lph_per_mw,
    )

    gen_heavy_metrics = compute_generator_heavy_plan(
        deficit_mw=deficit_mw,
        plant_state=plant_state,
        beta=beta,
        costs=costs,
        fuel_remaining_liters=fuel_remaining_liters,
        consumption_rate_lph_per_mw=consumption_rate_lph_per_mw,
    )

    user_metrics = None
    if user_allocation is not None:
        user_metrics = evaluate_plan_metrics(
            name="YOUR PLAN",
            allocation=user_allocation,
            deficit_mw=deficit_mw,
            plant_state=plant_state,
            beta=beta,
            costs=costs,
            fuel_remaining_liters=fuel_remaining_liters,
            consumption_rate_lph_per_mw=consumption_rate_lph_per_mw,
        )

    return AlternativePlansComparison(
        deficit_mw=round(deficit_mw, 2),
        beta=beta,
        voltrix_lp=voltrix_metrics,
        greedy_merit_order=greedy_metrics,
        generator_heavy=gen_heavy_metrics,
        user_plan=user_metrics,
    )
