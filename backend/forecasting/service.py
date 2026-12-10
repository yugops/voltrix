"""
Forecasting Service.
Provides short-horizon probabilistic forecasts (t+5, t+10, t+15 min) for plant renewables.
Supports BiLSTM quantile inference with automatic, transparent persistence fallback.
"""

from __future__ import annotations
import json
import os
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Tuple
import numpy as np
from backend.schemas.forecast import ForecastHorizonPoint, ForecastResult
from backend.schemas.plant import PlantState
try:
    import torch
    from ml.model import QuantileBiLSTM, HORIZON, QUANTILES
    TORCH_AVAILABLE = True
except Exception as _torch_err:
    torch = None
    QuantileBiLSTM = None
    HORIZON = 3
    QUANTILES = (0.10, 0.50, 0.90)
    TORCH_AVAILABLE = False
    print(f"[ForecastService] PyTorch DLL not available ({_torch_err}). Operating in PERSISTENCE FALLBACK mode.")

CAPACITY_MW = 250.0


class ForecastService:
    def __init__(self, artifacts_dir: Optional[str] = None):
        artifacts_dir = artifacts_dir or os.getenv("MODEL_ARTIFACTS_DIR", "ml/artifacts")
        self.artifacts_dir = Path(artifacts_dir)
        self.model: Optional[QuantileBiLSTM] = None
        self.scaler: Optional[dict] = None
        if TORCH_AVAILABLE and torch is not None:
            self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
            self._load_artifacts()
        else:
            self.device = None

    def _load_artifacts(self) -> None:
        # Check potential scaler file locations
        scaler_candidates = [
            self.artifacts_dir / "scaler.json",
            Path("scaler.json"),
        ]
        for sp in scaler_candidates:
            if sp.exists():
                try:
                    with open(sp, "r") as f:
                        self.scaler = json.load(f)
                    break
                except Exception:
                    pass

        # Check potential model file locations
        model_candidates = [
            self.artifacts_dir / "bilstm.pt",
            self.artifacts_dir / "bilstm_voltrix.pt",
            Path("bilstm_voltrix.pt"),
            Path("bilstm.pt"),
        ]
        model_path = next((p for p in model_candidates if p.exists()), None)

        if model_path is not None:
            try:
                checkpoint = torch.load(model_path, map_location=self.device)
                if isinstance(checkpoint, dict) and "state_dict" in checkpoint:
                    raw_sd = checkpoint["state_dict"]
                    if self.scaler is None:
                        if "scaler_mean" in checkpoint and "scaler_std" in checkpoint:
                            self.scaler = {
                                "mean": checkpoint["scaler_mean"],
                                "std": checkpoint["scaler_std"],
                            }
                        elif "scaler" in checkpoint:
                            self.scaler = checkpoint["scaler"]
                else:
                    raw_sd = checkpoint

                model = QuantileBiLSTM(n_features=11).to(self.device)
                try:
                    model.load_state_dict(raw_sd)
                except Exception:
                    # Remap rnn. <-> bilstm. if prefix differs between train scripts
                    remapped = {}
                    for k, v in raw_sd.items():
                        if k.startswith("rnn."):
                            remapped[k.replace("rnn.", "bilstm.")] = v
                        elif k.startswith("bilstm."):
                            remapped[k.replace("bilstm.", "rnn.")] = v
                        else:
                            remapped[k] = v
                    model.load_state_dict(remapped)

                model.eval()
                self.model = model
                print(f"[ForecastService] Loaded BiLSTM model from {model_path}")
            except Exception as e:
                print(f"[ForecastService] Failed to load model: {e}. Falling back to persistence.")
                self.model = None

    def predict_from_plant_state(
        self,
        plant_state: PlantState,
        history_window: Optional[np.ndarray] = None,
    ) -> ForecastResult:
        """
        Generates 3-step probabilistic forecast.
        If history_window or model is unavailable, gracefully falls back to persistence.
        """
        current_gen = plant_state.renewable_generation_mw

        # Case 1: Model or history unavailable -> Persistence fallback
        if self.model is None or history_window is None:
            return self._persistence_fallback(
                plant_state.timestamp,
                current_gen,
                reason="Trained BiLSTM weights or history window unavailable" if self.model is None else "Missing history telemetry"
            )

        # Case 2: Run inference
        try:
            # Normalize history using saved training scaler
            mu = np.array(self.scaler["mean"], dtype=np.float32)
            sd = np.array(self.scaler["std"], dtype=np.float32)
            norm_x = (history_window - mu) / sd

            tensor_x = torch.from_numpy(norm_x).unsqueeze(0).float().to(self.device)
            with torch.no_grad():
                raw = self.model(tensor_x)
                sorted_vals = torch.sort(raw, dim=-1).values.cpu().numpy()[0]  # (3, 3)

            # Convert normalized deltas to absolute MW
            points: List[ForecastHorizonPoint] = []
            for k in range(HORIZON):
                delta_p10 = sorted_vals[k, 0] * CAPACITY_MW
                delta_p50 = sorted_vals[k, 1] * CAPACITY_MW
                delta_p90 = sorted_vals[k, 2] * CAPACITY_MW

                p10 = float(np.clip(current_gen + delta_p10, 0.0, CAPACITY_MW))
                p50 = float(np.clip(current_gen + delta_p50, 0.0, CAPACITY_MW))
                p90 = float(np.clip(current_gen + delta_p90, 0.0, CAPACITY_MW))

                # Ensure quantile ordering holds strictly after clipping
                p10, p50, p90 = sorted([p10, p50, p90])

                points.append(
                    ForecastHorizonPoint(
                        horizon_minutes=(k + 1) * 5,
                        p10_mw=round(p10, 2),
                        p50_mw=round(p50, 2),
                        p90_mw=round(p90, 2),
                        delta_p50_mw=round(p50 - current_gen, 2),
                    )
                )

            return ForecastResult(
                timestamp=plant_state.timestamp,
                current_generation_mw=round(current_gen, 2),
                forecasts=points,
                is_fallback=False,
                model_version="bilstm_v1.0",
            )
        except Exception as exc:
            return self._persistence_fallback(
                plant_state.timestamp,
                current_gen,
                reason=f"Inference computation error: {exc}"
            )

    def _persistence_fallback(
        self,
        timestamp: datetime,
        current_gen: float,
        reason: str,
    ) -> ForecastResult:
        """
        Persistence baseline: predicted future generation equals current generation (zero delta).
        Confidence intervals span standard historical short-term volatility (±5%).
        """
        points = []
        for k in range(HORIZON):
            margin = (k + 1) * 0.02 * current_gen  # slight widening uncertainty
            points.append(
                ForecastHorizonPoint(
                    horizon_minutes=(k + 1) * 5,
                    p10_mw=round(max(current_gen - margin, 0.0), 2),
                    p50_mw=round(current_gen, 2),
                    p90_mw=round(current_gen + margin, 2),
                    delta_p50_mw=0.0,
                )
            )

        return ForecastResult(
            timestamp=timestamp,
            current_generation_mw=round(current_gen, 2),
            forecasts=points,
            is_fallback=True,
            fallback_reason=f"FORECAST FALLBACK: {reason}",
            model_version="persistence_baseline",
        )
