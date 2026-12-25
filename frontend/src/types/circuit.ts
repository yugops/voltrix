export type SourceType = 'solar' | 'wind' | 'grid' | 'bess' | 'dgu' | 'custom_gen';
export type LoadType = 'critical' | 'hvac' | 'pumps' | 'rolling_mill' | 'furnace' | 'custom_load';

export interface PowerSource {
  id: string;
  name: string;
  type: SourceType;
  currentOutputMW: number;
  maxCapacityMW: number;
  costPerMWh: number;        // $ / MWh
  carbonIntensity: number;   // kg CO2 / MWh
  status: 'online' | 'standby' | 'tripped';
  rampRateMWPerMin?: number;
  soc?: number;              // For BESS (0 - 100%)
  capacityMWh?: number;      // For BESS
}

export interface PowerLoad {
  id: string;
  name: string;
  type: LoadType;
  currentDemandMW: number;
  maxShedCapacityMW: number;
  shedPenaltyPerMWh: number;  // Cost penalty if shed ($ / MWh)
  isCritical: boolean;        // Hard constraint: critical cannot be shed (shed = 0)
  status: 'active' | 'curtailed' | 'offline';
}

export interface PlantPreset {
  id: string;
  name: string;
  industry: string;
  description: string;
  gridImportCapMW: number;
  sources: PowerSource[];
  loads: PowerLoad[];
}

export interface OptimizationAllocation {
  id: string;
  name: string;
  type: 'generation_increase' | 'load_shedding';
  allocatedMW: number;
  unitCost: number;
  carbonRate: number;
}

export interface OptimizationResult {
  status: 'optimal' | 'infeasible' | 'balanced';
  deficitMW: number;
  totalGenerationMW: number;
  totalDemandMW: number;
  allocations: OptimizationAllocation[];
  financialCostPerHour: number;
  carbonCostPerHour: number;
  delayPenaltyPerHour: number;
  totalObjectiveCost: number;
  solverTimeMs: number;
  infeasibleReason?: string;
  geminiExplanation: string;
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  eventType: 'FORECAST' | 'OPTIMIZATION' | 'OPERATOR_APPROVAL' | 'OPERATOR_OVERRIDE' | 'CIRCUIT_UPDATE' | 'AI_SCENARIO_APPLIED';
  summary: string;
  details: any;
  operatorNotes?: string;
}
