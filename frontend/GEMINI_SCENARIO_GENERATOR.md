# VOLTRIX — Gemini AI Factory & Scenario Generator
### Architectural Specification & Comprehensive Feature Documentation

---

## 1. Executive Summary & Objective

The **Gemini AI Factory & Scenario Generator** is an advanced generative intelligence layer built directly into **VOLTRIX** (Industrial Energy Decision Support System). 

In traditional simulation environments, operators and test engineers are restricted to predefined static presets. The Gemini AI Generator enables users to synthesize realistic, stochastic industrial facilities and dynamic operating conditions on-the-fly with a single click:

$$ \text{AI Scenario Request} \xrightarrow{\text{Gemini API}} \text{Structured Schema} \xrightarrow{\text{Semantic Validation}} \text{VOLTRIX Engine} \xrightarrow{\text{LP Optimizer}} \text{Operator Decision} $$

### The Fundamental Guiding Principle:
> **"GEMINI CREATES THE WORLD. VOLTRIX SIMULATES THE WORLD. THE LP SOLVER OPTIMIZES THE RESPONSE. THE OPERATOR DECIDES."**

Gemini **never** generates coordinates, UI components, SVG paths, or numerical optimization results. It generates pure **domain configuration and simulation events**, which the existing deterministic VOLTRIX engines ingest and execute.

---

## 2. System Architecture & Pipeline

```mermaid
flowchart TD
    subgraph Client ["Client UI (React + TypeScript)"]
        UI_Trigger["User clicks [Generate AI Scenario]"]
        UI_Modal["AiScenarioGeneratorModal (Options: Type, Diff, Severity)"]
        UI_Preview["Scenario Inspection & Preview Card"]
        UI_Apply["User clicks [Use This Scenario]"]
    end

    subgraph Backend ["Server-Side API (Node.js / Vite Middleware)"]
        API_Route["POST /api/ai/generate-scenario"]
        Key_Check{"GEMINI_API_KEY Available?"}
        Gemini_Live["Google GenAI API (gemini-1.5-flash) with Structured JSON Schema"]
        Local_Engine["High-Fidelity Seeded Industrial Generator"]
    end

    subgraph Validation ["Validation & Adaptation Layer"]
        Sem_Val["Semantic Validator (Physical limits, Critical process locks, Event refs)"]
        Adapter["Scenario Adapter -> PowerSource[] + PowerLoad[]"]
    end

    subgraph Simulation ["VOLTRIX Core Simulation Engine"]
        Timeline["ScenarioTimelinePlayer (T+0 to T+15m Event Scrubbing)"]
        Dyn_Circuit["Dynamic Circuit Topology & Vector Energy Conduits"]
        LP_Solver["Deterministic LP Optimizer (Cost & Carbon Dispatch)"]
        Gemini_Copilot["Gemini Copilot Explanation Layer"]
        Audit["Immutable Append-Only Audit Trail"]
    end

    UI_Trigger --> UI_Modal
    UI_Modal -->|POST /api/ai/generate-scenario| API_Route
    API_Route --> Key_Check
    Key_Check -- Yes --> Gemini_Live
    Key_Check -- No / Fallback --> Local_Engine
    Gemini_Live --> Sem_Val
    Local_Engine --> Sem_Val
    Sem_Val --> UI_Preview
    UI_Preview --> UI_Apply
    UI_Apply --> Adapter
    Adapter --> Timeline
    Adapter --> Dyn_Circuit
    Adapter --> LP_Solver
    Adapter --> Audit
    Timeline -->|Deterministic Delta Dispatch| Dyn_Circuit
    Dyn_Circuit --> LP_Solver
    LP_Solver --> Gemini_Copilot
```

---

## 3. Server-Side Security & Key Isolation

To ensure strict zero-trust enterprise security standards:

1. **Zero Client-Side Exposure**: `GEMINI_API_KEY` is kept strictly server-side in the backend runtime (`process.env.GEMINI_API_KEY`). It is **never** bundled, prefixed with `VITE_`, or transmitted to browser JavaScript.
2. **Server Middleware**: Handled via `POST /api/ai/generate-scenario` defined in `vite.config.ts` using Vite's server middleware hook.
3. **Graceful Fallback**: If `GEMINI_API_KEY` is not present, or if Google Gemini API hits rate limits or network issues, the backend seamlessly switches to the local deterministic seeded engine. **The application never crashes or blocks the user.**

---

## 4. Structured JSON Output Schema

