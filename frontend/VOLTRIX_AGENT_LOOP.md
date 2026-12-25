# VOLTRIX --- Engineering Charter & Agent Build Loop

## 0. What we are building

VOLTRIX is a **human-in-the-loop industrial energy Decision Support
System**.

It is not an autonomous plant controller.

The proof-of-concept must demonstrate one concrete loop:

> **observe → forecast → quantify the deficit → optimize feasible
> responses → explain the result → ask the operator → record the
> decision**

The central scenario is a short-horizon renewable/grid supply deficit at
an energy-intensive industrial plant.

The system should answer:

> **"Given what the plant is doing now and what we expect to happen in
> the next 15 minutes, what is the cheapest feasible way to cover the
> predicted shortfall while respecting operational constraints and the
> chosen carbon/ESG trade-off?"**

The optimizer, not the LLM, makes the numerical decision.

Gemini is an **explanation and operator-assistance layer** only.

The BiLSTM is a **forecasting component** only.

The system is a DSS. The operator remains the final decision-maker.

------------------------------------------------------------------------

# 1. The engineering philosophy

These are not motivational slogans. They are rules for implementation.

### Attack the assumptions, not just the answer.

Every important number must have a provenance.

If the system says:

-   84 MW predicted generation,
-   31 MW deficit,
-   \$X/hour,
-   Y kg CO₂/hour,
-   94% confidence,

we should be able to point to the function, data, formula, or model
output that produced it.

Never manufacture confidence because a dashboard looks better with a
percentage.

### Make the system falsifiable.

A forecast is useful only if reality can prove it wrong.

Always compare the BiLSTM against persistence.

If persistence wins, record that fact. Do not hide it.

### Deterministic decisions; probabilistic predictions.

The BiLSTM can be uncertain.

The optimizer must not be.

Gemini can explain.

Gemini must not silently alter the optimizer's numbers.

### Constraints are first-class citizens.

Industrial energy optimization is not a generic "minimize cost" problem.

Critical loads, maximum shedding, generator capacity, ramp limits,
startup delays, import limits and operator policy are constraints.

Never put safety constraints into an LLM prompt and call that safety.

Encode them in deterministic code.

### Prefer boring boundaries.

At module boundaries use explicit schemas, typed objects, validation and
units.

A complicated algorithm with clean interfaces is better than clever code
connected by implicit assumptions.

### Every feature must answer "what decision does this improve?"

If a feature cannot improve forecasting, optimization, explainability,
auditability, or operator workflow, it is probably scope creep.

### Do not build a fake industrial system.

We are proving the decision logic.

We are not pretending that a laptop demo is a certified SCADA
controller.

No automatic physical control. No real plant actuation. No claim of
production safety certification.

### A demo is evidence, not theater.

The demo must be reproducible from a known scenario.

No hidden manual edits immediately before the presentation.

The displayed numbers must come from the same pipeline that generated
the recommendation.

------------------------------------------------------------------------

# 2. Product boundary

## VOLTRIX CAN

-   ingest plant telemetry or simulated telemetry;
-   forecast short-horizon renewable generation;
-   quantify an expected deficit;
-   evaluate feasible response combinations;
-   optimize financial cost + carbon cost + delay/ramp penalties;
-   explain the verified result;
-   show alternatives;
-   allow an operator to approve/reject/override;
-   maintain an auditable decision history;
-   run entirely from simulated data for the hackathon;
-   later integrate with existing industrial telemetry protocols.

## VOLTRIX CANNOT / MUST NOT CLAIM

-   autonomous plant control;
-   guaranteed physical safety;
-   replacement of certified protection systems;
-   perfect forecasts;
-   zero forecast uncertainty;
-   automatic retraining in production;
-   that Gemini is the optimizer;
-   that the prototype is SCADA/EMS replacement;
-   that simulated results prove real-world savings.

The correct claim is:

> **"We demonstrate a technically reproducible decision-support workflow
> and the logic required to extend it toward a real deployment."**

------------------------------------------------------------------------

# 3. System architecture

