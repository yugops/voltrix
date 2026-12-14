import React from 'react';
import { LayoutNode } from './circuitTypes';
import {
  Sun,
  Wind,
  BatteryCharging,
  Flame,
  Zap,
  Power,
  Layers,
  Thermometer,
  Gauge,
  Factory,
  Radio,
  Lock,
  Edit3,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface CircuitNodeComponentProps {
  node: LayoutNode;
  isSelected?: boolean;
  isHovered?: boolean;
  isDimmed?: boolean;
  onSelect: (node: LayoutNode) => void;
  onHover: (id: string | null) => void;
  onQuickToggleStatus?: (node: LayoutNode) => void;
}

export const CircuitNodeComponent: React.FC<CircuitNodeComponentProps> = ({
  node,
  isSelected = false,
  isHovered = false,
  isDimmed = false,
  onSelect,
  onHover,
  onQuickToggleStatus,
}) => {
  const { component } = node;
  const isGen = component.role === 'generation';
  const isOffline =
    component.status === 'offline' || component.status === 'tripped';

  // Dynamic icon based on rawType
  const getIcon = () => {
    const t = component.rawType.toLowerCase();
    if (t.includes('solar')) return <Sun className="w-4 h-4 text-amber-400" />;
    if (t.includes('wind')) return <Wind className="w-4 h-4 text-cyan-400" />;
    if (t.includes('bess') || t.includes('battery'))
      return <BatteryCharging className="w-4 h-4 text-emerald-400" />;
    if (t.includes('dgu') || t.includes('diesel') || t.includes('generator'))
      return <Flame className="w-4 h-4 text-orange-400" />;
    if (t.includes('grid')) return <Zap className="w-4 h-4 text-blue-400" />;
    if (t.includes('hvac')) return <Thermometer className="w-4 h-4 text-sky-400" />;
    if (t.includes('pump')) return <Gauge className="w-4 h-4 text-indigo-400" />;
    if (t.includes('mill') || t.includes('furnace'))
      return <Factory className="w-4 h-4 text-fuchsia-400" />;
    return isGen ? (
      <Zap className="w-4 h-4 text-cyan-400" />
    ) : (
      <Layers className="w-4 h-4 text-purple-400" />
    );
  };

  // Capacity fill percentage
  const fillPct = Math.min(
    100,
    Math.max(
      0,
      ((component.currentMW) / (component.maxCapacityMW || 1)) * 100
    )
  );

  return (
    <div
      style={{
        width: node.width,
        height: node.height,
      }}
      className={`rounded-xl border transition-all duration-200 select-none cursor-pointer flex flex-col justify-between p-3 relative group ${
        isDimmed
          ? 'opacity-30 scale-95'
          : isSelected
          ? 'border-cyan-400 bg-zinc-950/95 shadow-[0_0_24px_rgba(6,182,212,0.35)] scale-[1.02] z-30'
          : isHovered
          ? 'border-zinc-500 bg-zinc-950/95 shadow-[0_0_16px_rgba(255,255,255,0.1)] z-20'
          : isOffline
          ? 'border-zinc-800/80 bg-zinc-950/40 opacity-60'
          : 'border-zinc-800 bg-zinc-950/90 hover:border-zinc-700 shadow-lg'
      }`}
      onClick={() => onSelect(node)}
      onMouseEnter={() => onHover(node.id)}
      onMouseLeave={() => onHover(null)}
    >
      {/* Top Header: Icon + Name + Role Badge */}
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 shrink-0">
            {getIcon()}
          </div>
          <div className="min-w-0 flex flex-col">
            <span
              className="text-xs font-semibold text-white truncate max-w-[130px] leading-tight"
              title={component.name}
            >
              {component.name}
            </span>
            <div className="flex items-center gap-1 mt-0.5">
              <span
                className={`text-[9px] font-mono px-1 py-0.2 rounded uppercase tracking-wider font-semibold ${
                  isGen
                    ? 'text-cyan-400 bg-cyan-950/60'
                    : 'text-fuchsia-400 bg-fuchsia-950/60'
                }`}
              >
                {isGen ? 'GEN' : 'LOAD'}
              </span>
              {component.isCritical && (
                <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-800/60 font-semibold flex items-center gap-0.5">
                  <Lock className="w-2.5 h-2.5" />
                  CRIT
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Status indicator / quick toggle */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onQuickToggleStatus && onQuickToggleStatus(node);
          }}
          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-medium transition-colors shrink-0 ${
            isOffline
              ? 'bg-zinc-900 text-zinc-500 border border-zinc-800'
              : component.status === 'online' || component.status === 'active'
              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
              : 'bg-amber-950 text-amber-300 border border-amber-800/60'
          }`}
          title="Click to toggle Online / Standby"
        >
          {component.status}
        </button>
      </div>

      {/* Center Readout: Power MW */}
      <div className="flex items-baseline justify-between mt-1">
        <div className="flex items-baseline gap-1">
          <span
            className={`text-xl font-bold font-mono tracking-tight ${
              isOffline
                ? 'text-zinc-500'
                : isGen
                ? 'text-cyan-300'
                : 'text-fuchsia-300'
            }`}
          >
            {isOffline ? '0.0' : component.currentMW.toFixed(1)}
          </span>
          <span className="text-[10px] font-mono text-zinc-400">MW</span>
        </div>
        <span className="text-[10px] font-mono text-zinc-500">
          Max: {component.maxCapacityMW} MW
        </span>
      </div>

      {/* Bottom Capacity Progress Bar */}
      <div>
        <div className="w-full h-1 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800/80">
          <div
            className={`h-full transition-all duration-300 ${
              isOffline
                ? 'bg-zinc-700'
                : isGen
                ? 'bg-cyan-400'
                : 'bg-fuchsia-400'
            }`}
            style={{ width: `${isOffline ? 0 : fillPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[9px] font-mono text-zinc-500 mt-1">
          <span>{fillPct.toFixed(0)}% Util</span>
          <span className="flex items-center gap-1 group-hover:text-cyan-400 transition-colors">
            Inspect <Edit3 className="w-2.5 h-2.5" />
          </span>
        </div>
      </div>
    </div>
  );
};
