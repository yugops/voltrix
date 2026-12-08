# VOLTRIX — Frontend Specification: SCADA Dashboard, 3D Digital Twin & Auto-Demo Engine

**Document Version:** 2.0  
**Target:** Hackathon Demonstration, Operator Ergonomics & Judge Walkthrough  
**System:** VOLTRIX Industrial Energy Decision Support System (DSS)

---

## 1. Executive Summary & Vision

The VOLTRIX frontend must achieve two critical objectives simultaneously:
1. **Real-World Operational Fidelity:** Function as a state-of-the-art, human-in-the-loop SCADA advisory console where industrial plant operators can inspect forecasts, manipulate multi-objective policy trade-offs ($\beta$), review LP optimization allocations, consult the Gemini Copilot, and execute auditable decisions.
2. **Instant "WOW" Hackathon Demonstration:** Provide an **Autonomous Auto-Demo Mode** featuring a **3D WebGL Digital Twin** of the plant. A single click on **"START AUTO-DEMO"** will orchestrate an automated, cinematic, step-by-step walkthrough of the entire loop—from an incoming cloud bank to an impending shortfall, multi-resource LP resolution, the $\beta$-flip, and operator audit sign-off.

---

## 2. Complete Frontend Feature Matrix

| Functional Module | Current Backend Support | Frontend Requirements |
| :--- | :--- | :--- |
| **Plant Ingestion & Telemetry** | `PlantState` schema, 105k-row dataset (`voltrix_5min.csv`) | Live telemetry gauges (Demand, Solar, Wind, Grid Import vs. 350 MW Cap, 50 MW Critical Load Badge). |
| **Probabilistic Forecaster** | BiLSTM ($p_{10}, p_{50}, p_{90}$) at 5, 10, 15 min + Persistence Fallback | Interactive Canvas Forecast Chart showing confidence cone, baseline delta, and deficit threshold line. |
| **Deficit Analyzer** | `analyze_deficit()` across risk modes (conservative/balanced/optimistic) | Shortfall warning banner, lead-time counter ("Shortfall in 8 minutes"), multi-quantile deficit comparison. |
| **LP Decision Engine** | HiGHS solver, hard constraints, physical capacities | Dynamic allocation progress bars (HVAC, Pumps, DGU, Rolling Mill), arithmetic breakdown, and infeasibility alarms. |
| **Multi-Objective ESG Policy** | $\beta$ parameter from 0.0 to 5.0 | Interactive slider with instant re-solve, highlighting the **$\beta$-flip** (diesel fuel vs. clean shedding priority reversal). |
| **Gemini Copilot Explainer** | Gemini 2.5 Flash + Deterministic Fallback (`client.py`) | Contextual narrative explanation card, "Copilot Verified" badge, and interactive operator Q&A chat drawer. |
| **Operator Action & Audit** | `POST /api/operator/decide`, SQLite append-only ledger | Big action buttons (`APPROVE`, `REJECT`, `OVERRIDE`), modal for mandatory justification, real-time audit log table. |
| **Auto-Demo Engine (New)** | 4 distinct scenarios (`cloud_ramp_deficit`, `peak_demand_wind_lull`, etc.) | Automated 8-phase state machine with play/pause, timeline scrubber, narration subtitles, and stage highlights. |
| **3D Digital Twin (New)** | Real-time MW flows and plant equipment status | Three.js WebGL viewport rendering physical factory, solar farm, wind turbines, DGU, and particle-based power flows. |

---

## 3. The 3D Digital Twin Architecture (WebGL / Three.js)

The 3D Digital Twin provides an intuitive physical representation of the industrial site. It renders directly inside a dedicated viewport or full-screen modal without third-party heavy engines.

