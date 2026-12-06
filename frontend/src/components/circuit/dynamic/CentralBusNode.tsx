import React from 'react';
import { CentralBusLayout } from './circuitTypes';
import { Zap, AlertTriangle, CheckCircle2, ShieldCheck, Activity } from 'lucide-react';

interface CentralBusNodeProps {
  bus: CentralBusLayout;
  isHighlighted?: boolean;
}

export const CentralBusNode: React.FC<CentralBusNodeProps> = ({
  bus,
  isHighlighted = false,
}) => {
  const isDeficit = bus.status === 'deficit';
  const isSurplus = bus.status === 'surplus';

  return (
    <div
      style={{
        width: bus.width,
        height: bus.height,
      }}
      className={`rounded-2xl border p-4 flex flex-col justify-between relative overflow-hidden select-none shadow-2xl transition-all duration-300 ${
        isHighlighted
          ? 'border-cyan-400 ring-2 ring-cyan-500/40 shadow-[0_0_35px_rgba(6,182,212,0.4)]'
          : isDeficit
          ? 'border-amber-600/80 bg-zinc-950/95 shadow-[0_0_28px_rgba(245,158,11,0.25)]'
          : 'border-cyan-500/60 bg-zinc-950/95 shadow-[0_0_24px_rgba(6,182,212,0.25)]'
      }`}
    >
      {/* Dynamic Background Ambient Flow Pulse */}
      <div
        className={`absolute inset-0 pointer-events-none opacity-20 transition-all duration-500 ${
          isDeficit ? 'bg-amber-500/30' : isSurplus ? 'bg-emerald-500/25' : 'bg-cyan-500/20'
        }`}
      />

      {/* Top Header: Title + Net Balance Pill */}
      <div className="flex items-center justify-between z-10">
        <div className="flex items-center gap-2">
          <div
            className={`p-1.5 rounded-lg border ${
              isDeficit
                ? 'bg-amber-950/80 border-amber-800 text-amber-400'
                : 'bg-cyan-950/80 border-cyan-800 text-cyan-400'
            }`}
          >
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white font-mono flex items-center gap-1.5">
              Central Switchgear Power Bus
            </h4>
            <span className="text-[10px] text-zinc-400 font-mono">
              Main Plant Distribution Busbar
            </span>
          </div>
        </div>

        {/* Net Status Badge */}
        <div
          className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border flex items-center gap-1.5 ${
            isDeficit
              ? 'bg-amber-950 border-amber-800 text-amber-300 animate-pulse'
              : isSurplus
              ? 'bg-emerald-950 border-emerald-800 text-emerald-300'
              : 'bg-cyan-950 border-cyan-800 text-cyan-300'
          }`}
        >
          {isDeficit ? (
            <AlertTriangle className="w-3 h-3 text-amber-400" />
          ) : (
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          )}
          <span>
            {isDeficit
              ? 'Deficit Predicted (15-min)'
              : isSurplus
              ? 'Surplus Operating'
              : 'Power Balanced'}
          </span>
        </div>
      </div>

      {/* Center Row: Net Balance MW + Total Gen vs Total Demand */}
      <div className="grid grid-cols-3 gap-2 items-center my-1 z-10">
        {/* Total Supply */}
        <div className="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800/80 text-center">
          <span className="text-[9px] uppercase tracking-wider text-zinc-400 font-mono block">
            Total Gen (In)
          </span>
          <span className="text-sm md:text-base font-extrabold font-mono text-cyan-300">
            {bus.totalGenMW.toFixed(1)}{' '}
            <span className="text-[10px] font-normal text-zinc-400">MW</span>
          </span>
        </div>

        {/* Main Net Balance Gauge */}
        <div
          className={`p-2 rounded-xl border text-center flex flex-col justify-center items-center ${
            isDeficit
              ? 'bg-amber-950/40 border-amber-800/80'
              : 'bg-emerald-950/40 border-emerald-800/80'
          }`}
        >
          <span className="text-[9px] uppercase tracking-wider text-zinc-400 font-mono block">
            Net Bus Balance
          </span>
          <span
            className={`text-lg md:text-xl font-extrabold font-mono tracking-tight ${
              isDeficit
                ? 'text-amber-400'
                : isSurplus
                ? 'text-emerald-400'
                : 'text-cyan-400'
            }`}
          >
            {bus.netBalanceMW > 0 ? `+${bus.netBalanceMW.toFixed(1)}` : `${bus.netBalanceMW.toFixed(1)}`}{' '}
            <span className="text-xs font-normal">MW</span>
          </span>
        </div>

        {/* Total Demand */}
        <div className="p-2 rounded-xl bg-zinc-900/90 border border-zinc-800/80 text-center">
          <span className="text-[9px] uppercase tracking-wider text-zinc-400 font-mono block">
            Total Demand (Out)
          </span>
          <span className="text-sm md:text-base font-extrabold font-mono text-fuchsia-300">
            {bus.totalDemandMW.toFixed(1)}{' '}
            <span className="text-[10px] font-normal text-zinc-400">MW</span>
          </span>
        </div>
      </div>

      {/* Bottom Sub-line: Visual Conduit Bus Indicator */}
      <div className="flex items-center justify-between z-10 pt-1.5 border-t border-zinc-800/60 text-[10px] font-mono text-zinc-500">
        <span className="flex items-center gap-1">
          <Activity className="w-3 h-3 text-cyan-400" />
          Synchronous Bus Frequency: 60.0 Hz
        </span>
        <span className="text-zinc-400 font-semibold">
          {isDeficit
            ? `Shortfall of ${Math.abs(bus.netBalanceMW).toFixed(1)} MW requires dispatch response`
            : 'Internal switchgear circuit operating nominal'}
        </span>
      </div>
    </div>
  );
};
