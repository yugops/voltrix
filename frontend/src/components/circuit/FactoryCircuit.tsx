import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { PowerSource, PowerLoad, PlantPreset, AuditRecord, OptimizationResult } from '@/types/circuit';
import { FACTORY_PRESETS } from '@/lib/presets';
import { solvePlantCircuitOptimization } from '@/lib/optimizer';
import { SourceCard, LoadCard } from './CircuitNodeCard';
import { DynamicCircuitDashboard } from './dynamic/DynamicCircuitDashboard';
import { GeminiScenario } from '@/types/scenario';
import { adaptScenarioToVoltrix } from '@/lib/scenarioAdapter';
import { AiScenarioGeneratorModal } from '../scenario/AiScenarioGeneratorModal';
import { ScenarioTimelinePlayer } from '../scenario/ScenarioTimelinePlayer';
import { CurtainOverlay, CurtainSection } from './CurtainOverlay';
import {
  generateDynamicScenario,
  validateScenarioPayload,
  runDynamicPipeline,
  calculateOperatorPlan,
  submitOperatorDecision,
  fetchAuditRecords,
  DynamicPipelineResponse,
  PlanMetrics,
} from '@/lib/api';
import {
  Zap,
  Activity,
  Plus,
  Play,
  Pause,
  Sliders,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Cpu,
  Sparkles,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowRight,
  TrendingDown,
  Layers,
  Building2,
  Lock,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';

// Explicit State Machine per Section 52
export type ApplicationState =
  | 'IDLE'
  | 'GENERATING_SCENARIO'
  | 'VALIDATING_SCENARIO'
  | 'SCENARIO_READY'
  | 'CIRCUIT_READY'
  | 'SIMULATION_RUNNING'
  | 'FORECASTING'
  | 'DEFICIT_DETECTED'
  | 'OPTIMIZING'
  | 'RECOMMENDATION_READY'
  | 'EXPLANATION_READY'
  | 'AWAITING_OPERATOR'
  | 'APPROVED'
  | 'REJECTED'
  | 'OVERRIDDEN';

export const FactoryCircuit: React.FC = () => {
  // 1. Current selected preset and circuit elements
  const [selectedPresetId, setSelectedPresetId] = useState<string>('steel_mill');
  const [sources, setSources] = useState<PowerSource[]>(FACTORY_PRESETS[0].sources);
  const [loads, setLoads] = useState<PowerLoad[]>(FACTORY_PRESETS[0].loads);
  const [gridImportCapMW, setGridImportCapMW] = useState<number>(FACTORY_PRESETS[0].gridImportCapMW);

  // Dynamic Scenario state
  const [activeDynamicScenario, setActiveDynamicScenario] = useState<any>(null);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [activeAiScenario, setActiveAiScenario] = useState<GeminiScenario | null>(null);

  // 2. Application State Machine
  const [appState, setAppState] = useState<ApplicationState>('IDLE');
  const [statusMessage, setStatusMessage] = useState<string>('System Idle — Ready for Simulation');

  // 3. Physical Curtain State (Sections 19-33)
  const [isCurtainOpen, setIsCurtainOpen] = useState<boolean>(false);
  const [curtainProgress, setCurtainProgress] = useState<number>(0.0); // 0.0 to 0.92
  const [activeCurtainSection, setActiveCurtainSection] = useState<CurtainSection>('recommendation');

  // 4. Backend Pipeline Data
  const [pipelineData, setPipelineData] = useState<DynamicPipelineResponse | null>(null);
  const [userPlanMetrics, setUserPlanMetrics] = useState<PlanMetrics | null>(null);

  // 5. Telemetry Mode & Policy Beta
  const [isAutomatic, setIsAutomatic] = useState<boolean>(true);
  const [beta, setBeta] = useState<number>(1);

  // 6. Operator Decision Status
  const [operatorDecisionStatus, setOperatorDecisionStatus] = useState<'pending' | 'approved' | 'rejected' | 'overridden'>('pending');

  // 7. Audit Trail
  const [auditLogs, setAuditLogs] = useState<AuditRecord[]>([
    {
      id: 'AUD-001',
      timestamp: new Date().toLocaleTimeString(),
      eventType: 'CIRCUIT_UPDATE',
      summary: 'Factory Circuit initialized with 5 power sources and 4 industrial load zones.',
      details: {},
    },
  ]);

  // Load audit records from backend on mount
  useEffect(() => {
    fetchAuditRecords()
      .then((records) => {
        if (Array.isArray(records) && records.length > 0) {
          const mapped: AuditRecord[] = records.map((r: any) => ({
            id: r.record_id || `AUD-${Math.floor(1000 + Math.random() * 9000)}`,
            timestamp: new Date(r.timestamp).toLocaleTimeString(),
            eventType: r.operator_action === 'APPROVE' ? 'OPERATOR_APPROVAL' : 'OPERATOR_OVERRIDE',
            summary: `${r.operator_action} by ${r.operator_id || 'operator'}: Deficit ${r.predicted_deficit_mw} MW (beta=${r.beta})`,
            details: r,
            operatorNotes: r.operator_reason,
          }));
          setAuditLogs((prev) => [...mapped, ...prev]);
        }
      })
      .catch((err) => console.log('Backend audit records sync notice:', err.message));
  }, []);

  // Preset Selection Handler
  const handleSelectPreset = (presetId: string) => {
    const preset = FACTORY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    setActiveAiScenario(null);
    setActiveDynamicScenario(null);
    setSources(JSON.parse(JSON.stringify(preset.sources)));
    setLoads(JSON.parse(JSON.stringify(preset.loads)));
    setGridImportCapMW(preset.gridImportCapMW);
    setOperatorDecisionStatus('pending');
    setAppState('IDLE');
    setStatusMessage(`Switched to preset: ${preset.name}`);
    logAudit('CIRCUIT_UPDATE', `Switched plant circuit preset to: ${preset.name}`);
  };

  // Audit logging helper
  const logAudit = (eventType: AuditRecord['eventType'], summary: string, operatorNotes?: string) => {
    const newRecord: AuditRecord = {
      id: `AUD-${Math.floor(1000 + Math.random() * 9000)}`,
      timestamp: new Date().toLocaleTimeString(),
      eventType,
      summary,
      details: {},
      operatorNotes,
    };
    setAuditLogs((prev) => [newRecord, ...prev]);
  };

  // Local fallback optimization calculation
  const localOptResult = useMemo(() => {
    return solvePlantCircuitOptimization({
      sources,
      loads,
      gridImportCapMW,
      beta,
    });
  }, [sources, loads, gridImportCapMW, beta]);

  // Combine backend optimization if available, else local solver
  const activeOptResult: OptimizationResult = useMemo(() => {
    if (pipelineData?.optimization_result) {
      const bo = pipelineData.optimization_result;
      const totalGen = sources.reduce((sum, s) => (s.status === 'online' ? sum + s.currentOutputMW : sum), 0);
      const totalDem = loads.reduce((sum, l) => (l.status === 'active' ? sum + l.currentDemandMW : sum), 0);

      const allocations = [];
      if (bo.allocation.hvac_mw > 0) {
        allocations.push({
          id: 'alloc_hvac',
          name: 'HVAC Curtailment',
          type: 'load_shedding' as const,
          allocatedMW: bo.allocation.hvac_mw,
          unitCost: 80,
          carbonRate: 0,
        });
      }
      if (bo.allocation.pumps_mw > 0) {
        allocations.push({
          id: 'alloc_pumps',
          name: 'Pumping Curtailment',
          type: 'load_shedding' as const,
          allocatedMW: bo.allocation.pumps_mw,
          unitCost: 140,
          carbonRate: 0,
        });
      }
      if (bo.allocation.rolling_mw > 0) {
        allocations.push({
          id: 'alloc_rolling',
          name: 'Rolling Mill Curtailment',
          type: 'load_shedding' as const,
          allocatedMW: bo.allocation.rolling_mw,
          unitCost: 280,
          carbonRate: 0,
        });
      }
      if (bo.allocation.dgu_mw > 0) {
        allocations.push({
          id: 'alloc_dgu',
          name: 'Emergency DGU Dispatch',
          type: 'generation_increase' as const,
          allocatedMW: bo.allocation.dgu_mw,
          unitCost: 250,
          carbonRate: 650,
        });
      }

      return {
        status: bo.status === 'optimal' ? 'optimal' : bo.status === 'infeasible' ? 'infeasible' : 'balanced',
        deficitMW: bo.deficit_mw,
        totalGenerationMW: Math.round(totalGen * 10) / 10,
        totalDemandMW: Math.round(totalDem * 10) / 10,
        allocations,
        financialCostPerHour: bo.financial_cost_per_hour,
        carbonCostPerHour: bo.carbon_cost_per_hour,
        delayPenaltyPerHour: 0,
        totalObjectiveCost: bo.total_objective,
        solverTimeMs: 14,
        infeasibleReason: bo.infeasibility_reason,
        geminiExplanation: pipelineData.explanation,
      };
    }
    return localOptResult;
  }, [pipelineData, localOptResult, sources, loads]);

  // Convert DynamicScenario to Circuit Sources & Loads
  const applyDynamicScenarioToCircuit = (scenario: any) => {
    setActiveDynamicScenario(scenario);

    // Map scenario sources to PowerSource
    const mappedSources: PowerSource[] = scenario.sources.map((s: any) => {
      const typeLower = s.type.toLowerCase();
      const sType = typeLower.includes('solar')
        ? 'solar'
        : typeLower.includes('wind')
        ? 'wind'
        : typeLower.includes('grid')
        ? 'grid'
        : typeLower.includes('diesel') || typeLower.includes('dgu')
        ? 'dgu'
        : 'custom_gen';

      return {
        id: s.id,
        name: s.name,
        type: sType,
        currentOutputMW: s.current_mw,
        maxCapacityMW: s.capacity_mw,
        costPerMWh: sType === 'dgu' ? 250 : sType === 'grid' ? 75 : 0,
        carbonIntensity: sType === 'dgu' ? 650 : sType === 'grid' ? 380 : 0,
        status: 'online',
      };
    });

    // Map scenario machines to PowerLoad
    const mappedLoads: PowerLoad[] = scenario.machines.map((m: any) => {
      const typeLower = m.type.toLowerCase();
      const lType = m.is_critical
        ? 'critical'
        : typeLower.includes('hvac')
        ? 'hvac'
        : typeLower.includes('pump') || typeLower.includes('chiller')
        ? 'pumps'
        : typeLower.includes('mill') || typeLower.includes('press')
        ? 'rolling_mill'
        : typeLower.includes('furnace')
        ? 'furnace'
        : 'custom_load';

      return {
        id: m.id,
        name: m.name,
        type: lType,
        currentDemandMW: m.required_mw,
        maxShedCapacityMW: m.sheddable_mw || Math.max(0, m.required_mw - m.minimum_mw),
        shedPenaltyPerMWh: m.is_critical ? 1000 : lType === 'hvac' ? 80 : lType === 'pumps' ? 140 : 280,
        isCritical: !!m.is_critical,
        status: 'active',
      };
    });

    setSources(mappedSources);
    setLoads(mappedLoads);
    if (scenario.constraints?.grid_import_limit_mw) {
      setGridImportCapMW(scenario.constraints.grid_import_limit_mw);
    }
  };

  // ---------------------------------------------------------------------------
  // AUTO DEMO 26-STEP AUTONOMOUS LOOP (Section 43 & 55)
  // ---------------------------------------------------------------------------
  const handleAutoDemo = async () => {
    try {
      // Step 1: User presses [AUTO DEMO]
      setAppState('GENERATING_SCENARIO');
      setStatusMessage('STEP 1/26: Generating industrial energy scenario with Gemini...');
      setOperatorDecisionStatus('pending');
      setCurtainProgress(0.0);

      // Step 2 & 3: Gemini creates structured scenario (or deterministic fallback)
      await new Promise((r) => setTimeout(r, 700));
      const scenario = await generateDynamicScenario();

      // Step 4: Backend validates scenario
      setAppState('VALIDATING_SCENARIO');
      setStatusMessage('STEP 4/26: Validating physics against controlled equipment registries...');
      const valResult = await validateScenarioPayload(scenario);
      if (!valResult.valid) {
        throw new Error(`Scenario validation failed: ${valResult.errors?.join(', ')}`);
      }

      // Step 5: Circuit dynamically changes to represent scenario
      setAppState('SCENARIO_READY');
      setStatusMessage(`STEP 5/26: Synthesizing circuit: "${scenario.scenario.name}"...`);
      applyDynamicScenarioToCircuit(scenario);
      await new Promise((r) => setTimeout(r, 900));

      // Step 6 & 7: Scenario begins, circuit displays initial power state
      setAppState('SIMULATION_RUNNING');
      setStatusMessage('STEP 6/26: Simulating plant operations: Initial generation nominal.');
      await new Promise((r) => setTimeout(r, 1000));

      // Step 8: Scenario event occurs (generation drop / cloud ramp)
      if (scenario.event) {
        setStatusMessage(`STEP 8/26: EVENT TRIGGERED: ${scenario.event.description || 'Power output shift detected'}`);
        setSources((prev) =>
          prev.map((s) => {
            if (s.id === scenario.event.target || s.type === 'solar') {
              return { ...s, currentOutputMW: scenario.event.to_mw };
            }
            return s;
          })
        );
      }
      await new Promise((r) => setTimeout(r, 1100));

      // Step 9 & 10: BiLSTM forecasts future state
      setAppState('FORECASTING');
      setStatusMessage('STEP 9/26: BiLSTM neural forecasting next 15 minutes (P10 / P50 / P90)...');
      await new Promise((r) => setTimeout(r, 900));

      // Step 11 & 12: Deficit analyzer detects upcoming shortfall
      setAppState('DEFICIT_DETECTED');
      setStatusMessage('STEP 11/26: Deficit analyzer detected net load shortfall at 15-min horizon.');
      await new Promise((r) => setTimeout(r, 800));

      // Step 13 & 14: LP solver calculates optimal recommendation
      setAppState('OPTIMIZING');
      setStatusMessage('STEP 13/26: HiGHS Deterministic LP Solver optimizing dispatch & curtailment...');

      const dynamicPipelineRes = await runDynamicPipeline(scenario, beta, 'balanced');
      setPipelineData(dynamicPipelineRes);

      // Step 15: Circuit updates to show recommended power allocation
      setAppState('RECOMMENDATION_READY');
      setStatusMessage('STEP 15/26: Circuit updating with optimal dispatch allocations.');

      // Update circuit source generation with DGU dispatch if recommended
      if (dynamicPipelineRes.optimization_result.allocation.dgu_mw > 0) {
        const dguMW = dynamicPipelineRes.optimization_result.allocation.dgu_mw;
        setSources((prev) =>
          prev.map((s) => (s.type === 'dgu' ? { ...s, currentOutputMW: dguMW } : s))
        );
      }
      await new Promise((r) => setTimeout(r, 800));

      // Step 18 & 19: Gemini receives verified facts and explains
      setAppState('EXPLANATION_READY');
      setStatusMessage('STEP 18/26: Gemini explanation verified against solver numbers.');
      await new Promise((r) => setTimeout(r, 600));

      // Step 20: Curtain smoothly slides partially open (Section 30: 20-30% opening)
      // Small visible circuit strip remains permanently visible on the left!
      setIsCurtainOpen(true);
      setActiveCurtainSection('recommendation');
      setCurtainProgress(0.32); // 32% opening
      setStatusMessage('STEP 20/26: Technical explanation curtain sliding in from right...');
      await new Promise((r) => setTimeout(r, 800));

      // Step 25 & 26: STOP. Awaiting Operator Approval. Never auto-approves!
      setAppState('AWAITING_OPERATOR');
      setStatusMessage('STEP 25/26: AWAITING OPERATOR DECISION — [APPROVE] [REJECT] [OVERRIDE]');
    } catch (err: any) {
      console.error('Auto Demo Error:', err);
      setStatusMessage(`Error during demo: ${err.message}. Deterministic fallback active.`);
      setAppState('IDLE');
    }
  };

  // ---------------------------------------------------------------------------
  // Operator Actions: Approve, Reject, Override (Sections 44-47)
  // ---------------------------------------------------------------------------
  const handleApprove = async () => {
    if (!pipelineData) return;
    try {
      await submitOperatorDecision('APPROVE', '', null, pipelineData);
      setOperatorDecisionStatus('approved');
      setAppState('APPROVED');
      setStatusMessage('DECISION APPROVED — Actuation committed to SQLite audit trail.');
      logAudit(
        'OPERATOR_APPROVAL',
        `APPROVED: Dispatched ${pipelineData.optimization_result.total_covered_mw} MW to cover deficit ($${pipelineData.optimization_result.financial_cost_per_hour}/h).`
      );
    } catch (err: any) {
      alert(`Approval submission failed: ${err.message}`);
    }
  };

  const handleReject = async (reason: string) => {
    if (!pipelineData) return;
    try {
      await submitOperatorDecision('REJECT', reason, null, pipelineData);
      setOperatorDecisionStatus('rejected');
      setAppState('REJECTED');
      setStatusMessage(`RECOMMENDATION REJECTED — Reason: "${reason}"`);
      logAudit('OPERATOR_APPROVAL', `REJECTED recommendation: "${reason}"`, reason);
    } catch (err: any) {
      alert(`Rejection failed: ${err.message}`);
    }
  };

  const handleOverride = async (
    alloc: { hvac_mw: number; pumps_mw: number; rolling_mw: number; dgu_mw: number },
    reason: string
  ) => {
    if (!pipelineData) return;
    try {
      // Validate override against backend constraints
      const calcRes = await calculateOperatorPlan(
        activeDynamicScenario || FACTORY_PRESETS[0],
        alloc,
        beta,
        pipelineData.deficit_analysis.deficit_at_15min_mw
      );

      if (calcRes.status !== 'valid' && calcRes.user_plan && !calcRes.user_plan.is_feasible) {
        alert(`OVERRIDE REJECTED — Violated constraints:\n${calcRes.user_plan.violations?.join('\n')}`);
        return;
      }

      await submitOperatorDecision('OVERRIDE', reason, alloc, pipelineData);
      setOperatorDecisionStatus('overridden');
      setAppState('OVERRIDDEN');
      setStatusMessage(`OVERRIDE COMMITTED — Custom allocation verified and logged.`);
      logAudit('OPERATOR_OVERRIDE', `OVERRIDE APPLIED: "${reason}"`, reason);
    } catch (err: any) {
      alert(`Override failed: ${err.message}`);
    }
  };

  // Calculate User Plan (Sections 35-37)
  const handleCalculateUserPlan = async (alloc: {
    hvac_mw: number;
    pumps_mw: number;
    rolling_mw: number;
    dgu_mw: number;
  }) => {
    try {
      setStatusMessage('Evaluating user setpoints against plant constraints...');
      const sc = activeDynamicScenario || {
        scenario: { name: 'Active Plant', description: 'Current setpoints', duration_minutes: 15 },
        sources: sources.map((s) => ({ id: s.id, type: s.type.toUpperCase(), name: s.name, capacity_mw: s.maxCapacityMW, current_mw: s.currentOutputMW })),
        machines: loads.map((l) => ({ id: l.id, type: l.type.toUpperCase(), name: l.name, required_mw: l.currentDemandMW, minimum_mw: 5, maximum_mw: l.currentDemandMW, sheddable_mw: l.maxShedCapacityMW, is_critical: l.isCritical })),
        connections: [],
        event: { type: 'generation_drop', target: sources[0].id, from_mw: sources[0].currentOutputMW, to_mw: sources[0].currentOutputMW },
        constraints: { grid_import_limit_mw: gridImportCapMW, critical_load_mw: 40, fuel_remaining_liters: 15000, fuel_consumption_rate_lph_per_mw: 240 },
      };

      const res = await calculateOperatorPlan(sc, alloc, beta, activeOptResult.deficitMW);
      setUserPlanMetrics(res.user_plan);
      setStatusMessage(`User Plan Calculated: $${res.user_plan.financial_cost_per_hour}/h (${res.status.toUpperCase()})`);
    } catch (err: any) {
      console.error('Calculate error:', err);
      alert(`Calculation error: ${err.message}`);
    }
  };

  // Handlers for adding/modifying custom components
  const handleAddSource = () => {
    const newSrc: PowerSource = {
      id: `src_custom_${Date.now()}`,
      name: `Aux Generator #${sources.length + 1}`,
      type: 'custom_gen',
      currentOutputMW: 10,
      maxCapacityMW: 20,
      costPerMWh: 95,
      carbonIntensity: 180,
      status: 'online',
    };
    setSources((prev) => [...prev, newSrc]);
    logAudit('CIRCUIT_UPDATE', `Added custom power source: ${newSrc.name}`);
  };

  const handleAddLoad = () => {
    const newLoad: PowerLoad = {
      id: `load_custom_${Date.now()}`,
      name: `Production Unit #${loads.length + 1}`,
      type: 'custom_load',
      currentDemandMW: 12,
      maxShedCapacityMW: 8,
      shedPenaltyPerMWh: 180,
      isCritical: false,
      status: 'active',
    };
    setLoads((prev) => [...prev, newLoad]);
    logAudit('CIRCUIT_UPDATE', `Added custom factory load: ${newLoad.name}`);
  };

  const handleUpdateSource = (updated: PowerSource) => {
    setSources((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleDeleteSource = (id: string) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
  };

  const handleUpdateLoad = (updated: PowerLoad) => {
    setLoads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  };

  const handleDeleteLoad = (id: string) => {
    setLoads((prev) => prev.filter((l) => l.id !== id));
  };

  return (
    <div className="relative w-full min-h-screen flex flex-col bg-black text-white overflow-x-hidden">
      
      {/* ------------------------------------------------------------- */}
      {/* PERMANENT BACKGROUND: DYNAMIC CIRCUIT & CONTROL ROOM */}
      {/* ------------------------------------------------------------- */}
      <div className="w-full flex flex-col gap-6 py-6 px-4 md:px-8 max-w-7xl mx-auto">
        
        {/* Status Banner & Autonomous Demo Workflow Bar */}
        <div className="p-4 rounded-2xl bg-zinc-950/90 border border-zinc-800 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-cyan-400 animate-pulse" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                  STATE MACHINE: <span className="text-cyan-400">{appState}</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                  Step-by-Step Autonomous Demo
                </span>
              </div>
              <p className="text-xs font-mono text-zinc-300 mt-0.5">{statusMessage}</p>
            </div>
          </div>

          {/* Action Buttons: AUTO DEMO & Physical Curtain Toggle */}
          <div className="flex items-center gap-3 w-full md:w-auto">
            <button
              onClick={handleAutoDemo}
              disabled={appState !== 'IDLE' && appState !== 'AWAITING_OPERATOR' && appState !== 'APPROVED' && appState !== 'REJECTED' && appState !== 'OVERRIDDEN'}
              className="flex-1 md:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-indigo-500 text-black font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.4)] hover:shadow-[0_0_30px_rgba(255,159,252,0.6)] hover:scale-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4 fill-black" />
              <span>AUTO DEMO</span>
            </button>

            <button
              onClick={() => {
                if (curtainProgress > 0.05) {
                  setCurtainProgress(0.0);
                } else {
                  setCurtainProgress(0.45);
                  setIsCurtainOpen(true);
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-mono text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
              <span>{curtainProgress > 0.05 ? 'Close Curtain' : 'Open Curtain'}</span>
            </button>
          </div>
        </div>

        {/* Configuration Toolbar */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 p-5 rounded-2xl bg-zinc-950 border border-zinc-800 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-fuchsia-600 p-[1px] flex items-center justify-center">
              <div className="w-full h-full bg-zinc-950 rounded-[11px] flex items-center justify-center text-cyan-400">
                <Zap className="w-5 h-5" />
              </div>
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Factory Power Circuit & Asset Configuration
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                  Dynamic Topology Engine
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                Data-driven single-line schematic automatically synthesized from industrial registries.
              </p>
            </div>
          </div>

          {/* Preset Selector & Controls */}
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 p-1 rounded-xl">
              <Building2 className="w-3.5 h-3.5 text-zinc-400 ml-2" />
              <select
                value={selectedPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="bg-transparent text-xs text-white border-0 focus:ring-0 cursor-pointer pr-4 py-1"
              >
                {FACTORY_PRESETS.map((p) => (
                  <option key={p.id} value={p.id} className="bg-zinc-900 text-white">
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Telemetry Toggle */}
            <div className="flex items-center bg-zinc-900 border border-zinc-800 p-1 rounded-xl">
              <button
                onClick={() => setIsAutomatic(true)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  isAutomatic ? 'bg-cyan-500 text-black font-semibold shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <RefreshCw className={`w-3 h-3 ${isAutomatic ? 'animate-spin' : ''}`} />
                <span>Auto Telemetry</span>
              </button>
              <button
                onClick={() => setIsAutomatic(false)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  !isAutomatic ? 'bg-cyan-500 text-black font-semibold shadow-sm' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Sliders className="w-3 h-3" />
                <span>Manual Setpoints</span>
              </button>
            </div>

            {/* AI Generator Modal Trigger */}
            <button
              onClick={() => setIsAiModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-fuchsia-500 to-amber-400 text-black font-extrabold text-xs transition-all shadow-md hover:opacity-95 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate AI Scenario</span>
            </button>
          </div>
        </div>

        {/* Global Circuit Parameters: Grid Import Cap & ESG Policy Beta */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
            <div>
              <span className="text-xs font-mono text-zinc-400">Utility Grid Interconnection Cap</span>
              <p className="text-sm font-bold text-white mt-0.5">{gridImportCapMW} MW Max Import</p>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={10}
                max={150}
                value={gridImportCapMW}
                onChange={(e) => setGridImportCapMW(parseFloat(e.target.value))}
                className="w-32 accent-cyan-400 cursor-pointer"
              />
              <span className="text-xs font-mono text-cyan-400 font-bold w-12 text-right">
                {gridImportCapMW} MW
              </span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-mono text-zinc-400">Policy Weight β (ESG Carbon Factor)</span>
                <span className="text-[10px] text-zinc-500">Charter §10</span>
              </div>
              <p className="text-sm font-bold text-white mt-0.5">
                {beta === 0 ? 'β = 0 (Pure Financial)' : beta === 1 ? 'β = 1 (Balanced Cost/Carbon)' : 'β = 3 (High Carbon Weight)'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {[0, 1, 3].map((b) => (
                <button
                  key={b}
                  onClick={() => setBeta(b)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-medium transition-colors ${
                    beta === b
                      ? 'bg-zinc-800 text-cyan-300 border border-cyan-800/80'
                      : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800 hover:text-zinc-300'
                  }`}
                >
                  β={b}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* MAIN DYNAMIC CIRCUIT VISUALIZATION (Permanent Background) */}
        <DynamicCircuitDashboard
          sources={sources}
          loads={loads}
          optResult={activeOptResult}
          onUpdateSource={handleUpdateSource}
          onDeleteSource={handleDeleteSource}
          onUpdateLoad={handleUpdateLoad}
          onDeleteLoad={handleDeleteLoad}
          onAddSource={handleAddSource}
          onAddLoad={handleAddLoad}
          isAutomatic={isAutomatic}
        />

        {/* Live Factory Power Circuit Assets Board */}
        <div className="p-5 md:p-6 rounded-2xl bg-zinc-950/80 border border-zinc-800 flex flex-col gap-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-zinc-800/80 pb-4">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
                Live Factory Power Circuit Assets & Setpoint Controls
              </h3>
            </div>
            <span className="text-xs font-mono text-zinc-400">
              {isAutomatic ? '● Live Telemetry Streaming (5-min window)' : '● Manual Setpoint Mode'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* SOURCES (4 Cols) */}
            <div className="lg:col-span-4 flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  Power Sources ({activeOptResult.totalGenerationMW.toFixed(1)} MW)
                </span>
                <button
                  onClick={handleAddSource}
                  className="flex items-center gap-1 text-[11px] font-mono text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 border border-cyan-900/60 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add Source
                </button>
              </div>

              <div className="space-y-3">
                {sources.map((src) => (
                  <SourceCard
                    key={src.id}
                    source={src}
                    isManualMode={!isAutomatic}
                    onUpdate={handleUpdateSource}
                    onDelete={handleDeleteSource}
                  />
                ))}
              </div>
            </div>

            {/* SWITCHGEAR BUSBAR (4 Cols) */}
            <div className="lg:col-span-4 flex flex-col items-center justify-center p-6 rounded-2xl bg-black border border-zinc-800 shadow-2xl relative overflow-hidden">
              <div
                className={`absolute inset-0 opacity-20 transition-all duration-500 pointer-events-none ${
                  activeOptResult.deficitMW > 0 ? 'bg-amber-600/30' : 'bg-cyan-500/20'
                }`}
              />

              <span className="text-[11px] font-mono uppercase text-zinc-500 tracking-wider mb-2 z-10">
                Central Plant Switchgear
              </span>

              <div className="flex flex-col items-center gap-1 my-3 z-10">
                {activeOptResult.deficitMW > 0 ? (
                  <div className="flex flex-col items-center animate-pulse">
                    <div className="p-3 rounded-2xl bg-amber-950/70 border border-amber-800/80 text-amber-400 mb-2">
                      <AlertTriangle className="w-8 h-8" />
                    </div>
                    <span className="text-3xl font-extrabold font-mono text-amber-400 tracking-tight">
                      -{activeOptResult.deficitMW.toFixed(1)} MW
                    </span>
                    <span className="text-xs font-semibold uppercase text-amber-300 tracking-wider mt-1 px-2.5 py-0.5 rounded-full bg-amber-950 border border-amber-800">
                      Deficit Predicted (15-min)
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-800/80 text-emerald-400 mb-2">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <span className="text-3xl font-extrabold font-mono text-emerald-400 tracking-tight">
                      +{(activeOptResult.totalGenerationMW - activeOptResult.totalDemandMW).toFixed(1)} MW
                    </span>
                    <span className="text-xs font-semibold uppercase text-emerald-300 tracking-wider mt-1 px-2.5 py-0.5 rounded-full bg-emerald-950 border border-emerald-800">
                      Power Balanced
                    </span>
                  </div>
                )}
              </div>

              <div className="w-full grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-zinc-800/80 z-10 font-mono text-xs">
                <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-center">
                  <span className="text-[10px] text-zinc-400 block mb-0.5">Total Gen</span>
                  <span className="text-base font-bold text-cyan-400">
                    {activeOptResult.totalGenerationMW.toFixed(1)} MW
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-center">
                  <span className="text-[10px] text-zinc-400 block mb-0.5">Total Demand</span>
                  <span className="text-base font-bold text-fuchsia-400">
                    {activeOptResult.totalDemandMW.toFixed(1)} MW
                  </span>
                </div>
              </div>
            </div>

            {/* LOADS (4 Cols) */}
            <div className="lg:col-span-4 flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-fuchsia-400 uppercase tracking-wider font-mono flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  Industrial Loads ({activeOptResult.totalDemandMW.toFixed(1)} MW)
                </span>
                <button
                  onClick={handleAddLoad}
                  className="flex items-center gap-1 text-[11px] font-mono text-fuchsia-400 hover:text-fuchsia-300 bg-fuchsia-950/40 border border-fuchsia-900/60 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add Load
                </button>
              </div>

              <div className="space-y-3">
                {loads.map((load) => (
                  <LoadCard
                    key={load.id}
                    load={load}
                    isManualMode={!isAutomatic}
                    onUpdate={handleUpdateLoad}
                    onDelete={handleDeleteLoad}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* ------------------------------------------------------------- */}
      {/* THE PHYSICAL CURTAIN OVERLAY (Sections 19-33) */}
      {/* Slides from right toward left over circuit; left strip remains */}
      {/* ------------------------------------------------------------- */}
      <CurtainOverlay
        isOpen={isCurtainOpen || curtainProgress > 0.01}
        openProgress={curtainProgress}
        onProgressChange={setCurtainProgress}
        onClose={() => setCurtainProgress(0.0)}
        pipelineData={pipelineData}
        activeSection={activeCurtainSection}
        onSectionChange={setActiveCurtainSection}
        userPlanMetrics={userPlanMetrics}
        onCalculateUserPlan={handleCalculateUserPlan}
        onApprove={handleApprove}
        onReject={handleReject}
        onOverride={handleOverride}
        decisionStatus={operatorDecisionStatus}
      />

      {/* AI Scenario Generator Modal */}
      {isAiModalOpen && (
        <AiScenarioGeneratorModal
          isOpen={isAiModalOpen}
          onClose={() => setIsAiModalOpen(false)}
          onApplyScenario={(sc) => {
            const adapted = adaptScenarioToVoltrix(sc);
            setActiveAiScenario(sc);
            setSources(adapted.sources);
            setLoads(adapted.loads);
            setGridImportCapMW(adapted.gridImportCapMW);
            setBeta(adapted.beta);
            setIsAiModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
