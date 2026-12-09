import React, { useState, useEffect } from 'react';
import { GeminiScenario, ScenarioEvent } from '@/types/scenario';
import { PowerSource, PowerLoad } from '@/types/circuit';
import {
  Play,
  Pause,
  RotateCcw,
  Clock,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Sliders,
} from 'lucide-react';

interface ScenarioTimelinePlayerProps {
  scenario: GeminiScenario;
  sources: PowerSource[];
  loads: PowerLoad[];
  onUpdateSources: (sources: PowerSource[]) => void;
  onUpdateLoads: (loads: PowerLoad[]) => void;
  onResetScenario: () => void;
}

export const ScenarioTimelinePlayer: React.FC<ScenarioTimelinePlayerProps> = ({
  scenario,
  sources,
  loads,
  onUpdateSources,
  onUpdateLoads,
  onResetScenario,
}) => {
  const maxMinutes = scenario.initialState.simulationDurationMinutes || 15;
  const [currentMinute, setCurrentMinute] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Store base initial values to apply deltas deterministically
  const [initialSources] = useState<PowerSource[]>(() => JSON.parse(JSON.stringify(sources)));
  const [initialLoads] = useState<PowerLoad[]>(() => JSON.parse(JSON.stringify(loads)));

  // Playback timer (1 second real-time = 1 simulation minute)
  useEffect(() => {
    if (!isPlaying) return;

    const interval = setInterval(() => {
      setCurrentMinute((prev) => {
        if (prev >= maxMinutes) {
          setIsPlaying(false);
          return maxMinutes;
        }
        return prev + 1;
      });
    }, 1500);

    return () => clearInterval(interval);
  }, [isPlaying, maxMinutes]);

  // Deterministically recalculate components at current minute
  useEffect(() => {
    // Clone baseline
    const updatedSources: PowerSource[] = JSON.parse(JSON.stringify(initialSources));
    const updatedLoads: PowerLoad[] = JSON.parse(JSON.stringify(initialLoads));

    // Find all events that occurred up to currentMinute
    const activeEvents = scenario.events.filter((e) => e.timeOffsetMinutes <= currentMinute);

    activeEvents.forEach((ev) => {
      // Check if target is a source
      const src = updatedSources.find((s) => s.id === ev.targetComponentId);
      if (src) {
        if (ev.eventType === 'EQUIPMENT_OUTAGE') {
          src.status = 'tripped';
          src.currentOutputMW = 0;
        } else {
          src.currentOutputMW = Math.max(
            0,
            Math.min(src.maxCapacityMW, Math.round((src.currentOutputMW + ev.value) * 10) / 10)
          );
        }
      }

      // Check if target is a load
      const ld = updatedLoads.find((l) => l.id === ev.targetComponentId);
      if (ld) {
        if (ev.eventType === 'EQUIPMENT_OUTAGE') {
          ld.status = 'offline';
          ld.currentDemandMW = 0;
        } else {
          ld.currentDemandMW = Math.max(
            1,
            Math.round((ld.currentDemandMW + ev.value) * 10) / 10
          );
        }
      }
    });

    onUpdateSources(updatedSources);
    onUpdateLoads(updatedLoads);
  }, [currentMinute]);

  const handleReset = () => {
    setIsPlaying(false);
    setCurrentMinute(0);
    onResetScenario();
  };

  // Find next upcoming event
  const upcomingEvent = scenario.events.find((e) => e.timeOffsetMinutes > currentMinute);
  const recentEvent = [...scenario.events]
    .reverse()
    .find((e) => e.timeOffsetMinutes <= currentMinute);

  return (
    <div className="p-4 rounded-2xl bg-zinc-950 border border-cyan-800/60 shadow-xl flex flex-col gap-3 font-mono text-xs">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1 rounded-lg bg-cyan-950 border border-cyan-800 text-cyan-300">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="font-bold text-white uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              Active AI Scenario: {scenario.metadata.situationTitle}
              <span className="px-1.5 py-0.2 rounded text-[9px] bg-cyan-950 text-cyan-300 border border-cyan-800">
                Seed #{scenario.metadata.scenarioSeed}
              </span>
            </span>
            <span className="text-[10px] text-zinc-400 font-sans block">
              {scenario.factory.name} • {scenario.factory.type}
            </span>
          </div>
        </div>

        {/* Playback Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? 'Pause' : 'Play Timeline'}</span>
          </button>

          <button
            onClick={handleReset}
            className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
            title="Reset Simulation to T=0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrub Bar & Timeline Indicators */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5 text-cyan-300 font-bold">
            <Clock className="w-3.5 h-3.5" />
            Simulation Clock: T+{currentMinute} min / {maxMinutes} min
          </span>
          <span className="text-zinc-500">
            {recentEvent ? `Latest: ${recentEvent.description}` : 'Initial nominal state'}
          </span>
        </div>

        {/* Range Slider */}
        <div className="relative w-full flex items-center">
          <input
            type="range"
            min={0}
            max={maxMinutes}
            step={1}
            value={currentMinute}
            onChange={(e) => {
              setIsPlaying(false);
              setCurrentMinute(parseInt(e.target.value, 10));
            }}
            className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-zinc-900 rounded-lg appearance-none"
          />
        </div>

        {/* Event Markers on Timeline */}
        <div className="flex items-center justify-between text-[9px] text-zinc-500 pt-1">
          <span>T+0 (Start)</span>
          {scenario.events.map((ev, i) => (
            <span
              key={i}
              className={`px-1 py-0.2 rounded border ${
                currentMinute >= ev.timeOffsetMinutes
                  ? 'bg-cyan-950 border-cyan-800 text-cyan-300 font-bold'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}
            >
              T+{ev.timeOffsetMinutes}m ({ev.eventType.replace('_', ' ')})
            </span>
          ))}
          <span>T+{maxMinutes}m</span>
        </div>
      </div>
    </div>
  );
};
