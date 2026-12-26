"""
Optimization data schemas and solver output contracts.
Deterministic outputs for financial and ESG multi-objective optimization.
"""

from __future__ import annotations
from typing import Any, Dict, Optional, List
from pydantic import BaseModel, Field
from .plant import PlantState


class MachineAllocation(BaseModel):
    machine_id: str = Field(..., description="Unique machine component identifier")
    machine_name: str = Field(..., description="Display name of the machine")
    machine_type: str = Field(..., description="Equipment category (HVAC, PUMP, etc.)")
    is_critical: bool = Field(False, description="Whether machine is mission-critical (zero-shed)")
    required_mw: float = Field(..., description="Normal required operating demand in MW")
    allocated_mw: float = Field(..., description="Post-dispatch allocated power in MW")
    deficit_mw: float = Field(0.0, description="Machine-specific power shortfall / curtailment in MW")
    status: str = Field("NORMAL", description="Status e.g. PROTECTED, CURTAILED, OPTIMAL")


class Allocation(BaseModel):
    hvac_mw: float = Field(0.0, ge=0.0, description="HVAC curtailment allocation in MW.")
    pumps_mw: float = Field(0.0, ge=0.0, description="Pump shedding allocation in MW.")
    rolling_mw: float = Field(0.0, ge=0.0, description="Rolling mill shedding allocation in MW.")
    dgu_mw: float = Field(0.0, ge=0.0, description="Diesel / Gas dispatch unit generation in MW.")

    @property
    def total_mw(self) -> float:
        return self.hvac_mw + self.pumps_mw + self.rolling_mw + self.dgu_mw


class CostParameters(BaseModel):
    # Operating / shedding unit costs in $/MWh (per hour of active dispatch/shed)
    hvac_cost_per_mwh: float = Field(150.0, description="HVAC curtailment penalty ($/MWh).")
    pump_cost_per_mwh: float = Field(167.0, description="Pump shedding penalty ($/MWh).")
    rolling_cost_per_mwh: float = Field(300.0, description="Rolling mill interruption penalty ($/MWh).")
    dgu_cost_per_mwh: float = Field(231.0, description="DGU fuel + variable O&M cost ($/MWh).")

    # Carbon emissions factors in kg CO2 per MWh
    dgu_carbon_kg_per_mwh: float = Field(650.0, description="Emissions factor for DGU (kg CO2/MWh).")
    shed_carbon_kg_per_mwh: float = Field(0.0, description="Shedding has 0 direct combustion emissions.")

    # Carbon price in $/kg CO2 (e.g. $50/tonne = $0.05/kg)
    carbon_price_per_kg: float = Field(0.05, description="Carbon shadow price in $/kg CO2.")

    # Startup & delay penalties in $
    dgu_delay_penalty_per_hour: float = Field(0.0, description="Ramp / delay penalty for DGU dispatch ($/h).")


class OptimizationResult(BaseModel):
    status: str = Field(..., description="'optimal', 'infeasible', or 'fallback'.")
    deficit_mw: float = Field(..., description="Shortfall to be covered (MW).")
    beta: float = Field(..., description="Policy weight applied to carbon emissions (beta >= 0).")
    allocation: Allocation = Field(..., description="Chosen action breakdown in MW.")
    total_covered_mw: float = Field(..., description="Sum of allocations (MW).")
    unmet_deficit_mw: float = Field(0.0, description="Deficit remaining if infeasible (MW).")
    financial_cost_per_hour: float = Field(..., description="Direct operational cost in $/hour.")
    carbon_kg_per_hour: float = Field(..., description="Carbon emissions in kg CO2/hour.")
    carbon_cost_per_hour: float = Field(..., description="Calculated carbon cost: beta * kg * price ($/hour).")
    delay_penalty_per_hour: float = Field(0.0, description="Delay or ramping penalty in $/hour.")
    total_objective: float = Field(..., description="Total cost = financial + carbon + delay.")
    infeasibility_reason: Optional[str] = Field(None, description="Detailed explanation if infeasible.")
    breakdown: Dict[str, Any] = Field(default_factory=dict, description="Component-level arithmetic breakdown.")
    machine_allocations: List[MachineAllocation] = Field(default_factory=list, description="Machine-by-machine power and deficit breakdown.")

