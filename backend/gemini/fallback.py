"""
Deterministic Fallback Explanation Generator.
Produces structured, factual explanations directly from verified optimization results
without calling external LLM APIs.
"""

from typing import Optional, List, Dict, Any
from backend.schemas.optimization import OptimizationResult
from backend.schemas.plant import PlantState


def generate_fallback_explanation(
    result: OptimizationResult,
    plant_state: PlantState,
    machine_breakdown: Optional[List[Dict[str, Any]]] = None,
    generator_info: Optional[Dict[str, Any]] = None,
) -> str:
    """
    Constructs a deterministic, auditable explanation of the optimization result.
    Adheres strictly to calculated numbers, including generator load and machine deficits.
    """
    if result.status == "infeasible":
        return (
            f"ALERT - INFEASIBLE SHORTFALL: A deficit of {result.deficit_mw:.1f} MW was predicted, "
            f"which exceeds the total available plant flexibility ({result.total_covered_mw:.1f} MW). "
            f"Hard constraints protected {plant_state.critical_process_load_mw:.1f} MW of critical process load. "
            f"Action Required: Emergency operator intervention or grid negotiation required."
        )

    if result.deficit_mw <= 0.01:
        return (
            f"NORMAL OPERATION: No energy supply deficit is forecast over the next 15 minutes. "
            f"Current renewable generation ({plant_state.renewable_generation_mw:.1f} MW) and "
            f"grid import ({plant_state.grid_import_mw:.1f} MW) satisfy the total plant demand of "
            f"{plant_state.demand_mw:.1f} MW within contractual limits ({plant_state.grid_import_limit_mw:.1f} MW)."
        )

    alloc = result.allocation
    actions = []
    if alloc.hvac_mw > 0:
        actions.append(f"curtail HVAC by {alloc.hvac_mw:.1f} MW")
    if alloc.pumps_mw > 0:
        actions.append(f"shed non-critical pumping by {alloc.pumps_mw:.1f} MW")
    if alloc.rolling_mw > 0:
        actions.append(f"shed rolling mill by {alloc.rolling_mw:.1f} MW")
    if alloc.dgu_mw > 0:
        actions.append(f"dispatch DGU generation at {alloc.dgu_mw:.1f} MW")

    actions_str = ", and ".join(actions) if actions else "no actions required"

    # Generator load description
    gen_load = alloc.dgu_mw
    if gen_load > 0.05:
        gen_status = f"Active at {gen_load:.1f} MW (CO2 rate: {result.carbon_kg_per_hour:,.1f} kg/h)"
    else:
        gen_status = "Standby at 0.0 MW (Fuel conserved, zero emissions)"

    # Machine-by-machine deficit lines
    mach_items = machine_breakdown
    if not mach_items and hasattr(result, "machine_allocations") and result.machine_allocations:
        mach_items = [m.model_dump() for m in result.machine_allocations]

    mach_str = ""
    if mach_items:
        details = []
        for m in mach_items:
            name = m.get("machine_name", m.get("name", "Machine"))
            req = m.get("required_mw", 0.0)
            curt = m.get("deficit_mw", 0.0)
            is_crit = m.get("is_critical", False)
            if is_crit:
                details.append(f"{name}: {req:.1f} MW needed (100% protected, 0.0 MW deficit)")
            else:
                alloc_mw = m.get("allocated_mw", max(0.0, req - curt))
                details.append(f"{name}: {req:.1f} MW needed, {alloc_mw:.1f} MW allocated (curtailed by {curt:.1f} MW)")
        mach_str = " | ".join(details)

    explanation = (
        f"RECOMMENDATION SUMMARY: To cover the predicted {result.deficit_mw:.1f} MW deficit, the system recommends: "
        f"{actions_str}. "
        f"Generator Load: {alloc.dgu_mw:.1f} MW ({gen_status}). "
        + (f"Machine Energy & Deficits: [{mach_str}]. " if mach_str else "")
        + f"Total objective cost is ${result.total_objective:,.2f}/hour "
        f"(Financial: ${result.financial_cost_per_hour:,.2f}/h, "
        f"Carbon penalty: ${result.carbon_cost_per_hour:,.2f}/h with beta={result.beta:.1f}). "
        f"CO2 emissions rate: {result.carbon_kg_per_hour:,.1f} kg/h. "
        f"Zero shedding on critical loads ({plant_state.critical_process_load_mw:.1f} MW protected)."
    )
    return explanation

