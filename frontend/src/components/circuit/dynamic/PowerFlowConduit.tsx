import React from 'react';
import { CircuitConnection } from './circuitTypes';

interface PowerFlowConduitProps {
  connection: CircuitConnection;
  isHighlighted?: boolean;
  isDimmed?: boolean;
  showLabels?: boolean;
  netStatus?: 'surplus' | 'balanced' | 'deficit';
  onHover?: (id: string | null) => void;
}

export const PowerFlowConduit: React.FC<PowerFlowConduitProps> = ({
  connection,
  isHighlighted = false,
  isDimmed = false,
  showLabels = true,
  netStatus = 'balanced',
  onHover,
}) => {
  const isOffline = connection.status === 'offline';
  const isActive = connection.status === 'active' && connection.mwValue > 0;

  // Colors based on role and netStatus
  const isGen = connection.role === 'generation';
  
  // Theme palette:
  // Generation: Emerald/Cyan
  // Consumption: Cyan/Sky/Purple
  const baseColor = isGen ? '#10b981' : '#06b6d4';
  const glowColor = isGen ? 'rgba(16, 185, 129, 0.4)' : 'rgba(6, 182, 212, 0.4)';
  const flowColor = isGen ? '#6ee7b7' : '#a5f3fc';

  // Calculate dynamic animation speed based on MW value
  // High MW -> faster speed (e.g. 1.2s), Low MW -> slower (e.g. 4s)
  const speedSec = Math.max(0.8, Math.min(4.5, 5 - (connection.mwValue / 60) * 3));
  const strokeWidth = isHighlighted ? 4 : 2.5;

  return (
    <g
      className={`transition-opacity duration-300 ${
        isDimmed ? 'opacity-25' : 'opacity-100'
      }`}
      onMouseEnter={() => onHover && onHover(connection.fromNodeId === 'central_bus' ? connection.toNodeId : connection.fromNodeId)}
      onMouseLeave={() => onHover && onHover(null)}
    >
      {/* 1. Subtle Outer Glow Tube */}
      <path
        d={connection.pathData}
        fill="none"
        stroke={isOffline ? '#27272a' : glowColor}
        strokeWidth={isHighlighted ? 12 : 8}
        strokeLinecap="round"
        className="pointer-events-none transition-all duration-300"
      />

      {/* 2. Core Conduit Wire */}
      <path
        d={connection.pathData}
        fill="none"
        stroke={isOffline ? '#3f3f46' : isHighlighted ? '#ffffff' : baseColor}
        strokeWidth={strokeWidth}
        strokeDasharray={isOffline ? '4 6' : undefined}
        strokeLinecap="round"
        className="cursor-pointer transition-all duration-200"
      />

      {/* 3. Animated Flow Particles/Pulses (active only if MW > 0 and online) */}
      {isActive && (
        <path
          d={connection.pathData}
          fill="none"
          stroke={flowColor}
          strokeWidth={strokeWidth + 1}
          strokeDasharray="8 18"
          strokeLinecap="round"
          className="pointer-events-none"
          style={{
            animation: `voltrixPowerFlow ${speedSec}s linear infinite`,
          }}
        />
      )}

      {/* 4. Connection Terminal Junction Dots */}
      <circle
        cx={connection.startX}
        cy={connection.startY}
        r={isHighlighted ? 4.5 : 3.5}
        fill={isOffline ? '#71717a' : baseColor}
        className="transition-all duration-200 shadow-lg"
      />
      <circle
        cx={connection.endX}
        cy={connection.endY}
        r={isHighlighted ? 4.5 : 3.5}
        fill={isOffline ? '#71717a' : baseColor}
        className="transition-all duration-200 shadow-lg"
      />

      {/* 5. Power Value Tag Badge on the Conduit */}
      {showLabels && (
        <g
          transform={`translate(${connection.labelX}, ${connection.labelY})`}
          className="cursor-pointer pointer-events-none select-none"
        >
          <rect
            x={-34}
            y={-12}
            width={68}
            height={24}
            rx={12}
            fill="#09090b"
            stroke={isHighlighted ? '#22d3ee' : isOffline ? '#3f3f46' : '#27272a'}
            strokeWidth={1.5}
            className="filter drop-shadow-md"
          />
          <text
            x={0}
            y={4}
            textAnchor="middle"
            fill={isOffline ? '#71717a' : isGen ? '#34d399' : '#38bdf8'}
            fontSize={10}
            fontFamily="monospace"
            fontWeight={700}
          >
            {isOffline ? 'OFFLINE' : `${connection.mwValue.toFixed(1)} MW`}
          </text>
        </g>
      )}
    </g>
  );
};
