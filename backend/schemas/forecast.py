"""
Forecasting data schemas and contracts.
Outputs 5, 10, and 15-minute ahead quantiles (p10, p50, p90) in MW.
"""

from __future__ import annotations
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class ForecastHorizonPoint(BaseModel):
    horizon_minutes: int = Field(..., description="Minutes ahead: 5, 10, or 15.")
    p10_mw: float = Field(..., description="10th percentile generation forecast (MW).")
    p50_mw: float = Field(..., description="50th percentile (median) generation forecast (MW).")
    p90_mw: float = Field(..., description="90th percentile generation forecast (MW).")
    delta_p50_mw: float = Field(..., description="Predicted change relative to current generation (MW).")


class ForecastResult(BaseModel):
    timestamp: datetime = Field(..., description="Observation timestamp the forecast was generated from.")
    current_generation_mw: float = Field(..., description="Baseline generation at t=0 (MW).")
    forecasts: List[ForecastHorizonPoint] = Field(..., description="Predictions for t+5, t+10, t+15.")
    is_fallback: bool = Field(default=False, description="True if persistence fallback was used.")
    fallback_reason: Optional[str] = Field(default=None, description="Reason fallback was triggered if applicable.")
    model_version: str = Field(default="bilstm_v1.0", description="Model version tag or 'persistence_baseline'.")
