# VOLTRIX — Project Overview & Technical Solution Report

**Energy-O-Thon Hackathon** | **Problem Statement: EN-01** | **Team ID: 9014**

---

## 1. Problem Statement (EN-01)

### 1.1 Background & Challenge
Energy-intensive manufacturing facilities (e.g., steel mills, metallurgy plants, oil refineries, and chemical processing facilities) consume hundreds of megawatts of continuous electrical power. Operating expenditures are directly tied to energy efficiency and grid compliance. 

Currently, industrial plant operations suffer from:
* **Reactive, Lagging Adjustments:** Operators typically react only *after* a power deficit or contract spike has occurred, resulting in severe grid-penalty surcharges or emergency diesel generation.
* **Lack of Predictive Foresight:** Traditional SCADA systems display current meters but lack micro-horizon (5–15 minute) predictive intelligence to anticipate renewable solar/wind dropouts.
* **Manual Heuristics over Mathematical Optimization:** Equipment curtailment and generator dispatch decisions are made using intuition or rigid rules, leading to suboptimal trade-offs between expensive fuel costs and equipment interruptions.
* **Black-Box AI Skepticism:** Operators distrust opaque machine learning recommendations that lack physical provenance, clear constraint guarantees, or safety boundaries.

### 1.2 The Core Mandate
Under Problem Statement **EN-01 (AI-Based Decision Support System for Energy Optimization in Industrial Operations)**:
1. **Support, Not Replace:** The system must act as an intelligent advisory co-pilot assisting human decision-makers, rather than an autonomous controller executing risky physical actuations.
2. **Value Over Pure Complexity:** The primary metric of success is decision quality, physical constraint adherence, and verified financial/carbon savings.
3. **Actionable Recommendations:** Outputs must specify exact, executable allocations (e.g., *"Curtail HVAC by 20 MW and shed Pumping Load #2 by 15 MW for 15 minutes"*).
4. **Trust, Explainability & Auditability:** Every recommendation must be mathematically justified, trace back to validated sensors, and be recorded in an immutable ledger.

---

## 2. Our Approach & Engineering Philosophy

VOLTRIX was built following an uncompromising engineering charter:

```text
                  THE VOLTRIX DECISION CHAIN
  
    [ 1. MEASURE ] ── Plant Telemetry & Weather IoT (Strict 5-min Ingestion)
          │
          ▼
    [ 2. FORECAST ] ── Probabilistic BiLSTM (t+5, t+10, t+15 min Horizons: p10 / p50 / p90)
          │
          ▼
    [ 3. QUANTIFY ] ── Deficit Analyzer (Predicted Demand vs. Generation & Grid Limits)
          │
          ▼
    [ 4. OPTIMIZE ] ── Deterministic LP Solver (Minimizes Cost + β·Carbon under Hard Constraints)
          │
          ▼
    [ 5. EXPLAIN ] ── Gemini Copilot (Strict Guardrails over Verified Arithmetic + Fallback)
          │
          ▼
    [ 6. DECIDE ] ── Human Operator in the Loop (APPROVE / REJECT / OVERRIDE)
          │
          ▼
    [ 7. RECORD ] ── Append-Only Audit Ledger (Immutable SQLite Decision History)
```

### Architectural Principles
* **Deterministic Decisions; Probabilistic Predictions:** Neural networks (BiLSTM) handle uncertainty in weather and renewable output ($p_{10}, p_{50}, p_{90}$). Mathematical optimization (Linear Programming via HiGHS) handles the resource allocation deterministically. LLMs never make numerical calculations.
* **Constraints as First-Class Citizens:** Critical industrial loads (e.g., 50 MW safety baseline for smelting/refining processes) are hard-coded in code with **0 MW sheddable allowance**. No safety constraint is ever offloaded to a natural language prompt.
* **Falsifiability & Baselines:** The BiLSTM must justify its complexity against an explicit **persistence baseline** ($y_{t+15} = y_t$). If persistence wins under steady weather, the system acknowledges it transparently.
* **Graceful Degradation:** Every component has a deterministic fallback. If PyTorch fails, it falls back to persistence forecasting. If Gemini is unreachable, it generates verified template explanations. The system never halts.

---

## 3. What We Have Built (Technical Implementation)

