"""
Deterministic Linear Programming (LP) Decision Engine.
Solves for the optimal combination of curtailment and generation to cover plant deficits
while respecting physical constraints and ESG policy weighting.
"""

from __future__ import annotations
from typing import Optional
from scipy.optimize import linprog
from backend.schemas.plant import PlantState
from backend.schemas.optimization import Allocation, CostParameters, OptimizationResult


def solve_dispatch(
    deficit_mw: float,
    plant_state: PlantState,
    beta: float = 1.0,
    costs: Optional[CostParameters] = None,
) -> OptimizationResult:
    """
    Solves linear program to meet predicted deficit at minimal weighted cost.
    
    Variables:
        x[0]: x_hvac (MW)
        x[1]: x_pumps (MW)
        x[2]: x_rolling (MW)
        x[3]: x_dgu (MW)
    """
    if costs is None:
        costs = CostParameters()

    # If no deficit, no action needed
    if deficit_mw <= 0.001:
        return OptimizationResult(
            status="optimal",
            deficit_mw=0.0,
            beta=beta,
            allocation=Allocation(hvac_mw=0.0, pumps_mw=0.0, rolling_mw=0.0, dgu_mw=0.0),
            total_covered_mw=0.0,
            unmet_deficit_mw=0.0,
            financial_cost_per_hour=0.0,
            carbon_kg_per_hour=0.0,
            carbon_cost_per_hour=0.0,
            delay_penalty_per_hour=0.0,
            total_objective=0.0,
            infeasibility_reason=None,
            breakdown={
                "status": "No deficit detected; normal operation.",
                "hvac_cost": 0.0,
                "pump_cost": 0.0,
                "rolling_cost": 0.0,
                "dgu_fuel_cost": 0.0,
                "dgu_carbon_kg": 0.0,
                "dgu_carbon_monetized": 0.0,
            }
        )

    # Upper bounds for each action
    cap_hvac = float(plant_state.hvac_shed_capacity_mw)
    cap_pumps = float(plant_state.pump_shed_capacity_mw)
    cap_rolling = float(plant_state.rolling_mill_shed_capacity_mw)
    cap_dgu = float(plant_state.dgu_available_mw)
    total_capacity = cap_hvac + cap_pumps + cap_rolling + cap_dgu

    # Pre-check total capacity feasibility
    if deficit_mw > total_capacity + 1e-4:
        return OptimizationResult(
            status="infeasible",
            deficit_mw=round(deficit_mw, 2),
            beta=beta,
            allocation=Allocation(
                hvac_mw=cap_hvac,
                pumps_mw=cap_pumps,
                rolling_mw=cap_rolling,
                dgu_mw=cap_dgu
            ),
            total_covered_mw=round(total_capacity, 2),
            unmet_deficit_mw=round(deficit_mw - total_capacity, 2),
            financial_cost_per_hour=round(
                cap_hvac * costs.hvac_cost_per_mwh +
                cap_pumps * costs.pump_cost_per_mwh +
                cap_rolling * costs.rolling_cost_per_mwh +
                cap_dgu * costs.dgu_cost_per_mwh,
                2
            ),
            carbon_kg_per_hour=round(cap_dgu * costs.dgu_carbon_kg_per_mwh, 2),
            carbon_cost_per_hour=round(
                beta * cap_dgu * costs.dgu_carbon_kg_per_mwh * costs.carbon_price_per_kg,
                2
            ),
            delay_penalty_per_hour=costs.dgu_delay_penalty_per_hour,
            total_objective=999999.0,
            infeasibility_reason=(
                f"Deficit of {deficit_mw:.2f} MW exceeds total available plant flexibility "
                f"({total_capacity:.2f} MW across HVAC, Pumps, Rolling Mill, and DGU). "
                f"Critical load constraint ({plant_state.critical_process_load_mw:.1f} MW non-sheddable) preserved."
            ),
            breakdown={"total_available_capacity_mw": total_capacity}
        )

    # Unit financial costs ($/MWh)
    c_fin = [
        costs.hvac_cost_per_mwh,
        costs.pump_cost_per_mwh,
        costs.rolling_cost_per_mwh,
        costs.dgu_cost_per_mwh,
    ]

    # Carbon emissions per MWh (kg CO2/MWh)
    carbon_rates = [
        costs.shed_carbon_kg_per_mwh,
        costs.shed_carbon_kg_per_mwh,
        costs.shed_carbon_kg_per_mwh,
        costs.dgu_carbon_kg_per_mwh,
    ]

    # Effective objective coefficient: c_fin + beta * (carbon_kg * carbon_price)
    c_obj = [
        c_fin[i] + beta * (carbon_rates[i] * costs.carbon_price_per_kg)
        for i in range(4)
    ]

    # Inequality: -(x_hvac + x_pumps + x_rolling + x_dgu) <= -deficit_mw
    A_ub = [[-1.0, -1.0, -1.0, -1.0]]
    b_ub = [-deficit_mw]

    bounds = [
        (0.0, cap_hvac),
        (0.0, cap_pumps),
        (0.0, cap_rolling),
        (0.0, cap_dgu),
    ]

    res = linprog(c_obj, A_ub=A_ub, b_ub=b_ub, bounds=bounds, method="highs")

    if not res.success:
        return OptimizationResult(
            status="infeasible",
            deficit_mw=round(deficit_mw, 2),
            beta=beta,
            allocation=Allocation(),
            total_covered_mw=0.0,
            unmet_deficit_mw=round(deficit_mw, 2),
            financial_cost_per_hour=0.0,
            carbon_kg_per_hour=0.0,
            carbon_cost_per_hour=0.0,
            delay_penalty_per_hour=0.0,
            total_objective=0.0,
            infeasibility_reason=f"Solver returned infeasible: {res.message}",
            breakdown={}
        )

    x_hvac, x_pumps, x_rolling, x_dgu = [round(float(v), 2) for v in res.x]

    # Re-calculate exact verified arithmetic
    fin_cost = (
        x_hvac * costs.hvac_cost_per_mwh +
        x_pumps * costs.pump_cost_per_mwh +
        x_rolling * costs.rolling_cost_per_mwh +
        x_dgu * costs.dgu_cost_per_mwh
    )
    carbon_kg = x_dgu * costs.dgu_carbon_kg_per_mwh
    carbon_cost = beta * (carbon_kg * costs.carbon_price_per_kg)
    delay_penalty = costs.dgu_delay_penalty_per_hour if x_dgu > 0.0 else 0.0
    total_obj = fin_cost + carbon_cost + delay_penalty

    allocation = Allocation(
        hvac_mw=x_hvac,
        pumps_mw=x_pumps,
        rolling_mw=x_rolling,
        dgu_mw=x_dgu,
    )

    breakdown = {
        "hvac_cost": round(x_hvac * costs.hvac_cost_per_mwh, 2),
        "pump_cost": round(x_pumps * costs.pump_cost_per_mwh, 2),
        "rolling_cost": round(x_rolling * costs.rolling_cost_per_mwh, 2),
        "dgu_fuel_cost": round(x_dgu * costs.dgu_cost_per_mwh, 2),
        "dgu_carbon_kg": round(carbon_kg, 2),
        "dgu_carbon_monetized": round(carbon_cost, 2),
    }

    return OptimizationResult(
        status="optimal",
        deficit_mw=round(deficit_mw, 2),
        beta=beta,
        allocation=allocation,
        total_covered_mw=round(allocation.total_mw, 2),
        unmet_deficit_mw=0.0,
        financial_cost_per_hour=round(fin_cost, 2),
        carbon_kg_per_hour=round(carbon_kg, 2),
        carbon_cost_per_hour=round(carbon_cost, 2),
        delay_penalty_per_hour=round(delay_penalty, 2),
        total_objective=round(total_obj, 2),
        infeasibility_reason=None,
        breakdown=breakdown,
    )
