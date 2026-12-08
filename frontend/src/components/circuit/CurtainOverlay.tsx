import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Activity,
  Zap,
  Leaf,
  Flame,
  Cpu,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Clock,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  X,
  Layers,
  ArrowRight,
  TrendingDown,
  RotateCcw,
  Sliders,
  Info,
} from 'lucide-react';
import { PlanMetrics, DynamicPipelineResponse } from '@/lib/api';

export type CurtainSection =
  | 'current_state'
  | 'forecast'
  | 'deficit'
  | 'recommendation'
  | 'why_this_plan'
  | 'alternatives'
  | 'operator_decision';

interface CurtainOverlayProps {
  isOpen: boolean;
  openProgress: number; // 0.0 to 1.0 (where 1.0 is max open up to (1 - minCircuitPeek))
  onProgressChange: (progress: number) => void;
  onClose: () => void;
  pipelineData: DynamicPipelineResponse | null;
  activeSection: CurtainSection;
  onSectionChange: (section: CurtainSection) => void;
  userPlanMetrics?: PlanMetrics | null;
  onCalculateUserPlan: (alloc: { hvac_mw: number; pumps_mw: number; rolling_mw: number; dgu_mw: number }) => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
  onOverride: (alloc: { hvac_mw: number; pumps_mw: number; rolling_mw: number; dgu_mw: number }, reason: string) => void;
  decisionStatus: 'pending' | 'approved' | 'rejected' | 'overridden';
}