### 3.1 The Dataset & Invariant Validation (`voltrix_5min.csv` / `ml/dataset.py`)
* **Scope:** 1 full calendar year (2024), 105,397 continuous rows sampled every 5 minutes with zero missing intervals.
* **Variables:** 
  * *Weather:* Global Horizontal Irradiance (`ghi`), wind speed, ambient temperature, cloud cover.
  * *Renewables:* Solar PV output (`solar_mw`), wind turbine output (`wind_mw`), total generation (`gen_mw`).
  * *Plant Balance:* Industrial demand (`demand_mw`), net load (`net_load_mw`), and supply deficit over the 350 MW grid limit (`deficit_mw`).
* **Zero Data Leakage:** Preprocessing uses blocked 7-day windows (4 weeks train, 1 week validation, 1 week test) with scalers fit strictly on training partitions:
  * **Train Set:** 72,450 windows (~8.5 months)
  * **Validation Set:** 16,567 windows (~1.8 months)
  * **Test Set:** 16,016 windows (~1.7 months)

### 3.2 Probabilistic Short-Horizon Forecaster (`ml/model.py` & `backend/forecasting/service.py`)
* **Model:** 2-layer Bidirectional LSTM (`hidden=64`, `dropout=0.10`) with Layer Normalization and Multi-Quantile output head.
* **Target:** Predicts the delta ($\Delta y$) from current generation to maintain stationarity, outputting $p_{10}$ (conservative lower bound), $p_{50}$ (median), and $p_{90}$ (optimistic upper bound) across 5, 10, and 15-minute lead times.
* **Loss:** Multi-quantile Pinball Loss ensuring statistically well-calibrated confidence intervals.
* **Resilient Fallback:** Automatically switches to persistence forecasting (`FORECAST FALLBACK`) if sensor windows or model weights are unavailable.

### 3.3 Deficit Analyzer (`backend/deficit/analyzer.py`)
* Computes the anticipated net load and deficit against the plant's contract grid import limit ($350\text{ MW}$):
  $$\text{net\_load}_{t+k} = \text{demand}_{t} - \text{predicted\_gen}_{t+k}$$
  $$\text{deficit}_{t+k} = \max(\text{net\_load}_{t+k} - \text{grid\_import\_limit}, 0.0)$$
* Evaluates risk profiles: **Conservative** ($p_{10}$ generation $\rightarrow$ high deficit risk), **Balanced** ($p_{50}$), and **Optimistic** ($p_{90}$).

### 3.4 Linear Programming Decision Engine (`backend/optimization/solver.py`)
* Formulates and solves a deterministic linear program to satisfy the anticipated shortfall at minimal total objective cost:
  $$\min \quad \sum_{i} \left( c_{\text{fin}, i} + \beta \cdot (e_i \cdot P_{\text{CO}_2}) \right) x_i + \text{DelayPenalty}$$
  $$\text{subject to} \quad \sum x_i \ge \text{predicted\_deficit}$$
  $$0 \le x_{\text{hvac}} \le 20\text{ MW}, \quad 0 \le x_{\text{pumps}} \le 30\text{ MW}, \quad 0 \le x_{\text{rolling}} \le 50\text{ MW}, \quad 0 \le x_{\text{dgu}} \le 60\text{ MW}$$
  $$\text{Critical Process Shedding} = 0\text{ MW (Hard Non-Sheddable Invariant)}$$

#### The $\beta$-Flip (Multi-Objective ESG Policy Sensitivity)
* **At $\beta = 0$ (Pure Financial):** Merit order is HVAC (\$150/MWh) $\rightarrow$ Pumps (\$167/MWh) $\rightarrow$ DGU (\$231/MWh) $\rightarrow$ Rolling Mill (\$300/MWh).
  * *90 MW Deficit Solution:* 20 MW HVAC + 30 MW Pumps + 40 MW DGU = **\$17,250/hr**.
* **At $\beta \ge 3.0$ (High ESG Priority):** DGU carbon emissions ($650\text{ kg CO}_2/\text{MWh}$ at $\$0.05/\text{kg}$) add over $\$97.50/\text{MWh}$ in environmental penalty, elevating effective DGU cost to $>\$328.50/\text{MWh}$.
  * *Result:* The solver automatically flips priority, dispatching rolling mill load shedding before firing dirty diesel generators.