```text
 ┌────────────────────────────────────────────────────────────────────────┐
 │                      VOLTRIX 3D DIGITAL TWIN                           │
 │                                                                        │
 │     [ Wind Park ]                     [ Grid Substation ]              │
 │    Rotating Turbines                   Transmission Pylons             │
 │          │                                     │                       │
 │      (Green Flow)                          (Blue Flow)                 │
 │          │                                     │                       │
 │          ▼                                     ▼                       │
 │    [ Solar Field ]  ───(Green Flow)───► [ Central Plant ]              │
 │     PV Panels with                       - 50 MW Smelter (Protected)   │
 │     Cloud Shadows                        - HVAC Chillers (Sheddable)   │
 │                                          - Pump Station (Sheddable)    │
 │                                          - Rolling Mill (Sheddable)    │
 │                                                ▲                       │
 │                                                │ (Amber Flow)          │
 │                                          [ DGU Station ]               │
 │                                           Diesel Generators            │
 └────────────────────────────────────────────────────────────────────────┘
```

### 3.1 3D Scene Components & Visual Mapping

1. **Central Manufacturing Facility (Metallurgy / Smelter Plant):**
   * **Visual:** Main industrial plant building with glowing furnace stacks.
   * **Critical Load Indicator:** An illuminated core badge displaying **`CRITICAL LOAD: 50.0 MW (LOCKED)`**. Pulsates with an emerald/amber glow. Never turns off.
2. **Solar PV Array:**
   * **Visual:** Rows of angled solar photovoltaic panels.
   * **Dynamic Behavior:** Under Scenario 1 (Cloud Ramp), an animated volumetric cloud shadow sweeps across the panels, visually lowering solar panel emission shaders and shrinking the green energy flow.
3. **Wind Turbine Farm:**
   * **Visual:** Three multi-blade wind turbines.
   * **Dynamic Behavior:** Rotation speed is tied directly to `wind_speed` telemetry. When wind drops in Scenario 2, blade rotation slows down realistically.
4. **Grid Substation & Transmission Pylons:**
   * **Visual:** High-voltage transformer substation with power transmission lines entering the plant.
   * **Dynamic Behavior:** Visualizes current grid import vs. the 350 MW contract limit. In Scenario 4 (Grid Trip), electrical spark particles trigger and transmission line glow turns red.
5. **Auxiliary Diesel Generating Unit (DGU):**
   * **Visual:** Dedicated generator building with exhaust stacks.
   * **Dynamic Behavior:** When $x_{\text{dgu}} = 0$, the building is dark in standby mode. When DGU is dispatched ($x_{\text{dgu}} > 0$), heat shimmer/exhaust smoke appears and amber energy flow particles surge into the plant.
6. **Controllable Curtailment Loads (HVAC, Pumps, Rolling Mill):**
   * **Visual:** Individual modular industrial units adjacent to the plant.
   * **Dynamic Behavior:** When curtailed by the LP optimizer, a floating 3D HUD badge appears above the unit (e.g., `SHED: -20 MW`), the unit's power consumption bar drops, and its highlight changes to cyan/orange.

### 3.2 Dynamic Particle Flow System (MW-Proportional Energy Lines)
* Animated Bezier curves with flowing luminescent particles connect generation sources to the plant:
  * **Solar & Wind $\rightarrow$ Plant:** Emerald green particles (`#10b981`). Velocity and particle density $\propto \text{renewable\_generation\_mw}$.
  * **Grid Substation $\rightarrow$ Plant:** Electric blue particles (`#00d4ff`). Velocity and density $\propto \text{grid\_import\_mw}$.
  * **DGU $\rightarrow$ Plant:** Amber particles (`#f59e0b`). Active only when $x_{\text{dgu}} > 0$.
  * **Deficit Condition:** When demand exceeds incoming flows, the plant boundary pulses with a subtle red alert aura.

### 3.3 Cinematic Camera Director
* Smooth interpolated camera movements (`OrbitControls` + Cubic Bezier tweening) corresponding to Auto-Demo phases:
  * *Wide Overview:* Looking down at the entire facility, solar field, and grid lines.
  * *Solar Focus:* Dolly-in to solar panels as cloud front arrives.
  * *Plant Focus:* Orbit around the central facility as the LP solver sheds loads.
  * *DGU Focus:* Pan to generator exhaust stacks when diesel dispatch is calculated.

---

## 4. The Auto-Demo Engine (Automated Storyboard)

