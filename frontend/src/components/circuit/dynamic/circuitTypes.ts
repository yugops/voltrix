import { PowerSource, PowerLoad } from '@/types/circuit';

export type EnergyRole = 'generation' | 'consumption';

export interface CircuitComponent {
  id: string;
  name: string;
  role: EnergyRole;
  rawType: string;
  currentMW: number;
  maxCapacityMW: number;
  status: 'online' | 'standby' | 'tripped' | 'active' | 'curtailed' | 'offline';
  isCritical?: boolean;
  costOrPenalty?: number;
  carbonIntensity?: number;
  soc?: number;
  originalSource?: PowerSource;
  originalLoad?: PowerLoad;
}

export interface LayoutNode {
  id: string;
  component: CircuitComponent;
  x: number;
  y: number;
  width: number;
  height: number;
  portX: number;
  portY: number;
  row: number;
  col: number;
}

export interface CentralBusLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  topPortX: number;
  topPortY: number;
  bottomPortX: number;
  bottomPortY: number;
  totalGenMW: number;
  totalDemandMW: number;
  netBalanceMW: number;
  status: 'surplus' | 'balanced' | 'deficit';
  portsTop: { x: number; y: number }[];
  portsBottom: { x: number; y: number }[];
}

export interface CircuitConnection {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pathData: string;
  labelX: number;
  labelY: number;
  mwValue: number;
  role: EnergyRole;
  status: 'active' | 'inactive' | 'offline';
  isHighlighted?: boolean;
}

export interface CircuitLayoutResult {
  generationNodes: LayoutNode[];
  busNode: CentralBusLayout;
  consumptionNodes: LayoutNode[];
  connections: CircuitConnection[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}
