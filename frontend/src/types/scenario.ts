export type ScenarioDifficulty = 'EASY' | 'NORMAL' | 'COMPLEX' | 'CRITICAL';
export type ScenarioSeverity = 'NORMAL' | 'WARNING' | 'CRITICAL' | 'RANDOM';

export interface ScenarioComponent {
  id: string;
  name: string;
  energyRole: 'generation' | 'consumption';
  category: string;
  capacityMW: number;
  currentPowerMW: number;
  status: 'ONLINE' | 'STANDBY' | 'TRIPPED' | 'ACTIVE' | 'CURTAILED' | 'OFFLINE';
  critical: boolean;
  shedCapacityMW: number;
  costOrPenalty?: number;
  carbonIntensity?: number;
  soc?: number;
}

export interface ScenarioEvent {
  timeOffsetMinutes: number;
  eventType:
    | 'GENERATION_DROP'
    | 'GENERATION_INCREASE'
    | 'DEMAND_INCREASE'
    | 'DEMAND_DROP'
    | 'EQUIPMENT_OUTAGE'
    | 'GRID_CURTAILMENT'
    | 'BATTERY_DISCHARGE';
  targetComponentId: string;
  value: number;
  description: string;
}

export interface GeminiScenario {
  factory: {
    name: string;
    type: string;
    description: string;
    shift: string;
    locationDescription?: string;
  };
  components: ScenarioComponent[];
  initialState: {
    gridImportLimitMW: number;
    totalDemandMW: number;
    policyBeta: number;
    simulationDurationMinutes: number;
  };
  events: ScenarioEvent[];
  metadata: {
    scenarioSeed: number;
    difficulty: ScenarioDifficulty;
    severity: ScenarioSeverity;
    generatedBy: string;
    situationTitle: string;
    situationDescription: string;
    whyThisScenario?: string;
  };
}

export interface GenerateScenarioRequest {
  factoryType?: string;
  difficulty?: ScenarioDifficulty | 'AUTO';
  situation?: string;
  sourceCount?: number | 'AUTO';
  loadCount?: number | 'AUTO';
  severity?: ScenarioSeverity;
  seed?: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}
