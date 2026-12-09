"""
Controlled Equipment and Power Source Registries for VOLTRIX.
Enforces physical and deterministic constraints on industrial equipment.
Gemini chooses and configures scenarios from this registry; it cannot invent physics.
"""

from __future__ import annotations
from typing import Dict, Any
from pydantic import BaseModel, Field


class MachineSpec(BaseModel):
    machine_type: str
    display_name: str
    min_mw: float
    max_mw: float
    normal_mw: float
    sheddable: bool
    is_critical: bool
    priority: str  # "critical", "high", "medium", "low"
    shed_penalty_per_mwh: float
    response_time_seconds: int
    description: str


class SourceSpec(BaseModel):
    source_type: str
    display_name: str
    min_capacity_mw: float
    max_capacity_mw: float
    normal_capacity_mw: float
    cost_per_mwh: float
    carbon_kg_per_mwh: float
    dispatchable: bool
    description: str


# ---------------------------------------------------------------------------
# Section 7: Controlled Machine Registry
# ---------------------------------------------------------------------------
MACHINE_REGISTRY: Dict[str, MachineSpec] = {
    "HVAC": MachineSpec(
        machine_type="HVAC",
        display_name="Industrial HVAC & Ventilation",
        min_mw=2.0,
        max_mw=30.0,
        normal_mw=15.0,
        sheddable=True,
        is_critical=False,
        priority="low",
        shed_penalty_per_mwh=80.0,
        response_time_seconds=30,
        description="Building and facility climate control. First sheddable flexibility buffer.",
    ),
    "PUMP": MachineSpec(
        machine_type="PUMP",
        display_name="Process Cooling & Water Pumps",
        min_mw=5.0,
        max_mw=40.0,
        normal_mw=20.0,
        sheddable=True,
        is_critical=False,
        priority="medium",
        shed_penalty_per_mwh=140.0,
        response_time_seconds=60,
        description="Hydraulic recirculators and slurry pumps. Medium priority shedding.",
    ),
    "ROLLING_MILL": MachineSpec(
        machine_type="ROLLING_MILL",
        display_name="Heavy Steel Rolling Mill",
        min_mw=10.0,
        max_mw=80.0,
        normal_mw=45.0,
        sheddable=True,
        is_critical=False,
        priority="high",
        shed_penalty_per_mwh=280.0,
        response_time_seconds=120,
        description="Heavy roughing and finishing roll stands. High economic curtailment cost.",
    ),
    "COMPRESSOR": MachineSpec(
        machine_type="COMPRESSOR",
        display_name="High-Pressure Air Compressor",
        min_mw=3.0,
        max_mw=25.0,
        normal_mw=12.0,
        sheddable=True,
        is_critical=False,
        priority="medium",
        shed_penalty_per_mwh=110.0,
        response_time_seconds=45,
        description="Central pneumatic supply compressor bank with local buffer receiver.",
    ),
    "FURNACE": MachineSpec(
        machine_type="FURNACE",
        display_name="Electric Arc Smelter / Furnace",
        min_mw=20.0,
        max_mw=90.0,
        normal_mw=50.0,
        sheddable=False,
        is_critical=True,
        priority="critical",
        shed_penalty_per_mwh=1000.0,
        response_time_seconds=600,
        description="High-temperature melt vessel. Safety-critical: freeze risk if shed.",
    ),
    "CHILLER": MachineSpec(
        machine_type="CHILLER",
        display_name="Cryogenic & Brine Chiller",
        min_mw=4.0,
        max_mw=35.0,
        normal_mw=18.0,
        sheddable=True,
        is_critical=False,
        priority="medium",
        shed_penalty_per_mwh=160.0,
        response_time_seconds=90,
        description="Continuous process refrigeration and reactor jacket cooling.",
    ),
    "WATER_TREATMENT": MachineSpec(
        machine_type="WATER_TREATMENT",
        display_name="Effluent & Water Treatment Plant",
        min_mw=2.0,
        max_mw=20.0,
        normal_mw=8.0,
        sheddable=True,
        is_critical=False,
        priority="low",
        shed_penalty_per_mwh=75.0,
        response_time_seconds=180,
        description="Secondary filtration and reverse osmosis with storage buffer tanks.",
    ),
    "AIR_SEPARATION": MachineSpec(
        machine_type="AIR_SEPARATION",
        display_name="Cryogenic Air Separation Unit (ASU)",
        min_mw=8.0,
        max_mw=45.0,
        normal_mw=24.0,
        sheddable=True,
        is_critical=False,
        priority="medium",
        shed_penalty_per_mwh=190.0,
        response_time_seconds=150,
        description="Oxygen and nitrogen liquefaction plant with liquid storage buffer.",
    ),
    "MOTOR_BANK": MachineSpec(
        machine_type="MOTOR_BANK",
        display_name="Conveyor & Drive Motor Bank",
        min_mw=4.0,
        max_mw=30.0,
        normal_mw=16.0,
        sheddable=True,
        is_critical=False,
        priority="medium",
        shed_penalty_per_mwh=130.0,
        response_time_seconds=60,
        description="Bulk material handling, belt conveyors, and mechanical drives.",
    ),
    "REFRIGERATION": MachineSpec(
        machine_type="REFRIGERATION",
        display_name="Industrial Cold Storage Compressors",
        min_mw=3.0,
        max_mw=25.0,
        normal_mw=14.0,
        sheddable=True,
        is_critical=False,
        priority="low",
        shed_penalty_per_mwh=95.0,
        response_time_seconds=120,
        description="Thermal mass storage allows temporary 15-minute load shedding.",
    ),
}

