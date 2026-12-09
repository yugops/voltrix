import React from 'react';

export interface VoltrixDotGridProps {
  className?: string;
}

/**
 * Reusable VOLTRIX Dot-Grid Background Component
 * 
 * Renders clearly visible black circular dots (approx 4.5px diameter, 30px grid spacing)
 * with medium-low opacity (0.22) strictly on cream background sections.
 */
export const VoltrixDotGrid: React.FC<VoltrixDotGridProps> = ({
  className = '',
}) => {
  return (
    <div
      className={`voltrix-dot-grid ${className}`}
      aria-hidden="true"
    />
  );
};

export default VoltrixDotGrid;
