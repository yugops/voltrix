import React, { useState } from 'react';
import { PowerSource, PowerLoad } from '@/types/circuit';
import {
  Sun,
  Wind,
  BatteryCharging,
  Flame,
  Zap,
  Power,
  Sliders,
  Trash2,
  Lock,
  Edit2,
  AlertCircle
} from 'lucide-react';

interface SourceCardProps {
  source: PowerSource;
  isManualMode: boolean;
  onUpdate: (updated: PowerSource) => void;
  onDelete: (id: string) => void;
}

export const SourceCard: React.FC<SourceCardProps> = ({
  source,
  isManualMode,
  onUpdate,
  onDelete,
}) => {
  const [isEditing, setIsEditing] = useState(false);

  const getIcon = () => {
    switch (source.type) {
      case 'solar': return <Sun className="w-4 h-4 text-amber-400" />;
      case 'wind': return <Wind className="w-4 h-4 text-cyan-400" />;
      case 'bess': return <BatteryCharging className="w-4 h-4 text-emerald-400" />;
      case 'dgu': return <Flame className="w-4 h-4 text-orange-400" />;
      case 'grid': return <Zap className="w-4 h-4 text-blue-400" />;
      default: return <Zap className="w-4 h-4 text-purple-400" />;
    }
  };

  const toggleStatus = () => {
    onUpdate({
      ...source,
      status: source.status === 'online' ? 'standby' : 'online',
    });
  };

  return (
    <div className={`p-4 rounded-xl border transition-all duration-200 relative group ${
      source.status === 'online'
        ? 'bg-zinc-950/90 border-zinc-800 hover:border-zinc-700 shadow-md'
        : 'bg-zinc-950/40 border-zinc-900 opacity-60'
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800">
            {getIcon()}
          </div>
          <div>
            <h4 className="text-xs font-semibold text-white leading-tight">{source.name}</h4>
            <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">{source.type}</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={toggleStatus}
            className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium transition-colors ${
              source.status === 'online'
                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
            }`}
          >
            {source.status}
          </button>
          <button
            onClick={() => setIsEditing(!isEditing)}
            className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
            title="Edit Parameters"
          >
            <Edit2 className="w-3 h-3" />
          </button>
          <button
            onClick={() => onDelete(source.id)}
            className="p-1 text-zinc-600 hover:text-red-400 transition-colors"
            title="Delete Source"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Metric: Output / Capacity */}
      <div className="flex items-baseline justify-between mt-3 mb-1">
        <span className="text-xl font-bold font-mono text-white">
          {source.status === 'online' ? source.currentOutputMW : 0}{' '}
          <span className="text-xs font-normal text-zinc-400">MW</span>
        </span>
        <span className="text-[11px] font-mono text-zinc-500">
          Max: {source.maxCapacityMW} MW
        </span>
      </div>

      {/* Capacity bar */}
      <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800 mb-3">
        <div
          className="h-full bg-cyan-400 transition-all duration-300"
          style={{
            width: `${Math.min(100, ((source.status === 'online' ? source.currentOutputMW : 0) / (source.maxCapacityMW || 1)) * 100)}%`,
          }}
        />
      </div>

      {/* Manual Control Slider (if Manual Mode) */}
      {isManualMode && source.status === 'online' && (
        <div className="mt-2 pt-2 border-t border-zinc-900">
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mb-1">
            <span>Manual MW Setpoint</span>
            <span className="text-cyan-400 font-semibold">{source.currentOutputMW} MW</span>
          </div>
          <input
            type="range"
            min={0}
            max={source.maxCapacityMW}
            step={0.5}
            value={source.currentOutputMW}
            onChange={(e) => onUpdate({ ...source, currentOutputMW: parseFloat(e.target.value) })}
            className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
          />
        </div>
      )}

      {/* BESS SOC Indicator if applicable */}
      {source.type === 'bess' && (
        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mt-2">
          <span>Battery SOC:</span>
          <span className="text-emerald-400 font-semibold">{source.soc ?? 80}%</span>
        </div>
      )}

      {/* Cost & Carbon Tag */}
      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 mt-2 pt-1 border-t border-zinc-900">
        <span>${source.costPerMWh}/MWh</span>
        <span>{source.carbonIntensity} kg CO₂/MWh</span>
      </div>

      {/* Quick Edit Drawer */}
      {isEditing && (
        <div className="mt-3 p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 flex flex-col gap-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Max Capacity (MW):</span>
            <input
              type="number"
              value={source.maxCapacityMW}
              onChange={(e) => onUpdate({ ...source, maxCapacityMW: parseFloat(e.target.value) || 0 })}
              className="w-20 px-2 py-0.5 rounded bg-black border border-zinc-700 text-white font-mono text-right"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Cost ($/MWh):</span>
            <input
              type="number"
              value={source.costPerMWh}
              onChange={(e) => onUpdate({ ...source, costPerMWh: parseFloat(e.target.value) || 0 })}
              className="w-20 px-2 py-0.5 rounded bg-black border border-zinc-700 text-white font-mono text-right"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">CO₂ (kg/MWh):</span>
            <input
              type="number"
              value={source.carbonIntensity}
              onChange={(e) => onUpdate({ ...source, carbonIntensity: parseFloat(e.target.value) || 0 })}
              className="w-20 px-2 py-0.5 rounded bg-black border border-zinc-700 text-white font-mono text-right"
            />
          </div>
          <button
            onClick={() => setIsEditing(false)}
            className="w-full py-1 mt-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
};

interface LoadCardProps {
  load: PowerLoad;
  isManualMode: boolean;
  onUpdate: (updated: PowerLoad) => void;
  onDelete: (id: string) => void;
}

export const LoadCard: React.FC<LoadCardProps> = ({
  load,
  isManualMode,
  onUpdate,
  onDelete,
}) => {
  const [isEditing, setIsEditing] = useState(false);

  return (
    <div className={`p-4 rounded-xl border transition-all duration-200 relative group ${
      load.isCritical
        ? 'bg-zinc-950 border-amber-900/40 hover:border-amber-700/60 shadow-md'
        : 'bg-zinc-950/90 border-zinc-800 hover:border-zinc-700 shadow-md'
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h4 className="text-xs font-semibold text-white leading-tight">{load.name}</h4>
            {load.isCritical && (
              <span className="flex items-center gap-0.5 text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800/60">
                <Lock className="w-2.5 h-2.5" />
                CRITICAL
              </span>
            )}
          </div>
          <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">{load.type}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setIsEditing(!isEditing)}
            className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
            title="Edit Parameters"
          >
            <Edit2 className="w-3 h-3" />
          </button>
          <button
            onClick={() => onDelete(load.id)}
            className="p-1 text-zinc-600 hover:text-red-400 transition-colors"
            title="Delete Load"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Metric: Demand MW */}
      <div className="flex items-baseline justify-between mt-3 mb-1">
        <span className="text-xl font-bold font-mono text-fuchsia-400">
          {load.currentDemandMW}{' '}
          <span className="text-xs font-normal text-zinc-400">MW</span>
        </span>
        <span className="text-[11px] font-mono text-zinc-500">
          {load.isCritical ? 'Zero Shedding Allowed' : `Shed Cap: ${load.maxShedCapacityMW} MW`}
        </span>
      </div>

      {/* Shed flexibility bar */}
      <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800 mb-3">
        <div
          className={`h-full ${load.isCritical ? 'bg-amber-500' : 'bg-fuchsia-500'} transition-all duration-300`}
          style={{
            width: `${Math.min(100, (load.currentDemandMW / 50) * 100)}%`,
          }}
        />
      </div>

      {/* Manual Control Slider (if Manual Mode) */}
      {isManualMode && (
        <div className="mt-2 pt-2 border-t border-zinc-900">
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mb-1">
            <span>Manual Demand</span>
            <span className="text-fuchsia-400 font-semibold">{load.currentDemandMW} MW</span>
          </div>
          <input
            type="range"
            min={0}
            max={80}
            step={0.5}
            value={load.currentDemandMW}
            onChange={(e) => onUpdate({ ...load, currentDemandMW: parseFloat(e.target.value) })}
            className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-fuchsia-400"
          />
        </div>
      )}

      {/* Penalties Tag */}
      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 mt-2 pt-1 border-t border-zinc-900">
        <span>Shed Penalty:</span>
        <span className="text-zinc-400">${load.shedPenaltyPerMWh}/MWh</span>
      </div>

      {/* Quick Edit Drawer */}
      {isEditing && (
        <div className="mt-3 p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 flex flex-col gap-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Current Demand (MW):</span>
            <input
              type="number"
              value={load.currentDemandMW}
              onChange={(e) => onUpdate({ ...load, currentDemandMW: parseFloat(e.target.value) || 0 })}
              className="w-20 px-2 py-0.5 rounded bg-black border border-zinc-700 text-white font-mono text-right"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Max Shed Cap (MW):</span>
            <input
              type="number"
              disabled={load.isCritical}
              value={load.isCritical ? 0 : load.maxShedCapacityMW}
              onChange={(e) => onUpdate({ ...load, maxShedCapacityMW: parseFloat(e.target.value) || 0 })}
              className="w-20 px-2 py-0.5 rounded bg-black border border-zinc-700 text-white font-mono text-right disabled:opacity-40"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Shed Penalty ($/MWh):</span>
            <input
              type="number"
              value={load.shedPenaltyPerMWh}
              onChange={(e) => onUpdate({ ...load, shedPenaltyPerMWh: parseFloat(e.target.value) || 0 })}
              className="w-20 px-2 py-0.5 rounded bg-black border border-zinc-700 text-white font-mono text-right"
            />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-zinc-400">Critical Process:</span>
            <input
              type="checkbox"
              checked={load.isCritical}
              onChange={(e) => onUpdate({ ...load, isCritical: e.target.checked, maxShedCapacityMW: e.target.checked ? 0 : 10 })}
              className="rounded bg-black border-zinc-700 text-amber-500 focus:ring-0"
            />
          </div>
          <button
            onClick={() => setIsEditing(false)}
            className="w-full py-1 mt-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
};
