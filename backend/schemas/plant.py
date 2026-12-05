"""
Plant telemetry and state schemas.
All units are explicitly MW (power) or MWh (energy).
"""

from __future__ import annotations
from datetime import datetime
from pydantic import BaseModel, Field, field_validator


class PlantState(BaseModel):
    """
    Canonical plant state representation.
    Every numerical power field is in Megawatts (MW).
    """
    timestamp: datetime = Field(
        ...,
        description="Timestamp of observation in UTC or local timezone (ISO 8601)."
    )
    solar_mw: float = Field(
        ...,
        ge=0.0,
        le=500.0,
        description="Current solar generation in MW."
    )
    wind_mw: float = Field(
        ...,
        ge=0.0,
        le=500.0,
        description="Current wind generation in MW."
    )
    renewable_generation_mw: float = Field(
        ...,
        ge=0.0,
        description="Total renewable generation in MW (must equal solar_mw + wind_mw)."
    )
    demand_mw: float = Field(
        ...,
        gt=0.0,
        le=1000.0,
        description="Current total plant electrical demand in MW."
    )
    grid_import_mw: float = Field(
        ...,
        ge=0.0,
        le=1000.0,
        description="Current active power imported from grid in MW."
    )
    grid_import_limit_mw: float = Field(
        default=350.0,
        ge=0.0,
        description="Contractual or physical maximum grid import limit in MW."
    )
    dgu_available_mw: float = Field(
        default=80.0,
        ge=0.0,
        le=300.0,
        description="Currently available dispatchable generation unit (DGU) capacity in MW."
    )
    hvac_shed_capacity_mw: float = Field(
        default=20.0,
        ge=0.0,
        description="Maximum curtailable/sheddable HVAC load in MW."
    )
    pump_shed_capacity_mw: float = Field(
        default=30.0,
        ge=0.0,
        description="Maximum curtailable pumping load in MW."
    )
    rolling_mill_shed_capacity_mw: float = Field(
        default=50.0,
        ge=0.0,
        description="Maximum curtailable industrial rolling mill load in MW."
    )
    critical_process_load_mw: float = Field(
        default=50.0,
        ge=0.0,
        description="Safety and life-critical baseline load that must NEVER be shed (MW)."
    )

    @field_validator("renewable_generation_mw")
    @classmethod
    def validate_gen_sum(cls, v: float, info) -> float:
        data = info.data
        if "solar_mw" in data and "wind_mw" in data:
            expected = data["solar_mw"] + data["wind_mw"]
            if abs(v - expected) > 0.05:
                raise ValueError(
                    f"renewable_generation_mw ({v:.2f}) does not match solar ({data['solar_mw']:.2f}) + wind ({data['wind_mw']:.2f})"
                )
        return v
