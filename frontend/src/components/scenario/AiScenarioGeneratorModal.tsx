import React, { useState } from 'react';
import {
  GeminiScenario,
  GenerateScenarioRequest,
  ScenarioDifficulty,
  ScenarioSeverity,
} from '@/types/scenario';
import { validateGeminiScenario } from '@/lib/scenarioValidator';
import {
  Sparkles,
  RefreshCw,
  X,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Layers,
  Clock,
  Cpu,
  Building2,
  ShieldAlert,
  ArrowRight,
  Sliders,
} from 'lucide-react';

interface AiScenarioGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyScenario: (scenario: GeminiScenario) => void;
}

const GENERATION_STEPS = [
  'Contacting Gemini AI Model...',
  'Synthesizing plant manufacturing archetype...',
  'Configuring generation sources and sheddable loads...',
  'Simulating stochastic operating situation and events...',
  'Running semantic validation and constraint checks...',
  'Scenario generated successfully.',
];

export const AiScenarioGeneratorModal: React.FC<AiScenarioGeneratorModalProps> = ({
  isOpen,
  onClose,
  onApplyScenario,
}) => {
  // Generation Options
  const [factoryType, setFactoryType] = useState<string>('Auto');
  const [difficulty, setDifficulty] = useState<ScenarioDifficulty | 'AUTO'>('AUTO');
  const [severity, setSeverity] = useState<ScenarioSeverity>('RANDOM');

  // Loading & Progress state
  const [isLoading, setIsLoading] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Result Preview
  const [scenario, setScenario] = useState<GeminiScenario | null>(null);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setScenario(null);
    setStepIndex(0);

    // Animate progress steps for UX
    const interval = setInterval(() => {
      setStepIndex((prev) => (prev < GENERATION_STEPS.length - 2 ? prev + 1 : prev));
    }, 450);

    try {
      const requestPayload: GenerateScenarioRequest = {
        factoryType,
        difficulty,
        severity,
        seed: Math.floor(100000 + Math.random() * 900000),
      };

      const res = await fetch('/api/ai/generate-scenario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Server returned status ${res.status}: ${text}`);
      }

      const data: GeminiScenario = await res.json();

      // Client-side Semantic Validation (Section 22)
      const valResult = validateGeminiScenario(data);
      if (!valResult.valid) {
        throw new Error(`Semantic Validation Failed: ${valResult.errors.join('; ')}`);
      }

      clearInterval(interval);
      setStepIndex(GENERATION_STEPS.length - 1);
      setScenario(data);
    } catch (err: any) {
      clearInterval(interval);
      setErrorMsg(err.message || 'Failed to generate scenario.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUseScenario = () => {
    if (!scenario) return;
    onApplyScenario(scenario);
    onClose();
  };

  // Metrics for preview
  const genComps = scenario?.components.filter((c) => c.energyRole === 'generation') || [];
  const loadComps = scenario?.components.filter((c) => c.energyRole === 'consumption') || [];
  const totalGen = genComps.reduce((sum, c) => (c.status === 'ONLINE' ? sum + c.currentPowerMW : sum), 0);
  const totalDemand = loadComps.reduce((sum, c) => (c.status === 'ONLINE' ? sum + c.currentPowerMW : sum), 0);
  const netMW = Math.round((totalGen - totalDemand) * 10) / 10;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-3xl rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="p-4 md:p-5 border-b border-zinc-800/80 bg-zinc-900/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 via-fuchsia-500 to-amber-400 p-[1px] flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full bg-zinc-950 rounded-[11px] flex items-center justify-center text-cyan-400">
                <Sparkles className="w-5 h-5 animate-pulse" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">
                  Gemini AI Factory & Scenario Generator
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 border border-cyan-800 text-cyan-300 font-semibold">
                  Google Gemini
                </span>
              </div>
              <p className="text-xs text-zinc-400 font-sans">
                Generates realistic factory archetypes, operating conditions, and timeline events into VOLTRIX.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 md:p-6 overflow-y-auto space-y-6 flex-1 text-xs font-sans">
          
          {/* Controls Bar: Factory Type, Difficulty, Severity */}
          <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 flex flex-wrap items-center gap-4">
            
            {/* Factory Type */}
            <div className="flex-1 min-w-[150px]">
              <label className="text-[11px] font-mono text-zinc-400 block mb-1">Factory Type</label>
              <select
                value={factoryType}
                onChange={(e) => setFactoryType(e.target.value)}
                disabled={isLoading}
                className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-xs font-medium focus:border-cyan-500 focus:outline-none cursor-pointer"
              >
                <option value="Auto">Auto (Random Archetype)</option>
                <option value="Steel Manufacturing">Steel Manufacturing</option>
                <option value="Automotive Manufacturing">Automotive Assembly</option>
                <option value="Semiconductor Fabrication">Semiconductor Foundry</option>
                <option value="Chemical Processing">Continuous Chemical</option>
                <option value="Cement Plant">Cement & Mineral Processing</option>
                <option value="Data Center">Enterprise AI Data Center</option>
              </select>
            </div>

            {/* Difficulty */}
            <div className="flex-1 min-w-[130px]">
              <label className="text-[11px] font-mono text-zinc-400 block mb-1">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as any)}
                disabled={isLoading}
                className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-xs font-medium focus:border-cyan-500 focus:outline-none cursor-pointer"
              >
                <option value="AUTO">Auto</option>
                <option value="EASY">Easy (Single Deficit/Surplus)</option>
                <option value="NORMAL">Normal (Stochastic Fluctuation)</option>
                <option value="COMPLEX">Complex (Surge + Outage)</option>
                <option value="CRITICAL">Critical (Multi-Constraint)</option>
              </select>
            </div>

            {/* Severity */}
            <div className="flex-1 min-w-[130px]">
              <label className="text-[11px] font-mono text-zinc-400 block mb-1">Target Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as any)}
                disabled={isLoading}
                className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-xs font-medium focus:border-cyan-500 focus:outline-none cursor-pointer"
              >
                <option value="RANDOM">Random</option>
                <option value="NORMAL">Normal (Surplus / Balanced)</option>
                <option value="WARNING">Warning (Manageable Shortfall)</option>
                <option value="CRITICAL">Critical (High Grid/Curtailment Stress)</option>
              </select>
            </div>

            {/* Generate Trigger Button */}
            <div className="self-end pt-1">
              <button
                onClick={handleGenerate}
                disabled={isLoading}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-fuchsia-500 hover:from-cyan-400 hover:to-fuchsia-400 disabled:opacity-50 text-black text-xs font-bold transition-all shadow-lg shadow-cyan-500/20 flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                <span>{scenario ? 'Regenerate' : 'Generate AI Scenario'}</span>
              </button>
            </div>
          </div>

          {/* Progress Animation State */}
          {isLoading && (
            <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col items-center justify-center gap-3 text-center animate-pulse">
              <div className="w-12 h-12 rounded-full border-2 border-cyan-500 border-t-transparent animate-spin mb-1" />
              <span className="text-sm font-semibold text-white">
                {GENERATION_STEPS[stepIndex]}
              </span>
              <span className="text-[11px] font-mono text-zinc-400">
                Synthesizing schema-constrained industrial scenario via Gemini API...
              </span>
            </div>
          )}

          {/* Error Alert */}
          {errorMsg && (
            <div className="p-4 rounded-xl bg-red-950/60 border border-red-800 text-red-300 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-white mb-0.5">Scenario Generation Failed</strong>
                <p className="text-zinc-300 leading-relaxed font-mono">{errorMsg}</p>
                <button
                  onClick={handleGenerate}
                  className="mt-2 px-3 py-1 rounded-lg bg-red-900 text-white font-mono hover:bg-red-800 transition-colors"
                >
                  Retry Generation
                </button>
              </div>
            </div>
          )}

          {/* Scenario Preview Card (Section 16) */}
          {scenario && !isLoading && (
            <div className="space-y-4">
              
              {/* Header Box: Factory Info & Badges */}
              <div className="p-5 rounded-2xl bg-zinc-900 border border-zinc-800 flex flex-col gap-3 relative overflow-hidden">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs font-mono uppercase text-zinc-400">
                      {scenario.factory.type} • {scenario.factory.shift}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                      Diff: {scenario.metadata.difficulty}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                        scenario.metadata.severity === 'CRITICAL'
                          ? 'bg-red-950 text-red-300 border border-red-800'
                          : scenario.metadata.severity === 'WARNING'
                          ? 'bg-amber-950 text-amber-300 border border-amber-800'
                          : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                      }`}
                    >
                      {scenario.metadata.severity}
                    </span>
                  </div>
                </div>

                <h3 className="text-lg font-bold text-white tracking-tight">
                  {scenario.factory.name}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {scenario.factory.description}
                </p>

                {/* Situation Banner */}
                <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/80 mt-1">
                  <span className="text-[10px] uppercase font-mono text-cyan-400 font-bold block mb-0.5">
                    Operating Situation: {scenario.metadata.situationTitle}
                  </span>
                  <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                    {scenario.metadata.situationDescription}
                  </p>
                </div>
              </div>

              {/* Energy Metrics 3-Card Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 text-center">
                  <span className="text-[10px] text-zinc-400 block mb-0.5">
                    Generation ({genComps.length} Sources)
                  </span>
                  <span className="text-base font-bold text-cyan-400">{totalGen.toFixed(1)} MW</span>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 text-center">
                  <span className="text-[10px] text-zinc-400 block mb-0.5">
                    Demand ({loadComps.length} Loads)
                  </span>
                  <span className="text-base font-bold text-fuchsia-400">{totalDemand.toFixed(1)} MW</span>
                </div>

                <div
                  className={`p-3 rounded-xl border text-center ${
                    netMW < 0
                      ? 'bg-amber-950/40 border-amber-800/80 text-amber-400'
                      : 'bg-emerald-950/40 border-emerald-800/80 text-emerald-400'
                  }`}
                >
                  <span className="text-[10px] text-zinc-400 block mb-0.5">Initial Net Balance</span>
                  <span className="text-base font-bold">
                    {netMW > 0 ? `+${netMW.toFixed(1)}` : `${netMW.toFixed(1)}`} MW
                  </span>
                </div>
              </div>

              {/* Timeline Events Preview */}
              {scenario.events.length > 0 && (
                <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-white font-mono flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-cyan-400" />
                      Simulation Timeline Events ({scenario.events.length} dynamic shifts)
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500">15-min window</span>
                  </div>

                  <div className="space-y-1.5">
                    {scenario.events.map((ev, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800/80 flex items-center justify-between text-[11px] font-mono"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-cyan-300 font-bold">
                            T+{ev.timeOffsetMinutes}m
                          </span>
                          <span className="text-zinc-200">{ev.description}</span>
                        </div>
                        <span
                          className={`font-bold ${
                            ev.value >= 0 ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {ev.value >= 0 ? `+${ev.value}` : ev.value} MW
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Explanatory Callout */}
              {scenario.metadata.whyThisScenario && (
                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800/80 text-[11px] text-zinc-400 leading-relaxed font-sans">
                  <strong className="text-zinc-200 block mb-0.5">Why This Scenario?</strong>
                  {scenario.metadata.whyThisScenario}
                </div>
              )}

              {/* Generation Attribution */}
              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 px-1">
                <span>Model: {scenario.metadata.generatedBy}</span>
                <span>Seed ID: #{scenario.metadata.scenarioSeed}</span>
              </div>
            </div>
          )}

          {/* Initial state before first generation */}
          {!scenario && !isLoading && !errorMsg && (
            <div className="p-10 rounded-2xl bg-zinc-900/30 border border-zinc-800/60 border-dashed text-center flex flex-col items-center justify-center gap-3 text-zinc-400">
              <Sparkles className="w-8 h-8 text-cyan-400/80" />
              <div>
                <h4 className="text-sm font-semibold text-white mb-1">
                  Ready to Synthesize Factory Energy Scenario
                </h4>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  Click the button above to generate a unique industrial scenario with dynamic sources, loads, grid limits, and timeline events.
                </p>
              </div>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-zinc-800 bg-zinc-900/50 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs font-medium transition-colors"
          >
            Cancel
          </button>

          {scenario && (
            <div className="flex items-center gap-3">
              <button
                onClick={handleGenerate}
                disabled={isLoading}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate
              </button>
              <button
                onClick={handleUseScenario}
                className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-bold transition-all shadow-md shadow-cyan-500/20 flex items-center gap-2 cursor-pointer"
              >
                <span>Use This Scenario</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