### 3.5 Gemini Copilot with Strict Guardrails (`backend/gemini/`)
* **Role:** Explains the verified solver results, contextualizes the trade-offs, and provides operator Q&A assistance.
* **Guardrails:** Operates under a system prompt strictly forbidding the LLM from inventing numbers, changing allocations, or claiming autonomous control.
* **Deterministic Fallback:** If Gemini API is offline or unconfigured, the system synthesizes a structured, auditable explanation directly from solver variables.

### 3.6 Human-in-the-Loop Operator Workflow & Audit Ledger (`backend/audit/`)
* **Operator Decision:** The human operator reviews the recommendation and chooses:
  * `APPROVE`: Commits the dispatch to the operational schedule.
  * `REJECT`: Rejects the recommendation (mandatory justification required).
  * `MANUAL OVERRIDE`: Allows the operator to manually modify MW allocations (mandatory justification required).
* **Append-Only Audit Ledger:** Stores complete snapshots into an SQLite database (`data/audit.db`) capturing timestamp, plant telemetry, forecasts, LP result, $\beta$, explanation, operator ID, and override justifications.

### 3.7 Interactive SCADA Dashboard (`frontend/`)
* Built with modern vanilla HTML5, CSS3, and JavaScript (zero build tooling required).
* **Features:**
  * Real-time telemetry monitoring (Demand, Solar, Wind, Total Renewables, Grid Import).
  * Canvas-rendered 15-minute probabilistic forecast cone ($p_{10}$, $p_{50}$, $p_{90}$ with persistence reference line).
  * Dynamic Allocation Progress Bars for HVAC, Pumps, DGU, and Rolling Mill.
  * Live $\beta$ Policy Slider (0.0 to 5.0) enabling real-time visual exploration of the Pareto frontier.
  * Gemini Copilot Q&A chat drawer.
  * Modal workflows for Reject and Manual Override.
  * Real-time queryable Audit Log Table.

---

## 4. Operational Scenarios Included

VOLTRIX includes four distinct simulation scenarios demonstrating the complete decision chain:

| Scenario | Conditions | Deficit | System Response |
| :--- | :--- | :--- | :--- |
| **1. Solar Cloud Ramp** | Solar drops from 65 MW to 10 MW over 15 min; demand 180 MW, grid import cap 100 MW. | **40 MW** | Sheds 20 MW HVAC + 20 MW Pumps. 0 MW DGU needed. Zero carbon penalty. |
| **2. Peak Load Surge & Wind Lull** | Demand surges to 230 MW while wind drops; grid cap 90 MW. | **120 MW** | Coordinated multi-resource dispatch: 20 MW HVAC + 30 MW Pumps + 60 MW DGU + 10 MW Rolling Mill. |
| **3. Stable Green Operation** | High solar & wind (110 MW) with moderate demand (140 MW). | **0 MW** | Normal operation flagged. System confirms full demand met without curtailment. |
| **4. Grid Transmission Trip** | Transmission trip caps grid import to 40 MW during 280 MW demand. Total plant flexibility is 140 MW. | **232 MW** | **Infeasible Detection:** System halts safely, alerts operator of shortfall exceeding flexibility, and protects 50 MW critical load. |

---

## 5. Verification & Testing

The entire codebase is verified by an automated test suite containing **20 unit and integration tests** in `tests/`:

* `tests/test_forecasting.py`: Dataset invariants, leak-free temporal splitting, and persistence fallback.
* `tests/test_deficit.py`: Step deficit calculations across $p_{10}, p_{50}, p_{90}$ quantiles.
* `tests/test_optimizer.py`: Order of merit, exact arithmetic verification (\$17,250/hr), $\beta$-flip sensitivity, capacity limits, and infeasible detection.
* `tests/test_gemini_guardrails.py`: Output provenance, prompt structure, and deterministic fallback adherence.
* `tests/test_end_to_end.py`: Full API pipeline execution, operator approval, override reason enforcement, and audit ledger persistence.

**Test Run Status:**
```text
======================== 20 passed in 2.65s (100% Pass Rate) ========================
```

---

## 6. How to Run the Solution

```powershell
# 1. Activate the centralized virtual environment
D:\projects\.venv\Scripts\Activate.ps1

# 2. Run the test suite
D:\projects\.venv\Scripts\python.exe -m pytest -v

# 3. Launch the complete application server
D:\projects\.venv\Scripts\python.exe run_app.py
```

* **Operator Dashboard:** [http://localhost:8000](http://localhost:8000)
* **OpenAPI Documentation:** [http://localhost:8000/docs](http://localhost:8000/docs)
