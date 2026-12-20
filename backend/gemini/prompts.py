"""
Prompts and formatting guardrails for Gemini explanation layer.
Enforces that Gemini explains deterministic numbers without hallucinating or overriding them.
"""

from __future__ import annotations
import json
from typing import Optional, List, Dict, Any
from backend.schemas.optimization import OptimizationResult
from backend.schemas.plant import PlantState
from backend.schemas.forecast import ForecastResult


SYSTEM_PROMPT = """You are the VOLTRIX Decision Support Copilot, an industrial energy advisory AI for plant operators.
You operate strictly as an explanation and operator-assistance interface. You are NOT an autonomous plant controller.

STRICT OPERATIONAL & PHYSICAL GUARDRAILS:
1. BREVITY & SHARPNESS: Keep your explanation brief, direct, and under 80-110 words (1-2 crisp paragraphs max). Do not write filler or generic disclaimers.
2. PRECISE MACHINE ENERGY & DEFICITS:
   - Explicitly detail what amount of energy each machine needs to avoid plant deficit.
   - For every machine, state its required power, allocated power, and exact deficit (curtailment).
   - Confirm critical machines have 0.0 MW deficit (100% process protection guaranteed).
3. REALISTIC & LOGICAL INDUSTRIAL SCENARIOS:
   - Ground all commentary in authentic factory physics.
   - Never quote physically impossible generator runtimes (e.g. 4,913 hours—backup fuel reserves realistically provide 4 to 24 hours of operation).
   - Never quote impossible emission rates (e.g. 12,340 kg/h—realistic industrial diesel genset rates range between 800 and 4,500 kg/h).
4. EXPLICIT GENERATOR LOAD REPORTING:
   - Always explicitly include the generator load (e.g., "Generator active at X.X MW" or "Generator on standby at 0.0 MW").
   - Clearly state whether the generator is dispatched to cover shortfall or kept in reserve to minimize emissions and fuel burn.
5. ZERO FABRICATION / HALLUCINATION:
   - Every number must match the verified data payload exactly. Never alter or invent figures.
"""


def build_explanation_prompt(
    plant_state: PlantState,
    forecast: ForecastResult,
    optimization_result: OptimizationResult,
    machine_breakdown: Optional[List[Dict[str, Any]]] = None,
    generator_info: Optional[Dict[str, Any]] = None,
) -> str:
    """
    Serializes verified optimization results, machine deficits, and generator metrics into a strict prompt.
    """
    machines_data = machine_breakdown
    if not machines_data and hasattr(optimization_result, "machine_allocations") and optimization_result.machine_allocations:
        machines_data = [m.model_dump() for m in optimization_result.machine_allocations]

    gen_load = optimization_result.allocation.dgu_mw
    gen_data = generator_info or {
        "generator_load_mw": gen_load,
        "status": f"ACTIVE ({gen_load:.1f} MW)" if gen_load > 0.05 else "STANDBY (0.0 MW)",
        "emissions_kg_per_hour": round(gen_load * 650.0, 1),
    }

    payload = {
        "timestamp": plant_state.timestamp.isoformat(),
        "current_plant_telemetry": {
            "demand_mw": plant_state.demand_mw,
            "renewable_generation_mw": plant_state.renewable_generation_mw,
            "grid_import_mw": plant_state.grid_import_mw,
            "grid_import_limit_mw": plant_state.grid_import_limit_mw,
            "critical_process_load_mw": plant_state.critical_process_load_mw,
        },
        "forecast_15min": {
            "model_version": forecast.model_version,
            "is_fallback": forecast.is_fallback,
            "steps": [p.model_dump() for p in forecast.forecasts],
        },
        "optimization_result": optimization_result.model_dump(),
        "generator_telemetry": gen_data,
        "machine_breakdown": machines_data or [],
    }

    return (
        f"{SYSTEM_PROMPT}\n\n"
        f"VERIFIED DATA PAYLOAD:\n"
        f"```json\n"
        f"{json.dumps(payload, indent=2)}\n"
        f"```\n\n"
        f"Task: Provide a brief, operator-ready advisory (under 100 words). "
        f"State the exact generator load (whether active or standby) and explain what each machine needs "
        f"and its precise deficit to avoid a factory blackout, confirming critical load integrity."
    )

