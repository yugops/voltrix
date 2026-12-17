import React, { useMemo, useRef, useState, useEffect } from 'react';
import { CircuitBoard, CircuitNode, CircuitConnection } from '@/components/ui/circuit-board';
import { CircuitAsset } from './CleanCircuitCanvas';
import {
  Sun,
  Wind,
  Flame,
  Zap,
  BatteryCharging,
  Thermometer,
  Gauge,
  Factory,
  Sparkles,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';

interface DynamicCircuitBoardProps {
  mode: 'NORMAL' | 'LINEAR_CRISIS' | 'SMART_PLAN';
  assets: CircuitAsset[];
  onVisualizeSmartPlan?: () => void;
  showVisualizePrompt?: boolean;
  generatorMW?: number;
  generatorRuntime?: string;
  co2SavedText?: string;
}

export const DynamicCircuitBoard: React.FC<DynamicCircuitBoardProps> = React.memo(({
  mode,
  assets,
  onVisualizeSmartPlan,
  showVisualizePrompt = false,
  generatorMW,
  generatorRuntime,
  co2SavedText,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 780, height: 600 });

  // Responsive dimensions
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const { clientWidth, clientHeight } = containerRef.current;
        if (clientWidth > 100 && clientHeight > 100) {
          setDimensions({ width: clientWidth, height: clientHeight });
        }
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const getIcon = (cat: string) => {
    switch (cat) {
      case 'solar':
        return <Sun className="w-3.5 h-3.5 text-amber-400" />;
      case 'wind':
        return <Wind className="w-3.5 h-3.5 text-cyan-300" />;
      case 'dgu':
        return <Flame className={`w-3.5 h-3.5 ${mode === 'LINEAR_CRISIS' ? 'text-red-500 animate-pulse' : 'text-orange-400'}`} />;
      case 'bess':
        return <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />;
      case 'hvac':
        return <Thermometer className="w-3.5 h-3.5 text-sky-400" />;
      case 'pumps':
        return <Gauge className="w-3.5 h-3.5 text-blue-400" />;
      case 'mill':
      case 'furnace':
        return <Factory className="w-3.5 h-3.5 text-purple-400" />;
      default:
        return <Zap className="w-3.5 h-3.5 text-cyan-400" />;
    }
  };

  const getShortName = (name: string, cat: string) => {
    if (!name) {
      if (cat === 'dgu') return 'Diesel DGU';
      if (cat === 'solar') return 'Solar PV';
      if (cat === 'wind') return 'Wind Farm';
      if (cat === 'grid') return 'Grid Intertie';
      if (cat === 'bess') return 'Battery BESS';
      return 'Machine';
    }

    // Power Generation Sources clean abbreviation
    if (cat === 'dgu') return 'Diesel DGU';

    // Clean up generic prefixes while preserving the authentic unique machine identity
    let clean = name.replace(/^(Industrial|Factory|Plant|Process|Standby|Emergency|Primary)\s+/i, '');
    if (clean.length <= 16) return clean;

    const words = clean.split(' ');
    if (words.length >= 2) {
      const candidate = `${words[0]} ${words[1]}`;
      if (candidate.length <= 16) return candidate;
    }
    return clean.slice(0, 14) + '..';
  };

  // Fixed ratio layout: The entire circuit is structured within the initial stage visible width (64% of total)
  // so NO nodes or labels are ever cut off by the comparison slider in Diagram 1!
  const { nodes, connections, circuitAreaWidth } = useMemo(() => {
    const w = dimensions.width;
    const h = dimensions.height;

    // Sized to fit comfortably inside the 68% initial stage slider opening with plenty of buffer
    const circuitAreaWidth = Math.max(460, Math.round(w * 0.64));

    const sourceAssets = assets.filter((a) => a.role === 'generation');
    const machineAssets = assets.filter((a) => a.role === 'consumption');

    const generatedNodes: CircuitNode[] = [];
    const generatedConnections: CircuitConnection[] = [];

    // Central 33kV Bus Hub Node in the center of the circuit area
    const busX = Math.round(circuitAreaWidth / 2);
    const busY = Math.round(h * 0.46);

    generatedNodes.push({
      id: 'central_bus',
      x: busX,
      y: busY,
      label: 'MAIN 33kV BUS',
      icon: <Zap className="w-4 h-4 text-cyan-300" />,
      status: mode === 'LINEAR_CRISIS' ? 'error' : 'active',
      size: 'lg',
      labelPosition: 'bottom',
    });

    // 1. Position Power Sources (Top Row) within circuitAreaWidth
    const numSources = Math.max(1, sourceAssets.length);
    const sourceStartX = 85;
    const sourceEndX = circuitAreaWidth - 85;
    const sourceSpacing = numSources > 1 ? (sourceEndX - sourceStartX) / (numSources - 1) : 0;
    const sourceY = Math.round(h * 0.18);

    sourceAssets.forEach((src, idx) => {
      const x = Math.round(sourceStartX + idx * sourceSpacing);
      const isDgu = src.category === 'dgu';
      const isHeavyCrisis = mode === 'LINEAR_CRISIS' && isDgu;

      let status: CircuitNode['status'] = 'active';
      if (isHeavyCrisis) status = 'error';
      else if (src.currentMW === 0) status = 'inactive';
      else if (mode === 'SMART_PLAN' && isDgu) status = 'processing';

      const baseMW = src.baselineMW ?? (src.category === 'dgu' ? 0 : src.capacityMW * 0.75);
      const delta = src.deltaMW !== undefined ? src.deltaMW : Number((src.currentMW - baseMW).toFixed(1));
      const hasDelta = Math.abs(delta) > 0.05;
      const deltaText = delta > 0 ? `+${delta.toFixed(delta % 1 === 0 ? 0 : 1)}` : delta.toFixed(delta % 1 === 0 ? 0 : 1);

      generatedNodes.push({
        id: src.id,
        x,
        y: sourceY,
        delta: hasDelta ? delta : undefined,
        label: (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span>{getShortName(src.name, src.category)}</span>
            <span className="text-zinc-400 font-bold">({src.currentMW.toFixed(0)} MW)</span>
            {hasDelta && (
              <span
                className={`px-1.5 py-0.5 rounded border border-black font-black text-[9px] shadow-[1px_1px_0px_0px_#000] ${
                  delta > 0 ? 'bg-emerald-400 text-black' : 'bg-rose-400 text-black animate-pulse'
                }`}
              >
                {deltaText} MW
              </span>
            )}
          </div>
        ),
        icon: getIcon(src.category),
        status,
        size: 'md',
        labelPosition: 'top',
      });

      // Connection: Source -> Central Bus
      generatedConnections.push({
        from: src.id,
        to: 'central_bus',
        animated: src.currentMW > 0,
        color: isHeavyCrisis
          ? 'rgba(239, 68, 68, 0.75)'
          : src.currentMW > 0
          ? 'rgba(6, 182, 212, 0.55)'
          : 'rgba(115, 115, 115, 0.2)',
        pulseColor: isHeavyCrisis
          ? 'rgba(239, 68, 68, 0.95)'
          : 'rgba(6, 182, 212, 0.9)',
      });
    });

    // 2. Position Machines / Loads (Bottom Row) within circuitAreaWidth
    const numMachines = Math.max(1, machineAssets.length);
    const machineStartX = 85;
    const machineEndX = circuitAreaWidth - 85;
    const machineSpacing = numMachines > 1 ? (machineEndX - machineStartX) / (numMachines - 1) : 0;
    const machineY = Math.round(h * 0.78);

    machineAssets.forEach((mach, idx) => {
      const x = Math.round(machineStartX + idx * machineSpacing);
      const isCurtailed = mach.status === 'CURTAILED' || (mode === 'SMART_PLAN' && !mach.isCritical);

      let status: CircuitNode['status'] = 'active';
      if (isCurtailed) status = 'processing';
      else if (mach.isCritical) status = 'active';

      const baseMW = mach.baselineMW ?? mach.capacityMW;
      const delta = mach.deltaMW !== undefined ? mach.deltaMW : Number((mach.currentMW - baseMW).toFixed(1));
      const hasDelta = Math.abs(delta) > 0.05;
      const deltaText = delta > 0 ? `+${delta.toFixed(delta % 1 === 0 ? 0 : 1)}` : delta.toFixed(delta % 1 === 0 ? 0 : 1);

      generatedNodes.push({
        id: mach.id,
        x,
        y: machineY,
        delta: hasDelta ? delta : undefined,
        label: (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span>{getShortName(mach.name, mach.category)}</span>
            <span className="text-zinc-400 font-bold">({mach.currentMW.toFixed(0)} MW)</span>
            {hasDelta && (
              <span
                className={`px-1.5 py-0.5 rounded border border-black font-black text-[9px] shadow-[1px_1px_0px_0px_#000] ${
                  delta > 0 ? 'bg-emerald-400 text-black' : 'bg-rose-400 text-black animate-pulse'
                }`}
              >
                {deltaText} MW
              </span>
            )}
          </div>
        ),
        icon: getIcon(mach.category),
        status,
        size: 'md',
        labelPosition: 'bottom',
      });

      // Connection: Central Bus -> Machine
      generatedConnections.push({
        from: 'central_bus',
        to: mach.id,
        animated: mach.currentMW > 0,
        color: isCurtailed
          ? 'rgba(234, 179, 8, 0.45)'
          : mach.isCritical
          ? 'rgba(16, 185, 129, 0.6)'
          : 'rgba(129, 140, 248, 0.45)',
        pulseColor: isCurtailed
          ? 'rgba(234, 179, 8, 0.85)'
          : mach.isCritical
          ? 'rgba(16, 185, 129, 0.95)'
          : 'rgba(129, 140, 248, 0.85)',
      });
    });

    return { nodes: generatedNodes, connections: generatedConnections, circuitAreaWidth };
  }, [assets, mode, dimensions.width, dimensions.height]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[660px] rounded-xl bg-[#09090b] border-2 border-black overflow-hidden shadow-[6px_6px_0px_0px_#000]"
    >
      {/* Top Status Bar - Positioned cleanly within the circuit area */}
      <div
        className="absolute top-3 left-4 z-10 flex items-center justify-between pointer-events-none pr-4"
        style={{ width: `${circuitAreaWidth}px` }}
      >
        <div
          className={`flex items-center gap-2 px-3 py-1 rounded-md border-2 border-black font-mono font-black text-[11px] tracking-wider uppercase shadow-[3px_3px_0px_0px_#000] ${
            mode === 'LINEAR_CRISIS'
              ? 'bg-rose-500 text-white'
              : mode === 'SMART_PLAN'
              ? 'bg-emerald-400 text-black'
              : 'bg-cyan-400 text-black'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full border border-black ${
              mode === 'LINEAR_CRISIS'
                ? 'bg-white animate-ping'
                : mode === 'SMART_PLAN'
                ? 'bg-black animate-pulse'
                : 'bg-black'
            }`}
          />
          <span>
            {mode === 'LINEAR_CRISIS'
              ? '⚠️ UNMANAGED LINEAR CRISIS'
              : mode === 'SMART_PLAN'
              ? '✓ SMART OPTIMAL DISPATCH'
              : 'INDUSTRIAL POWER CIRCUIT'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Changes Delta Legend */}
          <div className="hidden sm:flex items-center gap-1.5 bg-zinc-950/95 px-2.5 py-1 rounded-md border-2 border-black font-mono text-[9px] text-white shadow-[2px_2px_0px_0px_#000]">
            <span className="text-zinc-400 font-bold uppercase">Delta:</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-400 text-black font-black">+MW Up</span>
            <span className="px-1.5 py-0.5 rounded bg-rose-400 text-black font-black">-MW Shed</span>
          </div>

          <div className="flex items-center gap-2 bg-zinc-950 px-3 py-1 rounded-md border-2 border-black font-mono text-[10px] text-white shadow-[2px_2px_0px_0px_#000]">
            <span>Bus: <strong className="text-cyan-400 font-extrabold">33.0 kV</strong></span>
            <span className="text-zinc-600 font-black">•</span>
            <span>Freq: <strong className={mode === 'LINEAR_CRISIS' ? 'text-amber-400 font-extrabold' : 'text-emerald-400 font-extrabold'}>50.0 Hz</strong></span>
          </div>
        </div>
      </div>

      {/* THE CIRCUIT BOARD COMPONENT - KEPT BLACK AS REQUESTED */}
      <CircuitBoard
        nodes={nodes}
        connections={connections}
        width={dimensions.width}
        height={dimensions.height}
        showGrid={true}
        gridSize={24}
        traceWidth={2.5}
        pulseSpeed={mode === 'LINEAR_CRISIS' ? 0.9 : 2.0}
        variant="dark"
        className="w-full h-full"
      />

      {/* FLOATING ACTION PROMPT: "VISUALIZE SMART PLAN" */}
      {showVisualizePrompt && (
        <div
          className="absolute bottom-8 z-30 flex flex-col items-center gap-2 animate-in fade-in slide-in-from-bottom-4 duration-300 pointer-events-auto"
          style={{ left: `${Math.round(circuitAreaWidth / 2)}px`, transform: 'translateX(-50%)' }}
        >
          <div className="px-5 py-3 rounded-xl bg-white border-2 border-black shadow-[6px_6px_0px_0px_#000] flex items-center gap-4">
            <div className="w-8 h-8 rounded-lg bg-cyan-300 border-2 border-black flex items-center justify-center text-black shadow-[2px_2px_0px_0px_#000]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-black text-black font-mono uppercase tracking-wide">
                BiLSTM & LP Optimizer Smart Plan Ready
              </p>
              <p className="text-[11px] text-zinc-700 font-medium">
                Throttles generator fuel drain, protects critical furnace & mill, saves CO2.
              </p>
            </div>
            <button
              onClick={onVisualizeSmartPlan}
              className="ml-2 px-4 py-2.5 rounded-lg bg-yellow-300 hover:bg-yellow-200 text-black font-black font-mono text-xs tracking-wider uppercase flex items-center gap-1.5 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[5px_5px_0px_0px_#000] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer shrink-0"
            >
              <span>VISUALIZE SMART PLAN</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
            </button>
          </div>
        </div>
      )}

      {/* CRISIS BANNER WHEN IN LINEAR SPREAD */}
      {mode === 'LINEAR_CRISIS' && !showVisualizePrompt && (
        <div
          className="absolute bottom-4 left-4 z-20 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-400 text-black font-mono text-xs border-2 border-black shadow-[4px_4px_0px_0px_#000]"
          style={{ maxWidth: `${circuitAreaWidth - 32}px` }}
        >
          <AlertTriangle className="w-4 h-4 text-black shrink-0 stroke-[2.5]" />
          <span className="truncate text-black font-extrabold">
            <strong className="uppercase">UNMANAGED LINEAR SPREAD:</strong> DGU at {(generatorMW ?? 45).toFixed(1)} MW • {generatorRuntime || 'Critical fuel drain'}
          </span>
        </div>
      )}

      {/* SUCCESS BANNER WHEN IN SMART PLAN */}
      {mode === 'SMART_PLAN' && (
        <div
          className="absolute bottom-4 left-4 z-20 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-300 text-black font-mono text-xs border-2 border-black shadow-[4px_4px_0px_0px_#000]"
          style={{ maxWidth: `${circuitAreaWidth - 32}px` }}
        >
          <CheckCircle2 className="w-4 h-4 text-black shrink-0 stroke-[2.5]" />
          <span className="truncate font-extrabold">
            <strong className="uppercase">VOLTRIX SMART DISPATCH:</strong> DGU optimal {(generatorMW ?? 12).toFixed(1)} MW • Runtime {generatorRuntime || 'Extended'} • {co2SavedText || 'Saved CO2'}
          </span>
        </div>
      )}
    </div>
  );
});

DynamicCircuitBoard.displayName = 'DynamicCircuitBoard';
export default DynamicCircuitBoard;