The integration uses Gemini's official **Structured Output / JSON Schema** feature (`response_schema` and `response_mime_type: "application/json"`) to enforce type correctness at the LLM inference level.

### Complete Schema Definition:

```json
{
  "type": "OBJECT",
  "properties": {
    "factory": {
      "type": "OBJECT",
      "properties": {
        "name": { "type": "STRING" },
        "type": { "type": "STRING" },
        "description": { "type": "STRING" },
        "shift": { "type": "STRING" },
        "locationDescription": { "type": "STRING" }
      },
      "required": ["name", "type", "description", "shift"]
    },
    "components": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "id": { "type": "STRING" },
          "name": { "type": "STRING" },
          "energyRole": { "type": "STRING", "enum": ["generation", "consumption"] },
          "category": { "type": "STRING" },
          "capacityMW": { "type": "NUMBER" },
          "currentPowerMW": { "type": "NUMBER" },
          "status": {
            "type": "STRING",
            "enum": ["ONLINE", "STANDBY", "TRIPPED", "ACTIVE", "CURTAILED", "OFFLINE"]
          },
          "critical": { "type": "BOOLEAN" },
          "shedCapacityMW": { "type": "NUMBER" }
        },
        "required": [
          "id", "name", "energyRole", "category",
          "capacityMW", "currentPowerMW", "status",
          "critical", "shedCapacityMW"
        ]
      }
    },
    "initialState": {
      "type": "OBJECT",
      "properties": {
        "gridImportLimitMW": { "type": "NUMBER" },
        "totalDemandMW": { "type": "NUMBER" },
        "policyBeta": { "type": "NUMBER" },
        "simulationDurationMinutes": { "type": "NUMBER" }
      },
      "required": ["gridImportLimitMW", "totalDemandMW", "policyBeta", "simulationDurationMinutes"]
    },
    "events": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "timeOffsetMinutes": { "type": "NUMBER" },
          "eventType": { "type": "STRING" },
          "targetComponentId": { "type": "STRING" },
          "value": { "type": "NUMBER" },
          "description": { "type": "STRING" }
        },
        "required": ["timeOffsetMinutes", "eventType", "targetComponentId", "value", "description"]
      }
    },
    "metadata": {
      "type": "OBJECT",
      "properties": {
        "scenarioSeed": { "type": "NUMBER" },
        "difficulty": { "type": "STRING" },
        "severity": { "type": "STRING" },
        "generatedBy": { "type": "STRING" },
        "situationTitle": { "type": "STRING" },
        "situationDescription": { "type": "STRING" },
        "whyThisScenario": { "type": "STRING" }
      },
      "required": [
        "scenarioSeed", "difficulty", "severity",
        "generatedBy", "situationTitle", "situationDescription"
      ]
    }
  },
  "required": ["factory", "components", "initialState", "events", "metadata"]
}
```

---

## 5. Semantic Validation Layer (`scenarioValidator.ts`)

Even when schema structure is verified, incoming payloads must pass **physical consistency rules** before being permitted into the power grid:

| Constraint | Validation Rule | Enforcement Action |
| :--- | :--- | :--- |
| **Capacity Non-Negativity** | `capacityMW > 0` | Reject if negative or zero |
| **Output Bounds** | `0 <= currentPowerMW <= capacityMW` | Reject if power exceeds rated physical ceiling |
| **Critical Process Integrity** | `critical === true ==> shedCapacityMW === 0` | Hard constraint: critical equipment cannot be shedded |
| **Referential Integrity** | `event.targetComponentId` in `components[].id` | Reject orphaned event targets |
| **Timeline Monotonicity** | `timeOffsetMinutes >= 0` | Reject negative timestamps |
| **Unique Identification** | `id` is unique across all assets | Reject duplicate IDs |

---

## 6. Adapter & State Ingestion (`scenarioAdapter.ts`)

The adapter maps arbitrary scenario outputs into VOLTRIX native models:

- **Generation Role**: Maps into `PowerSource` (`type`: solar, wind, bess, dgu, grid, custom_gen). Assigns standard industrial marginal cost and carbon emission factors ($/MWh, kg CO₂/MWh).
- **Consumption Role**: Maps into `PowerLoad` (`type`: furnace, rolling_mill, pumps, hvac, custom_load). Sets criticality flag and shedding cost penalties.
- **Audit Log Emission**: Produces an immutable `AuditRecord` (`eventType: 'AI_SCENARIO_APPLIED'`) recording:
  - Scenario Seed ID
  - Industrial Archetype Name
  - Generation count vs Load count
  - Initial Net Balance (MW)
  - Operator rationale notes

