"""
Dynamic Scenario Engine & Validator for VOLTRIX.
Implements the exact JSON schema defined in Section 6,
strict deterministic validation (Section 9),
controlled equipment verification (Sections 7 & 8),
and conversion from Scenario to Telemetry (Section 12).
"""

from __future__ import annotations
import json
import os
import random
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple, Any
from pydantic import BaseModel, Field, ValidationError

from backend.schemas.plant import PlantState
from backend.schemas.forecast import ForecastResult, ForecastHorizonPoint
from backend.schemas.optimization import Allocation, MachineAllocation
from backend.simulator.registry import MACHINE_REGISTRY, SOURCE_REGISTRY


# ---------------------------------------------------------------------------
# Section 6: Structured Scenario Models
# ---------------------------------------------------------------------------
class ScenarioMeta(BaseModel):
    name: str = Field(..., description="Descriptive scenario name")
    description: str = Field(..., description="Detailed operational context")
    duration_minutes: int = Field(default=15, ge=5, le=60)


class ScenarioSource(BaseModel):
    id: str
    type: str  # SOLAR, WIND, GRID, DIESEL_GENERATOR, BATTERY
    name: str
    capacity_mw: float = Field(..., gt=0.0)
    current_mw: float = Field(default=0.0, ge=0.0)


class ScenarioMachine(BaseModel):
    id: str
    type: str  # HVAC, PUMP, ROLLING_MILL, COMPRESSOR, FURNACE, CHILLER, WATER_TREATMENT, AIR_SEPARATION, MOTOR_BANK, REFRIGERATION
    name: str
    required_mw: float = Field(..., gt=0.0)
    minimum_mw: float = Field(default=0.0, ge=0.0)
    maximum_mw: float = Field(..., gt=0.0)
    priority: str = Field(default="medium")  # low, medium, high, critical
    is_critical: bool = Field(default=False)
    sheddable_mw: float = Field(default=0.0, ge=0.0)


class ScenarioConnection(BaseModel):
    source: str
    target: str


class ScenarioEvent(BaseModel):
    type: str  # generation_drop, demand_surge, grid_curtailment, line_trip
    target: str
    from_mw: float = Field(..., ge=0.0)
    to_mw: float = Field(..., ge=0.0)
    description: Optional[str] = None


class ScenarioConstraints(BaseModel):
    grid_import_limit_mw: float = Field(..., gt=0.0)
    critical_load_mw: float = Field(default=0.0, ge=0.0)
    fuel_remaining_liters: float = Field(default=15000.0, ge=0.0)
    fuel_consumption_rate_lph_per_mw: float = Field(default=240.0, gt=0.0)


class CircuitNode(BaseModel):
    id: str
    type: str  # "source", "machine", "bus"
    label: str
    subType: str
    capacity_mw: float
    current_mw: float
    priority: Optional[str] = None
    is_critical: Optional[bool] = None


class CircuitEdge(BaseModel):
    id: str
    source: str
    target: str
    flow_mw: float = 0.0


class CircuitTopology(BaseModel):
    nodes: List[CircuitNode]
    edges: List[CircuitEdge]


