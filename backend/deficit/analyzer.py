"""
Deficit Analyzer.
Calculates anticipated plant shortfalls deterministically from generation forecasts and demand.
Formula:
    net_load = demand - predicted_generation
    deficit = max(net_load - grid_import_limit, 0.0)
"""

from __future__ import annotations
from typing import Dict, List, Optional
from pydantic import BaseModel, Field
from backend.schemas.plant import PlantState
from backend.schemas.forecast import ForecastResult, ForecastHorizonPoint


class DeficitStep(BaseModel):
    horizon_minutes: int
    predicted_gen_mw: float
    demand_mw: float
    grid_import_limit_mw: float
    net_load_mw: float
    deficit_mw: float
    is_deficit: bool


class DeficitAnalysisResult(BaseModel):
    timestamp: str
    risk_mode: str = Field("balanced", description="'conservative' (p10), 'balanced' (p50), or 'optimistic' (p90)")
    max_deficit_mw: float = Field(..., description="Maximum expected shortfall across 15-min horizon (MW).")
    time_to_max_deficit_minutes: int = Field(..., description="Lead time in minutes until peak deficit.")
    deficit_at_15min_mw: float = Field(..., description="Shortfall at horizon t+15 min (MW).")
    has_alert: bool = Field(..., description="True if any deficit > 0 is anticipated in horizon.")
    steps: List[DeficitStep] = Field(..., description="Step-by-step breakdown for t+5, t+10, t+15.")
    quantiles_at_15min: Dict[str, float] = Field(
        ...,
        description="Deficit calculated under p10, p50, and p90 generation forecasts."
    )


def compute_step_deficit(
    gen_mw: float,
    demand_mw: float,
    import_limit_mw: float,
    horizon_min: int,
) -> DeficitStep:
    net_load = max(demand_mw - gen_mw, 0.0)
    deficit = max(net_load - import_limit_mw, 0.0)
    return DeficitStep(
        horizon_minutes=horizon_min,
        predicted_gen_mw=round(gen_mw, 2),
        demand_mw=round(demand_mw, 2),
        grid_import_limit_mw=round(import_limit_mw, 2),
        net_load_mw=round(net_load, 2),
        deficit_mw=round(deficit, 2),
        is_deficit=deficit > 0.0,
    )


def analyze_deficit(
    plant_state: PlantState,
    forecast: ForecastResult,
    risk_mode: str = "balanced",
) -> DeficitAnalysisResult:
    """
    Analyzes generation forecast against plant demand and grid capacity.
    
    Args:
        plant_state: Current state of plant demand and grid import limits.
        forecast: Probabilistic 3-step forecast.
        risk_mode: 'conservative' (p10), 'balanced' (p50), or 'optimistic' (p90).
    """
    mode_attr = {
        "conservative": "p10_mw",
        "balanced": "p50_mw",
        "optimistic": "p90_mw",
    }.get(risk_mode.lower(), "p50_mw")

    steps: List[DeficitStep] = []
    for pt in forecast.forecasts:
        gen = getattr(pt, mode_attr)
        step = compute_step_deficit(
            gen_mw=gen,
            demand_mw=plant_state.demand_mw,
            import_limit_mw=plant_state.grid_import_limit_mw,
            horizon_min=pt.horizon_minutes,
        )
        steps.append(step)

    # Calculate deficit across all 3 quantiles at 15-minute mark
    pt15 = next((p for p in forecast.forecasts if p.horizon_minutes == 15), forecast.forecasts[-1])
    q_deficits = {
        "p10_deficit_mw": round(max(plant_state.demand_mw - pt15.p10_mw - plant_state.grid_import_limit_mw, 0.0), 2),
        "p50_deficit_mw": round(max(plant_state.demand_mw - pt15.p50_mw - plant_state.grid_import_limit_mw, 0.0), 2),
        "p90_deficit_mw": round(max(plant_state.demand_mw - pt15.p90_mw - plant_state.grid_import_limit_mw, 0.0), 2),
    }

    max_step = max(steps, key=lambda s: s.deficit_mw)
    pt15_step = next((s for s in steps if s.horizon_minutes == 15), steps[-1])

    return DeficitAnalysisResult(
        timestamp=plant_state.timestamp.isoformat(),
        risk_mode=risk_mode,
        max_deficit_mw=max_step.deficit_mw,
        time_to_max_deficit_minutes=max_step.horizon_minutes if max_step.deficit_mw > 0 else 15,
        deficit_at_15min_mw=pt15_step.deficit_mw,
        has_alert=any(s.is_deficit for s in steps),
        steps=steps,
        quantiles_at_15min=q_deficits,
    )
