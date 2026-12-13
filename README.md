# VOLTRIX — Industrial Energy Decision Support System

VOLTRIX is a **human-in-the-loop industrial energy Decision Support System (DSS)** designed to solve short-horizon renewable/grid supply deficits at energy-intensive industrial plants.

> **Core Loop:** Ingest Telemetry → Forecast Generation (BiLSTM) → Quantify Deficit → Optimize Feasible Responses (LP) → Explain with Gemini Copilot → Operator Decision (Approve / Reject / Override) → Immutable Audit Log.

---

## 1. Quickstart

### Environment Setup
A centralized virtual environment has been created in the parent folder `D:\projects\.venv`:

```powershell
# Activate the centralized virtual environment
D:\projects\.venv\Scripts\Activate.ps1

# Or run directly with venv Python
D:\projects\.venv\Scripts\python.exe run_app.py
```

### Launch the System
```powershell
D:\projects\.venv\Scripts\python.exe run_app.py
```
- **Operator Dashboard:** [http://localhost:8000](http://localhost:8000)
- **Interactive OpenAPI Docs:** [http://localhost:8000/docs](http://localhost:8000/docs)

### Run Automated Tests
```powershell
D:\projects\.venv\Scripts\python.exe -m pytest -v
```
All 20 test suites cover constraints, LP solver arithmetic, Gemini guardrails, deficit analysis, leak-free temporal splitting, and end-to-end operator audit workflows.

---

## 2. System Architecture

```text
  [ PLANT TELEMETRY / SCENARIOS ]
               │
               ▼
   [ DATA VALIDATION & INVARIANTS ] ── (gen ≈ solar + wind; net_load ≈ demand - gen)
               │
               ▼
     [ BiLSTM FORECASTER ] ────────── (12 × 5-min history → t+5, t+10, t+15 p10/p50/p90; persistence fallback)
               │
               ▼
     [ DEFICIT ANALYZER ] ─────────── (deficit = max(net_load - grid_import_limit, 0))
               │
               ▼
    [ LP DECISION ENGINE ] ────────── (Min: Financial Cost + β·Carbon Cost + Delay Penalty)
               │                       Hard constraints: Critical load = 0 shed; capacities; DGU availability
               ▼
  ┌─────────────────────────┬─────────────────────────┐
  │                         │                         │
  ▼                         ▼                         ▼
[ RECOMMENDATION CARD ]  [ GEMINI COPILOT ]    [ OPERATOR ACTION ]
Allocation & arithmetic  Factual explanation   APPROVE / REJECT / OVERRIDE
                         & Q&A assistant       (Requires documented reason)
  │                         │                         │
  └─────────────────────────┴─────────────────────────┘
                            │
                            ▼
                   [ AUDIT LOG (SQLite) ] ── (Immutable, append-only decision record)
```

---

## 3. Operational Scenarios

VOLTRIX includes 4 deterministic operational scenarios:

1. **Sudden Solar Cloud Ramp (40 MW Deficit):** Influx of cloud cover drops renewable generation from 90 MW to 40 MW. Grid import cap is 100 MW. LP optimizer curtails HVAC (20 MW) and pumps (20 MW) without dispatching fossil fuel DGU.
2. **Peak Demand Surge & Wind Lull (120 MW Deficit):** Industrial rolling mill start spikes plant demand to 230 MW as wind generation drops. Demonstrates multi-resource coordination across HVAC, pumps, DGU, and rolling mill.
3. **Stable High-Renewable Dispatch (0 MW Deficit):** Plentiful solar/wind generation (108-112 MW) satisfies plant demand well within grid import limits. Confirms zero-deficit baseline behavior.
4. **Grid Trip & Infeasible Deficit (232 MW):** Transmission loss caps grid import at 40 MW during high plant demand. Deficit exceeds total flexibility while preserving 50 MW critical safety load. System flags infeasibility cleanly without hallucination.

---

## 4. Policy Trade-Off Parameter ($\beta$)

- **$\beta = 0$ (Financial only):** Dispatches strictly by direct fuel and operational costs: HVAC ($150/MWh) → Pumps ($167/MWh) → DGU ($231/MWh) → Rolling Mill ($300/MWh).
- **$\beta = 1$ (Balanced ESG):** Balances operational cost with carbon shadow pricing ($50/tonne CO₂).
- **$\beta \ge 3$ (Carbon strict):** Heavily penalizes fossil combustion ($650 kg CO₂/MWh). The optimizer shifts preference to clean load shedding and curtails rolling mill before firing dirty DGU.