``` text
                    ┌──────────────────────┐
                    │  PLANT / SIMULATOR   │
                    │ meters + weather     │
                    │ demand + equipment   │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌──────────────────────┐
                    │ DATA INGESTION       │
                    │ schema validation    │
                    │ timestamp validation │
                    │ unit validation      │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌──────────────────────┐
                    │ BiLSTM FORECASTER    │
                    │ 12 × 5-min history   │
                    │ → next 15 min        │
                    │ p10 / p50 / p90      │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌──────────────────────┐
                    │ DEFICIT ANALYZER     │
                    │ predicted generation │
                    │ vs demand/import cap │
                    └──────────┬───────────┘
                               │
                               ▼
             ┌────────────────────────────────────┐
             │       LP DECISION ENGINE           │
             │                                    │
             │ objective:                         │
             │ cost + β·carbon + delay penalty    │
             │                                    │
             │ hard constraints:                  │
             │ capacities, critical loads, ramp,  │
             │ startup delay, import limits       │
             └───────────────┬────────────────────┘
                             │
                  verified structured result
                             │
                 ┌───────────┴───────────┐
                 │                       │
                 ▼                       ▼
        ┌─────────────────┐     ┌──────────────────┐
        │ RECOMMENDATION  │     │ GEMINI COPILOT   │
        │ CARD            │     │ explanation/Q&A  │
        └────────┬────────┘     └────────┬─────────┘
                 │                       │
                 └───────────┬───────────┘
                             ▼
                    ┌──────────────────┐
                    │ HUMAN OPERATOR   │
                    │ approve/reject   │
                    │ override         │
                    └────────┬─────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │ AUDIT LOG        │
                    │ immutable-style  │
                    │ append-only POC  │
                    └──────────────────┘
```

------------------------------------------------------------------------

# 4. Repository architecture

Build around explicit domain boundaries.

``` text
voltrix/
│
├── README.md
├── .env.example
├── .gitignore
├── requirements.txt
│
├── data/
│   ├── raw/
│   ├── processed/
│   └── scenarios/
│
├── notebooks/
│   └── train_bilstm_voltrix.ipynb
│
├── ml/
│   ├── dataset.py
│   ├── features.py
│   ├── model.py
│   ├── loss.py
│   ├── train.py
│   ├── evaluate.py
│   └── artifacts/
│       ├── bilstm.pt
│       ├── metrics.json
│       ├── test_predictions.csv
│       └── forecast_plot.png
│
├── backend/
│   ├── main.py
│   ├── config.py
│   │
│   ├── schemas/
│   │   ├── plant.py
│   │   ├── forecast.py
│   │   ├── optimization.py
│   │   └── decision.py
│   │
│   ├── forecasting/
│   │   └── service.py
│   │
│   ├── deficit/
│   │   └── analyzer.py
│   │
│   ├── optimization/
│   │   ├── model.py
│   │   ├── constraints.py
│   │   ├── objective.py
│   │   └── solver.py
│   │
│   ├── gemini/
│   │   ├── client.py
│   │   ├── prompts.py
│   │   └── fallback.py
│   │
│   ├── simulator/
│   │   ├── plant.py
│   │   └── scenarios.py
│   │
│   └── audit/
│       ├── repository.py
│       └── service.py
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── hooks/
│   │   ├── api/
│   │   └── types/
│   └── ...
│
└── tests/
    ├── test_forecasting.py
    ├── test_optimizer.py
    ├── test_constraints.py
    ├── test_gemini_guardrails.py
    └── test_end_to_end.py
```

------------------------------------------------------------------------

# 5. The core data contract

Use one canonical plant-state schema.

``` python
PlantState:
    timestamp
    solar_mw
    wind_mw
    renewable_generation_mw
    demand_mw
    grid_import_mw
    dgu_available_mw
    hvac_shed_capacity_mw
    pump_shed_capacity_mw
    rolling_mill_shed_capacity_mw
```

Every field must have:

-   name;
-   unit;
-   meaning;
-   valid range;
-   source.

Do not allow "MW" and "MWh" to become interchangeable.

------------------------------------------------------------------------

