"""
Human-in-the-loop decision and immutable audit record schemas.
Captures the entire verifiable decision chain from telemetry to operator approval.
"""

from __future__ import annotations
from datetime import datetime
from enum import Enum
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field
from .plant import PlantState
from .forecast import ForecastResult
from .optimization import Allocation, OptimizationResult


class OperatorAction(str, Enum):
    APPROVE = "APPROVE"
    REJECT = "REJECT"
    OVERRIDE = "OVERRIDE"


class DecisionSubmission(BaseModel):
    recommendation_id: str = Field(..., description="ID of the recommendation being acted on.")
    action: OperatorAction = Field(..., description="APPROVE, REJECT, or OVERRIDE.")
    operator_id: str = Field("operator-1", description="Identifier of the human operator.")
    override_allocation: Optional[Allocation] = Field(None, description="New allocation if OVERRIDE.")
    override_reason: Optional[str] = Field(None, description="Mandatory reason if action is OVERRIDE or REJECT.")


class AuditRecord(BaseModel):
    record_id: str = Field(..., description="Unique immutable record UUID.")
    timestamp: datetime = Field(..., description="Timestamp of the decision record.")
    
    # 1. Measured telemetry
    plant_state: PlantState = Field(..., description="Plant telemetry snapshot.")
    
    # 2. Predicted forecast
    forecast: ForecastResult = Field(..., description="BiLSTM / persistence forecast.")
    
    # 3. Quantified deficit
    predicted_deficit_mw: float = Field(..., description="Quantified deficit in MW.")
    beta: float = Field(..., description="Policy ESG weight.")
    
    # 4. Mathematical optimization
    optimization_result: OptimizationResult = Field(..., description="Deterministic solver output.")
    
    # 5. Natural language explanation
    explanation_text: str = Field(..., description="Gemini or template fallback explanation.")
    is_gemini_fallback: bool = Field(default=False, description="True if fallback template was used.")
    
    # 6. Operator action
    operator_action: OperatorAction = Field(..., description="Operator decision (APPROVE/REJECT/OVERRIDE).")
    operator_id: str = Field(..., description="Operator ID.")
    operator_reason: Optional[str] = Field(None, description="Operator justification if overriding/rejecting.")
    final_executed_allocation: Allocation = Field(..., description="Allocation executed into audit log.")
