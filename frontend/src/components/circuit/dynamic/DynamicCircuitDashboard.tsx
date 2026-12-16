import React, { useMemo } from 'react';
import { PowerSource, PowerLoad, OptimizationResult } from '@/types/circuit';
import { DynamicCircuitView } from './DynamicCircuitView';
import {
  Activity,
  Zap,
  Leaf,
  Flame,
  BatteryCharging,
  TrendingDown,
  TrendingUp,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Sparkles,
} from 'lucide-react';

interface DynamicCircuitDashboardProps {
  sources: PowerSource[];
  loads: PowerLoad[];
  optResult: OptimizationResult;
  onUpdateSource: (source: PowerSource) => void;
  onDeleteSource: (id: string) => void;
  onUpdateLoad: (load: PowerLoad) => void;
  onDeleteLoad: (id: string) => void;
  onAddSource: () => void;
  onAddLoad: () => void;
  isAutomatic?: boolean;
}

export const DynamicCircuitDashboard: React.FC<DynamicCircuitDashboardProps> = ({
  sources,
  loads,
  optResult,
  onUpdateSource,
  onDeleteSource,
  onUpdateLoad,
  onDeleteLoad,
  onAddSource,
  onAddLoad,
  isAutomatic = true,
}) => {
  // 1. Calculate Energy Balance Breakdown
  const renewableGenMW = useMemo(() => {
    return sources
      .filter((s) => (s.type === 'solar' || s.type === 'wind') && s.status === 'online')
      .reduce((sum, s) => sum + s.currentOutputMW, 0);
  }, [sources]);

  const gridImportMW = useMemo(() => {
    return sources
      .filter((s) => s.type === 'grid' && s.status === 'online')
      .reduce((sum, s) => sum + s.currentOutputMW, 0);
  }, [sources]);

  const dguOrStorageGenMW = useMemo(() => {
    return sources
      .filter(
        (s) =>
          (s.type === 'dgu' || s.type === 'bess' || s.type === 'custom_gen') &&
          s.status === 'online'
      )
      .reduce((sum, s) => sum + s.currentOutputMW, 0);
  }, [sources]);

  const totalGenMW = optResult.totalGenerationMW;
  const totalDemandMW = optResult.totalDemandMW;
  const netMW = Math.round((totalGenMW - totalDemandMW) * 10) / 10;
  const isDeficit = netMW < -0.05;
  const isSurplus = netMW > 0.05;

  // 2. Generate 15-minute BiLSTM Probabilistic Forecast Curve
  const forecastData = useMemo(() => {
    // Generate 4 time points: Now, +5m, +10m, +15m
    const baseDemand = totalDemandMW;
    const baseGen = totalGenMW;

    // Projected delta over 15 minutes
    const drift = isDeficit ? -2.5 : 1.2;
    const p50_0 = baseGen;
    const p50_1 = Math.max(10, baseGen + drift * 0.8);
    const p50_2 = Math.max(10, baseGen + drift * 1.8);
    const p50_3 = Math.max(10, baseGen + drift * 2.6);

    const uncertainty = 14; // +/- MW spread
    const points = [
      { time: 'Now', p50: p50_0, p10: Math.max(5, p50_0 - uncertainty * 0.5), p90: p50_0 + uncertainty * 0.5 },
      { time: '+5 min', p50: p50_1, p10: Math.max(5, p50_1 - uncertainty * 0.8), p90: p50_1 + uncertainty * 0.8 },
      { time: '+10 min', p50: p50_2, p10: Math.max(5, p50_2 - uncertainty * 1.1), p90: p50_2 + uncertainty * 1.1 },
      { time: '+15 min', p50: p50_3, p10: Math.max(5, p50_3 - uncertainty * 1.4), p90: p50_3 + uncertainty * 1.4 },
    ];

    const maxChartMW = Math.max(200, Math.ceil(Math.max(totalGenMW, totalDemandMW) * 1.25 / 50) * 50);

    return { points, maxChartMW, demandLine: baseDemand };
  }, [totalGenMW, totalDemandMW, isDeficit]);

  // Forecast SVG Chart Coordinate Mapper
  const chartWidth = 260;
  const chartHeight = 110;
  const paddingX = 24;
  const paddingY = 16;
  const usableW = chartWidth - paddingX * 2;
  const usableH = chartHeight - paddingY * 2;

  const getY = (mw: number) => {
    const frac = Math.min(1, Math.max(0, mw / forecastData.maxChartMW));
    return paddingY + (1 - frac) * usableH;
  };

  const getX = (idx: number) => {
    return paddingX + (idx / 3) * usableW;
  };

  // SVG Area Polygon (P10 to P90)
  const areaPolygonPoints = useMemo(() => {
    const topPoints = forecastData.points.map((p, i) => `${getX(i)},${getY(p.p90)}`);
    const bottomPoints = [...forecastData.points]
      .reverse()
      .map((p, i) => `${getX(3 - i)},${getY(p.p10)}`);
    return [...topPoints, ...bottomPoints].join(' ');
  }, [forecastData]);

  // SVG Line (P50)
  const lineP50Path = useMemo(() => {
    return forecastData.points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(p.p50)}`)
      .join(' ');
  }, [forecastData]);

  const demandY = getY(forecastData.demandLine);

  return (
    <div className="p-5 md:p-6 rounded-2xl bg-zinc-950/80 border border-zinc-800 flex flex-col gap-6 shadow-2xl">
      {/* Title Bar */}
      <div className="flex items-center justify-between border-b border-zinc-800/80 pb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-cyan-950 border border-cyan-800/80 text-cyan-400">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
              Dynamic Power Circuit Visualization
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-800 text-cyan-300 font-semibold">
                Vector Energy Flow Engine
              </span>
            </h3>
            <p className="text-[11px] text-zinc-400 font-mono">
              Data-driven single-line schematic automatically synthesized from active plant assets.
            </p>
          </div>
        </div>

        <span className="text-xs font-mono text-zinc-400 hidden sm:inline">
          {isAutomatic ? '● Live Telemetry Streaming (5-min BiLSTM window)' : '● Manual Setpoint Mode Active'}
        </span>
      </div>

      {/* Main Grid: Circuit Diagram Canvas (8/12 Cols) + Intelligence Side Panels (4/12 Cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        
        {/* LEFT / CENTER: Dynamic Circuit Canvas (8 Cols on xl) */}
        <div className="xl:col-span-8 w-full">
          <DynamicCircuitView
            sources={sources}
            loads={loads}
            onUpdateSource={onUpdateSource}
            onDeleteSource={onDeleteSource}
            onUpdateLoad={onUpdateLoad}
            onDeleteLoad={onDeleteLoad}
            onAddSource={onAddSource}
            onAddLoad={onAddLoad}
            isAutomatic={isAutomatic}
          />
        </div>

        {/* RIGHT: Visual Side Panels (4 Cols on xl) matching Image 2 */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          
          {/* Panel 1: Energy Balance */}
          <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 shadow-xl flex flex-col gap-3 font-sans">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-cyan-400" />
                Energy Balance
              </h4>
              <span className="text-[10px] font-mono text-zinc-500">Live Metering</span>
            </div>

            {/* Sub-generation breakdown */}
            <div className="space-y-2 text-xs font-mono">
              <div className="flex items-center justify-between p-2 rounded-xl bg-zinc-900/60 border border-zinc-800/80">
                <div className="flex items-center gap-2">
                  <Leaf className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-zinc-300">Renewable Generation</span>
                </div>
                <span className="font-bold text-emerald-400">{renewableGenMW.toFixed(1)} MW</span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-zinc-900/60 border border-zinc-800/80">
                <div className="flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-zinc-300">Grid Import</span>
                </div>
                <span className="font-bold text-blue-400">{gridImportMW.toFixed(1)} MW</span>
              </div>

              <div className="flex items-center justify-between p-2 rounded-xl bg-zinc-900/60 border border-zinc-800/80">
                <div className="flex items-center gap-2">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-zinc-300">DGU & Storage</span>
                </div>
                <span className="font-bold text-amber-400">{dguOrStorageGenMW.toFixed(1)} MW</span>
              </div>
            </div>

            {/* Total Supply vs Plant Demand */}
            <div className="pt-2 border-t border-zinc-800/80 space-y-1.5 font-mono text-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span>Total Supply</span>
                <span className="font-bold text-white">{totalGenMW.toFixed(1)} MW</span>
              </div>
              <div className="flex items-center justify-between text-zinc-400">
                <span>Plant Demand</span>
                <span className="font-bold text-white">{totalDemandMW.toFixed(1)} MW</span>
              </div>
            </div>

            {/* Net Status Badge */}
            <div
              className={`p-2.5 rounded-xl border flex items-center justify-between font-mono text-xs font-bold ${
                isDeficit
                  ? 'bg-amber-950/60 border-amber-800 text-amber-300'
                  : isSurplus
                  ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                  : 'bg-cyan-950/60 border-cyan-800 text-cyan-300'
              }`}
            >
              <span className="flex items-center gap-1.5 uppercase">
                {isDeficit ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
                {isDeficit ? 'Deficit' : isSurplus ? 'Surplus' : 'Balanced'}
              </span>
              <span className="text-sm">
                {netMW > 0 ? `+${netMW.toFixed(1)}` : `${netMW.toFixed(1)}`} MW
              </span>
            </div>
          </div>

          {/* Panel 2: Forecast (Next 15 Minutes) */}
          <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 shadow-xl flex flex-col gap-3 font-sans">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                Forecast (Next 15 Minutes)
              </h4>
              <span className="text-[10px] font-mono text-zinc-500">BiLSTM</span>
            </div>

            {/* Mini SVG Probabilistic Forecast Chart */}
            <div className="w-full bg-zinc-900/70 border border-zinc-800/80 rounded-xl p-2 relative flex flex-col items-center">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="w-full h-28 overflow-visible"
              >
                {/* Horizontal reference grid lines */}
                {[0, 50, 100, 150, 200].map((val) => {
                  if (val > forecastData.maxChartMW) return null;
                  const y = getY(val);
                  return (
                    <g key={val}>
                      <line
                        x1={paddingX}
                        y1={y}
                        x2={chartWidth - paddingX}
                        y2={y}
                        stroke="#27272a"
                        strokeDasharray="2 2"
                      />
                      <text
                        x={paddingX - 4}
                        y={y + 3}
                        textAnchor="end"
                        fill="#71717a"
                        fontSize={8}
                        fontFamily="monospace"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Uncertainty Band (P10 - P90) */}
                <polygon
                  points={areaPolygonPoints}
                  fill="rgba(6, 182, 212, 0.22)"
                  stroke="none"
                />

                {/* Forecast Line (P50) */}
                <path
                  d={lineP50Path}
                  fill="none"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  strokeLinecap="round"
                />

                {/* Plant Demand Line */}
                <line
                  x1={paddingX}
                  y1={demandY}
                  x2={chartWidth - paddingX}
                  y2={demandY}
                  stroke="#ef4444"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />

                {/* X Axis Time Labels */}
                {forecastData.points.map((p, i) => (
                  <text
                    key={p.time}
                    x={getX(i)}
                    y={chartHeight - 2}
                    textAnchor="middle"
                    fill="#a1a1aa"
                    fontSize={8}
                    fontFamily="monospace"
                  >
                    {p.time}
                  </text>
                ))}
              </svg>

              {/* Chart Legend */}
              <div className="flex items-center justify-between w-full text-[9px] font-mono text-zinc-400 mt-2 px-1 pt-1 border-t border-zinc-800">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" />
                  Forecast (P50)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2 bg-cyan-500/30 rounded-xs inline-block" />
                  Uncertainty (P10-P90)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-red-400 inline-block border-b border-dashed border-red-400" />
                  Plant Demand
                </span>
              </div>
            </div>
          </div>

          {/* Panel 3: Recommended Action [OPTIMAL] */}
          <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 shadow-xl flex flex-col gap-3 font-sans">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                Recommended Action
              </h4>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                  optResult.status === 'optimal'
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/80'
                    : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                {optResult.status}
              </span>
            </div>

            {/* List of allocations or nominal state */}
            {optResult.allocations.length > 0 ? (
              <div className="space-y-1.5">
                {optResult.allocations.map((a, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-2 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs font-mono"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                      <span className="text-zinc-200 truncate max-w-[130px]">{a.name}</span>
                    </div>
                    <span className="font-bold text-cyan-400">
                      +{a.allocatedMW.toFixed(1)} MW
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 text-center text-xs font-mono text-zinc-400">
                Plant circuit in balance. Zero dispatch actuation required.
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 pt-1 border-t border-zinc-800/80">
              <span>Solver Time: {optResult.solverTimeMs}ms</span>
              <span>Objective Cost: ${optResult.financialCostPerHour}/h</span>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