# 6. BiLSTM forecasting contract

### Input

Five-minute samples.

Default lookback:

``` text
12 timesteps = 60 minutes
```

Features:

``` text
gen_mw
solar_mw
wind_mw
ghi
wind_speed
cloud_cover
temp
hour_sin
hour_cos
day_sin
day_cos
```

The supplied dataset already contains these physical variables and is
sampled every five minutes. The current training concept uses the
previous 12 steps and predicts the next three five-minute points.
fileciteturn1file0L4-L12

### Output

``` text
t+5   p10 / p50 / p90
t+10  p10 / p50 / p90
t+15  p10 / p50 / p90
```

Predict the delta from the current generation rather than absolute
generation.

Why?

Because persistence becomes the explicit baseline:

``` text
predicted_delta = 0
```

The model must earn its complexity.

The existing training design already uses delta targets, pinball loss
and persistence comparison. fileciteturn1file0L4-L12

### Evaluation

Never report only training loss.

Report:

-   MAE;
-   RMSE;
-   MAE versus persistence;
-   RMSE versus persistence;
-   ramp-window MAE;
-   p10--p90 coverage;
-   15-minute deficit-alert precision;
-   15-minute deficit-alert recall;
-   15-minute deficit-alert F1.

These are already the relevant evaluation outputs in the supplied
training script. fileciteturn1file0L176-L224

------------------------------------------------------------------------

# 7. Dataset contract

The supplied dataset is:

``` text
5-minute resolution
2024 calendar year
105,397 rows
11 columns
```

Columns:

``` text
timestamp
ghi
wind_speed
temp
cloud_cover
solar_mw
wind_mw
gen_mw
demand_mw
net_load_mw
deficit_mw
```

The first rows confirm the five-minute cadence and the generation/demand
fields. fileciteturn1file1L1-L8

Before training:

1.  parse timestamps;
2.  sort by timestamp;
3.  assert monotonicity;
4.  assert exactly five-minute spacing;
5.  check missing values;
6.  check duplicate timestamps;
7.  check physical ranges;
8.  verify:

``` text
gen ≈ solar + wind
net_load ≈ demand - gen
deficit ≈ max(net_load - import_limit, 0)
```

The dataset should not be silently "fixed" if one of these checks fails.

Fail loudly.

------------------------------------------------------------------------

# 8. Data leakage rules

This is non-negotiable.

Do not random-split time-series rows.

Do not fit scalers on validation/test data.

Do not let a training window cross a train/validation/test boundary.

Do not use future demand or future weather when constructing a
prediction that claims to operate at time t.

The supplied training design uses blocked seven-day splits and fits the
scaler on training rows only. fileciteturn1file0L50-L57

Keep that principle.

------------------------------------------------------------------------

# 9. Optimization engine

The optimizer receives a **forecast and plant state**, never raw prose.

Example decision variables:

``` text
x_hvac
x_pumps
x_rolling
x_dgu
```

Objective:

``` text
minimize:

    financial_cost
  + β × carbon_cost
  + delay_penalty
```

Subject to:

``` text
0 <= x_hvac <= HVAC_MAX
0 <= x_pumps <= PUMP_MAX
0 <= x_rolling <= ROLLING_MAX
0 <= x_dgu <= DGU_MAX

x_hvac + x_pumps + x_rolling + x_dgu >= predicted_deficit

critical_process_shedding == 0

DGU output <= currently_available_capacity

startup/ramp constraints are satisfied
```

The solver should return:

``` json
{
  "status": "optimal",
  "deficit_mw": 90,
  "allocation": {
    "hvac_mw": 20,
    "pumps_mw": 30,
    "rolling_mw": 0,
    "dgu_mw": 40
  },
  "financial_cost_per_hour": 17250,
  "carbon_cost_per_hour": 0,
  "delay_penalty_per_hour": 0,
  "total_objective": 17250
}
```

Use the actual calculated value. Do not hard-code `$17,240` or
`$17,241`.

For the old illustrative numbers:

``` text
20 × 150 = 3000
30 × 167 = 5010
40 × 231 = 9240

total = 17250
```

