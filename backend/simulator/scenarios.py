"""
Plant Simulator & Scenario Library for Voltrix.
Provides deterministic, reproducible scenarios representing industrial energy conditions.
"""

from __future__ import annotations
from datetime import datetime, timezone
from typing import Dict, List
from pydantic import BaseModel, Field
from backend.schemas.plant import PlantState
from backend.schemas.forecast import ForecastResult, ForecastHorizonPoint


class SimulationScenario(BaseModel):
    id: str
    name: str
    description: str
    plant_state: PlantState
    forecast: ForecastResult


def get_all_scenarios() -> Dict[str, SimulationScenario]:
    now = datetime(2024, 6, 15, 14, 0, 0, tzinfo=timezone.utc)

    # ---------------------------------------------------------
    # Scenario 1: Sudden Cloud Ramp (40 MW Deficit)
    # Solar generation drops rapidly due to incoming cloud bank.
    # ---------------------------------------------------------
    s1_plant = PlantState(
        timestamp=now,
        solar_mw=65.0,
        wind_mw=25.0,
        renewable_generation_mw=90.0,
        demand_mw=180.0,
        grid_import_mw=90.0,
        grid_import_limit_mw=100.0,
        dgu_available_mw=60.0,
        hvac_shed_capacity_mw=20.0,
        pump_shed_capacity_mw=30.0,
        rolling_mill_shed_capacity_mw=40.0,
        critical_process_load_mw=50.0,
    )
    s1_forecast = ForecastResult(
        timestamp=now,
        current_generation_mw=90.0,
        forecasts=[
            ForecastHorizonPoint(
                horizon_minutes=5,
                p10_mw=68.0,
                p50_mw=75.0,
                p90_mw=82.0,
                delta_p50_mw=-15.0,
            ),
            ForecastHorizonPoint(
                horizon_minutes=10,
                p10_mw=45.0,
                p50_mw=55.0,
                p90_mw=65.0,
                delta_p50_mw=-35.0,
            ),
            ForecastHorizonPoint(
                horizon_minutes=15,
                p10_mw=30.0,
                p50_mw=40.0,
                p90_mw=50.0,
                delta_p50_mw=-50.0,
            ),
        ],
        is_fallback=False,
        model_version="bilstm_v1.0",
    )
    scenario_1 = SimulationScenario(
        id="cloud_ramp_deficit",
        name="Sudden Solar Cloud Ramp (40 MW Deficit)",
        description=(
            "Dense overcast rolls in over solar array. Renewable generation drops from 90 MW to 40 MW "
            "over 15 minutes. Grid import cap is 100 MW, producing an anticipated 40 MW supply deficit."
        ),
        plant_state=s1_plant,
        forecast=s1_forecast,
    )

    # ---------------------------------------------------------
    # Scenario 2: Peak Demand Spike & Wind Lull (90 MW Deficit)
    # Heavy industrial load starts up while wind drops off.
    # Tests multi-resource LP dispatch and beta policy trade-off.
    # ---------------------------------------------------------
    s2_plant = PlantState(
        timestamp=now,
        solar_mw=10.0,
        wind_mw=40.0,
        renewable_generation_mw=50.0,
        demand_mw=230.0,
        grid_import_mw=90.0,
        grid_import_limit_mw=90.0,
        dgu_available_mw=60.0,
        hvac_shed_capacity_mw=20.0,
        pump_shed_capacity_mw=30.0,
        rolling_mill_shed_capacity_mw=50.0,
        critical_process_load_mw=50.0,
    )
    s2_forecast = ForecastResult(
        timestamp=now,
        current_generation_mw=50.0,
        forecasts=[
            ForecastHorizonPoint(
                horizon_minutes=5,
                p10_mw=35.0,
                p50_mw=40.0,
                p90_mw=46.0,
                delta_p50_mw=-10.0,
            ),
            ForecastHorizonPoint(
                horizon_minutes=10,
                p10_mw=25.0,
                p50_mw=30.0,
                p90_mw=38.0,
                delta_p50_mw=-20.0,
            ),
            ForecastHorizonPoint(
                horizon_minutes=15,
                p10_mw=15.0,
                p50_mw=20.0,
                p90_mw=25.0,
                delta_p50_mw=-30.0,
            ),
        ],
        is_fallback=False,
        model_version="bilstm_v1.0",
    )
    scenario_2 = SimulationScenario(
        id="peak_demand_wind_lull",
        name="Peak Load Surge & Wind Lull (120 MW Deficit)",
        description=(
            "Industrial rolling batch starts, raising demand to 230 MW. Generation drops to 20 MW. "
            "Deficit reaches 120 MW, requiring coordinated shedding and DGU generation."
        ),
        plant_state=s2_plant,
        forecast=s2_forecast,
    )

    # ---------------------------------------------------------
    # Scenario 3: Stable Green Operation (0 MW Deficit)
    # ---------------------------------------------------------
    s3_plant = PlantState(
        timestamp=now,
        solar_mw=70.0,
        wind_mw=40.0,
        renewable_generation_mw=110.0,
        demand_mw=140.0,
        grid_import_mw=30.0,
        grid_import_limit_mw=100.0,
        dgu_available_mw=60.0,
        hvac_shed_capacity_mw=20.0,
        pump_shed_capacity_mw=30.0,
        rolling_mill_shed_capacity_mw=40.0,
        critical_process_load_mw=50.0,
    )
    s3_forecast = ForecastResult(
        timestamp=now,
        current_generation_mw=110.0,
        forecasts=[
            ForecastHorizonPoint(
                horizon_minutes=5,
                p10_mw=105.0,
                p50_mw=112.0,
                p90_mw=118.0,
                delta_p50_mw=2.0,
            ),
            ForecastHorizonPoint(
                horizon_minutes=10,
                p10_mw=102.0,
                p50_mw=110.0,
                p90_mw=117.0,
                delta_p50_mw=0.0,
            ),
            ForecastHorizonPoint(
                horizon_minutes=15,
                p10_mw=100.0,
                p50_mw=108.0,
                p90_mw=115.0,
                delta_p50_mw=-2.0,
            ),
        ],
        is_fallback=False,
        model_version="bilstm_v1.0",
    )
    scenario_3 = SimulationScenario(
        id="stable_green",
        name="Stable High-Renewable Dispatch (0 MW Deficit)",
        description=(
            "Plentiful solar and wind generation (108-112 MW) satisfies plant demand well within "
            "grid import capacity. Demonstrates zero-deficit baseline behavior."
        ),
        plant_state=s3_plant,
        forecast=s3_forecast,
    )

    # ---------------------------------------------------------
    # Scenario 4: Compound Transmission Trip (Infeasible Deficit)
    # Tests constraint violation and emergency handling.
    # ---------------------------------------------------------
    s4_plant = PlantState(
        timestamp=now,
        solar_mw=10.0,
        wind_mw=10.0,
        renewable_generation_mw=20.0,
        demand_mw=280.0,
        grid_import_mw=30.0,
        grid_import_limit_mw=40.0,
        dgu_available_mw=50.0,
        hvac_shed_capacity_mw=20.0,
        pump_shed_capacity_mw=30.0,
        rolling_mill_shed_capacity_mw=40.0,
        critical_process_load_mw=50.0,
    )
    s4_forecast = ForecastResult(
        timestamp=now,
        current_generation_mw=20.0,
        forecasts=[
            ForecastHorizonPoint(horizon_minutes=5, p10_mw=12.0, p50_mw=15.0, p90_mw=18.0, delta_p50_mw=-5.0),
            ForecastHorizonPoint(horizon_minutes=10, p10_mw=8.0, p50_mw=10.0, p90_mw=12.0, delta_p50_mw=-10.0),
            ForecastHorizonPoint(horizon_minutes=15, p10_mw=5.0, p50_mw=8.0, p90_mw=10.0, delta_p50_mw=-12.0),
        ],
        is_fallback=False,
        model_version="bilstm_v1.0",
    )
    scenario_4 = SimulationScenario(
        id="infeasible_transmission_loss",
        name="Compound Grid Trip & Infeasible Deficit (232 MW)",
        description=(
            "Grid line trip caps import at 40 MW while plant demand is 280 MW. "
            "Total plant flexibility (140 MW) cannot cover the 232 MW shortfall while preserving "
            "critical safety loads. Verifies that optimizer fails safely without hallucination."
        ),
        plant_state=s4_plant,
        forecast=s4_forecast,
    )

    return {
        scenario_1.id: scenario_1,
        scenario_2.id: scenario_2,
        scenario_3.id: scenario_3,
        scenario_4.id: scenario_4,
    }
