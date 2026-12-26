import { PowerSource, PowerLoad } from '@/types/circuit';
import {
  CircuitComponent,
  LayoutNode,
  CentralBusLayout,
  CircuitConnection,
  CircuitLayoutResult,
} from './circuitTypes';

interface LayoutOptions {
  viewportWidth?: number;
  viewportHeight?: number;
  nodeWidth?: number;
  nodeHeight?: number;
  gapX?: number;
  gapY?: number;
  busGapY?: number;
}

/**
 * Maps raw PowerSource to standard CircuitComponent with role='generation'
 */
export function mapSourceToCircuitComponent(source: PowerSource): CircuitComponent {
  return {
    id: source.id,
    name: source.name,
    role: 'generation',
    rawType: source.type,
    currentMW: source.status === 'online' ? source.currentOutputMW : 0,
    maxCapacityMW: source.maxCapacityMW,
    status: source.status,
    costOrPenalty: source.costPerMWh,
    carbonIntensity: source.carbonIntensity,
    soc: source.soc,
    originalSource: source,
  };
}

/**
 * Maps raw PowerLoad to standard CircuitComponent with role='consumption'
 */
export function mapLoadToCircuitComponent(load: PowerLoad): CircuitComponent {
  return {
    id: load.id,
    name: load.name,
    role: 'consumption',
    rawType: load.type,
    currentMW: load.status === 'active' ? load.currentDemandMW : 0,
    maxCapacityMW: load.currentDemandMW,
    status: load.status,
    isCritical: load.isCritical,
    costOrPenalty: load.shedPenaltyPerMWh,
    originalLoad: load,
  };
}

/**
 * Compute cubic bezier coordinate at parameter t (0 <= t <= 1)
 */
function getBezierPoint(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  const oneMinusT = 1 - t;
  return (
    Math.pow(oneMinusT, 3) * p0 +
    3 * Math.pow(oneMinusT, 2) * t * p1 +
    3 * oneMinusT * Math.pow(t, 2) * p2 +
    Math.pow(t, 3) * p3
  );
}

/**
 * Core Dynamic Layout Algorithm
 * Generates responsive, collision-free node and connection positions
 */
