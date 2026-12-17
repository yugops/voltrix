import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sun,
  Wind,
  Flame,
  Zap,
  BatteryCharging,
  Thermometer,
  Gauge,
  Factory,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export interface CircuitAsset {
  id: string;
  name: string;
  category: 'grid' | 'solar' | 'wind' | 'dgu' | 'bess' | 'hvac' | 'pumps' | 'mill' | 'chiller' | 'asu' | 'furnace';
  role: 'generation' | 'consumption';
  capacityMW: number;
  currentMW: number;
  baselineMW?: number;
  deltaMW?: number;
  status: 'ONLINE' | 'STANDBY' | 'CURTAILED' | 'HEAVY_LOAD' | 'OFFLINE';
  isCritical: boolean;
  x: number;
  y: number;
}

interface CleanCircuitCanvasProps {
  mode: 'NORMAL' | 'LINEAR_CRISIS' | 'SMART_PLAN';
  assets: CircuitAsset[];
  onUpdateAsset?: (id: string, newMW: number) => void;
  onVisualizeSmartPlan?: () => void;
  showVisualizePrompt?: boolean;
}

export const CleanCircuitCanvas: React.FC<CleanCircuitCanvasProps> = ({
  mode,
  assets,
  onUpdateAsset,
  onVisualizeSmartPlan,
  showVisualizePrompt = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [nodePositions, setNodePositions] = useState<{ [id: string]: { x: number; y: number } }>({});
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Initialize or update positions
  useEffect(() => {
    setNodePositions((prev) => {
      const next = { ...prev };
      assets.forEach((a, idx) => {
        if (!next[a.id]) {
          // Default clean layout: generation on top row (y = 60), loads on bottom row (y = 420)
          if (a.role === 'generation') {
            const genAssets = assets.filter((x) => x.role === 'generation');
            const total = genAssets.length;
            const posIdx = genAssets.findIndex((x) => x.id === a.id);
            const spacing = Math.min(220, 900 / Math.max(1, total));
            const startX = 60 + posIdx * (spacing + 20);
            next[a.id] = { x: a.x || startX, y: a.y || 50 };
          } else {
            const loadAssets = assets.filter((x) => x.role === 'consumption');
            const total = loadAssets.length;
            const posIdx = loadAssets.findIndex((x) => x.id === a.id);
            const spacing = Math.min(180, 960 / Math.max(1, total));
            const startX = 40 + posIdx * (spacing + 15);
            next[a.id] = { x: a.x || startX, y: a.y || 420 };
          }
        }
      });
      return next;
    });
  }, [assets]);

  // Drag handling
  const handleMouseDown = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDraggedNodeId(id);
    const pos = nodePositions[id] || { x: 0, y: 0 };
    dragOffsetRef.current = {
      x: e.clientX - pos.x,
      y: e.clientY - pos.y,
    };
  };

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!draggedNodeId || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newX = Math.max(20, Math.min(rect.width - 200, e.clientX - dragOffsetRef.current.x));
      const newY = Math.max(20, Math.min(rect.height - 110, e.clientY - dragOffsetRef.current.y));
      setNodePositions((prev) => ({
        ...prev,
        [draggedNodeId]: { x: newX, y: newY },
      }));
    },
    [draggedNodeId]
  );

  const handleMouseUp = useCallback(() => {
    setDraggedNodeId(null);
  }, []);

  useEffect(() => {
    if (draggedNodeId) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [draggedNodeId, handleMouseMove, handleMouseUp]);

  // Busbar coordinates (horizontal in center)
  const busY = 245;

  const getIcon = (cat: string) => {
    switch (cat) {
      case 'solar':
        return <Sun className="w-4 h-4 text-amber-400" />;
      case 'wind':
        return <Wind className="w-4 h-4 text-cyan-300" />;
      case 'dgu':
        return <Flame className={`w-4 h-4 ${mode === 'LINEAR_CRISIS' ? 'text-red-500 animate-bounce' : 'text-orange-400'}`} />;
      case 'bess':
        return <BatteryCharging className="w-4 h-4 text-emerald-400" />;
      case 'hvac':
        return <Thermometer className="w-4 h-4 text-sky-400" />;
      case 'pumps':
        return <Gauge className="w-4 h-4 text-blue-400" />;
      case 'mill':
      case 'furnace':
        return <Factory className="w-4 h-4 text-purple-400" />;
      default:
        return <Zap className="w-4 h-4 text-cyan-400" />;
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[620px] rounded-2xl bg-[#080d1a]/95 border border-zinc-800/80 overflow-hidden select-none shadow-2xl backdrop-blur-md"
      style={{
        backgroundImage: `radial-gradient(circle at 50% 50%, rgba(82, 39, 255, 0.04) 0%, transparent 70%),
                          linear-gradient(rgba(255, 255, 255, 0.02) 1px, transparent 1px),
                          linear-gradient(90deg, rgba(255, 255, 255, 0.02) 1px, transparent 1px)`,
        backgroundSize: '100% 100%, 32px 32px, 32px 32px',
      }}
    >
      {/* Top Banner Status */}
      <div className="absolute top-3 left-4 right-4 z-20 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-700/80 backdrop-blur-sm">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                mode === 'LINEAR_CRISIS'
                  ? 'bg-red-500 animate-ping'
                  : mode === 'SMART_PLAN'
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-cyan-400'
              }`}
            />
            <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-zinc-200">
              {mode === 'LINEAR_CRISIS'
                ? '⚠️ CRISIS: UNMANAGED LINEAR GENERATOR LOAD'
                : mode === 'SMART_PLAN'
                ? '✓ VOLTRIX SMART DISPATCH ACTIVE'
                : 'VOLTRIX INDUSTRIAL MICROGRID CIRCUIT'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-zinc-400 hidden sm:inline">
            Drag any node to reposition • Interactive Single-Line Topology
          </span>
        </div>

        {/* Live frequency and bus telemetry */}
        <div className="flex items-center gap-3 bg-zinc-950/80 px-3 py-1 rounded-xl border border-zinc-800 font-mono text-[11px] text-zinc-300">
          <span>Bus: <strong className="text-cyan-400">33 kV</strong></span>
          <span className="text-zinc-600">|</span>
          <span>Freq: <strong className={mode === 'LINEAR_CRISIS' ? 'text-amber-400' : 'text-emerald-400'}>50.0 Hz</strong></span>
        </div>
      </div>

      {/* SVG Canvas for Electrical Busbar and Feeder Conduits */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
        <defs>
          {/* Animated dot flow filters */}
          <linearGradient id="busGradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#06b6d4" />
            <stop offset="50%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>

          <filter id="glowCyan" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>

          <filter id="glowRed" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* 1. CENTRAL DISTRIBUTION BUSBAR */}
        <rect
          x="30"
          y={busY - 4}
          width="calc(100% - 60px)"
          height="8"
          rx="4"
          fill="url(#busGradient)"
          filter="url(#glowCyan)"
          opacity={0.85}
        />
        <text
          x="50"
          y={busY - 12}
          fill="#94a3b8"
          fontSize="10"
          fontFamily="monospace"
          fontWeight="bold"
          letterSpacing="1"
        >
          MAIN 33kV PLANT DISTRIBUTION BUSBAR
        </text>

        {/* 2. FEEDER LINES: Sources -> Busbar -> Loads */}
        {assets.map((asset) => {
          const pos = nodePositions[asset.id] || { x: asset.x, y: asset.y };
          const isGen = asset.role === 'generation';
          const nodeCenterX = pos.x + 90;
          const nodeAnchorY = isGen ? pos.y + 75 : pos.y;
          const isHeavyDgu = mode === 'LINEAR_CRISIS' && asset.category === 'dgu';
          const isCurtailed = asset.status === 'CURTAILED';

          // Orthogonal path: node -> intermediate vertical -> bus
          const path = `M ${nodeCenterX} ${nodeAnchorY} L ${nodeCenterX} ${busY}`;

          const strokeColor = isHeavyDgu
            ? '#ef4444'
            : isCurtailed
            ? '#eab308'
            : isGen
            ? '#06b6d4'
            : asset.isCritical
            ? '#10b981'
            : '#818cf8';

          const strokeWidth = isHeavyDgu ? 3.5 : Math.max(1.8, Math.min(4, asset.currentMW / 12));

          return (
            <g key={`feeder-${asset.id}`}>
              {/* Conduit Wire */}
              <path
                d={path}
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeOpacity={isCurtailed ? 0.4 : 0.8}
                strokeDasharray={isCurtailed ? '4,4' : 'none'}
                fill="none"
              />

              {/* Feeder Breaker / Tap Box */}
              <rect
                x={nodeCenterX - 5}
                y={isGen ? busY - 14 : busY + 6}
                width="10"
                height="8"
                rx="2"
                fill="#0f172a"
                stroke={strokeColor}
                strokeWidth="1.5"
              />

              {/* Dynamic current flow dots */}
              {asset.currentMW > 0 && (
                <circle
                  r={isHeavyDgu ? 3.5 : 2.5}
                  fill={isHeavyDgu ? '#ff4444' : isGen ? '#22d3ee' : '#a7f3d0'}
                >
                  <animateMotion
                    path={path}
                    dur={`${Math.max(0.6, 3.5 - (asset.currentMW / asset.capacityMW) * 2.5)}s`}
                    repeatCount="indefinite"
                    keyPoints={isGen ? '0;1' : '1;0'}
                    keyTimes="0;1"
                  />
                </circle>
              )}
            </g>
          );
        })}
      </svg>

      {/* 3. INTERACTIVE NODE CARDS */}
      <div className="absolute inset-0 z-20 pointer-events-auto">
        {assets.map((asset) => {
          const pos = nodePositions[asset.id] || { x: asset.x, y: asset.y };
          const isDragging = draggedNodeId === asset.id;
          const isHovered = hoveredNodeId === asset.id;
          const isGen = asset.role === 'generation';
          const isHeavyDgu = mode === 'LINEAR_CRISIS' && asset.category === 'dgu';
          const isCurtailed = asset.status === 'CURTAILED';

          return (
            <div
              key={asset.id}
              onMouseDown={(e) => handleMouseDown(asset.id, e)}
              onMouseEnter={() => setHoveredNodeId(asset.id)}
              onMouseLeave={() => setHoveredNodeId(null)}
              style={{
                transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
                width: 180,
                cursor: isDragging ? 'grabbing' : 'grab',
              }}
              className={`absolute p-2.5 rounded-xl border transition-shadow duration-150 select-none ${
                isHeavyDgu
                  ? 'bg-red-950/80 border-red-500 shadow-[0_0_25px_rgba(239,68,68,0.5)] animate-pulse'
                  : isCurtailed
                  ? 'bg-amber-950/40 border-amber-600/70 opacity-90'
                  : isDragging
                  ? 'bg-zinc-900 border-cyan-400 shadow-2xl scale-105 z-40'
                  : isHovered
                  ? 'bg-zinc-900/95 border-zinc-600 shadow-lg'
                  : 'bg-zinc-950/90 border-zinc-800/90 hover:border-zinc-700 shadow-md'
              }`}
            >
              {/* Header: Icon, Name & Critical / Shed Badge */}
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="p-1 rounded-md bg-zinc-900 border border-zinc-800 shrink-0">
                    {getIcon(asset.category)}
                  </div>
                  <span className="text-[11px] font-bold text-zinc-100 truncate font-sans">
                    {asset.name}
                  </span>
                </div>
                {asset.isCritical ? (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-800/60 shrink-0">
                    CRIT
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 shrink-0">
                    {isGen ? 'SRC' : 'SHED'}
                  </span>
                )}
              </div>

              {/* Power Value Display */}
              <div className="flex items-baseline justify-between mt-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-base font-extrabold font-mono text-white tracking-tight">
                    {asset.currentMW.toFixed(1)}{' '}
                    <span className="text-[10px] font-normal text-zinc-400">MW</span>
                  </span>
                  {asset.deltaMW !== undefined && Math.abs(asset.deltaMW) > 0.05 && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-black border shadow-[1px_1px_0px_0px_#000] ${
                        asset.deltaMW > 0
                          ? 'bg-emerald-400 text-black border-emerald-300'
                          : 'bg-rose-500 text-white border-rose-400 animate-pulse'
                      }`}
                    >
                      {asset.deltaMW > 0 ? `+${asset.deltaMW.toFixed(1)}` : asset.deltaMW.toFixed(1)} MW
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-mono text-zinc-500">
                  max {asset.capacityMW} MW
                </span>
              </div>

              {/* Capacity Progress Bar */}
              <div className="w-full h-1.5 bg-zinc-900 rounded-full mt-1.5 overflow-hidden border border-zinc-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isHeavyDgu
                      ? 'bg-red-500'
                      : isCurtailed
                      ? 'bg-amber-400'
                      : isGen
                      ? 'bg-cyan-400'
                      : asset.isCritical
                      ? 'bg-emerald-400'
                      : 'bg-indigo-400'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.max(0, (asset.currentMW / (asset.capacityMW || 1)) * 100))}%`,
                  }}
                />
              </div>

              {/* Status footer pill */}
              <div className="flex items-center justify-between mt-1.5 pt-1 border-t border-zinc-800/60 text-[9px] font-mono">
                <span
                  className={
                    isHeavyDgu
                      ? 'text-red-400 font-bold'
                      : isCurtailed
                      ? 'text-amber-400 font-semibold'
                      : asset.currentMW > 0
                      ? 'text-emerald-400'
                      : 'text-zinc-500'
                  }
                >
                  {isHeavyDgu
                    ? '⚡ UNMANAGED PEAK'
                    : isCurtailed
                    ? '● CURTAILED'
                    : asset.currentMW > 0
                    ? '● ONLINE'
                    : '○ STANDBY'}
                </span>
                <span className="text-zinc-500 uppercase">{asset.category}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* FLOATING ACTION PROMPT: "VISUALIZE SMART PLAN" */}
      {showVisualizePrompt && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="px-4 py-2 rounded-xl bg-zinc-950/90 border border-cyan-500/80 shadow-[0_0_35px_rgba(6,182,212,0.4)] backdrop-blur-md flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-700 flex items-center justify-center text-cyan-400 animate-spin">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-white font-mono">
                BiLSTM & LP Optimizer Smart Plan Ready
              </p>
              <p className="text-[11px] text-zinc-300">
                Throttles DGU fuel drain, preserves critical loads, saves CO2.
              </p>
            </div>
            <button
              onClick={onVisualizeSmartPlan}
              className="ml-2 px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-indigo-500 text-black font-extrabold text-xs tracking-wider uppercase flex items-center gap-1.5 hover:scale-105 active:scale-95 transition-all shadow-lg cursor-pointer"
            >
              <span>VISUALIZE SMART PLAN</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* CRISIS BANNER WHEN IN LINEAR SPREAD */}
      {mode === 'LINEAR_CRISIS' && (
        <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-950/90 border border-red-700 text-red-200 text-xs font-mono shadow-xl">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>
            <strong>UNMANAGED LINEAR SPREAD:</strong> Generator at 45.0 MW • Runtime 38m • 650 kg CO2/h
          </span>
        </div>
      )}

      {/* SUCCESS BANNER WHEN IN SMART PLAN */}
      {mode === 'SMART_PLAN' && (
        <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-950/90 border border-emerald-700 text-emerald-200 text-xs font-mono shadow-xl">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            <strong>VOLTRIX SMART DISPATCH:</strong> DGU optimal 15.0 MW • Runtime 4h 20m • Saved 295 kg CO2/h
          </span>
        </div>
      )}
    </div>
  );
};