The Auto-Demo turns the entire complex mathematical pipeline into an engaging, 2-minute self-guided walkthrough that judges can watch without touching a button.

```text
 ┌────────────────────────────────────────────────────────────────────────┐
 │                       AUTO-DEMO CONTROLLER BAR                         │
 │                                                                        │
 │  [ ▶ PLAY ] [ ⏸ PAUSE ] [ ↺ RESTART ]  [ Step: 4 / 8 ]  Speed: [ 1x ▼] │
 │  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
 │  00:00        00:30        01:00        01:30        02:00      02:30 │
 │                                                                        │
 │  CAPTION: "BiLSTM anticipates a 40 MW shortfall in 15 minutes due to   │
 │            incoming cloud cover. LP optimizer evaluates response..."   │
 └────────────────────────────────────────────────────────────────────────┘
```

### 4.1 The 8-Phase Storyboard Script

```text
PHASE 1: Baseline Steady State (00:00 - 00:15)
  ├─ 3D Camera: Cinematic wide orbit of entire industrial site.
  ├─ State: Stable Green Operation (Demand: 180 MW, Generation: 90 MW, Grid: 90 MW).
  ├─ UI Focus: Telemetry cards normal; Alert banner green ("0 MW Deficit").
  └─ Audio/Caption: "Facility operating in normal steady state. Renewables cover 50% of plant demand."

PHASE 2: Weather Influx & Cloud Front (00:15 - 00:30)
  ├─ 3D Camera: Fly-to solar array; dark animated cloud shadow moves over PV panels.
  ├─ State: Solar generation drops from 65 MW down toward 10 MW.
  ├─ UI Focus: Highlight solar meter falling; BiLSTM input window updates.
  └─ Audio/Caption: "Weather sensors detect dense overcast incoming. Generation begins dropping rapidly."

PHASE 3: BiLSTM 15-Minute Deficit Alert (00:30 - 00:50)
  ├─ 3D Camera: Pan to substation & plant; alert aura pulses on plant boundary.
  ├─ State: Forecast cone projects generation dropping to 40 MW at t+15 min.
  ├─ UI Focus: Red/Amber alert banner flashes: "SHORTFALL ALERT: 40 MW Expected in 15 Minutes".
  │            Canvas chart draws the p10/p50/p90 confidence cone below persistence line.
  └─ Audio/Caption: "BiLSTM model anticipates a 40 MW deficit 15 minutes ahead—well before SCADA reacts."

PHASE 4: Deterministic LP Optimization (00:50 - 01:10)
  ├─ 3D Camera: Zoom in on plant curtailment modules (HVAC & Pump stations).
  ├─ State: LP solver computes minimum-cost feasible allocation under hard constraints.
  ├─ UI Focus: Recommendation Card animates allocation progress bars:
  │            - HVAC Curtailment: 20 MW ($150/MWh)
  │            - Pump Load Shedding: 20 MW ($167/MWh)
  │            - DGU: 0 MW (saved expensive fuel)
  │            - Critical Load: 50 MW remains 100% protected.
  └─ Audio/Caption: "Linear program calculates the optimal response: shed low-cost HVAC and pumps. No diesel needed."

PHASE 5: Gemini Copilot Explanation (01:10 - 01:30)
  ├─ 3D Camera: Stationary wide view; UI overlay highlights Copilot Card.
  ├─ State: Natural language synthesis streaming into the console.
  ├─ UI Focus: Gemini badge lights up; explanation articulates why pumps were shed and confirms zero critical load impact.
  └─ Audio/Caption: "Gemini Copilot articulates the recommendation and verifies exact arithmetic for the operator."

PHASE 6: The "β-Flip" ESG Trade-Off Demo (01:30 - 01:50)
  ├─ 3D Camera: Split focus between DGU station and Rolling Mill building.
  ├─ State: Auto-demo dynamically slides policy parameter β from 1.0 to 3.5.
  ├─ UI Focus: Watch DGU effective cost surge due to carbon penalty; solver automatically shifts
  │            allocation to clean Rolling Mill curtailment.
  └─ Audio/Caption: "On ESG reporting days, raising beta penalizes carbon. The optimizer automatically flips priority away from diesel."

PHASE 7: Human Operator In-The-Loop Decision (01:50 - 02:10)
  ├─ 3D Camera: Close-up on operator cockpit.
  ├─ State: Auto-demo simulates operator reviewing recommendation and clicking [ APPROVE ].
  │         (Or pauses to prompt the judge to click Approve / Override).
  ├─ UI Focus: "APPROVE" button glows and activates; confirmation badge appears.
  └─ Audio/Caption: "The human operator retains ultimate authority. Recommendation is formally approved."

PHASE 8: Immutable Audit Trail Commit (02:10 - 02:25)
  ├─ 3D Camera: Smooth pull-back to wide overview.
  ├─ State: Snapshot written to SQLite append-only database.
  ├─ UI Focus: Audit log table at the bottom scrolls to display the new immutable entry with
  │            timestamp, exact MWs, financial cost, carbon rate, and operator ID.
  └─ Audio/Caption: "Decision committed to an immutable append-only audit trail for ESG verification."
```