# ---------------------------------------------------------------------------
# Section 8: Controlled Power Source Registry
# ---------------------------------------------------------------------------
SOURCE_REGISTRY: Dict[str, SourceSpec] = {
    "SOLAR": SourceSpec(
        source_type="SOLAR",
        display_name="Rooftop & Ground Solar PV",
        min_capacity_mw=10.0,
        max_capacity_mw=150.0,
        normal_capacity_mw=70.0,
        cost_per_mwh=0.0,
        carbon_kg_per_mwh=0.0,
        dispatchable=False,
        description="Intermittent photovoltaic generation subject to cloud shading.",
    ),
    "WIND": SourceSpec(
        source_type="WIND",
        display_name="On-Site Wind Turbine Array",
        min_capacity_mw=10.0,
        max_capacity_mw=120.0,
        normal_capacity_mw=40.0,
        cost_per_mwh=0.0,
        carbon_kg_per_mwh=0.0,
        dispatchable=False,
        description="Intermittent aerogenerator subject to wind shear and atmospheric lulls.",
    ),
    "GRID": SourceSpec(
        source_type="GRID",
        display_name="High-Voltage Utility Grid Interconnection",
        min_capacity_mw=20.0,
        max_capacity_mw=250.0,
        normal_capacity_mw=100.0,
        cost_per_mwh=75.0,
        carbon_kg_per_mwh=380.0,
        dispatchable=True,
        description="Primary utility interconnect governed by contractual import capacity.",
    ),
    "DIESEL_GENERATOR": SourceSpec(
        source_type="DIESEL_GENERATOR",
        display_name="Emergency Diesel Genset (DGU)",
        min_capacity_mw=10.0,
        max_capacity_mw=100.0,
        normal_capacity_mw=50.0,
        cost_per_mwh=250.0,
        carbon_kg_per_mwh=650.0,
        dispatchable=True,
        description="Fast-response dispatchable thermal generation with fuel cost and carbon penalty.",
    ),
    "BATTERY": SourceSpec(
        source_type="BATTERY",
        display_name="Lithium-Ion BESS Storage",
        min_capacity_mw=5.0,
        max_capacity_mw=60.0,
        normal_capacity_mw=25.0,
        cost_per_mwh=45.0,
        carbon_kg_per_mwh=20.0,
        dispatchable=True,
        description="Electrochemical battery energy storage system for instantaneous peak shaving.",
    ),
}