export function calculateCircuitLayout(
  sources: PowerSource[],
  loads: PowerLoad[],
  options: LayoutOptions = {}
): CircuitLayoutResult {
  const {
    viewportWidth = 1200,
    viewportHeight = 850,
    nodeWidth = 240,
    nodeHeight = 126,
    gapX = 28,
    gapY = 32,
    busGapY = 96,
  } = options;

  // 1. Transform components into generic models
  const genComponents = sources.map(mapSourceToCircuitComponent);
  const conComponents = loads.map(mapLoadToCircuitComponent);

  // 2. Metrics for Central Bus
  const totalGenMW = genComponents.reduce((sum, g) => sum + g.currentMW, 0);
  const totalDemandMW = conComponents.reduce((sum, c) => sum + c.currentMW, 0);
  const netBalanceMW = Math.round((totalGenMW - totalDemandMW) * 10) / 10;
  const busStatus: 'surplus' | 'balanced' | 'deficit' =
    netBalanceMW > 0.05 ? 'surplus' : netBalanceMW < -0.05 ? 'deficit' : 'balanced';

  // 3. Helper to layout a group of nodes into rows & columns
  const layoutGroup = (
    components: CircuitComponent[],
    startY: number,
    isGeneration: boolean
  ): { nodes: LayoutNode[]; height: number; groupWidth: number } => {
    const count = components.length;
    if (count === 0) return { nodes: [], height: 0, groupWidth: 0 };

    // Determine adaptive columns (up to 6 nodes in a single row for clean visual presentation)
    let cols = 1;
    if (count <= 6) {
      cols = count;
    } else if (count <= 10) {
      cols = Math.ceil(count / 2);
    } else if (count <= 18) {
      cols = Math.min(6, Math.ceil(Math.sqrt(count * 1.5)));
    } else {
      cols = Math.min(8, Math.ceil(Math.sqrt(count * 1.6)));
    }

    const rows = Math.ceil(count / cols);
    const nodes: LayoutNode[] = [];
    let maxRowWidth = 0;

    // Distribute into rows
    for (let r = 0; r < rows; r++) {
      const startIndex = r * cols;
      const endIndex = Math.min(startIndex + cols, count);
      const rowItemCount = endIndex - startIndex;
      const rowWidth = rowItemCount * nodeWidth + (rowItemCount - 1) * gapX;
      if (rowWidth > maxRowWidth) maxRowWidth = rowWidth;

      const rowStartX = -rowWidth / 2;
      const currentY = startY + r * (nodeHeight + gapY);

      for (let c = 0; c < rowItemCount; c++) {
        const comp = components[startIndex + c];
        const x = rowStartX + c * (nodeWidth + gapX);
        const y = currentY;

        // Attachment port
        const portX = x + nodeWidth / 2;
        const portY = isGeneration ? y + nodeHeight : y;

        nodes.push({
          id: comp.id,
          component: comp,
          x,
          y,
          width: nodeWidth,
          height: nodeHeight,
          portX,
          portY,
          row: r,
          col: c,
        });
      }
    }

    const totalHeight = rows * nodeHeight + (rows - 1) * gapY;
    return { nodes, height: totalHeight, groupWidth: maxRowWidth };
  };

  // 4. Layout Generation Nodes (top)
  const genLayout = layoutGroup(genComponents, 40, true);

  // 5. Layout Central Bus (middle)
  const busWidth = Math.max(380, Math.min(760, Math.max(genLayout.groupWidth * 0.7, 420)));
  const busHeight = 150;
  const busY = 40 + (genLayout.height > 0 ? genLayout.height + busGapY : 40);
  const busX = -busWidth / 2;

  // Generate distributed attachment ports along top and bottom of central bus
  const genCount = Math.max(genComponents.length, 1);
  const conCount = Math.max(conComponents.length, 1);

  const portsTop: { x: number; y: number }[] = [];
  const portsBottom: { x: number; y: number }[] = [];

  const marginX = 36;
  const usableBusWidth = Math.max(40, busWidth - marginX * 2);

  for (let i = 0; i < genCount; i++) {
    const frac = genCount === 1 ? 0.5 : i / (genCount - 1);
    portsTop.push({
      x: busX + marginX + frac * usableBusWidth,
      y: busY,
    });
  }

  for (let i = 0; i < conCount; i++) {
    const frac = conCount === 1 ? 0.5 : i / (conCount - 1);
    portsBottom.push({
      x: busX + marginX + frac * usableBusWidth,
      y: busY + busHeight,
    });
  }

  const busNode: CentralBusLayout = {
    x: busX,
    y: busY,
    width: busWidth,
    height: busHeight,
    topPortX: 0,
    topPortY: busY,
    bottomPortX: 0,
    bottomPortY: busY + busHeight,
    totalGenMW: Math.round(totalGenMW * 10) / 10,
    totalDemandMW: Math.round(totalDemandMW * 10) / 10,
    netBalanceMW,
    status: busStatus,
    portsTop,
    portsBottom,
  };

  // 6. Layout Consumption Nodes (bottom)
  const conStartY = busY + busHeight + busGapY;
  const conLayout = layoutGroup(conComponents, conStartY, false);

  // 7. Generate smooth connections
  const connections: CircuitConnection[] = [];

  // Sort generation nodes by X to cleanly attach to top ports
  const sortedGen = [...genLayout.nodes].sort((a, b) => a.portX - b.portX);
  sortedGen.forEach((gNode, idx) => {
    const busPort = portsTop[Math.min(idx, portsTop.length - 1)] || { x: 0, y: busY };
    const startX = gNode.portX;
    const startY = gNode.portY;
    const endX = busPort.x;
    const endY = busPort.y;

    const dy = endY - startY;
    const c1X = startX;
    const c1Y = startY + dy * 0.55;
    const c2X = endX;
    const c2Y = endY - dy * 0.45;

    const pathData = `M ${startX} ${startY} C ${c1X} ${c1Y}, ${c2X} ${c2Y}, ${endX} ${endY}`;
    const labelX = getBezierPoint(startX, c1X, c2X, endX, 0.48);
    const labelY = getBezierPoint(startY, c1Y, c2Y, endY, 0.48);

    const isOffline = gNode.component.status === 'tripped' || gNode.component.status === 'offline';
    const isActive = !isOffline && gNode.component.currentMW > 0;

    connections.push({
      id: `conn_gen_${gNode.id}`,
      fromNodeId: gNode.id,
      toNodeId: 'central_bus',
      startX,
      startY,
      endX,
      endY,
      pathData,
      labelX,
      labelY,
      mwValue: gNode.component.currentMW,
      role: 'generation',
      status: isOffline ? 'offline' : isActive ? 'active' : 'inactive',
    });
  });

  // Sort consumption nodes by X to cleanly attach to bottom ports
  const sortedCon = [...conLayout.nodes].sort((a, b) => a.portX - b.portX);
  sortedCon.forEach((cNode, idx) => {
    const busPort = portsBottom[Math.min(idx, portsBottom.length - 1)] || {
      x: 0,
      y: busY + busHeight,
    };
    const startX = busPort.x;
    const startY = busPort.y;
    const endX = cNode.portX;
    const endY = cNode.portY;

    const dy = endY - startY;
    const c1X = startX;
    const c1Y = startY + dy * 0.45;
    const c2X = endX;
    const c2Y = endY - dy * 0.55;

    const pathData = `M ${startX} ${startY} C ${c1X} ${c1Y}, ${c2X} ${c2Y}, ${endX} ${endY}`;
    const labelX = getBezierPoint(startX, c1X, c2X, endX, 0.52);
    const labelY = getBezierPoint(startY, c1Y, c2Y, endY, 0.52);

    const isOffline = cNode.component.status === 'offline';
    const isActive = !isOffline && cNode.component.currentMW > 0;

    connections.push({
      id: `conn_con_${cNode.id}`,
      fromNodeId: 'central_bus',
      toNodeId: cNode.id,
      startX,
      startY,
      endX,
      endY,
      pathData,
      labelX,
      labelY,
      mwValue: cNode.component.currentMW,
      role: 'consumption',
      status: isOffline ? 'offline' : isActive ? 'active' : 'inactive',
    });
  });

  // 8. Calculate total bounds
  const allX = [
    ...genLayout.nodes.flatMap((n) => [n.x, n.x + n.width]),
    ...conLayout.nodes.flatMap((n) => [n.x, n.x + n.width]),
    busNode.x,
    busNode.x + busNode.width,
  ];

  const allY = [
    ...genLayout.nodes.map((n) => n.y),
    ...conLayout.nodes.map((n) => n.y + n.height),
    busNode.y,
    busNode.y + busNode.height,
  ];

  const minX = allX.length > 0 ? Math.min(...allX) : -400;
  const maxX = allX.length > 0 ? Math.max(...allX) : 400;
  const minY = allY.length > 0 ? Math.min(...allY) : 0;
  const maxY = allY.length > 0 ? Math.max(...allY) : 700;

  const padding = 70;
  const bounds = {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding,
    width: Math.max(300, maxX - minX + padding * 2),
    height: Math.max(300, maxY - minY + padding * 2),
  };

  return {
    generationNodes: genLayout.nodes,
    busNode,
    consumptionNodes: conLayout.nodes,
    connections,
    bounds,
  };
}
