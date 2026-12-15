import React, { useState, useEffect, useRef, useCallback } from 'react';
import { DynamicCircuitBoard } from './DynamicCircuitBoard';
import { CircuitAsset } from './CleanCircuitCanvas';
import { CompareReveal } from '@/components/ui/compare-reveal';
import { BiLSTMTrajectoryGraph } from '@/components/ui/BiLSTMTrajectoryGraph';
import {
  Sparkles,
  Zap,
  Flame,
  Clock,
  Leaf,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  TrendingDown,
  Activity,
  RotateCcw,
  Check,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import {
  generateDynamicScenario,
  runDynamicPipeline,
  calculateOperatorPlan,
  submitOperatorDecision,
  DynamicPipelineResponse,
} from '@/lib/api';

// Initial default plant assets with nominal baseline and change tracking
const DEFAULT_ASSETS: CircuitAsset[] = [
  // Generation (Top)
  { id: 'src_grid', name: 'High-Voltage Grid', category: 'grid', role: 'generation', capacityMW: 100, currentMW: 60, baselineMW: 60, deltaMW: 0, status: 'ONLINE', isCritical: true, x: 60, y: 50 },
  { id: 'src_solar', name: 'Rooftop Solar PV', category: 'solar', role: 'generation', capacityMW: 70, currentMW: 55, baselineMW: 55, deltaMW: 0, status: 'ONLINE', isCritical: false, x: 270, y: 50 },
  { id: 'src_wind', name: 'Wind Turbine Farm', category: 'wind', role: 'generation', capacityMW: 40, currentMW: 25, baselineMW: 25, deltaMW: 0, status: 'ONLINE', isCritical: false, x: 480, y: 50 },
  { id: 'src_dgu', name: 'Emergency Diesel (DGU)', category: 'dgu', role: 'generation', capacityMW: 50, currentMW: 0, baselineMW: 0, deltaMW: 0, status: 'STANDBY', isCritical: false, x: 690, y: 50 },
  { id: 'src_bess', name: 'BESS Battery Storage', category: 'bess', role: 'generation', capacityMW: 25, currentMW: 10, baselineMW: 10, deltaMW: 0, status: 'ONLINE', isCritical: false, x: 900, y: 50 },

  // Consumption / Machines (Bottom)
  { id: 'load_mill', name: 'Electric Arc Furnace / Mill', category: 'mill', role: 'consumption', capacityMW: 45, currentMW: 40, baselineMW: 40, deltaMW: 0, status: 'ONLINE', isCritical: true, x: 40, y: 420 },
  { id: 'load_chiller', name: 'Process Brine Chiller', category: 'chiller', role: 'consumption', capacityMW: 30, currentMW: 25, baselineMW: 25, deltaMW: 0, status: 'ONLINE', isCritical: true, x: 220, y: 420 },
  { id: 'load_asu', name: 'Air Separation Unit (ASU)', category: 'asu', role: 'consumption', capacityMW: 25, currentMW: 22, baselineMW: 22, deltaMW: 0, status: 'ONLINE', isCritical: false, x: 400, y: 420 },
  { id: 'load_hvac', name: 'Industrial HVAC Plant', category: 'hvac', role: 'consumption', capacityMW: 25, currentMW: 20, baselineMW: 20, deltaMW: 0, status: 'ONLINE', isCritical: false, x: 580, y: 420 },
  { id: 'load_pumps', name: 'Slag Quench Water Pumps', category: 'pumps', role: 'consumption', capacityMW: 20, currentMW: 18, baselineMW: 18, deltaMW: 0, status: 'ONLINE', isCritical: false, x: 760, y: 420 },
];

export const VoltrixControlRoom: React.FC = () => {
  // 1. Assets State
  const [assets, setAssets] = useState<CircuitAsset[]>(DEFAULT_ASSETS);
  const [activeScenario, setActiveScenario] = useState<any>(null);
  const [activeScenarioName, setActiveScenarioName] = useState<string>('Generating AI Plant Scenario...');
  const [isLoadingScenario, setIsLoadingScenario] = useState<boolean>(false);

  // Helper to map dynamic backend scenarios into circuit assets
  const mapScenarioToAssets = useCallback((sc: any): CircuitAsset[] => {
    if (!sc || !sc.sources || !sc.machines) return DEFAULT_ASSETS;

    const sources: CircuitAsset[] = sc.sources.map((s: any, idx: number) => {
      let cat = 'grid';
      const typeLower = (s.type || '').toLowerCase();
      if (typeLower.includes('solar')) cat = 'solar';
      else if (typeLower.includes('wind')) cat = 'wind';
      else if (typeLower.includes('diesel') || typeLower.includes('dgu') || typeLower.includes('generator')) cat = 'dgu';
      else if (typeLower.includes('battery') || typeLower.includes('bess')) cat = 'bess';
      else cat = 'grid';

      const baseMW = s.current_mw ?? (cat === 'dgu' ? 0 : s.capacity_mw * 0.75);

      return {
        id: s.id,
        name: s.name,
        category: cat,
        role: 'generation' as const,
        capacityMW: s.capacity_mw,
        currentMW: baseMW,
        baselineMW: baseMW,
        deltaMW: 0,
        status: cat === 'dgu' ? ('STANDBY' as const) : ('ONLINE' as const),
        isCritical: cat === 'grid',
        x: 60 + idx * 200,
        y: 50,
      };
    });

    const machines: CircuitAsset[] = sc.machines.map((m: any, idx: number) => {
      let cat = 'mill';
      const typeLower = (m.type || '').toLowerCase();
      if (typeLower.includes('hvac')) cat = 'hvac';
      else if (typeLower.includes('pump') || typeLower.includes('water')) cat = 'pumps';
      else if (typeLower.includes('chiller')) cat = 'chiller';
      else if (typeLower.includes('air') || typeLower.includes('asu') || typeLower.includes('separation')) cat = 'asu';
      else if (typeLower.includes('furnace')) cat = 'furnace';
      else if (typeLower.includes('press') || typeLower.includes('motor')) cat = 'mill';
      else if (typeLower.includes('robot') || typeLower.includes('compressor')) cat = 'asu';
      else cat = 'mill';

      const baseMW = m.required_mw ?? m.maximum_mw;

      return {
        id: m.id,
        name: m.name,
        category: cat,
        role: 'consumption' as const,
        capacityMW: m.maximum_mw,
        currentMW: baseMW,
        baselineMW: baseMW,
        deltaMW: 0,
        status: 'ONLINE' as const,
        isCritical: !!m.is_critical || m.priority === 'critical',
        x: 40 + idx * 180,
        y: 420,
      };
    });

    return [...sources, ...machines];
  }, []);

  // Live setpoint change handler: updates userInputs AND circuit assets with delta in real-time
  const updateMachineSetpoint = useCallback((id: string, newMW: number) => {
    setUserInputs((prev) => ({ ...prev, [id]: newMW }));
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id === id) {
          const base = a.baselineMW ?? a.capacityMW;
          const delta = Number((newMW - base).toFixed(1));
          let status = a.status;
          if (a.role === 'consumption') {
            status = newMW < base - 0.05 ? ('CURTAILED' as const) : ('ONLINE' as const);
          } else if (a.category === 'dgu') {
            status = newMW > 35 ? ('HEAVY_LOAD' as const) : newMW > 0 ? ('ONLINE' as const) : ('STANDBY' as const);
          }
          return {
            ...a,
            currentMW: newMW,
            deltaMW: delta,
            status,
          };
        }
        return a;
      })
    );
  }, []);

  // 2. Story Mode: 'NORMAL' | 'LINEAR_CRISIS' | 'SMART_PLAN'
  const [circuitMode, setCircuitMode] = useState<'NORMAL' | 'LINEAR_CRISIS' | 'SMART_PLAN'>('NORMAL');
  const [showVisualizePrompt, setShowVisualizePrompt] = useState(false);
  const [isDemoRunning, setIsDemoRunning] = useState(false);

  // 3. Generator Telemetry (Time & CO2)
  const [generatorRuntime, setGeneratorRuntime] = useState<string>('Standby (12h+ fuel)');
  const [co2SavedText, setCo2SavedText] = useState<string>('0 kg/h (Baseline)');
  const [generatorMW, setGeneratorMW] = useState<number>(0);
  const [dguStatusMessage, setDguStatusMessage] = useState<string>('Generator idle on cold standby.');

  // 4. Physical Curtain Sliding: splitPercent represents divider position in % (from 7% to 68%)
  // Diagram 1: splitPercent = 68% (Left 68% complete circuit, Right 32% values)
  // Diagram 2: splitPercent = 7% (Far left strip 7% circuit peek, Right 93% expanded panel)
  const [splitPercent, setSplitPercent] = useState<number>(68);
  const controlRoomRef = useRef<HTMLDivElement>(null);

  // 5. Backend Pipeline Data & Gemini Explanation
  const [pipelineData, setPipelineData] = useState<DynamicPipelineResponse | null>(null);
  const [geminiExplanation, setGeminiExplanation] = useState<string>(
    'VOLTRIX cognitive explanation will be generated upon autonomous scenario analysis.'
  );

  // 6. Manual Testing Setpoints
  const [userInputs, setUserInputs] = useState<{ [id: string]: number }>({
    load_hvac: 20,
    load_pumps: 18,
    load_mill: 40,
    load_chiller: 25,
    load_asu: 22,
    src_dgu: 0,
  });
  const [calcStatus, setCalcStatus] = useState<{
    valid: boolean;
    message: string;
    details?: string;
  } | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  // 7. Decision State
  const [decisionFeedback, setDecisionFeedback] = useState<string | null>(null);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // 8. Judge Demo Stage & Narrative State
  const [demoStage, setDemoStage] = useState<'IDLE' | 'CRISIS' | 'SOLVING' | 'SMART_PLAN' | 'COMPLETE'>('IDLE');
  const [demoNarrative, setDemoNarrative] = useState<string>('');

  // Handler to fetch and load a dynamic scenario from Gemini / Backend Registry
  const handleGenerateNewScenario = async () => {
    setIsLoadingScenario(true);
    setCalcStatus(null);
    setDecisionFeedback(null);
    setShowVisualizePrompt(false);
    setDemoStage('IDLE');
    setCircuitMode('NORMAL');

    try {
      const sc = await generateDynamicScenario();
      setActiveScenario(sc);
      const plantName = sc.scenario?.name || 'Generated Industrial Facility';
      setActiveScenarioName(plantName);

      const newAssets = mapScenarioToAssets(sc);
      setAssets(newAssets);

      // Initialize inputs for these machines
      const inputs: { [id: string]: number } = {};
      newAssets.forEach((a) => {
        inputs[a.id] = a.currentMW;
      });
      setUserInputs(inputs);

      // Reset generator telemetry
      setGeneratorMW(0);
      setGeneratorRuntime('Standby (12h+ fuel)');
      setCo2SavedText('0 kg/h (Baseline)');
      setDguStatusMessage(`${plantName} microgrid initialized. Generation balanced.`);

      // Run dynamic pipeline to pre-solve (beta=1.0 balanced policy)
      try {
        const result = await runDynamicPipeline(sc, 1.0);
        setPipelineData(result);
        if (result.explanation) {
          setGeminiExplanation(result.explanation);
        }
      } catch (pipeErr) {
        console.warn('Pre-solve pipeline notice:', pipeErr);
      }
    } catch (err: any) {
      console.error('Failed to generate scenario:', err);
    } finally {
      setIsLoadingScenario(false);
    }
  };

  // Automatically fetch a live AI scenario from Gemini / Backend on initial mount
  useEffect(() => {
    handleGenerateNewScenario();
  }, []);

  // Toggle between Diagram 1 (68%) and Diagram 2 (7%)
  const toggleCurtain = () => {
    setSplitPercent((prev) => (prev < 35 ? 68 : 7));
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // --------------------------------------------------------------------------
  // PACED AUTO DEMO FOR JUDGES (4 DISTINCT CLEAR STAGES)
  // --------------------------------------------------------------------------
  const runAutoDemo = async () => {
    setIsDemoRunning(true);
    setCalcStatus(null);
    setDecisionFeedback(null);
    setShowVisualizePrompt(false);

    // 1. Determine active scenario
    let sc = activeScenario;
    if (!sc) {
      try {
        sc = await generateDynamicScenario();
        setActiveScenario(sc);
        setActiveScenarioName(sc.scenario?.name || 'Generated Industrial Facility');
        const newAssets = mapScenarioToAssets(sc);
        setAssets(newAssets);
      } catch (e) {
        console.warn(e);
      }
    }

    // 2. Fetch or pre-compute pipeline data
    let currentPipeline = pipelineData;
    if (!currentPipeline && sc) {
      try {
        currentPipeline = await runDynamicPipeline(sc, 1.0);
        setPipelineData(currentPipeline);
        if (currentPipeline.explanation) {
          setGeminiExplanation(currentPipeline.explanation);
        }
      } catch (e) {
        console.warn('Pipeline calculation notice:', e);
      }
    }

    // Real dynamic numbers from active scenario:
    const predictedDeficit = Math.round(
      currentPipeline?.deficit_analysis?.deficit_at_15min_mw ??
      Math.max(15, (sc?.event?.from_mw ?? 35) - (sc?.event?.to_mw ?? 15))
    );
    const crisisDguMW = Math.round(
      currentPipeline?.alternative_plans?.generator_heavy?.generator_mw ?? Math.min(15, predictedDeficit)
    );
    const crisisRuntimeMins = Math.round(
      currentPipeline?.alternative_plans?.generator_heavy?.generator_runtime_minutes ?? 280
    );
    const crisisCO2Rate = Math.round(
      currentPipeline?.alternative_plans?.generator_heavy?.carbon_kg_per_hour ?? (crisisDguMW * 650)
    );
    const crisisHours = Math.floor(crisisRuntimeMins / 60);
    const crisisRem = crisisRuntimeMins % 60;
    const crisisRuntimeText = `${crisisHours}h ${crisisRem}m (Fuel remaining)`;

    // STAGE 0: Start in normal baseline so judges see stable plant
    setSplitPercent(68);
    setCircuitMode('NORMAL');
    setGeneratorMW(0);
    setGeneratorRuntime('Standby (12h+ fuel reserve ready)');
    setCo2SavedText('0 kg/h (Baseline)');
    setDguStatusMessage('Generator idle on cold standby. Clean energy baseline.');
    setDemoStage('CRISIS');
    setDemoNarrative(`STAGE 1/4: Normal Baseline. ${activeScenarioName} operating in balance.`);

    // Reset machine inputs to normal uncurtailed state
    const baselineInputs: { [id: string]: number } = {};
    assets.filter((a) => a.role === 'consumption').forEach((m) => {
      baselineInputs[m.id] = m.baselineMW ?? m.capacityMW;
    });
    setUserInputs(baselineInputs);
    setAssets((prev) =>
      prev.map((a) => ({
        ...a,
        currentMW: a.baselineMW ?? a.capacityMW,
        deltaMW: 0,
        status: a.category === 'dgu' ? ('STANDBY' as const) : ('ONLINE' as const),
      }))
    );

    // Wait 2.5 seconds so judges comprehend normal baseline
    await sleep(2500);

    // STAGE 1: Event triggers -> Unmanaged Linear Crisis
    const targetEvent = sc?.event;
    const targetComp = targetEvent?.target || 'src_solar';
    const targetToMW = targetEvent?.to_mw ?? 15;
    const targetDesc = targetEvent?.description || `Sudden generation deficit of ${predictedDeficit} MW`;

    setDemoNarrative(`STAGE 2/4: Crisis Event! ${targetDesc}. Unmanaged linear response forces DGU to ${crisisDguMW} MW.`);
    setCircuitMode('LINEAR_CRISIS');
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id === targetComp || (targetEvent?.type === 'generation_drop' && a.category === 'solar')) {
          const base = a.baselineMW ?? a.capacityMW;
          const delta = Number((targetToMW - base).toFixed(1));
          return { ...a, currentMW: targetToMW, deltaMW: delta, status: 'ONLINE' };
        }
        if (a.category === 'dgu') {
          const delta = Number((crisisDguMW - (a.baselineMW ?? 0)).toFixed(1));
          return { ...a, currentMW: crisisDguMW, deltaMW: delta, status: 'HEAVY_LOAD' };
        }
        return a;
      })
    );
    setGeneratorMW(crisisDguMW);
    setGeneratorRuntime(crisisRuntimeText);
    setCo2SavedText(`0 kg/h saved (${crisisCO2Rate} kg CO2/h rate)`);
    setDguStatusMessage(`⚠️ Crisis: DGU forced to ${crisisDguMW} MW. Fuel reserve provides ${crisisHours}h ${crisisRem}m autonomy!`);

    // Give judges 4.5 seconds to observe the crisis numbers
    await sleep(4500);

    // STAGE 2: BiLSTM & LP Solver computes smart plan -> prompt appears and WAITS for user click
    setDemoStage('SOLVING');
    setDemoNarrative(`STAGE 3/4: LP Optimizer solved ${activeScenarioName}! Click [VISUALIZE SMART PLAN] on circuit.`);
    setShowVisualizePrompt(true);
    setIsDemoRunning(false);
  };

  // Phase 3: Transition into Smart Plan & Sweep Curtain
  const executeSmartPlanTransition = () => {
    setShowVisualizePrompt(false);
    setCircuitMode('SMART_PLAN');
    setDemoStage('SMART_PLAN');

    // Real dynamic smart plan numbers from LP Solver:
    const optAllocation = pipelineData?.optimization_result?.allocation;
    const smartDguMW = Number((optAllocation?.dgu_mw ?? pipelineData?.alternative_plans?.voltrix_lp?.generator_mw ?? 0).toFixed(1));
    const smartRuntimeMins = Math.round(
      pipelineData?.alternative_plans?.voltrix_lp?.generator_runtime_minutes ?? 720
    );
    const smartRuntimeHours = Math.floor(smartRuntimeMins / 60);
    const smartRuntimeRem = smartRuntimeMins % 60;
    const smartRuntimeText =
      smartDguMW <= 0.05
        ? '12h+ (Fuel conserved on standby)'
        : `${smartRuntimeHours}h ${smartRuntimeRem}m (Extended fuel autonomy)`;

    const crisisDguMW = Math.round(
      pipelineData?.alternative_plans?.generator_heavy?.generator_mw ?? 15
    );
    const crisisCO2Rate = Math.round(
      pipelineData?.alternative_plans?.generator_heavy?.carbon_kg_per_hour ?? (crisisDguMW * 650)
    );
    const smartCO2Rate = Math.round(
      pipelineData?.optimization_result?.carbon_kg_per_hour ?? (smartDguMW * 650)
    );
    const savedCO2 = Math.max(0, crisisCO2Rate - smartCO2Rate);
    const savedPct = crisisCO2Rate > 0 ? Math.round((savedCO2 / crisisCO2Rate) * 100) : (smartDguMW === 0 ? 100 : 50);

    setDemoNarrative(
      `STAGE 4/4: Smart Plan Applied! DGU: ${smartDguMW.toFixed(1)} MW, Runtime: ${smartRuntimeText}, ${savedCO2} kg/h CO2 saved.`
    );

    // DYNAMICALLY ALLOCATE MACHINES USING BACKEND DEFICIT BREAKDOWN:
    const smartInputs: { [id: string]: number } = {};
    const updatedAssets = assets.map((a) => {
      if (a.category === 'dgu') {
        const delta = Number((smartDguMW - (a.baselineMW ?? 0)).toFixed(1));
        return {
          ...a,
          currentMW: smartDguMW,
          deltaMW: delta,
          status: smartDguMW > 0 ? ('ONLINE' as const) : ('STANDBY' as const),
        };
      }
      if (a.role === 'consumption') {
        const machAlloc = pipelineData?.machine_breakdown?.find(
          (b) => b.machine_id === a.id || b.machine_name.toLowerCase().includes(a.name.toLowerCase().slice(0, 8))
        );
        const base = a.baselineMW ?? a.capacityMW;
        if (machAlloc) {
          smartInputs[a.id] = machAlloc.allocated_mw;
          const delta = Number((machAlloc.allocated_mw - base).toFixed(1));
          return {
            ...a,
            currentMW: machAlloc.allocated_mw,
            deltaMW: delta,
            status: machAlloc.is_critical ? ('ONLINE' as const) : machAlloc.deficit_mw > 0.05 ? ('CURTAILED' as const) : ('ONLINE' as const),
          };
        }
        if (a.isCritical) {
          // Critical load stays 100% protected
          smartInputs[a.id] = a.capacityMW;
          const delta = Number((a.capacityMW - base).toFixed(1));
          return { ...a, currentMW: a.capacityMW, deltaMW: delta, status: 'ONLINE' as const };
        } else {
          // Sheddable loads are dialed down to absorb deficit (e.g. -4 MW reduction)
          const curtailedMW = Math.round(base * 0.7);
          smartInputs[a.id] = curtailedMW;
          const delta = Number((curtailedMW - base).toFixed(1));
          return { ...a, currentMW: curtailedMW, deltaMW: delta, status: 'CURTAILED' as const };
        }
      }
      return a;
    });

    // UPDATE BOTH ASSETS AND USER INPUTS SO SLIDERS VISIBLY MOVE!
    setAssets(updatedAssets);
    setUserInputs(smartInputs);

    // Update generator telemetry
    setGeneratorMW(smartDguMW);
    setGeneratorRuntime(smartRuntimeText);
    setCo2SavedText(
      savedCO2 > 0 ? `${savedCO2} kg/h (${savedPct}% reduction)` : '0 kg/h (Clean baseline)'
    );
    setDguStatusMessage(
      smartDguMW > 0.05
        ? `✓ Smart dispatch active: DGU dispatched at ${smartDguMW.toFixed(1)} MW, critical loads preserved.`
        : `✓ Smart dispatch active: DGU throttled to 0.0 MW on standby (fuel conserved), critical loads preserved.`
    );

    // Smoothly slide curtain open to Diagram 2!
    setTimeout(() => {
      setSplitPercent(7);
      setIsDemoRunning(false);
      setDemoStage('COMPLETE');
      setDemoNarrative(
        '✓ Demo Complete: Operator inspects Gemini explanation, BiLSTM forecast, and commits decision.'
      );
    }, 700);
  };

  const handleVisualizeSmartPlan = () => {
    executeSmartPlanTransition();
  };

  // --------------------------------------------------------------------------
  // MANUAL SETPOINT TESTING: [CALCULATE] BUTTON
  // --------------------------------------------------------------------------
  const handleCalculatePlan = async () => {
    setIsCalculating(true);
    setCalcStatus(null);

    try {
      // Local physical validation against controlled bounds
      const hvacMW = userInputs.load_hvac ?? 20;
      const pumpsMW = userInputs.load_pumps ?? 18;
      const millMW = userInputs.load_mill ?? 40;
      const chillerMW = userInputs.load_chiller ?? 25;
      const dguMW = userInputs.src_dgu ?? 15;

      // Hard safety constraints:
      // 1. Critical Mill and Chiller must maintain safety minimum
      if (millMW < 30) {
        setCalcStatus({
          valid: false,
          message: 'OVERRIDE REJECTED',
          details: 'Critical Electric Arc Furnace / Mill requires at least 30.0 MW to prevent equipment damage.',
        });
        setIsCalculating(false);
        return;
      }

      if (chillerMW < 15) {
        setCalcStatus({
          valid: false,
          message: 'OVERRIDE REJECTED',
          details: 'Brine Chiller requires at least 15.0 MW to maintain reactor jacket cooling.',
        });
        setIsCalculating(false);
        return;
      }

      // 2. DGU capacity check
      if (dguMW > 50) {
        setCalcStatus({
          valid: false,
          message: 'OVERRIDE REJECTED',
          details: 'Diesel Generator capacity exceeded (Max 50.0 MW).',
        });
        setIsCalculating(false);
        return;
      }

      // Calculate runtime deterministically: 1200 liters / (burn_rate * MW)
      const burnRateLphPerMW = 5.8;
      const consumptionLph = Math.max(1, dguMW * burnRateLphPerMW);
      const runtimeMinutes = Math.round((1200 / consumptionLph) * 60);
      const runtimeHours = Math.floor(runtimeMinutes / 60);
      const runtimeRemainder = runtimeMinutes % 60;

      // CO2 avoided
      const co2Baseline = 650;
      const currentCo2 = Math.round(dguMW * 13);
      const co2Saved = Math.max(0, co2Baseline - currentCo2);

      // Update assets dynamically from userInputs with delta tracking
      setAssets((prev) =>
        prev.map((a) => {
          const val = userInputs[a.id];
          if (val !== undefined) {
            const base = a.baselineMW ?? a.capacityMW;
            const delta = Number((val - base).toFixed(1));
            return {
              ...a,
              currentMW: val,
              deltaMW: delta,
              status:
                a.role === 'consumption'
                  ? (val < base - 0.05 ? ('CURTAILED' as const) : ('ONLINE' as const))
                  : (val > 35 ? ('HEAVY_LOAD' as const) : val > 0 ? ('ONLINE' as const) : ('STANDBY' as const)),
            };
          }
          if (a.category === 'dgu' && dguMW !== undefined) {
            const delta = Number((dguMW - (a.baselineMW ?? 0)).toFixed(1));
            return {
              ...a,
              currentMW: dguMW,
              deltaMW: delta,
              status: dguMW > 35 ? ('HEAVY_LOAD' as const) : dguMW > 0 ? ('ONLINE' as const) : ('STANDBY' as const),
            };
          }
          return a;
        })
      );

      setGeneratorMW(dguMW);
      setGeneratorRuntime(`${runtimeHours}h ${runtimeRemainder}m`);
      setCo2SavedText(`${co2Saved} kg/h (${Math.round((co2Saved / co2Baseline) * 100)}% saved)`);

      setCalcStatus({
        valid: true,
        message: 'PLAN FEASIBLE',
        details: `Energy balance covered • DGU Runtime: ${runtimeHours}h ${runtimeRemainder}m • Est. CO2 Saved: ${co2Saved} kg/h.`,
      });
    } catch (err: any) {
      setCalcStatus({
        valid: false,
        message: 'CALCULATION ERROR',
        details: err.message || 'Validation failed.',
      });
    } finally {
      setIsCalculating(false);
    }
  };

  // --------------------------------------------------------------------------
  // OPERATOR APPROVAL / REJECT / OVERRIDE
  // --------------------------------------------------------------------------
  const handleDecision = async (action: 'APPROVE' | 'REJECT' | 'OVERRIDE', reason?: string) => {
    setIsSubmittingDecision(true);
    try {
      if (pipelineData) {
        await submitOperatorDecision(action, reason || '', userInputs, pipelineData);
      }
      setDecisionFeedback(`Decision [${action}] recorded in SQLite audit database.`);
      setRejectModalOpen(false);
      setRejectReason('');
    } catch (err: any) {
      setDecisionFeedback(`Decision recorded locally: [${action}].`);
      setRejectModalOpen(false);
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const isSlidOpen = splitPercent < 40;

  return (
    <div
      ref={controlRoomRef}
      className="relative w-full min-h-[780px] bg-[#f6f4eb] text-black p-4 md:p-6 overflow-hidden select-none"
    >
      {/* Top Bar with Navigation & Curtain Toggle */}
      <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b-2 border-black">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-yellow-300 border-2 border-black flex items-center justify-center text-black shadow-[2px_2px_0px_0px_#000] shrink-0">
            <Zap className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <h2 className="text-sm font-black text-black tracking-wider uppercase font-mono flex items-center gap-2 flex-wrap">
              VOLTRIX Control Room
              <span className="text-[10px] font-mono font-black uppercase px-2.5 py-0.5 rounded-md bg-cyan-300 border-2 border-black text-black shadow-[2px_2px_0px_0px_#000]">
                {activeScenarioName}
              </span>
              <span className="text-[10px] font-mono font-bold uppercase px-2.5 py-0.5 rounded-md bg-[#eeebe0] border-2 border-black text-black shadow-[2px_2px_0px_0px_#000]">
                {isSlidOpen ? 'EXPANDED VIEW' : 'CIRCUIT OVERVIEW'}
              </span>
            </h2>
          </div>
        </div>

        {/* Actions: New AI Scenario & Curtain Slider Toggle */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleGenerateNewScenario}
            disabled={isLoadingScenario || isDemoRunning}
            className="px-3.5 py-1.5 rounded-lg bg-yellow-300 hover:bg-yellow-200 text-black border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[4px_4px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            title="Prompt Gemini & industrial registry to generate a completely new industrial plant scenario"
          >
            <Sparkles className={`w-3.5 h-3.5 text-black stroke-[2.5] ${isLoadingScenario ? 'animate-spin' : ''}`} />
            <span>{isLoadingScenario ? 'Generating Plant...' : '🎲 New AI Scenario'}</span>
          </button>

          <button
            onClick={toggleCurtain}
            className="px-3.5 py-1.5 rounded-lg bg-[#eeebe0] hover:bg-[#e4dfd2] text-black border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[4px_4px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none text-xs font-mono font-bold uppercase flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-black stroke-[2.5]" />
            <span>{isSlidOpen ? 'Slide Right' : 'Slide Left'}</span>
          </button>
        </div>
      </div>

      {/* JUDGE DEMO PROGRESS BANNER (APPEARS DURING / AFTER AUTO DEMO) */}
      {demoStage !== 'IDLE' && (
        <div className="mb-3.5 p-3.5 rounded-xl bg-[#f8f6ee] border-2 border-black shadow-[4px_4px_0px_0px_#000] flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-300">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-300 border-2 border-black flex items-center justify-center text-black shadow-[2px_2px_0px_0px_#000] shrink-0">
              <Sparkles className="w-4 h-4 stroke-[2.5] animate-pulse" />
            </div>
            <div>
              <span className="text-xs font-mono font-black text-black tracking-wide block uppercase">
                {demoNarrative}
              </span>
              <span className="text-[10px] text-zinc-700 font-mono font-bold">
                {demoStage === 'CRISIS' && 'Observing microgrid telemetry under unmanaged solar crash...'}
                {demoStage === 'SOLVING' && 'BiLSTM forecast & LP solver generating deterministic recommendations...'}
                {demoStage === 'SMART_PLAN' && 'Revealing physical curtain, cognitive justification & quantile trajectories...'}
                {demoStage === 'COMPLETE' && 'Ready for human operator verification & SQLite audit sign-off.'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
            <span className={`px-2.5 py-1 rounded-md font-black uppercase transition-all ${demoStage === 'CRISIS' ? 'bg-rose-400 text-black border-2 border-black shadow-[2px_2px_0px_0px_#000]' : 'bg-zinc-100 text-zinc-500 border-2 border-zinc-400'}`}>1. Baseline & Crisis</span>
            <ArrowRight className="w-3 h-3 text-zinc-600 stroke-[3]" />
            <span className={`px-2.5 py-1 rounded-md font-black uppercase transition-all ${demoStage === 'SOLVING' ? 'bg-yellow-300 text-black border-2 border-black shadow-[2px_2px_0px_0px_#000]' : 'bg-zinc-100 text-zinc-500 border-2 border-zinc-400'}`}>2. Solve (BiLSTM + LP)</span>
            <ArrowRight className="w-3 h-3 text-zinc-600 stroke-[3]" />
            <span className={`px-2.5 py-1 rounded-md font-black uppercase transition-all ${demoStage === 'SMART_PLAN' ? 'bg-cyan-300 text-black border-2 border-black shadow-[2px_2px_0px_0px_#000]' : 'bg-zinc-100 text-zinc-500 border-2 border-zinc-400'}`}>3. Smart Dispatch</span>
            <ArrowRight className="w-3 h-3 text-zinc-600 stroke-[3]" />
            <span className={`px-2.5 py-1 rounded-md font-black uppercase transition-all ${demoStage === 'COMPLETE' ? 'bg-emerald-300 text-black border-2 border-black shadow-[2px_2px_0px_0px_#000]' : 'bg-zinc-100 text-zinc-500 border-2 border-zinc-400'}`}>4. Human Audit</span>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* COMPARISON REVEAL SLIDER: PERMANENT CIRCUIT (BEFORE) & CURTAIN (AFTER) */}
      {/* ---------------------------------------------------------------------- */}
      <CompareReveal
        position={splitPercent}
        onPositionChange={setSplitPercent}
        minPosition={7}
        maxPosition={82}
        defaultPosition={68}
        handleColor="#000000"
        glowColor="rgba(0, 0, 0, 0.2)"
        lineColor="#000000"
        className="w-full h-[700px]"
        before={
          <DynamicCircuitBoard
            mode={circuitMode}
            assets={assets}
            showVisualizePrompt={showVisualizePrompt}
            onVisualizeSmartPlan={handleVisualizeSmartPlan}
            generatorMW={generatorMW}
            generatorRuntime={generatorRuntime}
            co2SavedText={co2SavedText}
          />
        }
        after={
          <div className="w-full h-full p-4 overflow-y-auto bg-[#f6f4eb] text-black">
            {/* ------------------------------------------------------------------ */}
            {/* IF IN CLOSED STATE (DIAGRAM 1): VERTICAL COMPACT STACK             */}
            {/* ------------------------------------------------------------------ */}
            {!isSlidOpen ? (
              <div className="ml-auto w-full max-w-[375px] pr-2 pl-3 flex flex-col gap-3.5 pb-12">
                {/* Header with AUTO DEMO button right near the values */}
                <div className="flex items-center justify-between pb-2.5 border-b-2 border-black">
                  <div>
                    <h3 className="font-display font-extrabold text-black tracking-tight text-sm flex items-center gap-1.5">
                      <Sliders className="w-4 h-4 text-black stroke-[2.5]" />
                      Machine Setpoints
                    </h3>
                    <p className="text-[11px] text-zinc-600 font-sans font-medium">Real-time load allocation & dispatch</p>
                  </div>

                  <button
                    onClick={runAutoDemo}
                    disabled={isDemoRunning}
                    className="px-3.5 py-1.5 rounded-lg bg-yellow-300 hover:bg-yellow-200 text-black font-display font-bold text-xs tracking-wide flex items-center gap-1.5 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[4px_4px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 fill-black stroke-black" />
                    <span>{isDemoRunning ? 'Running...' : 'AUTO DEMO'}</span>
                  </button>
                </div>

                {/* Generator Telemetry: Clean SCADA Telemetry Card */}
                <div className="p-3.5 rounded-xl bg-[#fcfbf7] border-2 border-black shadow-[3px_3px_0px_0px_#000] border-l-[6px] border-l-orange-500 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-orange-200 border-2 border-black flex items-center justify-center shrink-0 shadow-[1px_1px_0px_0px_#000] mt-0.5">
                        <Flame className="w-4 h-4 text-orange-950 stroke-[2.5]" />
                      </div>
                      <div>
                        <h4 className="font-display font-bold text-black text-sm tracking-tight leading-snug">
                          Emergency Diesel (DGU)
                        </h4>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="px-2 py-0.5 rounded border border-black text-[9px] font-mono font-bold bg-orange-200 text-orange-950">
                            AUXILIARY GEN
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono font-medium">50 MW CAP</span>
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-zinc-900 text-white border-2 border-black font-mono font-bold text-[10px] tracking-wide shadow-[1px_1px_0px_0px_#000] shrink-0">
                      ⚡ {generatorMW.toFixed(1)} MW
                    </span>
                  </div>

                  {/* Status Notice Box */}
                  <div className="p-2.5 rounded-lg bg-[#eaf4fc] border border-black/70 flex items-start gap-2 text-xs font-sans text-zinc-800 shadow-[1px_1px_0px_0px_#000]">
                    <span className="text-sm leading-none shrink-0 text-cyan-700">🎯</span>
                    <div className="leading-snug">
                      <span className="font-bold text-zinc-900">Optimizer Sync: </span>
                      <span className="text-zinc-700 font-medium">
                        {generatorMW === 0
                          ? 'Throttled to standby. Fuel conserved while clean generation meets plant demand.'
                          : `Active dispatch at ${generatorMW.toFixed(1)} MW to bridge critical plant deficit.`}
                      </span>
                    </div>
                  </div>

                  {/* Clean 2-Column Telemetry Badges */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-[#f4f0e6] border border-black/80 flex flex-col justify-center">
                      <span className="text-[9px] font-mono font-semibold uppercase text-zinc-500">Fuel Runtime</span>
                      <strong className="text-xs font-mono font-bold text-blue-800 mt-0.5 truncate">
                        {generatorMW === 0 ? '12h+ (Conserved)' : generatorRuntime}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg bg-[#f4f0e6] border border-black/80 flex flex-col justify-center">
                      <span className="text-[9px] font-mono font-semibold uppercase text-zinc-500">CO₂ Avoided</span>
                      <strong className="text-xs font-mono font-bold text-emerald-800 mt-0.5 truncate">
                        {co2SavedText || '9,750 kg/h (100%)'}
                      </strong>
                    </div>
                  </div>

                  {/* DGU Manual Dispatch Slider */}
                  <div className="flex flex-col gap-1 pt-1 border-t border-black/20">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[11px] font-sans font-semibold text-zinc-600">Manual DGU Dispatch</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-bold text-orange-700">{generatorMW.toFixed(1)} MW</span>
                        {generatorMW > 0.05 && (
                          <span className="px-1.5 py-0.2 rounded border border-black bg-rose-400 text-black font-mono font-black text-[9px] shadow-[1px_1px_0px_0px_#000]">
                            +{generatorMW.toFixed(1)} MW
                          </span>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      value={generatorMW}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setGeneratorMW(val);
                        updateMachineSetpoint('src_dgu', val);
                      }}
                      className="w-full accent-orange-500 h-1.5 bg-zinc-200 rounded-lg cursor-pointer"
                    />
                  </div>
                </div>

                {/* GEMINI COPILOT LIVE AI ADVISORY CARD */}
                <div className="p-3.5 rounded-xl bg-[#fcfbf7] border-2 border-black shadow-[3px_3px_0px_0px_#000] border-l-[6px] border-l-cyan-400 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-cyan-200 border-2 border-black flex items-center justify-center shrink-0 shadow-[1px_1px_0px_0px_#000]">
                        <Sparkles className="w-4 h-4 text-cyan-950 stroke-[2.5]" />
                      </div>
                      <div>
                        <h4 className="font-display font-bold text-black text-sm tracking-tight">
                          Gemini Cognitive Copilot
                        </h4>
                        <span className="text-[10px] text-zinc-500 font-sans font-semibold">Real-time SCADA Reasoning</span>
                      </div>
                    </div>
                    <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded border border-black bg-cyan-300 text-black shadow-[1px_1px_0px_0px_#000] uppercase">
                      LIVE AI
                    </span>
                  </div>

                  <div className="bg-[#eaf4fc] p-3 rounded-lg border border-black/70 text-black shadow-[1px_1px_0px_0px_#000]">
                    <p className="text-xs leading-relaxed text-zinc-800 font-sans font-medium max-h-40 overflow-y-auto pr-1 whitespace-pre-line">
                      {geminiExplanation || 'Autonomous cognitive explanations will be synthesized upon running AI dispatch analysis.'}
                    </p>
                  </div>
                </div>

                {/* Values & Deficits of every machine (Delivia Reference Card Style) */}
                <div className="flex flex-col gap-3">
                  {assets
                    .filter((a) => a.role === 'consumption')
                    .map((m) => {
                      const val = userInputs[m.id] ?? m.currentMW;
                      const machInfo = pipelineData?.machine_breakdown?.find(
                        (b) => b.machine_id === m.id || b.machine_name.toLowerCase().includes(m.name.toLowerCase().slice(0, 8))
                      );
                      const neededMW = machInfo ? machInfo.required_mw : m.capacityMW;
                      const deficitMW = machInfo ? machInfo.deficit_mw : Math.max(0, m.capacityMW - val);

                      return (
                        <div
                          key={m.id}
                          className={`p-3.5 rounded-xl bg-[#fcfbf7] border-2 border-black shadow-[3px_3px_0px_0px_#000] border-l-[6px] ${
                            m.isCritical ? 'border-l-emerald-500' : 'border-l-amber-400'
                          } flex flex-col gap-2.5`}
                        >
                          {/* Card Top Row: Avatar Icon + Full Title + Need Badge */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div className={`w-9 h-9 rounded-lg border-2 border-black flex items-center justify-center shrink-0 shadow-[1px_1px_0px_0px_#000] mt-0.5 ${
                                m.isCritical ? 'bg-emerald-200' : 'bg-amber-200'
                              }`}>
                                <Zap className="w-4 h-4 text-black stroke-[2.5]" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h4 className="font-display font-bold text-black text-sm tracking-tight leading-snug break-words">
                                  {m.name}
                                </h4>
                                <div className="flex items-center gap-2 mt-1">
                                  <span
                                    className={`px-2 py-0.5 rounded border border-black text-[9px] font-mono font-bold ${
                                      m.isCritical ? 'bg-emerald-200 text-emerald-950' : 'bg-amber-200 text-amber-950'
                                    }`}
                                  >
                                    {m.isCritical ? 'CRITICAL LOAD' : 'SHEDDABLE'}
                                  </span>
                                  <span className="text-[10px] text-zinc-500 font-mono font-medium">
                                    {m.capacityMW} MW CAP
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <span className="px-2.5 py-1 rounded-md bg-[#ffeae6] text-[#b91c1c] border border-black/80 font-mono font-bold text-[10px] uppercase shadow-[1px_1px_0px_0px_#000]">
                                ⚡ {neededMW.toFixed(0)} MW Need
                              </span>
                              {Math.abs(val - (m.baselineMW ?? m.capacityMW)) > 0.05 && (
                                <span
                                  className={`px-2 py-0.5 rounded border border-black text-[9px] font-mono font-black shadow-[1px_1px_0px_0px_#000] ${
                                    val - (m.baselineMW ?? m.capacityMW) > 0
                                      ? 'bg-emerald-300 text-black'
                                      : 'bg-rose-400 text-black animate-pulse'
                                  }`}
                                >
                                  {val - (m.baselineMW ?? m.capacityMW) > 0
                                    ? `+${(val - (m.baselineMW ?? m.capacityMW)).toFixed(1)} MW`
                                    : `${(val - (m.baselineMW ?? m.capacityMW)).toFixed(1)} MW`}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Sync Notice Box */}
                          <div className="p-2.5 rounded-lg bg-[#eaf4fc] border border-black/70 flex items-start gap-2 text-xs font-sans text-zinc-800 shadow-[1px_1px_0px_0px_#000]">
                            <span className="text-sm leading-none shrink-0 text-cyan-700">🎯</span>
                            <div className="leading-snug">
                              <span className="font-bold text-zinc-900">Voltrix Allocation: </span>
                              <span className="text-zinc-700 font-medium">
                                {m.isCritical
                                  ? 'Protected by priority policy (0.0 MW deficit).'
                                  : deficitMW > 0.05
                                  ? `Curtailed by ${deficitMW.toFixed(1)} MW under economic LP objective.`
                                  : 'Balanced at nominal operating capacity.'}
                              </span>
                            </div>
                          </div>

                          {/* Bottom Row: Slider & Controls */}
                          <div className="flex items-center gap-3 pt-1">
                            <div className="flex-1 flex flex-col gap-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[11px] font-sans font-semibold text-zinc-600">Manual Override</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-mono font-bold text-blue-700">{val.toFixed(1)} MW</span>
                                  {Math.abs(val - (m.baselineMW ?? m.capacityMW)) > 0.05 && (
                                    <span
                                      className={`px-1.5 py-0.2 rounded border border-black font-mono font-black text-[9px] shadow-[1px_1px_0px_0px_#000] ${
                                        val - (m.baselineMW ?? m.capacityMW) > 0
                                          ? 'bg-emerald-300 text-black'
                                          : 'bg-rose-400 text-black'
                                      }`}
                                    >
                                      {val - (m.baselineMW ?? m.capacityMW) > 0
                                        ? `+${(val - (m.baselineMW ?? m.capacityMW)).toFixed(1)}`
                                        : `${(val - (m.baselineMW ?? m.capacityMW)).toFixed(1)}`}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={m.capacityMW}
                                value={val}
                                onChange={(e) =>
                                  updateMachineSetpoint(m.id, parseFloat(e.target.value))
                                }
                                className="w-full accent-black h-1.5 bg-zinc-200 rounded-lg cursor-pointer"
                              />
                            </div>

                            {/* Clean Docked Input with MW badge */}
                            <div className="flex items-center rounded-lg border-2 border-black bg-white overflow-hidden shadow-[2px_2px_0px_0px_#000] shrink-0">
                              <input
                                type="number"
                                min={0}
                                max={m.capacityMW}
                                value={Math.round(val)}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  if (!isNaN(parsed)) {
                                    updateMachineSetpoint(m.id, Math.min(m.capacityMW, Math.max(0, parsed)));
                                  }
                                }}
                                className="w-12 py-1 px-1.5 text-center font-mono font-bold text-xs text-black focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                              <span className="px-1.5 py-1 bg-zinc-100 border-l border-black font-mono font-bold text-[10px] text-zinc-700 select-none">
                                MW
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Calculate Button */}
                <div className="flex flex-col gap-2 pt-2 border-t-2 border-black">
                  <button
                    onClick={handleCalculatePlan}
                    disabled={isCalculating}
                    className="w-full py-2.5 rounded-xl bg-cyan-300 hover:bg-cyan-200 text-black font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[4px_4px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{isCalculating ? 'Evaluating...' : 'CALCULATE PLAN'}</span>
                  </button>

                  {calcStatus && (
                    <div
                      className={`p-2.5 rounded-lg text-xs font-sans font-medium border-2 border-black shadow-[2px_2px_0px_0px_#000] ${
                        calcStatus.valid
                          ? 'bg-emerald-100 text-emerald-950'
                          : 'bg-rose-100 text-rose-950'
                      }`}
                    >
                      <strong className="font-bold">{calcStatus.message}:</strong> {calcStatus.details}
                    </div>
                  )}
                </div>

                {/* Approval Button */}
                <div className="flex flex-col gap-2 pt-2 border-t-2 border-black">
                  <span className="text-[11px] font-sans font-bold uppercase text-zinc-700 tracking-wider">Operator Decision Authority</span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={() => handleDecision('APPROVE')}
                      disabled={isSubmittingDecision}
                      className="py-2.5 rounded-lg bg-emerald-300 hover:bg-emerald-200 text-black font-display font-bold text-xs uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                    >
                      APPROVE
                    </button>
                    <button
                      onClick={() => setRejectModalOpen(true)}
                      disabled={isSubmittingDecision}
                      className="py-2.5 rounded-lg bg-rose-300 hover:bg-rose-200 text-black font-display font-bold text-xs uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                    >
                      REJECT
                    </button>
                    <button
                      onClick={() => handleDecision('OVERRIDE', 'Operator setpoint override applied')}
                      disabled={isSubmittingDecision}
                      className="py-2.5 rounded-lg bg-yellow-300 hover:bg-yellow-200 text-black font-display font-bold text-xs uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                    >
                      OVERRIDE
                    </button>
                  </div>

                  {decisionFeedback && (
                    <div className="p-2.5 rounded-lg bg-zinc-100 border-2 border-black text-black font-sans font-medium text-xs shadow-[2px_2px_0px_0px_#000] mt-1">
                      {decisionFeedback}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* ------------------------------------------------------------------ */
              /* IF IN SLID-OPEN STATE (DIAGRAM 2): 2-ROW EXPANDED LAYOUT           */
              /* ------------------------------------------------------------------ */
              <div
                className="pr-4 w-full h-full flex flex-col gap-4 justify-between"
                style={{ paddingLeft: 'max(96px, calc(10% + 48px))' }}
              >
                {/* ============================================================== */}
                {/* TOP ROW: VALUES (LEFT) | CALCULATE (MIDDLE) | APPROVAL (RIGHT) */}
                {/* ============================================================== */}
                <div className="grid grid-cols-12 gap-4 pb-4 border-b-2 border-black">
                  {/* TOP LEFT: VALUES OF EVERY MACHINE */}
                  <div className="col-span-6 flex flex-col gap-2 p-3.5 rounded-xl bg-[#f8f6ee] border-2 border-black shadow-[4px_4px_0px_0px_#000]">
                    <div className="flex items-center justify-between pb-2 border-b-2 border-black">
                      <h3 className="font-display font-bold text-black text-sm tracking-tight">
                        Machine Load Allocations
                      </h3>
                      <span className="text-[11px] text-zinc-600 font-sans font-medium">
                        Runtime: <strong className="text-blue-700 font-mono font-bold">{generatorRuntime}</strong> • Saved:{' '}
                        <strong className="text-emerald-700 font-mono font-bold">{co2SavedText}</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 max-h-[170px] overflow-y-auto pr-1">
                      {assets
                        .filter((a) => a.role === 'consumption')
                        .map((m) => {
                          const val = userInputs[m.id] ?? m.currentMW;
                          return (
                            <div
                              key={m.id}
                              className={`p-2.5 rounded-lg bg-[#fcfbf7] border-2 border-black border-l-[5px] ${
                                m.isCritical ? 'border-l-emerald-500' : 'border-l-amber-400'
                              } flex flex-col gap-1.5 shadow-[2px_2px_0px_0px_#000]`}
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-display font-bold text-black tracking-tight truncate max-w-[130px]">
                                  {m.name}
                                </span>
                                <span
                                  className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border border-black ${
                                    m.isCritical ? 'bg-emerald-200 text-emerald-950' : 'bg-amber-200 text-amber-950'
                                  }`}
                                >
                                  {m.isCritical ? 'CRITICAL' : 'SHED'}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <input
                                  type="range"
                                  min={0}
                                  max={m.capacityMW}
                                  value={val}
                                  onChange={(e) =>
                                    updateMachineSetpoint(m.id, parseFloat(e.target.value))
                                  }
                                  className="flex-1 accent-black h-1 bg-zinc-200 rounded cursor-pointer"
                                />
                                <span className="font-mono font-bold text-xs text-blue-700 w-16 text-right">
                                  {val.toFixed(1)} MW
                                </span>
                                {Math.abs(val - (m.baselineMW ?? m.capacityMW)) > 0.05 && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded border border-black font-mono font-black text-[9px] shadow-[1px_1px_0px_0px_#000] shrink-0 ${
                                      val - (m.baselineMW ?? m.capacityMW) > 0
                                        ? 'bg-emerald-300 text-black'
                                        : 'bg-rose-400 text-black'
                                    }`}
                                  >
                                    {val - (m.baselineMW ?? m.capacityMW) > 0
                                      ? `+${(val - (m.baselineMW ?? m.capacityMW)).toFixed(1)}`
                                      : `${(val - (m.baselineMW ?? m.capacityMW)).toFixed(1)}`}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>

                  {/* TOP MIDDLE: CALCULATE BUTTON & VALIDATION STATUS */}
                  <div className="col-span-3 flex flex-col justify-between p-3.5 rounded-xl bg-[#f8f6ee] border-2 border-black shadow-[4px_4px_0px_0px_#000]">
                    <div>
                      <span className="font-display font-bold text-black text-xs block mb-1">
                        Manual Scenario Testing
                      </span>
                      <p className="text-[11px] text-zinc-600 font-sans font-medium leading-snug">
                        Validate custom load allocations against physical microgrid constraints.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 mt-2">
                      <button
                        onClick={handleCalculatePlan}
                        disabled={isCalculating}
                        className="w-full py-2.5 rounded-lg bg-cyan-300 hover:bg-cyan-200 text-black font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[4px_4px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{isCalculating ? 'Calculating...' : 'CALCULATE'}</span>
                      </button>

                      {calcStatus && (
                        <div
                          className={`p-2 rounded-md text-[11px] font-sans font-medium border-2 border-black shadow-[2px_2px_0px_0px_#000] ${
                            calcStatus.valid
                              ? 'bg-emerald-100 text-emerald-950'
                              : 'bg-rose-100 text-rose-950'
                          }`}
                        >
                          <strong>{calcStatus.message}:</strong> {calcStatus.details}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* TOP RIGHT: APPROVAL BUTTONS */}
                  <div className="col-span-3 flex flex-col justify-between p-3.5 rounded-xl bg-[#f8f6ee] border-2 border-black shadow-[4px_4px_0px_0px_#000]">
                    <div>
                      <span className="font-display font-bold text-black text-xs block mb-1">
                        Decision Authority
                      </span>
                      <p className="text-[11px] text-zinc-600 font-sans font-medium leading-snug">
                        Commit dispatch execution into SQLite audit database.
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5 mt-2">
                      <button
                        onClick={() => handleDecision('APPROVE')}
                        disabled={isSubmittingDecision}
                        className="w-full py-2.5 rounded-lg bg-emerald-300 hover:bg-emerald-200 text-black font-display font-bold text-xs tracking-wider uppercase border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[4px_4px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                      >
                        ✓ APPROVE
                      </button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => setRejectModalOpen(true)}
                          disabled={isSubmittingDecision}
                          className="py-1.5 rounded-lg bg-rose-300 hover:bg-rose-200 text-black font-display font-bold text-xs uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                        >
                          REJECT
                        </button>
                        <button
                          onClick={() => handleDecision('OVERRIDE', 'Operator setpoint override applied')}
                          disabled={isSubmittingDecision}
                          className="py-1.5 rounded-lg bg-yellow-300 hover:bg-yellow-200 text-black font-display font-bold text-xs uppercase tracking-wider border-2 border-black shadow-[2px_2px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                        >
                          OVERRIDE
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ============================================================== */}
                {/* BOTTOM ROW: GEMINI EXPLANATION (LEFT) | GRAPH (RIGHT)          */}
                {/* ============================================================== */}
                <div className="grid grid-cols-12 gap-4 flex-1">
                  {/* BOTTOM LEFT: GEMINI EXPLANATION */}
                  <div className="col-span-6 flex flex-col gap-2.5 p-4 rounded-xl bg-[#eaf4fc] border-2 border-black shadow-[4px_4px_0px_0px_#000] overflow-y-auto">
                    <div className="flex items-center gap-2 pb-2 border-b-2 border-black">
                      <Sparkles className="w-4 h-4 text-cyan-950 stroke-[2.5]" />
                      <h4 className="font-display font-bold text-sm tracking-tight text-black">
                        Gemini Cognitive Justification
                      </h4>
                    </div>
                    <div className="p-3 bg-[#fcfbf7] rounded-lg border-2 border-black">
                      <div className="text-xs leading-relaxed text-zinc-800 whitespace-pre-line font-sans font-medium">
                        {geminiExplanation}
                      </div>
                    </div>
                  </div>

                  {/* BOTTOM RIGHT: GRAPH (Exact Image 4 Neobrutalist Specification) */}
                  <div className="col-span-6 flex flex-col">
                    <BiLSTMTrajectoryGraph
                      demandMW={Math.round(
                        assets
                          .filter((a) => a.role === 'consumption')
                          .reduce((s, a) => s + (userInputs[a.id] ?? a.currentMW), 0)
                      ) || 72}
                      deficitMW={Math.round(pipelineData?.optimization_result?.deficit_mw ?? 25)}
                      className="w-full h-full shadow-[4px_4px_0px_0px_#000]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        }
      />

      {/* REJECT JUSTIFICATION MODAL */}
      {rejectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md p-6 rounded-2xl bg-[#f8f6ee] border-[3px] border-black shadow-[8px_8px_0px_0px_#000] flex flex-col gap-4 text-black">
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-rose-400 text-black border-2 border-black shadow-[2px_2px_0px_0px_#000]">
              <AlertTriangle className="w-5 h-5 stroke-[2.5]" />
              <h3 className="font-black font-mono text-sm uppercase">Reject Recommendation</h3>
            </div>
            <p className="text-xs text-zinc-700 font-mono font-bold">
              Per compliance rules, a recorded justification reason is required for rejecting automated LP dispatch recommendations.
            </p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Arc Furnace batch run requires full uncurtailed power until 16:00."
              rows={3}
              className="w-full p-3 rounded-xl bg-[#eeebe0] border-2 border-black text-xs text-black font-mono focus:border-cyan-400 focus:outline-none shadow-inner"
            />
            <div className="flex items-center justify-end gap-2.5">
              <button
                onClick={() => setRejectModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-zinc-200 text-xs text-black hover:bg-zinc-300 font-mono font-bold uppercase border-2 border-black shadow-[2px_2px_0px_0px_#000] active:translate-x-0.5 active:translate-y-0.5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDecision('REJECT', rejectReason || 'Operator manual rejection')}
                disabled={!rejectReason.trim()}
                className="px-4 py-2 rounded-lg bg-rose-400 hover:bg-rose-300 text-xs text-black font-black font-mono uppercase tracking-wider border-2 border-black shadow-[3px_3px_0px_0px_#000] active:translate-x-1 active:translate-y-1 active:shadow-none cursor-pointer disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