The arithmetic must be generated by the code.

------------------------------------------------------------------------

# 10. β / ESG behavior

β is a policy parameter, not an AI hallucination.

Example:

``` text
β = 0
pure financial objective

β = 1
normal balanced objective

β = 3
stronger carbon weighting
```

Do not claim that β=3 is an industry standard.

It is a scenario parameter for demonstrating multi-objective
optimization.

The demo should let the user change β and rerun the optimizer.

The important observation is not:

> "β=3 is correct."

It is:

> "Changing the policy weight changes the economically optimal feasible
> response."

------------------------------------------------------------------------

# 11. Gemini architecture

Gemini receives a validated `OptimizationResult`.

It does NOT receive authority over:

-   capacities;
-   constraints;
-   costs;
-   carbon factors;
-   operator permissions.

Gemini may:

-   explain the recommendation;
-   compare alternatives using supplied numbers;
-   answer "why?";
-   answer "what changes if X?" by requesting a new optimizer
    calculation;
-   summarize a shift's decisions.

Gemini must not:

-   invent costs;
-   invent capacities;
-   change the allocation;
-   claim a safety guarantee;
-   issue a control command;
-   override the optimizer.

Use a strict structured input.

If Gemini fails:

``` text
optimizer result
      ↓
template explanation
```

The demo must still work.

------------------------------------------------------------------------

# 12. Operator workflow

The operator should see:

``` text
ALERT
90 MW deficit expected in 8 minutes

FORECAST
p10: ...
p50: ...
p90: ...

RECOMMENDATION
HVAC: 20 MW
Pumps: 30 MW
DGU: 40 MW

COST
$X/hour

CO₂
Y kg/hour

WHY
...

[ APPROVE ]
[ REJECT ]
[ OVERRIDE ]
```

An override must require a reason.

Example:

``` text
operator_decision = OVERRIDE
operator_reason = "Pump cannot be shed during current process cycle"
```

That reason becomes part of the audit record.

------------------------------------------------------------------------

# 13. Audit trail

The audit record should capture:

``` text
timestamp
forecast model version
forecast values
forecast confidence
plant state
deficit
β
available actions
optimizer status
chosen allocation
cost
carbon estimate
Gemini explanation
operator action
operator override reason
```

For the hackathon, "immutable" means **append-only application
behavior**, not a claim that SQLite itself is tamper-proof.

Do not call a normal database cryptographically immutable.

------------------------------------------------------------------------

# 14. Failure handling

Every major component must have a failure mode.

### Forecast unavailable

Use:

``` text
persistence forecast
```

and visibly label it:

``` text
FORECAST FALLBACK
```

### Gemini unavailable

Use deterministic template explanation.

### Optimizer infeasible

Do not invent an answer.

Return:

``` text
NO FEASIBLE SOLUTION
```

and explain which constraint caused infeasibility.

### Bad telemetry

Reject the record or mark the affected fields invalid.

Never silently substitute zeros.

### Missing sensor

Only impute if the imputation policy explicitly allows it.

Record that imputation occurred.

------------------------------------------------------------------------

# 15. Agent build loop

The coding agent must repeat this loop for every meaningful change.

## Step A --- Understand

Before writing code:

1.  identify the decision being improved;
2.  identify inputs;
3.  identify outputs;
4.  identify invariants;
5.  identify assumptions;
6.  identify failure modes;
7.  identify what would falsify the implementation.

Do not start by creating files.

## Step B --- Attack

Ask:

-   What assumption could make this wrong?
-   Are units consistent?
-   Is future information leaking backward?
-   Is this number calculated or hard-coded?
-   Can this component silently fail?
-   What happens if the model is worse than persistence?
-   What happens if the optimizer has no feasible solution?
-   What happens if Gemini is down?
-   Can an LLM change a deterministic decision?
-   Is this feature required for the demo?

Fix the important answers before expanding scope.

## Step C --- Design

Write the smallest explicit interface that satisfies the requirement.

Prefer:

``` python
ForecastResult
OptimizationResult
DecisionRecord
```