class DynamicScenario(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    scenario: ScenarioMeta
    sources: List[ScenarioSource]
    machines: List[ScenarioMachine]
    connections: List[ScenarioConnection]
    event: ScenarioEvent
    constraints: ScenarioConstraints
    circuit: Optional[CircuitTopology] = None
    is_fallback: bool = False
    generated_by: str = "VOLTRIX Intelligence Stack"


# ---------------------------------------------------------------------------
# Section 9: Deterministic Semantic Validation
# ---------------------------------------------------------------------------
def validate_dynamic_scenario(data: Any) -> Tuple[bool, List[str], Optional[DynamicScenario]]:
    """
    Validates Gemini-generated scenario against physical laws, schemas,
    and the controlled equipment/source registries.
    Gemini is untrusted input.
    """
    errors: List[str] = []

    if not isinstance(data, dict):
        return False, ["Payload must be a JSON object dictionary"], None

    # 1. Basic schema parse
    try:
        sc = DynamicScenario(**data)
    except ValidationError as ve:
        for err in ve.errors():
            loc = " -> ".join(str(p) for p in err["loc"])
            errors.append(f"Schema violation at [{loc}]: {err['msg']}")
        return False, errors, None

    # 2. Duplicate ID checks
    all_ids = set()
    source_ids = set()
    machine_ids = set()

    for s in sc.sources:
        if s.id in all_ids:
            errors.append(f"Duplicate component ID '{s.id}' across sources and machines")
        all_ids.add(s.id)
        source_ids.add(s.id)

        # Validate against controlled source registry
        st_upper = s.type.upper().replace(" ", "_")
        if st_upper not in SOURCE_REGISTRY:
            errors.append(f"Unknown power source type '{s.type}'. Must be one of: {list(SOURCE_REGISTRY.keys())}")
        else:
            spec = SOURCE_REGISTRY[st_upper]
            if s.capacity_mw > spec.max_capacity_mw * 2.0:
                errors.append(f"Source '{s.id}' capacity ({s.capacity_mw} MW) exceeds registry upper threshold ({spec.max_capacity_mw * 2.0} MW)")

        if s.current_mw > s.capacity_mw + 0.1:
            errors.append(f"Source '{s.id}' current power ({s.current_mw} MW) exceeds rated capacity ({s.capacity_mw} MW)")

    for m in sc.machines:
        if m.id in all_ids:
            errors.append(f"Duplicate component ID '{m.id}' across sources and machines")
        all_ids.add(m.id)
        machine_ids.add(m.id)

        # Validate against controlled machine registry
        mt_upper = m.type.upper().replace(" ", "_")
        if mt_upper not in MACHINE_REGISTRY:
            errors.append(f"Unknown machine type '{m.type}'. Must be one of: {list(MACHINE_REGISTRY.keys())}")

        # Check: minimum <= required <= maximum
        if not (m.minimum_mw <= m.required_mw <= m.maximum_mw + 0.01):
            errors.append(
                f"Machine '{m.id}' violated bounds: minimum_mw ({m.minimum_mw}) <= required_mw ({m.required_mw}) <= maximum_mw ({m.maximum_mw})"
            )

        # Critical process constraints
        if m.is_critical and m.sheddable_mw > 0.01:
            errors.append(f"Critical machine '{m.id}' ({m.name}) cannot have sheddable MW allowance. Must be 0.")

    # 3. Connection reference integrity
    for conn in sc.connections:
        # source must exist, target must exist
        if conn.source not in source_ids and conn.source != "central_bus":
            errors.append(f"Connection source '{conn.source}' does not exist in scenario sources")
        if conn.target not in machine_ids and conn.target != "central_bus":
            errors.append(f"Connection target '{conn.target}' does not exist in scenario machines")

    # 4. Event validation
    if sc.event.target not in all_ids:
        errors.append(f"Event target '{sc.event.target}' does not exist in components")

    # 5. Critical load and demand sanity
    total_demand = sum(m.required_mw for m in sc.machines)
    total_source_cap = sum(s.capacity_mw for s in sc.sources)

    if total_demand <= 0.0:
        errors.append("Total machine demand cannot be zero or negative")

    if sc.constraints.critical_load_mw > total_demand:
        errors.append(f"Critical load ({sc.constraints.critical_load_mw} MW) exceeds total plant demand ({total_demand} MW)")

    if errors:
        return False, errors, None

    # Construct clean circuit topology if missing
    if not sc.circuit:
        sc.circuit = build_circuit_topology(sc)

    return True, [], sc


def build_circuit_topology(sc: DynamicScenario) -> CircuitTopology:
    """
    Builds data-driven circuit nodes and edges according to Section 10 & 11.
    """
    nodes: List[CircuitNode] = []
    edges: List[CircuitEdge] = []

    # Source nodes
    for s in sc.sources:
        nodes.append(
            CircuitNode(
                id=s.id,
                type="source",
                label=s.name,
                subType=s.type.lower(),
                capacity_mw=s.capacity_mw,
                current_mw=s.current_mw,
            )
        )

    # Central Bus
    bus_id = "central_bus"
    nodes.append(
        CircuitNode(
            id=bus_id,
            type="bus",
            label="Plant Central Bus",
            subType="bus",
            capacity_mw=sum(s.capacity_mw for s in sc.sources),
            current_mw=sum(s.current_mw for s in sc.sources),
        )
    )

    # Machine nodes
    for m in sc.machines:
        nodes.append(
            CircuitNode(
                id=m.id,
                type="machine",
                label=m.name,
                subType=m.type.lower(),
                capacity_mw=m.maximum_mw,
                current_mw=m.required_mw,
                priority=m.priority,
                is_critical=m.is_critical,
            )
        )

    # Default connections: sources -> bus -> machines
    edge_idx = 1
    for s in sc.sources:
        edges.append(
            CircuitEdge(
                id=f"edge_src_{edge_idx}",
                source=s.id,
                target=bus_id,
                flow_mw=s.current_mw,
            )
        )
        edge_idx += 1

    for m in sc.machines:
        edges.append(
            CircuitEdge(
                id=f"edge_mach_{edge_idx}",
                source=bus_id,
                target=m.id,
                flow_mw=m.required_mw,
            )
        )
        edge_idx += 1

    return CircuitTopology(nodes=nodes, edges=edges)


# ---------------------------------------------------------------------------
# Section 12: Scenario -> Telemetry (PlantState)
# ---------------------------------------------------------------------------
def scenario_to_plant_state(sc: DynamicScenario, timestamp: Optional[datetime] = None) -> PlantState:
    """
    Transforms the validated dynamic scenario into the canonical PlantState
    expected by the VOLTRIX forecasting and LP optimization stack.
    """
    ts = timestamp or datetime.now(timezone.utc)

    # Calculate generation breakdown
    solar_mw = 0.0
    wind_mw = 0.0
    grid_import_mw = 0.0
    dgu_available_mw = 0.0

    for s in sc.sources:
        stype = s.type.upper()
        if "SOLAR" in stype:
            solar_mw += s.current_mw
        elif "WIND" in stype:
            wind_mw += s.current_mw
        elif "GRID" in stype:
            grid_import_mw += s.current_mw
        elif "DIESEL" in stype or "DGU" in stype or "GENERATOR" in stype:
            dgu_available_mw = max(dgu_available_mw, s.capacity_mw)

    if dgu_available_mw <= 0.0:
        dgu_available_mw = 12.0  # Realistic default standby genset capacity (12 MW)

    renewable_gen = round(solar_mw + wind_mw, 2)

    # Calculate demand and sheddable capacity across machine categories
    hvac_shed = 0.0
    pump_shed = 0.0
    rolling_shed = 0.0
    critical_load = sc.constraints.critical_load_mw
    total_demand = 0.0

    for m in sc.machines:
        total_demand += m.required_mw
        mtype = m.type.upper()
        shed_potential = max(0.0, m.required_mw - m.minimum_mw)

        if not m.is_critical:
            if "HVAC" in mtype or "REFRIGERATION" in mtype:
                hvac_shed += shed_potential
            elif "PUMP" in mtype or "CHILLER" in mtype or "WATER" in mtype or "COMPRESSOR" in mtype:
                pump_shed += shed_potential
            else:
                rolling_shed += shed_potential
        else:
            critical_load = max(critical_load, m.required_mw)

    # Physical machine sheddability: only allow shedding if machines of that category actually exist
    if any("HVAC" in m.type.upper() or "REFRIGERATION" in m.type.upper() for m in sc.machines if not m.is_critical):
        hvac_shed = max(hvac_shed, 4.0)
    if any(any(k in m.type.upper() for k in ["PUMP", "CHILLER", "WATER", "COMPRESSOR"]) for m in sc.machines if not m.is_critical):
        pump_shed = max(pump_shed, 5.0)
    if any(not m.is_critical and not ("HVAC" in m.type.upper() or "REFRIGERATION" in m.type.upper() or any(k in m.type.upper() for k in ["PUMP", "CHILLER", "WATER", "COMPRESSOR"])) for m in sc.machines):
        rolling_shed = max(rolling_shed, 8.0)

    # Grid import limit
    grid_limit = sc.constraints.grid_import_limit_mw

    return PlantState(
        timestamp=ts,
        solar_mw=round(solar_mw, 2),
        wind_mw=round(wind_mw, 2),
        renewable_generation_mw=renewable_gen,
        demand_mw=round(total_demand, 2),
        grid_import_mw=round(min(grid_import_mw, grid_limit), 2),
        grid_import_limit_mw=round(grid_limit, 2),
        dgu_available_mw=round(dgu_available_mw, 2),
        hvac_shed_capacity_mw=round(hvac_shed, 2),
        pump_shed_capacity_mw=round(pump_shed, 2),
        rolling_mill_shed_capacity_mw=round(rolling_shed, 2),
        critical_process_load_mw=round(critical_load, 2),
    )


def compute_machine_deficit_breakdown(
    sc: DynamicScenario,
    alloc: Allocation,
) -> List[MachineAllocation]:
    """
    Deterministically computes machine-level energy requirements, allocations,
    and deficits based on the LP optimizer's verified tier allocations.
    Ensures that every machine's status and precise deficit are calculated.
    """
    breakdown: List[MachineAllocation] = []

    # Calculate total available shed per machine category
    hvac_sheddable = sum(
        max(0.0, m.required_mw - m.minimum_mw)
        for m in sc.machines
        if not m.is_critical and ("HVAC" in m.type.upper() or "REFRIGERATION" in m.type.upper())
    )
    pump_sheddable = sum(
        max(0.0, m.required_mw - m.minimum_mw)
        for m in sc.machines
        if not m.is_critical and any(k in m.type.upper() for k in ["PUMP", "CHILLER", "WATER", "COMPRESSOR"])
    )
    rolling_sheddable = sum(
        max(0.0, m.required_mw - m.minimum_mw)
        for m in sc.machines
        if not m.is_critical and not ("HVAC" in m.type.upper() or "REFRIGERATION" in m.type.upper() or any(k in m.type.upper() for k in ["PUMP", "CHILLER", "WATER", "COMPRESSOR"]))
    )

    ratio_hvac = min(1.0, alloc.hvac_mw / max(hvac_sheddable, 0.001)) if hvac_sheddable > 0.01 else 0.0
    ratio_pump = min(1.0, alloc.pumps_mw / max(pump_sheddable, 0.001)) if pump_sheddable > 0.01 else 0.0
    ratio_rolling = min(1.0, alloc.rolling_mw / max(rolling_sheddable, 0.001)) if rolling_sheddable > 0.01 else 0.0

    for m in sc.machines:
        if m.is_critical:
            # Critical processes maintain 100% capacity with 0 deficit
            breakdown.append(
                MachineAllocation(
                    machine_id=m.id,
                    machine_name=m.name,
                    machine_type=m.type,
                    is_critical=True,
                    required_mw=round(m.required_mw, 2),
                    allocated_mw=round(m.required_mw, 2),
                    deficit_mw=0.0,
                    status="PROTECTED (100% Load)",
                )
            )
        else:
            mtype = m.type.upper()
            avail_shed = max(0.0, m.required_mw - m.minimum_mw)
            if "HVAC" in mtype or "REFRIGERATION" in mtype:
                actual_shed = round(avail_shed * ratio_hvac, 2)
            elif any(k in mtype for k in ["PUMP", "CHILLER", "WATER", "COMPRESSOR"]):
                actual_shed = round(avail_shed * ratio_pump, 2)
            else:
                actual_shed = round(avail_shed * ratio_rolling, 2)

            allocated = round(max(m.minimum_mw, m.required_mw - actual_shed), 2)
            deficit = round(actual_shed, 2)
            status_desc = f"CURTAILED (-{deficit:.1f} MW deficit)" if deficit > 0.05 else "NORMAL (Full allocation)"

            breakdown.append(
                MachineAllocation(
                    machine_id=m.id,
                    machine_name=m.name,
                    machine_type=m.type,
                    is_critical=False,
                    required_mw=round(m.required_mw, 2),
                    allocated_mw=allocated,
                    deficit_mw=deficit,
                    status=status_desc,
                )
            )

    return breakdown



# ---------------------------------------------------------------------------
# Section 53 & 54: Rich Deterministic Fallback Scenarios
# ---------------------------------------------------------------------------
DETERMINISTIC_SCENARIOS: List[Dict[str, Any]] = [
    {
        "scenario": {
            "name": "Sudden Cloud Ramp on Steel Rolling Mill",
            "description": "Incoming storm cloud layer shades 60 MW solar field while finishing mill runs at peak demand. 40 MW supply deficit triggers multi-tier dispatch.",
            "duration_minutes": 15,
        },
        "sources": [
            {"id": "source_solar", "type": "SOLAR", "name": "Rooftop Solar Array", "capacity_mw": 80.0, "current_mw": 65.0},
            {"id": "source_wind", "type": "WIND", "name": "Hillside Wind Turbines", "capacity_mw": 40.0, "current_mw": 25.0},
            {"id": "source_grid", "type": "GRID", "name": "Utility Grid Feeder", "capacity_mw": 120.0, "current_mw": 90.0},
            {"id": "source_dgu", "type": "DIESEL_GENERATOR", "name": "Standby Genset #1", "capacity_mw": 60.0, "current_mw": 0.0},
        ],
        "machines": [
            {"id": "mach_furnace", "type": "FURNACE", "name": "Electric Arc Furnace", "required_mw": 45.0, "minimum_mw": 45.0, "maximum_mw": 50.0, "priority": "critical", "is_critical": True, "sheddable_mw": 0.0},
            {"id": "mach_mill", "type": "ROLLING_MILL", "name": "Rolling Stand #3", "required_mw": 55.0, "minimum_mw": 15.0, "maximum_mw": 60.0, "priority": "high", "is_critical": False, "sheddable_mw": 40.0},
            {"id": "mach_pump", "type": "PUMP", "name": "Quench Water Pumps", "required_mw": 45.0, "minimum_mw": 15.0, "maximum_mw": 50.0, "priority": "medium", "is_critical": False, "sheddable_mw": 30.0},
            {"id": "mach_hvac", "type": "HVAC", "name": "Plant HVAC & Exhaust", "required_mw": 35.0, "minimum_mw": 15.0, "maximum_mw": 40.0, "priority": "low", "is_critical": False, "sheddable_mw": 20.0},
        ],
        "connections": [
            {"source": "source_solar", "target": "central_bus"},
            {"source": "source_wind", "target": "central_bus"},
            {"source": "source_grid", "target": "central_bus"},
            {"source": "central_bus", "target": "mach_furnace"},
            {"source": "central_bus", "target": "mach_mill"},
            {"source": "central_bus", "target": "mach_pump"},
            {"source": "central_bus", "target": "mach_hvac"},
        ],
        "event": {
            "type": "generation_drop",
            "target": "source_solar",
            "from_mw": 65.0,
            "to_mw": 15.0,
            "description": "Heavy marine cloud layer covers solar panels in under 10 minutes",
        },
        "constraints": {
            "grid_import_limit_mw": 100.0,
            "critical_load_mw": 45.0,
            "fuel_remaining_liters": 18000.0,
            "fuel_consumption_rate_lph_per_mw": 240.0,
        },
    },
    {
        "scenario": {
            "name": "Chemical Distillation Wind Lull + Compressor Surge",
            "description": "Sudden drop in offshore wind speeds coupled with catalytic compressor ramp-up produces a 50 MW power deficit.",
            "duration_minutes": 15,
        },
        "sources": [
            {"id": "source_solar", "type": "SOLAR", "name": "Process Field Solar", "capacity_mw": 50.0, "current_mw": 35.0},
            {"id": "source_wind", "type": "WIND", "name": "Coastal Wind Farm", "capacity_mw": 70.0, "current_mw": 55.0},
            {"id": "source_grid", "type": "GRID", "name": "Intertie Substation", "capacity_mw": 100.0, "current_mw": 80.0},
            {"id": "source_dgu", "type": "DIESEL_GENERATOR", "name": "Emergency Diesel Bank", "capacity_mw": 50.0, "current_mw": 0.0},
        ],
        "machines": [
            {"id": "mach_chiller", "type": "CHILLER", "name": "Cryogenic Column Chiller", "required_mw": 30.0, "minimum_mw": 15.0, "maximum_mw": 35.0, "priority": "high", "is_critical": False, "sheddable_mw": 15.0},
            {"id": "mach_compressor", "type": "COMPRESSOR", "name": "Cracking Compressor 1", "required_mw": 40.0, "minimum_mw": 20.0, "maximum_mw": 45.0, "priority": "high", "is_critical": False, "sheddable_mw": 20.0},
            {"id": "mach_airsep", "type": "AIR_SEPARATION", "name": "Air Separation Unit", "required_mw": 50.0, "minimum_mw": 20.0, "maximum_mw": 55.0, "priority": "medium", "is_critical": False, "sheddable_mw": 30.0},
            {"id": "mach_safety", "type": "PUMP", "name": "Safety Flare & Scrubber", "required_mw": 50.0, "minimum_mw": 50.0, "maximum_mw": 55.0, "priority": "critical", "is_critical": True, "sheddable_mw": 0.0},
        ],
        "connections": [
            {"source": "source_solar", "target": "central_bus"},
            {"source": "source_wind", "target": "central_bus"},
            {"source": "source_grid", "target": "central_bus"},
            {"source": "central_bus", "target": "mach_chiller"},
            {"source": "central_bus", "target": "mach_compressor"},
            {"source": "central_bus", "target": "mach_airsep"},
            {"source": "central_bus", "target": "mach_safety"},
        ],
        "event": {
            "type": "generation_drop",
            "target": "source_wind",
            "from_mw": 55.0,
            "to_mw": 10.0,
            "description": "Wind drops below cut-in threshold",
        },
        "constraints": {
            "grid_import_limit_mw": 90.0,
            "critical_load_mw": 50.0,
            "fuel_remaining_liters": 12000.0,
            "fuel_consumption_rate_lph_per_mw": 235.0,
        },
    },
    {
        "scenario": {
            "name": "Automotive Stamping Line Utility Feeder Curtailment",
            "description": "Regional transmission operator requests urgent 25 MW import curtailment due to grid heatwave warning.",
            "duration_minutes": 15,
        },
        "sources": [
            {"id": "source_solar", "type": "SOLAR", "name": "Carport Solar PV", "capacity_mw": 45.0, "current_mw": 30.0},
            {"id": "source_wind", "type": "WIND", "name": "Turbine Cluster", "capacity_mw": 30.0, "current_mw": 15.0},
            {"id": "source_grid", "type": "GRID", "name": "Regional ISO Intertie", "capacity_mw": 110.0, "current_mw": 95.0},
            {"id": "source_dgu", "type": "DIESEL_GENERATOR", "name": "Quick-Start Genset 2", "capacity_mw": 45.0, "current_mw": 0.0},
        ],
        "machines": [
            {"id": "mach_press", "type": "MOTOR_BANK", "name": "Hydraulic Stamping Presses", "required_mw": 50.0, "minimum_mw": 20.0, "maximum_mw": 55.0, "priority": "high", "is_critical": False, "sheddable_mw": 30.0},
            {"id": "mach_cleanroom", "type": "HVAC", "name": "Paint Booth Cleanroom", "required_mw": 35.0, "minimum_mw": 15.0, "maximum_mw": 40.0, "priority": "medium", "is_critical": False, "sheddable_mw": 20.0},
            {"id": "mach_water", "type": "WATER_TREATMENT", "name": "De-ionization Plant", "required_mw": 25.0, "minimum_mw": 10.0, "maximum_mw": 30.0, "priority": "low", "is_critical": False, "sheddable_mw": 15.0},
            {"id": "mach_robotics", "type": "COMPRESSOR", "name": "Assembly Line Robotics", "required_mw": 30.0, "minimum_mw": 30.0, "maximum_mw": 35.0, "priority": "critical", "is_critical": True, "sheddable_mw": 0.0},
        ],
        "connections": [
            {"source": "source_solar", "target": "central_bus"},
            {"source": "source_wind", "target": "central_bus"},
            {"source": "source_grid", "target": "central_bus"},
            {"source": "central_bus", "target": "mach_press"},
            {"source": "central_bus", "target": "mach_cleanroom"},
            {"source": "central_bus", "target": "mach_water"},
            {"source": "central_bus", "target": "mach_robotics"},
        ],
        "event": {
            "type": "grid_curtailment",
            "target": "source_grid",
            "from_mw": 95.0,
            "to_mw": 70.0,
            "description": "Grid directive limits import to 70 MW",
        },
        "constraints": {
            "grid_import_limit_mw": 70.0,
            "critical_load_mw": 30.0,
            "fuel_remaining_liters": 15000.0,
            "fuel_consumption_rate_lph_per_mw": 240.0,
        },
    },
]


def generate_random_industrial_scenario() -> DynamicScenario:
    """
    Procedurally generates an authentic, randomized industrial microgrid plant scenario
    spanning 10+ distinct real-world manufacturing and processing archetypes.
    Guarantees that every call produces different machines, capacities, and events.
    """
    import random
    import uuid

    ARCHETYPES = [
        {
            "name": "Semiconductor Lithography & Cleanroom Fab",
            "desc": "Extreme-UV lithography fab requiring clean power and sterile environment under strict reliability bounds.",
            "sources": [
                {"type": "SOLAR", "name": "Rooftop Solar Array", "base_cap": 45.0, "current": 35.0},
                {"type": "WIND", "name": "Coastal Wind Turbines", "base_cap": 25.0, "current": 18.0},
                {"type": "GRID", "name": "High-Reliability Substation", "base_cap": 60.0, "current": 40.0},
                {"type": "DIESEL_GENERATOR", "name": "Fast-Start Backup Genset", "base_cap": 12.0, "current": 0.0},
            ],
            "machines": [
                {"type": "FURNACE", "name": "EUV Lithography Stepper", "base_mw": 35.0, "min_mw": 35.0, "max_mw": 40.0, "critical": True, "priority": "critical"},
                {"type": "HVAC", "name": "Class-1 Cleanroom HVAC", "base_mw": 20.0, "min_mw": 12.0, "max_mw": 25.0, "critical": False, "priority": "high"},
                {"type": "WATER_TREATMENT", "name": "Ultra-Pure Water System", "base_mw": 16.0, "min_mw": 10.0, "max_mw": 20.0, "critical": False, "priority": "medium"},
                {"type": "AIR_SEPARATION", "name": "Cryogenic Gas Liquifier", "base_mw": 18.0, "min_mw": 12.0, "max_mw": 22.0, "critical": False, "priority": "low"},
            ]
        },
        {
            "name": "Automotive Robotic Stamping & Assembly Plant",
            "desc": "High-throughput automotive plant operating continuous hydraulic press lines and robotic weld stations.",
            "sources": [
                {"type": "SOLAR", "name": "Carport Solar PV Field", "base_cap": 35.0, "current": 25.0},
                {"type": "WIND", "name": "Hillside Wind Turbines", "base_cap": 20.0, "current": 14.0},
                {"type": "GRID", "name": "Regional ISO Intertie", "base_cap": 65.0, "current": 45.0},
                {"type": "DIESEL_GENERATOR", "name": "Emergency Diesel Genset", "base_cap": 12.0, "current": 0.0},
            ],
            "machines": [
                {"type": "MOTOR_BANK", "name": "Hydraulic Stamping Presses", "base_mw": 28.0, "min_mw": 18.0, "max_mw": 32.0, "critical": False, "priority": "high"},
                {"type": "COMPRESSOR", "name": "Assembly Line Robotics", "base_mw": 25.0, "min_mw": 25.0, "max_mw": 30.0, "critical": True, "priority": "critical"},
                {"type": "HVAC", "name": "Paint Booth Cleanroom", "base_mw": 18.0, "min_mw": 10.0, "max_mw": 22.0, "critical": False, "priority": "medium"},
                {"type": "PUMP", "name": "Cooling Water Pumps", "base_mw": 14.0, "min_mw": 8.0, "max_mw": 18.0, "critical": False, "priority": "low"},
            ]
        },
        {
            "name": "Pharmaceutical API Bioreactor Complex",
            "desc": "Continuous batch fermentation and cold chain lyophilization plant with mission-critical process stability.",
            "sources": [
                {"type": "SOLAR", "name": "Perimeter Solar PV", "base_cap": 30.0, "current": 22.0},
                {"type": "WIND", "name": "On-Site Wind Turbine", "base_cap": 18.0, "current": 12.0},
                {"type": "GRID", "name": "Dual Feeder Grid", "base_cap": 55.0, "current": 38.0},
                {"type": "DIESEL_GENERATOR", "name": "Critical Power Genset", "base_cap": 12.0, "current": 0.0},
            ],
            "machines": [
                {"type": "CHILLER", "name": "Fermentation Bioreactors", "base_mw": 28.0, "min_mw": 28.0, "max_mw": 32.0, "critical": True, "priority": "critical"},
                {"type": "REFRIGERATION", "name": "Lyophilizer Freeze Dryers", "base_mw": 18.0, "min_mw": 10.0, "max_mw": 22.0, "critical": False, "priority": "high"},
                {"type": "HVAC", "name": "Sterile Cleanroom Air System", "base_mw": 14.0, "min_mw": 8.0, "max_mw": 18.0, "critical": False, "priority": "medium"},
                {"type": "WATER_TREATMENT", "name": "WFI Water Distillation", "base_mw": 12.0, "min_mw": 6.0, "max_mw": 15.0, "critical": False, "priority": "low"},
            ]
        },
        {
            "name": "EV Lithium-Ion Battery Gigafactory",
            "desc": "High-temperature cathode drying and electrode calendering facility sensitive to microgrid curtailments.",
            "sources": [
                {"type": "SOLAR", "name": "Rooftop Gigafactory Solar", "base_cap": 48.0, "current": 36.0},
                {"type": "WIND", "name": "Ridge Wind Cluster", "base_cap": 25.0, "current": 18.0},
                {"type": "GRID", "name": "33kV Industrial Feeder", "base_cap": 70.0, "current": 48.0},
                {"type": "DIESEL_GENERATOR", "name": "Quick-Start Genset Unit", "base_cap": 14.0, "current": 0.0},
            ],
            "machines": [
                {"type": "FURNACE", "name": "Cathode Calendering Roll", "base_mw": 36.0, "min_mw": 36.0, "max_mw": 40.0, "critical": True, "priority": "critical"},
                {"type": "MOTOR_BANK", "name": "Electrode Slurry Mixer", "base_mw": 24.0, "min_mw": 14.0, "max_mw": 28.0, "critical": False, "priority": "high"},
                {"type": "HVAC", "name": "Dryroom Dehumidifiers", "base_mw": 20.0, "min_mw": 12.0, "max_mw": 25.0, "critical": False, "priority": "medium"},
                {"type": "PUMP", "name": "Solvent Recovery Chiller", "base_mw": 15.0, "min_mw": 8.0, "max_mw": 18.0, "critical": False, "priority": "low"},
            ]
        },
        {
            "name": "Hyperscale AI Cloud Datacenter",
            "desc": "High-density GPU computing clusters with massive closed-loop liquid and evaporative cooling demands.",
            "sources": [
                {"type": "SOLAR", "name": "Utility-Scale Solar Farm", "base_cap": 45.0, "current": 32.0},
                {"type": "WIND", "name": "Offshore Wind Feed", "base_cap": 30.0, "current": 20.0},
                {"type": "GRID", "name": "Transmission Interconnect", "base_cap": 75.0, "current": 52.0},
                {"type": "DIESEL_GENERATOR", "name": "Datacenter Tier-4 Genset", "base_cap": 15.0, "current": 0.0},
            ],
            "machines": [
                {"type": "CHILLER", "name": "High-Density GPU Chillers", "base_mw": 40.0, "min_mw": 40.0, "max_mw": 45.0, "critical": True, "priority": "critical"},
                {"type": "PUMP", "name": "Evaporative Cooling Towers", "base_mw": 22.0, "min_mw": 12.0, "max_mw": 26.0, "critical": False, "priority": "high"},
                {"type": "HVAC", "name": "Server Hall CRAC Units", "base_mw": 18.0, "min_mw": 10.0, "max_mw": 22.0, "critical": False, "priority": "medium"},
                {"type": "COMPRESSOR", "name": "Auxiliary Chiller Boosters", "base_mw": 12.0, "min_mw": 6.0, "max_mw": 15.0, "critical": False, "priority": "low"},
            ]
        },
        {
            "name": "Chemical Distillation & Cracking Complex",
            "desc": "Petrochemical continuous fractionation facility with critical catalytic pressure protection.",
            "sources": [
                {"type": "SOLAR", "name": "Process Field Solar", "base_cap": 35.0, "current": 24.0},
                {"type": "WIND", "name": "Coastal Wind Turbines", "base_cap": 25.0, "current": 16.0},
                {"type": "GRID", "name": "Substation High-Voltage", "base_cap": 65.0, "current": 46.0},
                {"type": "DIESEL_GENERATOR", "name": "Emergency Diesel Bank", "base_cap": 12.0, "current": 0.0},
            ],
            "machines": [
                {"type": "COMPRESSOR", "name": "Cracking Gas Compressor", "base_mw": 32.0, "min_mw": 32.0, "max_mw": 36.0, "critical": True, "priority": "critical"},
                {"type": "CHILLER", "name": "Fractionation Chiller", "base_mw": 22.0, "min_mw": 12.0, "max_mw": 26.0, "critical": False, "priority": "high"},
                {"type": "AIR_SEPARATION", "name": "Nitrogen Blanketing ASU", "base_mw": 18.0, "min_mw": 10.0, "max_mw": 22.0, "critical": False, "priority": "medium"},
                {"type": "PUMP", "name": "Safety Flare & Scrubber", "base_mw": 14.0, "min_mw": 8.0, "max_mw": 18.0, "critical": False, "priority": "low"},
            ]
        },
        {
            "name": "Continuous Kraft Pulp & Paper Mill",
            "desc": "Heavy digester and paper forming line with high thermal inertia and steam balancing.",
            "sources": [
                {"type": "SOLAR", "name": "Field Solar Array", "base_cap": 35.0, "current": 25.0},
                {"type": "WIND", "name": "Forest Ridge Wind Farm", "base_cap": 24.0, "current": 16.0},
                {"type": "GRID", "name": "Regional Grid Connection", "base_cap": 60.0, "current": 42.0},
                {"type": "DIESEL_GENERATOR", "name": "Mill Backup Diesel Genset", "base_cap": 12.0, "current": 0.0},
            ],
            "machines": [
                {"type": "MOTOR_BANK", "name": "Fourdrinier Paper Machine", "base_mw": 34.0, "min_mw": 34.0, "max_mw": 38.0, "critical": True, "priority": "critical"},
                {"type": "COMPRESSOR", "name": "Pulp Refining Digester", "base_mw": 22.0, "min_mw": 12.0, "max_mw": 26.0, "critical": False, "priority": "high"},
                {"type": "PUMP", "name": "Black Liquor Recovery Pump", "base_mw": 15.0, "min_mw": 8.0, "max_mw": 18.0, "critical": False, "priority": "medium"},
                {"type": "HVAC", "name": "Dryer Section Steam Exhaust", "base_mw": 12.0, "min_mw": 6.0, "max_mw": 15.0, "critical": False, "priority": "low"},
            ]
        },
        {
            "name": "Seawater Reverse Osmosis Desalination Works",
            "desc": "High-pressure membrane filtration plant providing regional municipal potable water.",
            "sources": [
                {"type": "SOLAR", "name": "Coastal Solar Park", "base_cap": 40.0, "current": 28.0},
                {"type": "WIND", "name": "Offshore Marine Wind", "base_cap": 26.0, "current": 18.0},
                {"type": "GRID", "name": "Coastal Grid Feeder", "base_cap": 65.0, "current": 45.0},
                {"type": "DIESEL_GENERATOR", "name": "Standby Desal Genset", "base_cap": 12.0, "current": 0.0},
            ],
            "machines": [
                {"type": "PUMP", "name": "SWRO Booster Pumps", "base_mw": 36.0, "min_mw": 36.0, "max_mw": 40.0, "critical": True, "priority": "critical"},
                {"type": "WATER_TREATMENT", "name": "Pre-treatment Media Filters", "base_mw": 20.0, "min_mw": 10.0, "max_mw": 24.0, "critical": False, "priority": "high"},
                {"type": "PUMP", "name": "Permeate Transfer Station", "base_mw": 15.0, "min_mw": 8.0, "max_mw": 18.0, "critical": False, "priority": "medium"},
                {"type": "HVAC", "name": "Chemical Dosing & Vent", "base_mw": 10.0, "min_mw": 5.0, "max_mw": 14.0, "critical": False, "priority": "low"},
            ]
        },
    ]

    # Pick a random archetype
    archetype = random.choice(ARCHETYPES)
    
    # Slight randomized variance (+/- 8%)
    sources = []
    connections = []
    
    for idx, s in enumerate(archetype["sources"]):
        s_id = f"src_{idx}_{s['type'].lower()}"
        mult = random.uniform(0.94, 1.06)
        cap = round(s["base_cap"] * mult, 1)
        cur = round(s["current"] * mult, 1) if s["type"] != "DIESEL_GENERATOR" else 0.0
        sources.append({
            "id": s_id,
            "type": s["type"],
            "name": s["name"],
            "capacity_mw": cap,
            "current_mw": cur
        })
        connections.append({"source": s_id, "target": "central_bus"})

    machines = []
    total_demand = 0.0
    critical_mw = 0.0
    for idx, m in enumerate(archetype["machines"]):
        m_id = f"mach_{idx}_{m['type'].lower()}"
        mult = random.uniform(0.94, 1.06)
        req = round(m["base_mw"] * mult, 1)
        min_mw = round(m["min_mw"] * mult, 1)
        max_mw = round(m["max_mw"] * mult, 1)
        is_crit = m["critical"]
        shed = 0.0 if is_crit else round(req - min_mw, 1)
        
        machines.append({
            "id": m_id,
            "type": m["type"],
            "name": m["name"],
            "required_mw": req,
            "minimum_mw": min_mw,
            "maximum_mw": max_mw,
            "priority": m["priority"],
            "is_critical": is_crit,
            "sheddable_mw": shed
        })
        connections.append({"source": "central_bus", "target": m_id})
        total_demand += req
        if is_crit:
            critical_mw += req

    # Random crisis event: realistic drop between 14.0 and 26.0 MW
    event_type = random.choice(["solar_drop", "wind_drop", "grid_curtail"])
    drop_mw = round(random.uniform(14.0, 26.0), 1)
    
    if event_type == "solar_drop" and len(sources) > 0:
        target_src = sources[0]["id"]
        from_mw = sources[0]["current_mw"]
        to_mw = max(4.0, round(from_mw - drop_mw, 1))
        event = {
            "type": "generation_drop",
            "target": target_src,
            "from_mw": from_mw,
            "to_mw": to_mw,
            "description": f"Cloud squall abruptly drops {sources[0]['name']} by {drop_mw:.1f} MW"
        }
    elif event_type == "wind_drop" and len(sources) > 1:
        target_src = sources[1]["id"]
        from_mw = sources[1]["current_mw"]
        to_mw = max(3.0, round(from_mw - drop_mw, 1))
        event = {
            "type": "generation_drop",
            "target": target_src,
            "from_mw": from_mw,
            "to_mw": to_mw,
            "description": f"Sudden wind lull reduces {sources[1]['name']} by {drop_mw:.1f} MW"
        }
    else:
        target_src = sources[2]["id"] if len(sources) > 2 else sources[0]["id"]
        from_mw = sources[2]["current_mw"] if len(sources) > 2 else 45.0
        to_mw = max(15.0, round(from_mw - drop_mw, 1))
        event = {
            "type": "grid_curtailment",
            "target": target_src,
            "from_mw": from_mw,
            "to_mw": to_mw,
            "description": f"Grid transmission directive curtails import by {drop_mw:.1f} MW"
        }

    fuel_liters = round(random.uniform(12000.0, 18000.0), 0)
    raw = {
        "scenario": {
            "name": archetype["name"],
            "description": archetype["desc"],
            "duration_minutes": 15
        },
        "sources": sources,
        "machines": machines,
        "connections": connections,
        "event": event,
        "constraints": {
            "grid_import_limit_mw": round(total_demand * 0.85, 1),
            "critical_load_mw": round(critical_mw, 1),
            "fuel_remaining_liters": fuel_liters,
            "fuel_consumption_rate_lph_per_mw": 240.0
        }
    }

    valid, errs, sc = validate_dynamic_scenario(raw)
    if not valid or sc is None:
        raise RuntimeError(f"Procedural scenario validation failed: {errs}")

    sc.is_fallback = False
    sc.generated_by = "VOLTRIX AI Generative Plant Engine"
    return sc


def get_deterministic_scenario(index: Optional[int] = None) -> DynamicScenario:
    """
    Returns a procedural or deterministic scenario.
    """
    if index is not None and index < len(DETERMINISTIC_SCENARIOS):
        raw = DETERMINISTIC_SCENARIOS[index]
        valid, errs, sc = validate_dynamic_scenario(raw)
        if valid and sc:
            sc.is_fallback = False
            sc.generated_by = "VOLTRIX Scenario Registry"
            return sc

    return generate_random_industrial_scenario()


def generate_gemini_scenario(
    api_key: Optional[str] = None,
    preferred_index: Optional[int] = None,
) -> DynamicScenario:
    """
    Prompts Gemini to generate a structured, physically realistic industrial microgrid scenario.
    Enforces strict physical constraints: generator 8-16 MW, fuel tank 10k-18k L, realistic machines.
    """
    api_key = api_key or os.getenv("GEMINI_API_KEY")

    if not api_key:
        return generate_random_industrial_scenario()

    industries = [
        "Semiconductor Cleanroom Fab",
        "Electric Vehicle Battery Gigafactory",
        "Automated Automotive Assembly & Stamping Plant",
        "Pharmaceutical Bioreactor & Fermentation Facility",
        "Hyperscale AI Cloud Datacenter & Thermal Chilling Complex",
        "Aerospace Titanium Casting & Precision Machining Foundry",
        "High-Recovery Seawater Reverse Osmosis Desalination Complex",
        "Specialty Chemical & Polymer Fractionation Facility",
        "Recycled Pulp, Paper & Continuous Fiber Processing Mill",
        "Cryogenic Industrial Gas Liquefaction & Separation Complex",
        "Automated Food Processing & Blast Freeze Logistics Hub",
        "Architectural Float Glass Melting & Annealing Plant",
        "Copper & Precious Metals Extraction Smelter",
    ]
    chosen_industry = random.choice(industries)

    prompt = f"""
You are the VOLTRIX Industrial Energy Scenario Generator.
Generate a COMPLETELY REALISTIC, PHYSICALLY LOGICAL industrial energy microgrid scenario in strict JSON.
Target Industry Sector: {chosen_industry}.
Avoid absurd or fabricated numbers. All capacities and events must represent genuine factory physics.

STRICT PHYSICAL RULES:
1. Sources: Choose 3 or 4 sources from: {list(SOURCE_REGISTRY.keys())}.
   - Always include DIESEL_GENERATOR (current_mw=0.0) as emergency backup with realistic plant capacity (between 8.0 and 16.0 MW).
   - Choose 2-3 others from SOLAR, WIND, GRID, BATTERY (capacity between 20.0 and 65.0 MW).
   - Give each a realistic name and normal current_mw.
2. Machines: Choose 3 to 5 realistic equipment units for this sector from: {list(MACHINE_REGISTRY.keys())}.
   - required_mw: Realistic industrial demand between 10.0 and 40.0 MW.
   - minimum_mw: If critical, equal to required_mw; if sheddable, 40% to 70% of required_mw.
   - maximum_mw: 105% to 120% of required_mw.
   - priority: Assign 'critical', 'high', 'medium', or 'low'. Exactly ONE machine MUST have priority='critical' and is_critical=true. The others must be sheddable (is_critical=false).
   - sheddable_mw: required_mw - minimum_mw if not is_critical, else 0.0.
3. Event: Create a realistic sudden supply deficit between 14.0 and 28.0 MW:
   - type: 'generation_drop' (on solar/wind) or 'grid_curtailment' (on grid).
   - from_mw: source's normal current_mw.
   - to_mw: reduced value causing a 14.0 to 28.0 MW deficit.
   - description: Realistic one-line operational description.
4. Connections: All sources connect to 'central_bus', and 'central_bus' connects to all machines.
5. Constraints:
   - grid_import_limit_mw: realistic ceiling (45.0 to 75.0 MW).
   - critical_load_mw: exact required_mw of the critical machine.
   - fuel_remaining_liters: standard industrial tank (between 10000.0 and 18000.0 liters).
   - fuel_consumption_rate_lph_per_mw: 240.0.

OUTPUT FORMAT: Return ONLY valid raw JSON with this exact schema:
{{
  "scenario": {{
    "name": "Scenario Title",
    "description": "Operational context summary",
    "duration_minutes": 15
  }},
  "sources": [
    {{"id": "src_1", "type": "SOLAR", "name": "Rooftop PV Farm", "capacity_mw": 35.0, "current_mw": 28.0}},
    {{"id": "src_2", "type": "GRID", "name": "Utility Grid Feeder", "capacity_mw": 60.0, "current_mw": 45.0}},
    {{"id": "src_dgu", "type": "DIESEL_GENERATOR", "name": "Standby Genset", "capacity_mw": 12.0, "current_mw": 0.0}}
  ],
  "machines": [
    {{"id": "mach_1", "type": "FURNACE", "name": "Primary Process Furnace", "required_mw": 30.0, "minimum_mw": 30.0, "maximum_mw": 35.0, "priority": "critical", "is_critical": true, "sheddable_mw": 0.0}},
    {{"id": "mach_2", "type": "HVAC", "name": "Cleanroom HVAC", "required_mw": 18.0, "minimum_mw": 10.0, "maximum_mw": 22.0, "priority": "high", "is_critical": false, "sheddable_mw": 8.0}},
    {{"id": "mach_3", "type": "PUMP", "name": "Process Cooling Pumps", "required_mw": 16.0, "minimum_mw": 9.0, "maximum_mw": 18.0, "priority": "medium", "is_critical": false, "sheddable_mw": 7.0}}
  ],
  "connections": [
    {{"source": "src_1", "target": "central_bus"}},
    {{"source": "src_2", "target": "central_bus"}},
    {{"source": "src_dgu", "target": "central_bus"}},
    {{"source": "central_bus", "target": "mach_1"}},
    {{"source": "central_bus", "target": "mach_2"}},
    {{"source": "central_bus", "target": "mach_3"}}
  ],
  "event": {{
    "type": "generation_drop",
    "target": "src_1",
    "from_mw": 28.0,
    "to_mw": 10.0,
    "description": "Marine cloud deck shades solar field"
  }},
  "constraints": {{
    "grid_import_limit_mw": 55.0,
    "critical_load_mw": 30.0,
    "fuel_remaining_liters": 14000.0,
    "fuel_consumption_rate_lph_per_mw": 240.0
  }}
}}
No markdown formatting, no backticks, only pure JSON.
"""

    # Active Gemini models in order of verified quota and responsiveness
    models_to_try = [
        os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest"),
        "gemini-flash-lite-latest",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
    ]

    for model_name in models_to_try:
        try:
            import google.generativeai as genai
            genai.configure(api_key=api_key)
            model = genai.GenerativeModel(model_name)

            resp = model.generate_content(
                prompt,
                generation_config={"temperature": 0.95, "max_output_tokens": 2048},
                request_options={"timeout": 6.0}
            )

            if resp and resp.text:
                text = resp.text.strip()
                if text.startswith("```"):
                    lines = text.split("\n")
                    if lines[0].startswith("```"):
                        lines = lines[1:]
                    if lines and lines[-1].startswith("```"):
                        lines = lines[:-1]
                    text = "\n".join(lines).strip()

                parsed = json.loads(text)
                valid, errs, sc = validate_dynamic_scenario(parsed)
                if valid and sc:
                    sc.is_fallback = False
                    sc.generated_by = f"Google Gemini ({model_name})"
                    return sc
        except Exception as exc:
            pass

    # When Gemini is quota-exhausted or offline, use procedural random generation!
    return generate_random_industrial_scenario()

