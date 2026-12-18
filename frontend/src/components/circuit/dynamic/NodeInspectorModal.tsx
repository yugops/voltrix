import React, { useState, useEffect } from 'react';
import { CircuitComponent } from './circuitTypes';
import { PowerSource, PowerLoad } from '@/types/circuit';
import {
  X,
  Sliders,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  BatteryCharging,
  Zap,
  Layers,
  Sparkles,
} from 'lucide-react';

interface NodeInspectorModalProps {
  component: CircuitComponent | null;
  onClose: () => void;
  onUpdateSource?: (source: PowerSource) => void;
  onDeleteSource?: (id: string) => void;
  onUpdateLoad?: (load: PowerLoad) => void;
  onDeleteLoad?: (id: string) => void;
}

export const NodeInspectorModal: React.FC<NodeInspectorModalProps> = ({
  component,
  onClose,
  onUpdateSource,
  onDeleteSource,
  onUpdateLoad,
  onDeleteLoad,
}) => {
  if (!component) return null;

  const isGen = component.role === 'generation';
  const src = component.originalSource;
  const load = component.originalLoad;

  // Local form state
  const [name, setName] = useState(component.name);
  const [powerMW, setPowerMW] = useState(component.currentMW);
  const [maxCapacityMW, setMaxCapacityMW] = useState(component.maxCapacityMW);
  const [status, setStatus] = useState(component.status);
  const [costOrPenalty, setCostOrPenalty] = useState(component.costOrPenalty ?? 50);
  const [carbonIntensity, setCarbonIntensity] = useState(component.carbonIntensity ?? 20);
  const [isCritical, setIsCritical] = useState(component.isCritical ?? false);
  const [maxShedMW, setMaxShedMW] = useState(load?.maxShedCapacityMW ?? 10);
  const [soc, setSoc] = useState(src?.soc ?? 80);

  // Sync if component changes
  useEffect(() => {
    setName(component.name);
    setPowerMW(component.currentMW);
    setMaxCapacityMW(component.maxCapacityMW);
    setStatus(component.status);
    setCostOrPenalty(component.costOrPenalty ?? 50);
    setCarbonIntensity(component.carbonIntensity ?? 20);
    setIsCritical(component.isCritical ?? false);
    if (load) setMaxShedMW(load.maxShedCapacityMW);
    if (src?.soc) setSoc(src.soc);
  }, [component]);

  // Apply edits to existing state
  const handleSave = () => {
    if (isGen && src && onUpdateSource) {
      onUpdateSource({
        ...src,
        name,
        currentOutputMW: powerMW,
        maxCapacityMW,
        status: status as PowerSource['status'],
        costPerMWh: costOrPenalty,
        carbonIntensity,
        soc: src.type === 'bess' ? soc : undefined,
      });
    } else if (!isGen && load && onUpdateLoad) {
      onUpdateLoad({
        ...load,
        name,
        currentDemandMW: powerMW,
        maxShedCapacityMW: maxShedMW,
        shedPenaltyPerMWh: costOrPenalty,
        isCritical,
        status: status as PowerLoad['status'],
      });
    }
    onClose();
  };

  const handleDelete = () => {
    if (isGen && onDeleteSource) {
      onDeleteSource(component.id);
    } else if (!isGen && onDeleteLoad) {
      onDeleteLoad(component.id);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-lg rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-xl border ${
                isGen
                  ? 'bg-cyan-950/80 border-cyan-800 text-cyan-400'
                  : 'bg-fuchsia-950/80 border-fuchsia-800 text-fuchsia-400'
              }`}
            >
              {isGen ? <Zap className="w-5 h-5" /> : <Layers className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">{name}</h3>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded uppercase font-semibold ${
                    isGen
                      ? 'bg-cyan-950 text-cyan-300 border border-cyan-800/60'
                      : 'bg-fuchsia-950 text-fuchsia-300 border border-fuchsia-800/60'
                  }`}
                >
                  {isGen ? 'Generation Node' : 'Consumption Node'}
                </span>
              </div>
              <span className="text-[11px] text-zinc-400 font-mono">
                Asset ID: {component.id} • Type: {component.rawType}
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Fields */}
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto font-sans text-xs">
          {/* Asset Name */}
          <div>
            <label className="text-zinc-400 font-mono block mb-1">Asset Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-medium focus:border-cyan-500 focus:outline-none"
            />
          </div>

          {/* Operational Status */}
          <div>
            <label className="text-zinc-400 font-mono block mb-1">Operational Status</label>
            <div className="flex gap-2">
              {(isGen
                ? (['online', 'standby', 'tripped'] as const)
                : (['active', 'curtailed', 'offline'] as const)
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatus(st)}
                  className={`flex-1 py-1.5 rounded-lg font-mono text-xs capitalize transition-colors border ${
                    status === st
                      ? 'bg-cyan-950 text-cyan-300 border-cyan-700 font-bold'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Power MW Slider & Manual Setpoint */}
          <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-zinc-300">
                {isGen ? 'Current Generation Output' : 'Current Factory Demand'}
              </span>
              <span className="text-sm font-bold font-mono text-cyan-400">
                {powerMW.toFixed(1)} MW
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(powerMW, maxCapacityMW, 10)}
              step={0.5}
              value={powerMW}
              onChange={(e) => setPowerMW(parseFloat(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-zinc-500 mt-1">
              <span>0 MW</span>
              <span>Capacity: {maxCapacityMW} MW</span>
            </div>
          </div>

          {/* Max Capacity Input */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-zinc-400 font-mono block mb-1">Max Capacity (MW)</label>
              <input
                type="number"
                min={1}
                value={maxCapacityMW}
                onChange={(e) => setMaxCapacityMW(parseFloat(e.target.value) || 1)}
                className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-zinc-400 font-mono block mb-1">
                {isGen ? 'Cost ($/MWh)' : 'Shed Penalty ($/MWh)'}
              </label>
              <input
                type="number"
                min={0}
                value={costOrPenalty}
                onChange={(e) => setCostOrPenalty(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Generator-Specific: Carbon & BESS SOC */}
          {isGen && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-zinc-400 font-mono block mb-1">
                  Carbon (kg CO₂/MWh)
                </label>
                <input
                  type="number"
                  min={0}
                  value={carbonIntensity}
                  onChange={(e) => setCarbonIntensity(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:border-cyan-500 focus:outline-none"
                />
              </div>

              {src?.type === 'bess' && (
                <div>
                  <label className="text-zinc-400 font-mono block mb-1">
                    Battery SOC (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={soc}
                    onChange={(e) => setSoc(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* Load-Specific: Critical Process & Max Shed Capacity */}
          {!isGen && (
            <div className="space-y-3 pt-2 border-t border-zinc-800">
              <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/60 border border-zinc-800">
                <div className="flex items-center gap-2">
                  <Lock className={`w-4 h-4 ${isCritical ? 'text-amber-400' : 'text-zinc-500'}`} />
                  <div>
                    <span className="text-white font-semibold block">Critical Process Hard Constraint</span>
                    <span className="text-[10px] text-zinc-400">
                      If enabled, LP solver cannot shed this load (shed = 0 MW).
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={isCritical}
                  onChange={(e) => setIsCritical(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
              </div>

              {!isCritical && (
                <div>
                  <label className="text-zinc-400 font-mono block mb-1">
                    Max Shedding Capacity (MW)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={powerMW}
                    value={maxShedMW}
                    onChange={(e) => setMaxShedMW(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-xs font-mono focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-zinc-800 bg-zinc-900/40 flex items-center justify-between">
          <button
            type="button"
            onClick={handleDelete}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-950/60 border border-red-900/60 text-red-400 hover:bg-red-900/60 text-xs font-medium transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Asset
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-bold transition-colors shadow-md shadow-cyan-500/20"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