over passing dictionaries with undocumented keys everywhere.

## Step D --- Implement

Implement one vertical slice.

Example:

``` text
scenario
→ forecast
→ deficit
→ optimizer
→ recommendation
```

Then test it.

Do not implement ten disconnected modules and integrate them at the end.

## Step E --- Verify

Every feature needs a test.

At minimum:

-   unit test;
-   edge case;
-   invalid input;
-   expected output;
-   integration test where relevant.

## Step F --- Attack again

After it works, deliberately try to break it.

Examples:

``` text
DGU capacity = 0
HVAC capacity = 0
all sensors missing
forecast = NaN
negative MW
β = 0
β = very large
infeasible deficit
Gemini timeout
operator rejects
operator overrides
```

## Step G --- Integrate

Only after local correctness:

``` text
ML → backend → optimizer → Gemini → frontend → audit
```

## Step H --- Demonstrate

Create deterministic scenarios.

The demo should be repeatable.

## Step I --- Stop

Do not add a feature because it sounds impressive.

Stop when the proof-of-concept proves:

> **VOLTRIX can anticipate a shortfall and produce a defensible,
> explainable, operator-approved response.**

------------------------------------------------------------------------

# 16. Definition of done

The project is ready for the hackathon when:

-   [ ] BiLSTM trains successfully.
-   [ ] Test set is genuinely held out.
-   [ ] Persistence baseline is reported.
-   [ ] Forecast plot exists.
-   [ ] 15-minute deficit alert metric exists.
-   [ ] Plant simulator can create at least three scenarios.
-   [ ] LP optimizer solves the scenarios.
-   [ ] Constraints are tested.
-   [ ] β can be changed.
-   [ ] Recommendation is generated from optimizer output.
-   [ ] Gemini explains only verified values.
-   [ ] Gemini fallback works.
-   [ ] Operator can approve/reject/override.
-   [ ] Audit records are created.
-   [ ] Frontend shows the entire chain.
-   [ ] One complete scenario can be demonstrated without manual
    intervention.
-   [ ] All monetary units are consistent.
-   [ ] All MW/MWh distinctions are explicit.
-   [ ] Claims in the presentation can be reproduced from the code.

------------------------------------------------------------------------

# 17. What not to optimize for

Do not optimize for:

-   number of AI agents;
-   number of files;
-   number of technologies;
-   buzzwords;
-   model size;
-   dashboard animations;
-   fake confidence scores;
-   inflated market claims.

Optimize for:

``` text
correctness
→ traceability
→ constraint awareness
→ reproducibility
→ explainability
→ operator usefulness
```

The strongest version of VOLTRIX is not the one that looks the most
autonomous.

It is the one where a judge can ask:

> "Why did the system make this recommendation?"

and the team can trace the answer:

``` text
measured data
    ↓
BiLSTM forecast
    ↓
predicted deficit
    ↓
explicit constraints
    ↓
mathematical optimization
    ↓
verified allocation
    ↓
Gemini explanation
    ↓
human decision
    ↓
audit record
```

That chain is the product.

------------------------------------------------------------------------

# 18. Immediate implementation order

Build in this order:

1.  **Data validation**
2.  **BiLSTM training/evaluation**
3.  **Forecast inference service**
4.  **Plant simulator**
5.  **Deficit analyzer**
6.  **LP optimizer**
7.  **Optimizer tests**
8.  **Gemini explanation layer**
9.  **Gemini fallback**
10. **Audit store**
11. **FastAPI integration**
12. **React dashboard**
13. **Approve/reject/override workflow**
14. **End-to-end scenarios**
15. **Demo hardening**

Do not reverse this order by building the UI first.

------------------------------------------------------------------------

# 19. Final design principle

VOLTRIX should behave like a careful engineer:

> **Measure before interpreting.\
> Forecast before reacting.\
> Constrain before optimizing.\
> Calculate before explaining.\
> Explain before asking.\
> Ask before acting.\
> Record after deciding.\
> And when the evidence is insufficient, say so.**

That is the standard the implementation should follow.
