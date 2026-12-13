import React from 'react';
import { Activity } from 'lucide-react';

export interface BiLSTMTrajectoryGraphProps {
  demandMW?: number;
  deficitMW?: number;
  className?: string;
}

export const BiLSTMTrajectoryGraph: React.FC<BiLSTMTrajectoryGraphProps> = ({
  demandMW = 72,
  deficitMW = 25,
  className = '',
}) => {
  return (
    <div
      className={`bg-[#f8f6ee] border-[3px] border-black rounded-2xl shadow-[6px_6px_0px_0px_#000] p-4 sm:p-5 select-none ${className}`}
    >
      {/* Header matching Image 4 reference */}
      <div className="flex items-center justify-between pb-3 border-b-2 border-black">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-black stroke-[3]" />
          <h3 className="font-mono font-black text-xs sm:text-sm uppercase tracking-wider text-black">
            BiLSTM 15-MINUTE FORECAST TRAJECTORY
          </h3>
        </div>
        <span className="px-3 py-1 rounded-lg bg-[#eeebe0] border-2 border-black font-mono font-black text-[11px] text-black uppercase tracking-wider shadow-[2px_2px_0px_0px_#000]">
          P10 / P50 / P90 QUANTILES
        </span>
      </div>

      {/* Inner Chart Box with thick black border */}
      <div className="mt-3 bg-[#f0ece1] border-2 border-black rounded-xl p-3 sm:p-4 relative">
        <svg
          viewBox="0 0 440 200"
          className="w-full h-auto"
          style={{ overflow: 'visible' }}
        >
          <defs>
            <linearGradient id="purpleConfidenceGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c084fc" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#e9d5ff" stopOpacity="0.25" />
            </linearGradient>
          </defs>

          {/* Horizontal Dashed Gridlines */}
          {/* 80MW Gridline */}
          <line
            x1="55"
            y1="35"
            x2="410"
            y2="35"
            stroke="#d6d2c4"
            strokeWidth="1.5"
            strokeDasharray="4,4"
          />
          {/* 50MW Gridline */}
          <line
            x1="55"
            y1="80"
            x2="410"
            y2="80"
            stroke="#d6d2c4"
            strokeWidth="1.5"
            strokeDasharray="4,4"
          />
          {/* 25MW Gridline */}
          <line
            x1="55"
            y1="125"
            x2="410"
            y2="125"
            stroke="#d6d2c4"
            strokeWidth="1.5"
            strokeDasharray="4,4"
          />
          {/* 0MW Solid Baseline */}
          <line
            x1="55"
            y1="165"
            x2="410"
            y2="165"
            stroke="#716d5e"
            strokeWidth="2.5"
          />

          {/* Y-Axis Labels */}
          <text x="12" y="39" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            80MW
          </text>
          <text x="12" y="84" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            50MW
          </text>
          <text x="12" y="129" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            25MW
          </text>
          <text x="18" y="169" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            0MW
          </text>

          {/* Red Dashed Factory Demand Line */}
          <line
            x1="80"
            y1="55"
            x2="390"
            y2="55"
            stroke="#e11d48"
            strokeWidth="2.5"
            strokeDasharray="5,5"
          />
          <text
            x="320"
            y="48"
            fill="#e11d48"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="black"
          >
            Demand: {demandMW} MW
          </text>

          {/* p10-p90 Confidence Purple Shaded Band */}
          <polygon
            points="80,72 180,95 280,118 385,138 385,172 280,158 180,140 80,92"
            fill="url(#purpleConfidenceGrad)"
          />

          {/* Blue p50 Trajectory Curve Line */}
          <polyline
            points="80,82 180,108 280,132 385,152"
            fill="none"
            stroke="#0284c7"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Orange Vertical Deficit Indicator at t+15m */}
          <line
            x1="385"
            y1="55"
            x2="385"
            y2="152"
            stroke="#d97706"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <text
            x="332"
            y="108"
            fill="#d97706"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="black"
          >
            Deficit: {deficitMW} MW
          </text>

          {/* X-Axis Time Labels */}
          <text x="70" y="185" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            Now (t)
          </text>
          <text x="170" y="185" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            t+5m
          </text>
          <text x="270" y="185" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            t+10m
          </text>
          <text x="365" y="185" fill="#000000" fontSize="10" fontFamily="monospace" fontWeight="bold">
            t+15m
          </text>

          {/* Small gauge / meter icon in corner matching Image 4 */}
          <circle cx="25" cy="180" r="5" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
          <line x1="25" y1="180" x2="28" y2="177" stroke="#38bdf8" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Legend Row matching Image 4 */}
      <div className="flex flex-wrap items-center justify-between text-[11px] font-mono font-black text-black pt-3 mt-3 border-t-2 border-black gap-2">
        <span className="flex items-center gap-2">
          <span className="w-5 h-1.5 bg-[#0284c7] rounded-sm" />
          p50 Trajectory
        </span>
        <span className="flex items-center gap-2">
          <span className="w-5 h-3 bg-[#c084fc]/50 border border-purple-400 rounded-sm" />
          p10-p90 Confidence
        </span>
        <span className="flex items-center gap-2">
          <span className="w-5 h-0 border-t-2 border-dashed border-[#e11d48]" />
          Factory Demand
        </span>
      </div>
    </div>
  );
};

export default BiLSTMTrajectoryGraph;
