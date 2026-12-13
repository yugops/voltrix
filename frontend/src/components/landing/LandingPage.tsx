import React from 'react';
import { ArrowRight, AlertTriangle, Sparkles } from 'lucide-react';
import { VoltrixDotGrid } from '@/components/ui/VoltrixDotGrid';

export interface LandingPageProps {
  onEnterControlRoom?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterControlRoom }) => {
  const handleScrollToControlRoom = () => {
    if (onEnterControlRoom) {
      onEnterControlRoom();
    } else {
      const el = document.getElementById('control-room');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="voltrix-landing-page relative w-full min-h-screen bg-[#F1EBDD] text-[#0A0A0A] font-sans flex flex-col justify-between selection:bg-[#FFD400] selection:text-[#0A0A0A]">
      {/* ===================================================================== */}
      {/* 1. CLEAN SOLID WHITE NAVBAR - NO DOTS                                 */}
      {/* ===================================================================== */}
      <nav className="relative z-40 w-full border-b-[3px] border-[#0A0A0A] bg-white sticky top-0 px-6 sm:px-10 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Restored Custom VOLTRIX Wordmark with Natural Proportions & Dimensional Layers */}
          <div
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="cursor-pointer select-none group flex items-center"
            title="VOLTRIX"
          >
            <span
              className="font-display font-black text-3xl sm:text-[34px] tracking-tight uppercase text-[#0A0A0A] inline-block transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 leading-none"
              style={{
                textShadow: '2.5px 2.5px 0px #FFD400, 5px 5px 0px #39D9FF, 7.5px 7.5px 0px #0A0A0A',
              }}
            >
              VOLTRIX
            </span>
          </div>

          {/* Simple Restrained Nav: "HOW IT WORKS" only */}
          <div>
            <button
              onClick={handleScrollToControlRoom}
              className="font-display text-xs sm:text-sm font-bold uppercase tracking-wider text-[#0A0A0A] hover:underline underline-offset-4 decoration-2 cursor-pointer transition-all"
            >
              HOW IT WORKS →
            </button>
          </div>
        </div>
      </nav>

      {/* ===================================================================== */}
      {/* 2. MAIN HERO SECTION (CREAM + LARGE VISIBLE BLACK DOTS)               */}
      {/* ===================================================================== */}
      <div className="relative flex-1 w-full bg-[#F1EBDD] overflow-hidden flex flex-col justify-center">
        {/* Large Visible Black Dot Grid strictly on Page 1 cream background */}
        <VoltrixDotGrid />

        <main className="relative z-10 max-w-7xl w-full mx-auto px-6 sm:px-10 py-10 sm:py-16 md:py-20 flex flex-col justify-center">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          
          {/* ----------------------------------------------------------------- */}
          {/* LEFT COLUMN: HERO HEADLINE & NATURAL VALUE PROPOSITION            */}
          {/* ----------------------------------------------------------------- */}
          <div className="lg:col-span-7 flex flex-col items-start text-left">
            {/* Primary Hero Headline */}
            <h1 className="font-headline uppercase text-[#0A0A0A] text-5xl sm:text-6xl md:text-7xl lg:text-[76px] xl:text-[84px] tracking-tight leading-[0.94] select-none">
              KNOW THE<br />
              SHORTAGE<br />
              BEFORE IT HITS.
            </h1>

            {/* Natural One-Sentence Explanation */}
            <p className="font-display text-base sm:text-lg md:text-xl text-zinc-800 font-medium leading-relaxed max-w-xl mt-6 mb-8">
              VOLTRIX predicts energy supply, detects upcoming power shortfalls, and recommends how available power should be allocated across industrial operations.
            </p>

            {/* Primary Call To Action Button */}
            <div>
              <button
                onClick={handleScrollToControlRoom}
                className="px-8 py-4 rounded-lg bg-[#FFD400] hover:bg-[#ffe14d] text-[#0A0A0A] font-display font-extrabold text-sm sm:text-base uppercase tracking-wider border-[3px] border-[#0A0A0A] shadow-[5px_5px_0_0_#0A0A0A] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0_0_#0A0A0A] active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer flex items-center gap-3"
              >
                <span>EXPLORE VOLTRIX</span>
                <ArrowRight className="w-4 h-4 stroke-[3]" />
              </button>
            </div>
          </div>

          {/* ----------------------------------------------------------------- */}
          {/* RIGHT COLUMN: VOLTRIX DECISION SNAPSHOT + FLOATING CO2e BADGE     */}
          {/* ----------------------------------------------------------------- */}
          <div className="lg:col-span-5 relative flex justify-center lg:justify-end mt-6 lg:mt-0">
            {/* The Main Decision Snapshot Card */}
            <div className="w-full max-w-[430px] rounded-2xl bg-white border-[3px] border-[#0A0A0A] shadow-[6px_6px_0_0_#0A0A0A] p-5 sm:p-6 flex flex-col gap-4 text-[#0A0A0A]">
              
              {/* Snapshot Header */}
              <div className="flex items-center justify-between pb-3 border-b-2 border-[#0A0A0A]">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-sm bg-[#FFD400] border border-[#0A0A0A]" />
                  <span className="font-mono font-bold text-xs uppercase tracking-wider text-[#0A0A0A]">
                    VOLTRIX / DECISION SNAPSHOT
                  </span>
                </div>
                <span className="font-mono text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                  TELEMETRY SNAPSHOT
                </span>
              </div>

              {/* 1. Supply & Demand Composition */}
              <div>
                <div className="flex items-center justify-between font-mono text-[10px] font-bold text-zinc-500 uppercase tracking-wider mb-2">
                  <span>SUPPLY</span>
                  <span>DEMAND SHARE</span>
                </div>

                <div className="space-y-1.5 font-mono text-xs">
                  {/* Solar */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center justify-between w-28">
                      <span className="font-bold text-zinc-700">SOLAR</span>
                      <span className="text-zinc-900 font-bold">73 MW</span>
                    </div>
                    <div className="flex-1 h-3 rounded bg-zinc-100 border border-[#0A0A0A] overflow-hidden flex">
                      <div className="h-full bg-[#39D9FF]" style={{ width: '73%' }} />
                    </div>
                  </div>

                  {/* Wind */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center justify-between w-28">
                      <span className="font-bold text-zinc-700">WIND</span>
                      <span className="text-zinc-900 font-bold">25 MW</span>
                    </div>
                    <div className="flex-1 h-3 rounded bg-zinc-100 border border-[#0A0A0A] overflow-hidden flex">
                      <div className="h-full bg-[#39D9FF]/70" style={{ width: '25%' }} />
                    </div>
                  </div>

                  {/* Battery */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center justify-between w-28">
                      <span className="font-bold text-zinc-700">BATTERY</span>
                      <span className="text-zinc-900 font-bold">10 MW</span>
                    </div>
                    <div className="flex-1 h-3 rounded bg-zinc-100 border border-[#0A0A0A] overflow-hidden flex">
                      <div className="h-full bg-[#FF8CCF]" style={{ width: '10%' }} />
                    </div>
                  </div>

                  {/* Grid */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center justify-between w-28">
                      <span className="font-bold text-zinc-700">GRID</span>
                      <span className="text-zinc-900 font-bold">60 MW</span>
                    </div>
                    <div className="flex-1 h-3 rounded bg-zinc-100 border border-[#0A0A0A] overflow-hidden flex">
                      <div className="h-full bg-zinc-800" style={{ width: '60%' }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Divider */}
              <div className="border-t-2 border-[#0A0A0A] pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono font-bold text-[10px] uppercase tracking-wider text-zinc-600">
                    RENEWABLE FORECAST
                  </span>
                  <span className="font-mono font-bold text-[10px] text-[#FF5A00] uppercase">
                    15m Lookahead
                  </span>
                </div>

                {/* Trajectory Curve SVG */}
                <div className="w-full h-12 bg-[#F8F6F0] rounded-lg border border-[#0A0A0A] p-1.5 relative overflow-hidden flex items-end">
                  <svg
                    viewBox="0 0 300 48"
                    className="w-full h-full stroke-[#0A0A0A] fill-none overflow-visible"
                    preserveAspectRatio="none"
                  >
                    {/* Deficit Shaded Zone */}
                    <path
                      d="M 140 22 C 180 38, 220 42, 300 44 L 300 48 L 140 48 Z"
                      fill="rgba(255, 90, 0, 0.25)"
                      stroke="none"
                    />
                    {/* Trajectory Drop Line */}
                    <path
                      d="M 0 16 C 60 14, 110 18, 140 22 C 180 38, 220 42, 300 44"
                      strokeWidth="2.5"
                      stroke="#0A0A0A"
                    />
                    {/* Shortfall Point Indicator */}
                    <circle cx="140" cy="22" r="3.5" fill="#FF5A00" stroke="#0A0A0A" strokeWidth="1.5" />
                  </svg>
                  <span className="absolute top-1 right-2 text-[9px] font-mono font-bold text-[#FF5A00]">
                    SUPPLY CRASH DETECTED
                  </span>
                </div>

                {/* Available vs Industrial Demand Stats */}
                <div className="flex items-center justify-between font-mono text-xs mt-2.5 pt-1">
                  <div>
                    <span className="text-zinc-500 text-[10px] block uppercase font-medium">AVAILABLE</span>
                    <strong className="text-sm font-bold text-zinc-900">108 MW</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-zinc-500 text-[10px] block uppercase font-medium">INDUSTRIAL DEMAND</span>
                    <strong className="text-sm font-bold text-zinc-900">126 MW</strong>
                  </div>
                </div>

                {/* Shortfall Alert Strip */}
                <div className="mt-2.5 p-2 rounded-lg bg-[#FF5A00] text-white border-2 border-[#0A0A0A] shadow-[2px_2px_0_0_#0A0A0A] flex items-center justify-between font-mono text-xs font-bold">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-yellow-300 stroke-[3]" />
                    <span>18 MW SHORTFALL DETECTED</span>
                  </div>
                  <span className="text-[10px] bg-black px-1.5 py-0.5 rounded text-white">CRITICAL</span>
                </div>
              </div>

              {/* 3. VOLTRIX Optimized Plan */}
              <div className="border-t-2 border-[#0A0A0A] pt-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono font-bold text-[10px] uppercase tracking-wider text-pink-700 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-pink-600 fill-pink-300" />
                    VOLTRIX OPTIMIZED PLAN
                  </span>
                </div>

                <div className="bg-[#FFF0F7] rounded-lg border border-[#0A0A0A] p-2.5 space-y-1 font-mono text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-800">BATTERY DISPATCH</span>
                    <strong className="text-emerald-700 font-bold">+8 MW</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-800">LOAD SHIFT</span>
                    <strong className="text-blue-700 font-bold">-10 MW</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-800">GRID IMPORT</span>
                    <strong className="text-zinc-600 font-bold">0 MW</strong>
                  </div>
                </div>

                {/* Review Decision CTA */}
                <button
                  onClick={handleScrollToControlRoom}
                  className="w-full mt-3 py-2.5 rounded-lg bg-[#39D9FF] hover:bg-[#25c4ea] text-[#0A0A0A] font-display font-bold text-xs uppercase tracking-wider border-2 border-[#0A0A0A] shadow-[3px_3px_0_0_#0A0A0A] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>REVIEW DECISION →</span>
                  <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                </button>
              </div>
            </div>

            {/* --------------------------------------------------------------- */}
            {/* 4. REPLACED FLOATING HERO BADGE: CO2e AVOIDED                   */}
            {/* --------------------------------------------------------------- */}
            <div
              className="absolute -bottom-5 -left-4 sm:-bottom-6 sm:-left-6 z-20 -rotate-6 hover:rotate-0 transition-transform cursor-pointer"
              onClick={handleScrollToControlRoom}
              title="Emissions avoided through automated clean dispatch"
            >
              <div className="px-4 py-2.5 rounded-xl bg-[#FFD400] border-[3px] border-[#0A0A0A] shadow-[5px_5px_0_0_#0A0A0A] flex flex-col items-center text-center">
                <span className="font-headline text-lg sm:text-xl tracking-tight leading-none text-[#0A0A0A]">
                  CO₂e
                </span>
                <span className="font-headline text-base sm:text-lg tracking-tight leading-none text-[#0A0A0A] mt-0.5">
                  AVOIDED
                </span>
                <span className="font-mono text-[8px] font-bold text-zinc-900 tracking-wider uppercase mt-1 border-t border-black/40 pt-0.5">
                  CLEAN DISPATCH
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>

      {/* ===================================================================== */}
      {/* 3. CLEAN SOLID WHITE TICKER STRIP - NO DOTS                           */}
      {/* ===================================================================== */}
      <footer className="relative z-20 w-full border-t-[3px] border-[#0A0A0A] bg-white py-4 px-6 sm:px-10">
        <div className="max-w-7xl mx-auto flex flex-col items-center text-center gap-1">
          {/* Main 5-Capability Poster Ribbon */}
          <div className="font-display font-extrabold text-xs sm:text-sm md:text-base uppercase tracking-wider text-[#0A0A0A] flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>FORECAST</span>
            <span className="text-[#FF5A00]">■</span>
            <span>FIND THE GAP</span>
            <span className="text-[#39D9FF]">■</span>
            <span>OPTIMIZE</span>
            <span className="text-[#FF8CCF]">■</span>
            <span>EXPLAIN</span>
            <span className="text-[#19D37A]">■</span>
            <span>HUMAN CONTROL</span>
          </div>

          {/* Secondary Subtitle */}
          <div className="font-mono text-[10px] sm:text-[11px] text-zinc-600 font-bold uppercase tracking-widest mt-0.5">
            BiLSTM Quantiles · Deficit Analysis · LP Dispatch · Gemini Explanation · Operator Approval
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
