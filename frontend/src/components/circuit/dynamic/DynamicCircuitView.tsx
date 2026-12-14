import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { PowerSource, PowerLoad } from '@/types/circuit';
import { calculateCircuitLayout } from './layoutEngine';
import { LayoutNode, CircuitConnection, CircuitComponent } from './circuitTypes';
import { PowerFlowConduit } from './PowerFlowConduit';
import { CircuitNodeComponent } from './CircuitNodeComponent';
import { CentralBusNode } from './CentralBusNode';
import { CircuitControls } from './CircuitControls';
import { NodeInspectorModal } from './NodeInspectorModal';
import { Plus, Sliders, Layers, Zap } from 'lucide-react';

interface DynamicCircuitViewProps {
  sources: PowerSource[];
  loads: PowerLoad[];
  onUpdateSource: (source: PowerSource) => void;
  onDeleteSource: (id: string) => void;
  onUpdateLoad: (load: PowerLoad) => void;
  onDeleteLoad: (id: string) => void;
  onAddSource: () => void;
  onAddLoad: () => void;
  isAutomatic?: boolean;
}

export const DynamicCircuitView: React.FC<DynamicCircuitViewProps> = ({
  sources,
  loads,
  onUpdateSource,
  onDeleteSource,
  onUpdateLoad,
  onDeleteLoad,
  onAddSource,
  onAddLoad,
  isAutomatic = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Viewport dimensions
  const [dimensions, setDimensions] = useState({ width: 1100, height: 780 });

  // Pan & Zoom state
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 0.95 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, initialX: 0, initialY: 0 });

  // Interactive node selection & hover
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [inspectorComponent, setInspectorComponent] = useState<CircuitComponent | null>(null);
  const [showLabels, setShowLabels] = useState(true);

  // Measure container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setDimensions({ width, height: Math.max(height, 650) });
        }
      }
    });

    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute Layout reactively whenever sources, loads or dimensions change
  const layout = useMemo(() => {
    return calculateCircuitLayout(sources, loads, {
      viewportWidth: dimensions.width,
      viewportHeight: dimensions.height,
    });
  }, [sources, loads, dimensions.width, dimensions.height]);

  // Fit Circuit to Screen calculation
  const fitCircuitToScreen = useCallback(() => {
    const { bounds } = layout;
    const { width: vw, height: vh } = dimensions;

    const padding = 80;
    const availableWidth = Math.max(100, vw - padding * 2);
    const availableHeight = Math.max(100, vh - padding * 2);

    const scaleX = availableWidth / bounds.width;
    const scaleY = availableHeight / bounds.height;
    const fitScale = Math.min(1.15, Math.max(0.35, Math.min(scaleX, scaleY)));

    // Center point of the circuit bounds
    const boundsCenterX = (bounds.minX + bounds.maxX) / 2;
    const boundsCenterY = (bounds.minY + bounds.maxY) / 2;

    // Viewport center
    const viewCenterX = vw / 2;
    const viewCenterY = vh / 2;

    const targetX = viewCenterX - boundsCenterX * fitScale;
    const targetY = viewCenterY - boundsCenterY * fitScale;

    setTransform({
      x: Math.round(targetX),
      y: Math.round(targetY),
      scale: Math.round(fitScale * 100) / 100,
    });
  }, [layout, dimensions]);

  // Initial fit to screen on mount or preset switch
  const initialFitDone = useRef(false);
  useEffect(() => {
    fitCircuitToScreen();
    initialFitDone.current = true;
  }, [layout.generationNodes.length, layout.consumptionNodes.length]);

  // Mouse pan handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    // Only drag on canvas background (button 0)
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      initialX: transform.x,
      initialY: transform.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setTransform((prev) => ({
      ...prev,
      x: dragStartRef.current.initialX + dx,
      y: dragStartRef.current.initialY + dy,
    }));
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Wheel zoom handler
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
    const newScale = Math.min(2.5, Math.max(0.25, transform.scale * zoomFactor));

    // Zoom towards cursor
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const newX = mouseX - (mouseX - transform.x) * (newScale / transform.scale);
    const newY = mouseY - (mouseY - transform.y) * (newScale / transform.scale);

    setTransform({
      x: Math.round(newX),
      y: Math.round(newY),
      scale: Math.round(newScale * 100) / 100,
    });
  };

  // Zoom button handlers
  const handleZoomIn = () => {
    setTransform((prev) => ({
      ...prev,
      scale: Math.min(2.5, Math.round((prev.scale + 0.15) * 100) / 100),
    }));
  };

  const handleZoomOut = () => {
    setTransform((prev) => ({
      ...prev,
      scale: Math.max(0.25, Math.round((prev.scale - 0.15) * 100) / 100),
    }));
  };

  const handleResetZoom = () => {
    setTransform((prev) => ({ ...prev, scale: 1 }));
  };

  // Node selection & inspector trigger
  const handleNodeClick = (node: LayoutNode) => {
    setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
    setInspectorComponent(node.component);
  };

  const handleQuickToggle = (node: LayoutNode) => {
    if (node.component.role === 'generation' && node.component.originalSource) {
      const src = node.component.originalSource;
      onUpdateSource({
        ...src,
        status: src.status === 'online' ? 'standby' : 'online',
      });
    } else if (node.component.role === 'consumption' && node.component.originalLoad) {
      const ld = node.component.originalLoad;
      onUpdateLoad({
        ...ld,
        status: ld.status === 'active' ? 'offline' : 'active',
      });
    }
  };

  // Background click clears selection
  const handleCanvasClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      setSelectedNodeId(null);
    }
  };

  // Determine active highlights
  const activeFocusId = hoveredNodeId || selectedNodeId;

  return (
    <div className="relative w-full h-[760px] rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
      {/* CSS Animation keyframe for power flow particles */}
      <style>{`
        @keyframes voltrixPowerFlow {
          from {
            stroke-dashoffset: 26;
          }
          to {
            stroke-dashoffset: 0;
          }
        }
      `}</style>

      {/* Top Overlay Banner & Circuit Controls */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none z-30">
        {/* Left Status Pill */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900/90 border border-zinc-800 backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span className="text-xs font-mono font-bold text-white uppercase tracking-wider">
              Dynamic Topology SLD
            </span>
            <span className="text-[10px] text-zinc-500 font-mono hidden md:inline">
              Auto-Routing & Vector Flow
            </span>
          </div>

          {/* Add Source / Load Quick Triggers */}
          <div className="flex items-center gap-1.5 bg-zinc-900/90 border border-zinc-800 p-1 rounded-xl backdrop-blur-md">
            <button
              onClick={onAddSource}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold text-cyan-400 hover:bg-cyan-950/60 transition-colors"
              title="Add a new power generation component"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Source</span>
            </button>
            <span className="text-zinc-700">|</span>
            <button
              onClick={onAddLoad}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold text-fuchsia-400 hover:bg-fuchsia-950/60 transition-colors"
              title="Add a new power consumption component"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Load</span>
            </button>
          </div>
        </div>

        {/* Right Floating Controls */}
        <div className="pointer-events-auto">
          <CircuitControls
            zoom={transform.scale}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetZoom={handleResetZoom}
            onFitCircuit={fitCircuitToScreen}
            showLabels={showLabels}
            onToggleLabels={() => setShowLabels(!showLabels)}
            totalGenNodes={layout.generationNodes.length}
            totalConNodes={layout.consumptionNodes.length}
          />
        </div>
      </div>

      {/* Main Interactive Circuit Canvas */}
      <div
        ref={containerRef}
        className={`w-full h-full relative cursor-grab active:cursor-grabbing overflow-hidden ${
          isDragging ? 'cursor-grabbing' : ''
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onClick={handleCanvasClick}
      >
        {/* Background Engineering Blueprint Grid */}
        <div
          className="absolute inset-0 pointer-events-none opacity-20"
          style={{
            backgroundImage: `radial-gradient(circle, rgba(255, 255, 255, 0.15) 1px, transparent 1px)`,
            backgroundSize: `${32 * transform.scale}px ${32 * transform.scale}px`,
            backgroundPosition: `${transform.x}px ${transform.y}px`,
          }}
        />

        {/* Scaled/Panned Scene Container */}
        <div
          className="absolute top-0 left-0 w-full h-full pointer-events-none transition-transform duration-75"
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            transformOrigin: '0 0',
          }}
        >
          {/* SVG Power Conduits Layer */}
          <svg
            className="absolute top-0 left-0 overflow-visible pointer-events-none"
            style={{ width: 1, height: 1 }}
          >
            {layout.connections.map((conn) => {
              const isConnHighlighted =
                activeFocusId === conn.fromNodeId || activeFocusId === conn.toNodeId;
              const isDimmed =
                Boolean(activeFocusId) && !isConnHighlighted && activeFocusId !== 'central_bus';

              return (
                <g key={conn.id} className="pointer-events-auto">
                  <PowerFlowConduit
                    connection={conn}
                    isHighlighted={isConnHighlighted}
                    isDimmed={isDimmed}
                    showLabels={showLabels}
                    netStatus={layout.busNode.status}
                    onHover={setHoveredNodeId}
                  />
                </g>
              );
            })}
          </svg>

          {/* HTML Circuit Nodes Layer */}
          <div className="absolute top-0 left-0 pointer-events-auto">
            {/* 1. Generation Nodes */}
            {layout.generationNodes.map((node) => {
              const isSelected = selectedNodeId === node.id;
              const isHovered = hoveredNodeId === node.id;
              const isDimmed = Boolean(activeFocusId) && activeFocusId !== node.id;

              return (
                <div
                  key={node.id}
                  className="absolute"
                  style={{
                    transform: `translate(${node.x}px, ${node.y}px)`,
                  }}
                >
                  <CircuitNodeComponent
                    node={node}
                    isSelected={isSelected}
                    isHovered={isHovered}
                    isDimmed={isDimmed}
                    onSelect={handleNodeClick}
                    onHover={setHoveredNodeId}
                    onQuickToggleStatus={handleQuickToggle}
                  />
                </div>
              );
            })}

            {/* 2. Central Switchgear Bus Node */}
            <div
              className="absolute"
              style={{
                transform: `translate(${layout.busNode.x}px, ${layout.busNode.y}px)`,
              }}
            >
              <CentralBusNode
                bus={layout.busNode}
                isHighlighted={activeFocusId !== null}
              />
            </div>

            {/* 3. Consumption Nodes */}
            {layout.consumptionNodes.map((node) => {
              const isSelected = selectedNodeId === node.id;
              const isHovered = hoveredNodeId === node.id;
              const isDimmed = Boolean(activeFocusId) && activeFocusId !== node.id;

              return (
                <div
                  key={node.id}
                  className="absolute"
                  style={{
                    transform: `translate(${node.x}px, ${node.y}px)`,
                  }}
                >
                  <CircuitNodeComponent
                    node={node}
                    isSelected={isSelected}
                    isHovered={isHovered}
                    isDimmed={isDimmed}
                    onSelect={handleNodeClick}
                    onHover={setHoveredNodeId}
                    onQuickToggleStatus={handleQuickToggle}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Hint Bar */}
      <div className="p-3 border-t border-zinc-800/80 bg-zinc-950/90 flex flex-wrap items-center justify-between text-[11px] font-mono text-zinc-400 z-20">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-1 rounded bg-emerald-400" />
            Generation Flow
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-1 rounded bg-cyan-400" />
            Load Distribution
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full border border-amber-400 bg-amber-950 text-amber-300 flex items-center justify-center text-[8px]">
              !
            </span>
            Deficit Alert
          </span>
        </div>
        <div className="flex items-center gap-3 text-zinc-500">
          <span>Click node to configure & edit parameters</span>
          <span>•</span>
          <span>Scroll wheel to zoom, drag canvas to pan</span>
        </div>
      </div>

      {/* Component Inspector Modal (Reuses existing update/delete handlers) */}
      <NodeInspectorModal
        component={inspectorComponent}
        onClose={() => {
          setInspectorComponent(null);
          setSelectedNodeId(null);
        }}
        onUpdateSource={onUpdateSource}
        onDeleteSource={onDeleteSource}
        onUpdateLoad={onUpdateLoad}
        onDeleteLoad={onDeleteLoad}
      />
    </div>
  );
};