export const CurtainOverlay: React.FC<CurtainOverlayProps> = ({
  isOpen,
  openProgress,
  onProgressChange,
  onClose,
  pipelineData,
  activeSection,
  onSectionChange,
  userPlanMetrics,
  onCalculateUserPlan,
  onApprove,
  onReject,
  onOverride,
  decisionStatus,
}) => {
  const minCircuitPeek = 0.08; // 8% of viewport width permanently visible on left
  const maxCurtainFraction = 1.0 - minCircuitPeek; // Max 92% width

  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartProgressRef = useRef(0);

  // Manual allocation input state for "YOUR PLAN"
  const [manualHvac, setManualHvac] = useState<number>(10.0);
  const [manualPumps, setManualPumps] = useState<number>(10.0);
  const [manualRolling, setManualRolling] = useState<number>(0.0);
  const [manualDgu, setManualDgu] = useState<number>(20.0);

  // Rejection & Override dialog inputs
  const [rejectReason, setRejectReason] = useState<string>('');
  const [showRejectBox, setShowRejectBox] = useState<boolean>(false);
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [showOverrideBox, setShowOverrideBox] = useState<boolean>(false);

  // Synchronize manual inputs with default recommendation on load
  useEffect(() => {
    if (pipelineData?.optimization_result?.allocation) {
      const a = pipelineData.optimization_result.allocation;
      setManualHvac(a.hvac_mw);
      setManualPumps(a.pumps_mw);
      setManualRolling(a.rolling_mw);
      setManualDgu(a.dgu_mw);
    }
  }, [pipelineData?.recommendation_id]);

  // Handle Dragging
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    dragStartXRef.current = e.clientX;
    dragStartProgressRef.current = openProgress;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [openProgress]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDraggingRef.current) return;
    const windowWidth = window.innerWidth;
    const deltaX = dragStartXRef.current - e.clientX; // Moving left increases openProgress
    const deltaProgress = deltaX / windowWidth;
    const newProgress = Math.max(0.0, Math.min(maxCurtainFraction, dragStartProgressRef.current + deltaProgress));
    onProgressChange(newProgress);
  }, [maxCurtainFraction, onProgressChange]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  }, []);

  const currentWidthPercent = openProgress * 100;
  const isCurtainVisible = openProgress > 0.01;

  if (!isCurtainVisible && !isOpen) {
    return null;
  }

  // Navigation Items
  const navTabs: Array<{ id: CurtainSection; label: string; icon: React.ReactNode }> = [
    { id: 'current_state', label: '1. Current State', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'forecast', label: '2. Forecast', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'deficit', label: '3. Deficit', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
    { id: 'recommendation', label: '4. Recommendation', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'why_this_plan', label: '5. Why This Plan', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'alternatives', label: '6. Alternatives', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'operator_decision', label: '7. Decision & Audit', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  ];

  const opt = pipelineData?.optimization_result;
  const def = pipelineData?.deficit_analysis;
  const fc = pipelineData?.forecast;
  const alts = pipelineData?.alternative_plans;
  const pl = pipelineData?.plant_state;

  return (
    <div
      className="curtain-container fixed top-0 bottom-0 right-0 z-40 flex select-none pointer-events-auto transition-[width] ease-out duration-100"
      style={{
        width: `${currentWidthPercent}%`,
        maxWidth: `${maxCurtainFraction * 100}%`,
        willChange: 'width',
      }}
    >
      {/* ------------------------------------------------------------- */}
      {/* 1. PHYSICAL DRAG HANDLE (Left Edge) */}
      {/* ------------------------------------------------------------- */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="curtain-handle-edge w-5 h-full cursor-ew-resize flex flex-col items-center justify-center bg-zinc-900 border-l border-r border-zinc-700/80 hover:bg-cyan-950/60 active:bg-cyan-900 transition-colors shadow-[-16px_0_40px_rgba(0,0,0,0.9),-2px_0_0_rgba(6,182,212,0.5)] group z-50 shrink-0"
        title="Drag left to pull curtain across circuit. Drag right to close."
      >
        {/* Grip indicator */}
        <div className="flex flex-col items-center gap-1.5 py-4">
          <div className="w-1 h-8 rounded-full bg-zinc-600 group-hover:bg-cyan-400 transition-colors" />
          <GripVertical className="w-3.5 h-3.5 text-zinc-500 group-hover:text-cyan-400" />
          <div className="w-1 h-8 rounded-full bg-zinc-600 group-hover:bg-cyan-400 transition-colors" />
        </div>

        {/* Quick expand/collapse chevron button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (openProgress > 0.4) {
              onProgressChange(0.0);
            } else {
              onProgressChange(0.65);
            }
          }}
          className="mt-4 p-1 rounded-md bg-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-700"
        >
          {openProgress > 0.4 ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2. SOLID CURTAIN BODY (Covers Circuit underneath) */}
      {/* ------------------------------------------------------------- */}
      <div className="curtain-body flex-1 h-full bg-zinc-950/95 backdrop-blur-2xl border-l border-zinc-800/80 flex flex-col overflow-hidden text-white font-sans shadow-2xl">
        
        {/* Curtain Top Navigation Bar */}
        <div className="px-5 py-3 border-b border-zinc-800/80 bg-zinc-900/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white flex items-center gap-2">
              VOLTRIX Intelligence Surface
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800 text-cyan-300">
                Curtain Overlay
              </span>
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-zinc-400 hidden sm:inline">
              Circuit Peek: {Math.round(minCircuitPeek * 100)}% Left
            </span>
            <button
              onClick={() => onProgressChange(0.0)}
              className="p-1 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
              title="Close curtain"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="px-4 py-2.5 border-b-2 border-black bg-zinc-950 flex items-center gap-1.5 overflow-x-auto shrink-0 scrollbar-none">
          {navTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => onSectionChange(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap border-2 border-black cursor-pointer ${
                activeSection === tab.id
                  ? 'bg-yellow-400 text-black shadow-[2px_2px_0px_0px_#000] translate-x-[-1px] translate-y-[-1px]'
                  : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 shadow-[1px_1px_0px_0px_#000]'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Main Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* SECTION 1: CURRENT STATE */}
          {activeSection === 'current_state' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h4 className="text-sm font-bold font-mono text-white flex items-center gap-2">
                    <Activity className="w-4 h-4 text-cyan-400" />
                    LIVE PLANT ENERGY STATE & TELEMETRY
                  </h4>
                  <p className="text-xs text-zinc-400">Current balance synthesized from plant sources and active loads.</p>
                </div>
                <span className="text-xs font-mono px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                  {pl ? `Total Demand: ${pl.demand_mw.toFixed(1)} MW` : 'Telemetry Synchronized'}
                </span>
              </div>

              {pl && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">Solar Generation</span>
                    <div className="text-lg font-mono font-bold text-amber-400">{pl.solar_mw.toFixed(1)} MW</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">Wind Generation</span>
                    <div className="text-lg font-mono font-bold text-teal-400">{pl.wind_mw.toFixed(1)} MW</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">Grid Import (Cap: {pl.grid_import_limit_mw} MW)</span>
                    <div className="text-lg font-mono font-bold text-blue-400">{pl.grid_import_mw.toFixed(1)} MW</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">DGU Standby Capacity</span>
                    <div className="text-lg font-mono font-bold text-purple-400">{pl.dgu_available_mw.toFixed(1)} MW</div>
                  </div>
                </div>
              )}

              {/* Machine Shedding Capacity Limits */}
              {pl && (
                <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-3">
                  <h5 className="text-xs font-mono font-bold text-zinc-300 uppercase">Machine Shedding Limits & Critical Load</h5>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                    <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
                      <span className="text-zinc-500">HVAC Shed Cap</span>
                      <div className="font-bold text-zinc-200">{pl.hvac_shed_capacity_mw.toFixed(1)} MW</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
                      <span className="text-zinc-500">Pumps Shed Cap</span>
                      <div className="font-bold text-zinc-200">{pl.pump_shed_capacity_mw.toFixed(1)} MW</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800">
                      <span className="text-zinc-500">Rolling Mill Cap</span>
                      <div className="font-bold text-zinc-200">{pl.rolling_mill_shed_capacity_mw.toFixed(1)} MW</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-900/60">
                      <span className="text-red-400">Critical Process Load</span>
                      <div className="font-bold text-red-300">{pl.critical_process_load_mw.toFixed(1)} MW (Guaranteed)</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: FORECAST */}
          {activeSection === 'forecast' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h4 className="text-sm font-bold font-mono text-white flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-cyan-400" />
                    BiLSTM SHORT-HORIZON PROBABILISTIC FORECAST
                  </h4>
                  <p className="text-xs text-zinc-400">Quantile neural network predictions (P10 / P50 / P90) over 15-minute horizon.</p>
                </div>
                <span className="text-xs font-mono px-2.5 py-1 rounded bg-cyan-950 border border-cyan-800 text-cyan-300">
                  {fc?.is_fallback ? 'Fallback Persistence Model' : 'BiLSTM Quantile Model v1.0'}
                </span>
              </div>

              {fc?.forecasts && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {fc.forecasts.map((pt) => (
                    <div key={pt.horizon_minutes} className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 flex flex-col gap-2 font-mono">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-cyan-400">+{pt.horizon_minutes} Minutes</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded ${pt.delta_p50_mw < 0 ? 'bg-red-950 text-red-400' : 'bg-emerald-950 text-emerald-400'}`}>
                          {pt.delta_p50_mw > 0 ? `+${pt.delta_p50_mw}` : pt.delta_p50_mw} MW
                        </span>
                      </div>
                      <div className="text-xl font-bold text-white">{pt.p50_mw.toFixed(1)} MW <span className="text-xs text-zinc-400">(P50)</span></div>
                      <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1 border-t border-zinc-800">
                        <span>P10: <strong className="text-zinc-300">{pt.p10_mw.toFixed(1)} MW</strong></span>
                        <span>P90: <strong className="text-zinc-300">{pt.p90_mw.toFixed(1)} MW</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: DEFICIT */}
          {activeSection === 'deficit' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h4 className="text-sm font-bold font-mono text-white flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    DEFICIT ANALYSIS & SHORTFALL QUANTIFICATION
                  </h4>
                  <p className="text-xs text-zinc-400">Net load calculation after grid import limit constraint.</p>
                </div>
                <span className={`text-xs font-mono px-2.5 py-1 rounded font-bold uppercase ${
                  def?.has_alert ? 'bg-amber-950 border border-amber-800 text-amber-300' : 'bg-emerald-950 border border-emerald-800 text-emerald-300'
                }`}>
                  {def?.has_alert ? 'DEFICIT DETECTED' : 'SUPPLY IN BALANCE'}
                </span>
              </div>

              {def && (
                <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col gap-4 font-mono">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-zinc-300">Anticipated 15-Minute Shortfall:</span>
                    <span className="text-2xl font-bold text-amber-400">{def.deficit_at_15min_mw.toFixed(1)} MW</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800 text-center text-xs">
                    <div className="p-2 rounded-lg bg-zinc-950">
                      <span className="text-zinc-500">P10 Deficit</span>
                      <div className="font-bold text-white">{def.quantiles_at_15min?.p10_deficit_mw?.toFixed(1) ?? '—'} MW</div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-950 border border-amber-900/40">
                      <span className="text-amber-400 font-semibold">P50 Deficit (Expected)</span>
                      <div className="font-bold text-amber-300">{def.quantiles_at_15min?.p50_deficit_mw?.toFixed(1) ?? '—'} MW</div>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-950">
                      <span className="text-zinc-500">P90 Deficit</span>
                      <div className="font-bold text-white">{def.quantiles_at_15min?.p90_deficit_mw?.toFixed(1) ?? '—'} MW</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 4: VOLTRIX RECOMMENDATION */}
          {activeSection === 'recommendation' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h4 className="text-sm font-bold font-mono text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    VOLTRIX OPTIMAL LP DISPATCH RECOMMENDATION
                  </h4>
                  <p className="text-xs text-zinc-400">Deterministic linear programming dispatch covering the predicted shortfall.</p>
                </div>
                <span className={`text-xs font-mono px-2.5 py-1 rounded font-bold uppercase ${
                  opt?.status === 'optimal'
                    ? 'bg-emerald-950 border border-emerald-800 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}>
                  {opt?.status ?? 'CALCULATED'}
                </span>
              </div>

              {opt?.allocation && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] text-zinc-400 uppercase">HVAC Shed</span>
                    <div className="text-lg font-bold text-cyan-400">{opt.allocation.hvac_mw.toFixed(1)} MW</div>
                    <span className="text-[10px] text-zinc-500">Cheapest buffer</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] text-zinc-400 uppercase">Pumps Shed</span>
                    <div className="text-lg font-bold text-cyan-400">{opt.allocation.pumps_mw.toFixed(1)} MW</div>
                    <span className="text-[10px] text-zinc-500">Hydraulic buffer</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] text-zinc-400 uppercase">Rolling Mill Shed</span>
                    <div className="text-lg font-bold text-cyan-400">{opt.allocation.rolling_mw.toFixed(1)} MW</div>
                    <span className="text-[10px] text-zinc-500">Heavy stand stand-down</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className="text-[10px] text-zinc-400 uppercase">DGU Dispatch</span>
                    <div className="text-lg font-bold text-purple-400">{opt.allocation.dgu_mw.toFixed(1)} MW</div>
                    <span className="text-[10px] text-zinc-500">Genset dispatch</span>
                  </div>
                </div>
              )}

              {/* Numerical Verified Summary */}
              {opt && (
                <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-2 font-mono text-xs">
                  <div className="flex items-center justify-between text-zinc-300">
                    <span>Total Shortfall Covered:</span>
                    <strong className="text-emerald-400">{opt.total_covered_mw.toFixed(1)} MW / {opt.deficit_mw.toFixed(1)} MW</strong>
                  </div>
                  <div className="flex items-center justify-between text-zinc-300">
                    <span>Financial Operating Cost:</span>
                    <strong className="text-white">${opt.financial_cost_per_hour.toLocaleString()}/h</strong>
                  </div>
                  <div className="flex items-center justify-between text-zinc-300">
                    <span>Carbon Emissions:</span>
                    <strong className="text-amber-400">{opt.carbon_kg_per_hour.toLocaleString()} kg CO2/h</strong>
                  </div>
                  <div className="flex items-center justify-between text-zinc-300">
                    <span>Policy Beta (ESG Weight):</span>
                    <strong className="text-cyan-400">β = {opt.beta}</strong>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 5: WHY THIS PLAN (GEMINI EXPLANATION) */}
          {activeSection === 'why_this_plan' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h4 className="text-sm font-bold font-mono text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-cyan-400" />
                    GEMINI COGNITIVE EXPLANATION
                  </h4>
                  <p className="text-xs text-zinc-400">Explanatory layer strictly bounded by authoritative solver numbers.</p>
                </div>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                  pipelineData?.is_gemini_fallback ? 'bg-amber-950 text-amber-300 border border-amber-800' : 'bg-cyan-950 text-cyan-300 border border-cyan-800'
                }`}>
                  {pipelineData?.is_gemini_fallback ? 'Deterministic Fallback' : 'Gemini 1.5 Flash Verified'}
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 leading-relaxed font-sans text-sm text-zinc-200 whitespace-pre-wrap shadow-inner">
                {pipelineData?.explanation || 'No explanation generated yet. Run Auto Demo or press Calculate.'}
              </div>

              <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-800/40 flex items-start gap-2.5 text-xs text-cyan-200">
                <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <p>
                  <strong>Guardrail Notice:</strong> The cognitive layer cannot alter numeric setpoints, violate machine bounds, or bypass the critical process load guarantee. All numbers shown originate from the LP solver.
                </p>
              </div>
            </div>
          )}

          {/* SECTION 6: ALTERNATIVES & USER PLAN (SECTIONS 37-39) */}
          {activeSection === 'alternatives' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h4 className="text-sm font-bold font-mono text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-cyan-400" />
                    DETERMINISTIC ALTERNATIVE PLANS & COMPARISON
                  </h4>
                  <p className="text-xs text-zinc-400">Compare LP Optimum against Greedy merit-order baseline, Generator-heavy plan, and your custom plan.</p>
                </div>
              </div>

              {/* Comparative Table */}
              {alts && (
                <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/60 font-mono text-xs">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-zinc-800 bg-zinc-950 text-zinc-400">
                        <th className="py-2.5 px-3">Plan Option</th>
                        <th className="py-2.5 px-3">HVAC / Pump / Mill</th>
                        <th className="py-2.5 px-3">Generator</th>
                        <th className="py-2.5 px-3">Cost ($/h)</th>
                        <th className="py-2.5 px-3">CO2 (kg/h)</th>
                        <th className="py-2.5 px-3">Runtime</th>
                        <th className="py-2.5 px-3">Feasibility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/80">
                      {/* 1. VOLTRIX LP */}
                      <tr className="hover:bg-zinc-800/40 bg-cyan-950/20 font-semibold text-white">
                        <td className="py-3 px-3 flex items-center gap-1.5 text-cyan-300">
                          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                          {alts.voltrix_lp.name}
                        </td>
                        <td className="py-3 px-3">
                          {alts.voltrix_lp.allocation.hvac_mw} / {alts.voltrix_lp.allocation.pumps_mw} / {alts.voltrix_lp.allocation.rolling_mw} MW
                        </td>
                        <td className="py-3 px-3 text-purple-300">{alts.voltrix_lp.allocation.dgu_mw} MW</td>
                        <td className="py-3 px-3 font-bold text-emerald-400">${alts.voltrix_lp.financial_cost_per_hour.toLocaleString()}</td>
                        <td className="py-3 px-3 text-amber-300">{alts.voltrix_lp.carbon_kg_per_hour} kg</td>
                        <td className="py-3 px-3">{alts.voltrix_lp.generator_runtime_minutes} min</td>
                        <td className="py-3 px-3">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 text-[10px]">
                            OPTIMAL
                          </span>
                        </td>
                      </tr>

                      {/* 2. GREEDY BASELINE */}
                      <tr className="hover:bg-zinc-800/40 text-zinc-300">
                        <td className="py-3 px-3 text-zinc-200">{alts.greedy_merit_order.name}</td>
                        <td className="py-3 px-3">
                          {alts.greedy_merit_order.allocation.hvac_mw} / {alts.greedy_merit_order.allocation.pumps_mw} / {alts.greedy_merit_order.allocation.rolling_mw} MW
                        </td>
                        <td className="py-3 px-3">{alts.greedy_merit_order.allocation.dgu_mw} MW</td>
                        <td className="py-3 px-3">${alts.greedy_merit_order.financial_cost_per_hour.toLocaleString()}</td>
                        <td className="py-3 px-3">{alts.greedy_merit_order.carbon_kg_per_hour} kg</td>
                        <td className="py-3 px-3">{alts.greedy_merit_order.generator_runtime_minutes} min</td>
                        <td className="py-3 px-3">
                          <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px]">FEASIBLE</span>
                        </td>
                      </tr>

                      {/* 3. GENERATOR HEAVY */}
                      <tr className="hover:bg-zinc-800/40 text-zinc-300">
                        <td className="py-3 px-3 text-zinc-200">{alts.generator_heavy.name}</td>
                        <td className="py-3 px-3">
                          {alts.generator_heavy.allocation.hvac_mw} / {alts.generator_heavy.allocation.pumps_mw} / {alts.generator_heavy.allocation.rolling_mw} MW
                        </td>
                        <td className="py-3 px-3 text-purple-300 font-bold">{alts.generator_heavy.allocation.dgu_mw} MW</td>
                        <td className="py-3 px-3">${alts.generator_heavy.financial_cost_per_hour.toLocaleString()}</td>
                        <td className="py-3 px-3 text-amber-400 font-bold">{alts.generator_heavy.carbon_kg_per_hour} kg</td>
                        <td className="py-3 px-3">{alts.generator_heavy.generator_runtime_minutes} min</td>
                        <td className="py-3 px-3">
                          <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px]">FEASIBLE</span>
                        </td>
                      </tr>

                      {/* 4. USER PLAN */}
                      {userPlanMetrics && (
                        <tr className="hover:bg-zinc-800/40 bg-purple-950/20 text-white font-semibold">
                          <td className="py-3 px-3 text-purple-300">YOUR PLAN</td>
                          <td className="py-3 px-3">
                            {userPlanMetrics.allocation.hvac_mw} / {userPlanMetrics.allocation.pumps_mw} / {userPlanMetrics.allocation.rolling_mw} MW
                          </td>
                          <td className="py-3 px-3">{userPlanMetrics.allocation.dgu_mw} MW</td>
                          <td className="py-3 px-3">${userPlanMetrics.financial_cost_per_hour.toLocaleString()}</td>
                          <td className="py-3 px-3">{userPlanMetrics.carbon_kg_per_hour} kg</td>
                          <td className="py-3 px-3">{userPlanMetrics.generator_runtime_minutes} min</td>
                          <td className="py-3 px-3">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                              userPlanMetrics.is_feasible
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                : 'bg-red-950 text-red-300 border border-red-800'
                            }`}>
                              {userPlanMetrics.is_feasible ? 'VALID' : 'VIOLATION'}
                            </span>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* USER'S OWN PLAN CONFIGURATION (Section 35) */}
              <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h5 className="text-xs font-mono font-bold text-white uppercase flex items-center gap-2">
                      <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                      Configure Your Custom Dispatch Plan
                    </h5>
                    <p className="text-[11px] text-zinc-400">Manual allocation inputs. Press [ CALCULATE ] to authoritatively verify feasibility and metrics.</p>
                  </div>
                  <button
                    onClick={() => onCalculateUserPlan({ hvac_mw: manualHvac, pumps_mw: manualPumps, rolling_mw: manualRolling, dgu_mw: manualDgu })}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-black font-mono font-bold text-xs hover:brightness-110 active:scale-95 transition-all shadow-lg"
                  >
                    CALCULATE
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col gap-1.5">
                    <label className="text-zinc-400">HVAC Shed (MW)</label>
                    <input
                      type="number"
                      value={manualHvac}
                      onChange={(e) => setManualHvac(Number(e.target.value))}
                      className="bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-white font-bold"
                    />
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col gap-1.5">
                    <label className="text-zinc-400">Pumps Shed (MW)</label>
                    <input
                      type="number"
                      value={manualPumps}
                      onChange={(e) => setManualPumps(Number(e.target.value))}
                      className="bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-white font-bold"
                    />
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col gap-1.5">
                    <label className="text-zinc-400">Rolling Mill Shed (MW)</label>
                    <input
                      type="number"
                      value={manualRolling}
                      onChange={(e) => setManualRolling(Number(e.target.value))}
                      className="bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-white font-bold"
                    />
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col gap-1.5">
                    <label className="text-zinc-400">Generator Dispatch (MW)</label>
                    <input
                      type="number"
                      value={manualDgu}
                      onChange={(e) => setManualDgu(Number(e.target.value))}
                      className="bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-white font-bold"
                    />
                  </div>
                </div>

                {userPlanMetrics?.violations && userPlanMetrics.violations.length > 0 && (
                  <div className="p-3 rounded-xl bg-red-950/50 border border-red-800/80 text-xs text-red-300 space-y-1">
                    <strong className="block">Constraint Violations Detected:</strong>
                    {userPlanMetrics.violations.map((v, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span>{v}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 7: OPERATOR DECISION & AUDIT (SECTIONS 44-47) */}
          {activeSection === 'operator_decision' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h4 className="text-sm font-bold font-mono text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    OPERATOR DECISION WORKFLOW & IMMUTABLE AUDIT LOG
                  </h4>
                  <p className="text-xs text-zinc-400">Human-in-the-loop actuation gate. The system never autonomously dispatches without operator approval.</p>
                </div>
                <span className={`text-xs font-mono px-3 py-1 rounded-full font-bold uppercase ${
                  decisionStatus === 'approved'
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                    : decisionStatus === 'rejected'
                    ? 'bg-red-950 text-red-300 border border-red-800'
                    : decisionStatus === 'overridden'
                    ? 'bg-purple-950 text-purple-300 border border-purple-800'
                    : 'bg-zinc-800 text-zinc-400'
                }`}>
                  Status: {decisionStatus}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="p-5 rounded-2xl bg-zinc-900 border-2 border-black shadow-[4px_4px_0px_0px_#000] flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h5 className="text-sm font-black font-mono uppercase text-white">Approve VOLTRIX Recommended Plan?</h5>
                  <p className="text-xs text-zinc-300 font-mono mt-0.5">
                    Dispatches {opt?.total_covered_mw.toFixed(1) ?? '40.0'} MW to cover deficit at ${opt?.financial_cost_per_hour.toLocaleString() ?? '6,340'}/h.
                  </p>
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <button
                    onClick={onApprove}
                    disabled={decisionStatus === 'approved'}
                    className="flex-1 sm:flex-none px-5 py-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-black font-mono font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                    APPROVE
                  </button>

                  <button
                    onClick={() => setShowRejectBox(!showRejectBox)}
                    className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-mono font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4 stroke-[2.5]" />
                    REJECT
                  </button>

                  <button
                    onClick={() => setShowOverrideBox(!showOverrideBox)}
                    className="flex-1 sm:flex-none px-4 py-2.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-black font-mono font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer"
                  >
                    <Sliders className="w-4 h-4 stroke-[2.5]" />
                    OVERRIDE
                  </button>
                </div>
              </div>

              {/* Rejection Justification Modal Box */}
              {showRejectBox && (
                <div className="p-4 rounded-xl bg-red-950/30 border border-red-900/60 space-y-3 font-mono">
                  <label className="text-xs text-red-200 font-bold block">
                    Mandatory Justification for Recommendation Rejection:
                  </label>
                  <textarea
                    rows={2}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g. Current furnace metallurgy cannot tolerate quench pump delay..."
                    className="w-full rounded-lg bg-zinc-900 border border-red-800/80 p-2.5 text-xs text-white placeholder-zinc-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setShowRejectBox(false)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-400 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        if (!rejectReason.trim()) return alert('A justification reason is required for rejection.');
                        onReject(rejectReason);
                        setShowRejectBox(false);
                      }}
                      className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-xs"
                    >
                      Confirm Rejection
                    </button>
                  </div>
                </div>
              )}

              {/* Override Justification Modal Box */}
              {showOverrideBox && (
                <div className="p-4 rounded-xl bg-purple-950/30 border border-purple-900/60 space-y-3 font-mono">
                  <label className="text-xs text-purple-200 font-bold block">
                    Mandatory Justification for Operator Override:
                  </label>
                  <textarea
                    rows={2}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="e.g. Dispatched diesel generator to preserve rolling mill run scheduled for shift handoff..."
                    className="w-full rounded-lg bg-zinc-900 border border-purple-800/80 p-2.5 text-xs text-white placeholder-zinc-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setShowOverrideBox(false)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-400 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        if (!overrideReason.trim()) return alert('A justification reason is required for override.');
                        onOverride(
                          { hvac_mw: manualHvac, pumps_mw: manualPumps, rolling_mw: manualRolling, dgu_mw: manualDgu },
                          overrideReason
                        );
                        setShowOverrideBox(false);
                      }}
                      className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs"
                    >
                      Confirm & Commit Override
                    </button>
                  </div>
                </div>
              )}

              {/* Status Message */}
              {decisionStatus === 'approved' && (
                <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800 text-xs font-mono text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>DECISION APPROVED — Actuation verified and recorded in SQLite audit ledger. Plant circuit updated.</span>
                </div>
              )}

              {decisionStatus === 'rejected' && (
                <div className="p-4 rounded-xl bg-red-950/40 border border-red-800 text-xs font-mono text-red-300 flex items-center gap-2">
                  <X className="w-5 h-5 text-red-400 shrink-0" />
                  <span>RECOMMENDATION REJECTED — Rejection reason recorded in audit log. Plant remains in default operational mode.</span>
                </div>
              )}

              {decisionStatus === 'overridden' && (
                <div className="p-4 rounded-xl bg-purple-950/40 border border-purple-800 text-xs font-mono text-purple-300 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-purple-400 shrink-0" />
                  <span>OVERRIDE VALID — Operator allocation passed hard physical constraints and was committed to SQLite audit log.</span>
                </div>
              )}
            </div>
          )}

        </div>

      </div>
    </div>
  );
};
