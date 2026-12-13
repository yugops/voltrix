import React from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Tag,
  Eye,
  Sliders,
} from 'lucide-react';

interface CircuitControlsProps {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitCircuit: () => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  totalGenNodes: number;
  totalConNodes: number;
}

export const CircuitControls: React.FC<CircuitControlsProps> = ({
  zoom,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitCircuit,
  showLabels,
  onToggleLabels,
  totalGenNodes,
  totalConNodes,
}) => {
  return (
    <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-zinc-950/90 border border-zinc-800 backdrop-blur-md shadow-xl select-none z-30">
      {/* Node counts summary */}
      <div className="flex items-center gap-2 px-2.5 py-1 text-[11px] font-mono border-r border-zinc-800 text-zinc-400">
        <span className="text-cyan-400 font-bold">{totalGenNodes} Gen</span>
        <span>•</span>
        <span className="text-fuchsia-400 font-bold">{totalConNodes} Load</span>
      </div>

      {/* Zoom In */}
      <button
        onClick={onZoomIn}
        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
        title="Zoom In"
      >
        <ZoomIn className="w-3.5 h-3.5" />
      </button>

      {/* Zoom Readout & Reset */}
      <button
        onClick={onResetZoom}
        className="px-2 py-1 rounded-lg text-[11px] font-mono text-zinc-300 hover:text-white hover:bg-zinc-900 transition-colors"
        title="Reset Zoom (100%)"
      >
        {Math.round(zoom * 100)}%
      </button>

      {/* Zoom Out */}
      <button
        onClick={onZoomOut}
        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
        title="Zoom Out"
      >
        <ZoomOut className="w-3.5 h-3.5" />
      </button>

      {/* FIT CIRCUIT */}
      <button
        onClick={onFitCircuit}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-950/70 border border-cyan-800/80 text-cyan-300 hover:bg-cyan-900/60 text-xs font-semibold font-mono transition-colors shadow-sm"
        title="Fit Entire Circuit Diagram to Viewport"
      >
        <Maximize2 className="w-3 h-3" />
        <span>Fit Circuit</span>
      </button>

      {/* Toggle MW Conduit Labels */}
      <button
        onClick={onToggleLabels}
        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-mono transition-colors border ${
          showLabels
            ? 'bg-zinc-800 text-white border-zinc-700'
            : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-300'
        }`}
        title="Toggle Power MW Labels on Conduits"
      >
        <Tag className="w-3 h-3" />
        <span className="hidden sm:inline">Labels</span>
      </button>
    </div>
  );
};
