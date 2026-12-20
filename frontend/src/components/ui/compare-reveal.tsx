"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { cn } from "@/lib/utils";

export interface ComparisonSliderProps extends React.HTMLAttributes<HTMLDivElement> {
  before: React.ReactNode;
  after: React.ReactNode;
  labels?: [string, string];
  showLabels?: boolean;
  defaultPosition?: number; // 0 to 100 percentage
  position?: number;
  onPositionChange?: (pos: number) => void;
  minPosition?: number;
  maxPosition?: number;
  handleColor?: string;
  glowColor?: string;
  lineColor?: string;
  showIndicator?: boolean;
  mode?: "drag" | "hover";
  springConfig?: { stiffness?: number; damping?: number; mass?: number };
}

export function CompareReveal({
  before,
  after,
  labels,
  showLabels = false,
  defaultPosition = 68,
  position: controlledPosition,
  onPositionChange,
  minPosition = 7,
  maxPosition = 85,
  handleColor = "#ff7056", // Exact coral/sunset orange from React Bits Pro
  glowColor = "rgba(255, 112, 86, 0.55)",
  lineColor = "#ff7056",
  showIndicator = false,
  mode = "drag",
  springConfig = { stiffness: 360, damping: 32, mass: 0.25 },
  className,
  style,
  ...props
}: ComparisonSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const rafRef = useRef<number | null>(null);

  // Motion value for slider percentage [0..100]
  const posMotion = useMotionValue(controlledPosition ?? defaultPosition);
  
  // Spring physics for buttery-smooth fluid inertia
  const smoothPos = useSpring(posMotion, springConfig);

  // Sync controlled position if provided (only when significantly different to prevent drag feedback lag)
  useEffect(() => {
    if (controlledPosition !== undefined) {
      if (Math.abs(posMotion.get() - controlledPosition) > 0.4) {
        posMotion.set(controlledPosition);
      }
    }
  }, [controlledPosition, posMotion]);

  // Clean up RAF on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Transform spring value to CSS clip-path inset percentage
  const clipPathStyle = useTransform(smoothPos, (val) => `inset(0 0 0 ${val}%)`);
  const leftPercentStyle = useTransform(smoothPos, (val) => `${val}%`);

  const setClampedPosition = useCallback(
    (clientX: number) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const relativeX = clientX - rect.left;
      const rawPct = (relativeX / rect.width) * 100;
      const clamped = Math.max(minPosition, Math.min(maxPosition, rawPct));
      
      // Update spring target instantly for 120fps fluid cursor tracking
      posMotion.set(clamped);

      // Throttled notification to parent to avoid React DOM lag during mouse moves
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        onPositionChange?.(clamped);
      });
    },
    [minPosition, maxPosition, posMotion, onPositionChange]
  );

  // Pointer drag events with setPointerCapture
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    setClampedPosition(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setClampedPosition(e.clientX);
    } else if (mode === "hover" && isHovered) {
      setClampedPosition(e.clientX);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (_) {}
    }
  };

  // Double click on handle to snap toggle between 68% (Diagram 1) and 7% (Diagram 2)
  const handleDoubleClick = () => {
    const current = posMotion.get();
    const target = current < 35 ? defaultPosition : minPosition;
    posMotion.set(target);
    onPositionChange?.(target);
  };

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        if (isDragging) setIsDragging(false);
      }}
      className={cn(
        "relative overflow-hidden select-none bg-[#09090b] border-[3px] border-black rounded-xl shadow-[6px_6px_0px_0px_#000]",
        className
      )}
      style={{
        touchAction: "none",
        ...style,
      }}
      {...props}
    >
      {/* 1. UNDER LAYER (BEFORE): Permanent Invariant Microgrid Circuit */}
      <div className="absolute inset-0 w-full h-full pointer-events-auto z-0 overflow-hidden">
        {before}
      </div>

      {/* Optional Before Label - only shown if showLabels is explicitly true */}
      {showLabels && labels && labels[0] && (
        <div className="absolute top-4 left-4 z-10 pointer-events-none">
          <span className="px-3 py-1 rounded-md text-[10px] font-mono font-black uppercase tracking-wider bg-zinc-950 border-2 border-black text-white shadow-[2px_2px_0px_0px_#000]">
            {labels[0]}
          </span>
        </div>
      )}

      {/* 2. OVERLAY LAYER (AFTER): Values & Cognitive Explanation Curtain */}
      <motion.div
        className="absolute inset-0 w-full h-full pointer-events-auto overflow-hidden bg-[#f6f4eb] text-black z-20 isolate"
        style={{
          clipPath: clipPathStyle,
          WebkitClipPath: clipPathStyle,
        }}
      >
        {after}

        {/* Optional After Label - only shown if showLabels is explicitly true */}
        {showLabels && labels && labels[1] && (
          <div className="absolute top-4 right-4 z-30 pointer-events-none">
            <span className="px-3 py-1 rounded-md text-[10px] font-mono font-black uppercase tracking-wider bg-yellow-400 text-black border-2 border-black shadow-[2px_2px_0px_0px_#000]">
              {labels[1]}
            </span>
          </div>
        )}
      </motion.div>

      {/* 3. VERTICAL DIVIDER & NEOBRUTALIST TACTILE HANDLE */}
      <motion.div
        className="absolute top-0 bottom-0 z-30 pointer-events-none"
        style={{
          left: leftPercentStyle,
          transform: "translateX(-50%)",
        }}
      >
        {/* Solid High-Contrast Neobrutalist Vertical Line */}
        <div
          className="w-[3px] h-full mx-auto bg-yellow-400 border-x border-black shadow-[2px_0px_0px_0px_#000]"
        />

        {/* Extended Hit Area along the vertical line for effortless dragging */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="absolute inset-y-0 -left-4 -right-4 w-9 cursor-ew-resize pointer-events-auto z-10"
          title="Drag slider • Double-click to toggle view"
        />

        {/* Neobrutalist Grab Handle Badge */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-lg cursor-ew-resize pointer-events-auto flex items-center justify-center group z-20 bg-yellow-400 border-2 border-black shadow-[3px_3px_0px_0px_#000] hover:shadow-[4px_4px_0px_0px_#000] hover:-translate-x-[calc(50%+1px)] hover:-translate-y-[calc(50%+1px)] active:translate-x-[calc(50%-2px)] active:translate-y-[calc(50%-2px)] active:shadow-none transition-all"
          title="Drag slider • Double click to toggle"
        >
          {/* < > Bold Chevron Symbols */}
          <div className="relative z-10 flex items-center gap-0.5 text-black">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="square"
              strokeLinejoin="miter"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="square"
              strokeLinejoin="miter"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// Export both ComparisonSlider and CompareReveal aliases for full compatibility
export const ComparisonSlider = CompareReveal;
export default CompareReveal;