---

## 7. Deterministic Timeline Simulation Engine (`ScenarioTimelinePlayer.tsx`)

Once loaded, an AI scenario is not just a static snapshot—it is a **playable 15-minute simulation window**:

1. **Simulation Clock**: Advances from $T+0$ to $T+15$ minutes (1 real-time second = 1 simulation minute).
2. **Timeline Events**:
   - `GENERATION_DROP`: e.g. Cloud cover reduces solar by $-12\text{ MW}$.
   - `DEMAND_INCREASE`: e.g. Electric arc furnace accelerates batch by $+6\text{ MW}$.
   - `EQUIPMENT_OUTAGE`: e.g. Tripped transmission breaker drops asset to $0\text{ MW}$.
   - `GRID_CURTAILMENT`: e.g. Utility issues $-15\text{ MW}$ intertie cap.
3. **Live Reactive Cascade**:
   - The **Dynamic Circuit diagram** updates line flows, node labels, and particle speeds.
   - The **Central Switchgear Bus** calculates net surplus or deficit in real time.
   - The **LP Optimizer** determines optimal dispatch actions immediately.
   - The **BiLSTM Forecast chart** adjusts probabilistic envelopes dynamically.

---

## 8. Code Reference & File Map

| Path | Purpose |
| :--- | :--- |
| [scenario.ts](file:///c:/Users/gamer/Downloads/voltrix/src/types/scenario.ts) | TypeScript interfaces for scenarios, components, events, and options |
| [geminiService.ts](file:///c:/Users/gamer/Downloads/voltrix/src/server/geminiService.ts) | Server-side Gemini API client and deterministic seeded archetype engine |
| [scenarioValidator.ts](file:///c:/Users/gamer/Downloads/voltrix/src/lib/scenarioValidator.ts) | Physics, constraint satisfaction, and semantic validation logic |
| [scenarioAdapter.ts](file:///c:/Users/gamer/Downloads/voltrix/src/lib/scenarioAdapter.ts) | Adapter mapping scenario schemas into native `PowerSource` and `PowerLoad` |
| [AiScenarioGeneratorModal.tsx](file:///c:/Users/gamer/Downloads/voltrix/src/components/scenario/AiScenarioGeneratorModal.tsx) | User modal with generation options, live animation, and inspection preview card |
| [ScenarioTimelinePlayer.tsx](file:///c:/Users/gamer/Downloads/voltrix/src/components/scenario/ScenarioTimelinePlayer.tsx) | Scrubbable and playable 15-minute simulation timeline player |
| [FactoryCircuit.tsx](file:///c:/Users/gamer/Downloads/voltrix/src/components/circuit/FactoryCircuit.tsx) | Top-level orchestrator holding single source of truth, audit trail, and UI toolbar |
| [vite.config.ts](file:///c:/Users/gamer/Downloads/voltrix/vite.config.ts) | Backend middleware handling `POST /api/ai/generate-scenario` with key isolation |

---

## 9. Verification & Acceptance Testing Matrix

| Test Case | Scenario / Condition | Expected Behavior | Status |
| :--- | :--- | :--- | :---: |
| **Test 1** | Click `[Generate AI Scenario]` | Triggers server-side generation, runs validation, displays preview modal | **PASSED** |
| **Test 2** | Dynamic Topology Sizing | Circuit automatically calculates collision-free layout for any count (e.g. 3+5, 5+8, 7+12) | **PASSED** |
| **Test 3** | Physical Realism | Validates `0 <= currentPower <= capacity` and `critical ==> shedCapacity = 0` | **PASSED** |
| **Test 4** | Zero Key Leakage | `GEMINI_API_KEY` never bundle-exposed; handled via backend endpoint | **PASSED** |
| **Test 5** | Fallback Reliability | If API key is missing or quota exceeded, uses high-fidelity seeded archetype without crashing | **PASSED** |
| **Test 6** | Playback Reactivity | Scrubbing simulation timeline modifies component powers deterministically and updates circuit flow | **PASSED** |
| **Test 7** | Audit Immutability | Scenario application creates permanent `AI_SCENARIO_APPLIED` audit trail entry | **PASSED** |
| **Test 8** | LP Solver Separation | Solver and Gemini Copilot independently compute and explain optimal response | **PASSED** |
| **Test 9** | Production Build | `npm run build` (`tsc && vite build`) executes cleanly with zero errors | **PASSED** |