### 4.2 Auto-Demo Controls & Interactivity
* **Playback Bar:** Fixed at the top or bottom of the screen with `[ Play ]`, `[ Pause ]`, `[ Restart ]`, and stage selector buttons (`1` through `8`).
* **Interactive Intervention:** At any point during the Auto-Demo, the user can pause the tour, manually adjust the $\beta$ slider, select another scenario, or type a custom question into the Gemini chat box.
* **Speed Toggle:** Support for `1x` (full educational pacing, ~2 min), `2x` (quick judge demo, ~1 min), and `Step-by-Step` (manual slide advancement).

---

## 5. Frontend Layout & Component Hierarchy

The interface adopts a **cyber-industrial SCADA aesthetic**: deep slate backgrounds (`#090d16`), dark glassmorphic panels (`#111827`), glowing neon accents (Cyan, Emerald, Amber, Purple), and high-legibility monospace metrics (`JetBrains Mono`).

```text
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│ TOP BAR: VOLTRIX Brand | DSS Advisory Badge | Critical Load Lock (50 MW) | 3D/2D View Switch │
├─────────────────────────────────────────────────────────────────────────────────────────────┤
│ ALERT BANNER: Live Deficit Warning / Lead-Time Countdown / Infeasibility Alarms             │
├───────────────────┬───────────────────────────────────────────┬─────────────────────────────┤
│ LEFT PANEL        │ CENTER STAGE (Dual Mode)                  │ RIGHT PANEL                 │
│ (Telemetry & Env) │                                           │ (Optimization & Operator)   │
│                   │ [MODE A: 3D DIGITAL TWIN VIEWPORT]        │                             │
│ • Scenario Picker │ - WebGL Three.js interactive plant canvas │ • LP Recommendation Card    │
│ • Demand (MW)     │ - Animated particle energy flows (MW)     │   - HVAC Shed Bar           │
│ • Solar & Wind    │ - Sweeping cloud shadows & wind turbines  │   - Pumps Shed Bar          │
│ • Grid Import Cap │ - Floating 3D status HUD markers          │   - DGU Generation Bar      │
│ • Critical Load   │                                           │   - Rolling Mill Shed Bar   │
│ • Weather Gauges  │ [MODE B: 2D PROBABILISTIC ANALYTICS]      │                             │
│   (GHI, Temp, Ws) │ - 15-min Forecast Cone (p10/p50/p90)      │ • Cost & Carbon Impact Grid │
│                   │ - Persistence reference line              │   (Financial, CO2, Total)   │
│ • Beta Slider (β) │ - Deficit threshold overlay               │                             │
│   (0.0 to 5.0)    │                                           │ • Gemini Copilot Card       │
│                   │ [AUTO-DEMO SCRUBBER BAR & CAPTION HUD]    │   - Factual Narrative       │
│ • Risk Mode Radio │ - Play, Pause, Step 1-8, Speed Toggle     │   - Copilot Q&A Drawer      │
│   (p10/p50/p90)   │ - Subtitle narration banner               │                             │
│                   │                                           │ • Operator Action Buttons   │
│                   │                                           │   [ APPROVE ] [ REJECT ]    │
│                   │                                           │   [ MANUAL OVERRIDE ]       │
├───────────────────┴───────────────────────────────────────────┴─────────────────────────────┤
│ BOTTOM PANEL: Immutable Audit Ledger (Append-Only SQLite POC Table with Search & Filter)    │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 6. Implementation Technical Specifications

### 6.1 Technology Stack
1. **Core Structure:** HTML5 Semantic Structure with modular DOM elements.
2. **Styling:** Pure Vanilla CSS (CSS Grid, Flexbox, custom CSS custom properties, glassmorphism backdrop filters). Zero heavy external CSS frameworks to ensure instantaneous load times.
3. **3D Rendering Engine:** **Three.js (r128+)** loaded via CDN or local bundle.
   * *Lighting:* Ambient light + Directional sun with soft shadow mapping.
   * *Geometry:* Procedural low-poly industrial structures with custom metallic/roughness materials and emissive accent lines.
   * *Particles:* Three.js `Points` / `BufferGeometry` for high-performance 60 FPS particle flows.
4. **2D Analytics:** HTML5 2D Canvas rendering the probabilistic BiLSTM quantile curves with dynamic gradients.
5. **Backend Communication:** Asynchronous Fetch API talking to FastAPI REST endpoints:
   * `POST /api/pipeline/run` (Scenario execution)
   * `POST /api/operator/decide` (Decision & audit persistence)
   * `GET /api/audit/records` (Audit log synchronization)
   * `POST /api/copilot/query` (Interactive Copilot Q&A)

### 6.2 Data Mapping Contracts for 3D Elements

```javascript
// Mapping API responses directly to 3D Scene Nodes
function update3DDigitalTwin(pipelineData) {
  const { plant_state, optimization_result, deficit_analysis } = pipelineData;
  const alloc = optimization_result.allocation;

  // 1. Update Renewable Visuals
  solarField.material.emissiveIntensity = plant_state.solar_mw / 140.0;
  windTurbines.rotationSpeed = plant_state.wind_mw * 0.05;

  // 2. Update Particle Energy Flows (Particles/sec proportional to MW)
  solarFlowParticles.setRate(plant_state.solar_mw);
  windFlowParticles.setRate(plant_state.wind_mw);
  gridFlowParticles.setRate(plant_state.grid_import_mw);
  dguFlowParticles.setRate(alloc.dgu_mw);

  // 3. Update Controllable Equipment Shaders
  hvacChillers.setShedState(alloc.hvac_mw > 0, alloc.hvac_mw);
  pumpingStation.setShedState(alloc.pumps_mw > 0, alloc.pumps_mw);
  rollingMill.setShedState(alloc.rolling_mw > 0, alloc.rolling_mw);
  dguGenerators.setActiveState(alloc.dgu_mw > 0, alloc.dgu_mw);

  // 4. Critical Process Baseline (Always Protected)
  criticalSmelter.setLockedState(true); // Locked at 50 MW
}
```

---

## 7. Delivery & Rollout Plan

1. **Step 1 — 3D Scene Foundation (`frontend/twin3d.js`):**
   * Initialize Three.js WebGL canvas, industrial terrain, factory buildings, solar arrays, wind turbines, DGU station, and camera orbit controls.
2. **Step 2 — Particle Flow & Shader Integration:**
   * Implement green (renewables), blue (grid), and amber (DGU) energy particle flows that react dynamically to API telemetry and LP allocations.
3. **Step 3 — Auto-Demo Orchestrator (`frontend/autodemo.js`):**
   * Build the 8-phase state machine, camera waypoints, timeline scrubber, and auto-caption narrator banner.
4. **Step 4 — Unified UI Integration (`frontend/index.html`, `style.css`, `app.js`):**
   * Integrate 3D digital twin viewport with 2D forecast charts, $\beta$ slider, Copilot Q&A, and modal override controls.
5. **Step 5 — End-to-End Hardening & Testing:**
   * Validate 60 FPS performance, mobile/laptop responsive viewport handling, and seamless scenario switching.
