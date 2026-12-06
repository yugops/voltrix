import React from 'react';
import { LandingPage } from '@/components/landing/LandingPage';
import { VoltrixControlRoom } from '@/components/circuit/VoltrixControlRoom';
import { ContainerScroll } from '@/components/ui/container-scroll-animation';
import { VoltrixDotGrid } from '@/components/ui/VoltrixDotGrid';

export function App() {
  const scrollToControlRoom = () => {
    const el = document.getElementById('control-room');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="relative w-full min-h-screen bg-[#F1EBDD] text-[#0A0A0A] selection:bg-[#FFD400] selection:text-[#0A0A0A] font-sans">
      {/* PAGE 1: Dedicated Hero / Overview Section */}
      <LandingPage onEnterControlRoom={scrollToControlRoom} />

      {/* PAGE 2: Control Room Wrapped in 3D Container Scroll Animation */}
      <section id="control-room" className="relative z-20 w-full overflow-hidden pt-8 pb-16 bg-[#F1EBDD]">
        {/* Reusable Dot Grid across Page 2 background */}
        <VoltrixDotGrid />
        
        {/* Page Content sits cleanly above the grid */}
        <div className="relative z-10">
          <ContainerScroll>
            <VoltrixControlRoom />
          </ContainerScroll>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-20 border-t-4 border-black bg-white py-10 px-4 text-center font-mono text-black">
        <div className="max-w-3xl mx-auto flex flex-col items-center gap-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-yellow-300 text-black border-2 border-black rounded-lg shadow-[3px_3px_0px_0px_#000] font-black text-xs uppercase tracking-wider">
            <span>⚡ VOLTRIX INDUSTRIAL COGNITIVE STACK</span>
          </div>
          <p className="text-xs text-zinc-800 leading-relaxed font-bold">
            Autonomous Industrial Microgrid Decision Support • BiLSTM Quantile Forecaster • Deterministic LP Optimizer • Gemini Explanatory Curtain
          </p>
          <div className="text-[10px] text-zinc-600 uppercase tracking-widest pt-2 border-t-2 border-black font-bold">
            SECURE SCADA / EMS AUDIT DATABASE ACTIVE • COMPLIANCE IEC 61850
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
