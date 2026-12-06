import { GeminiScenario, GenerateScenarioRequest, ScenarioComponent, ScenarioEvent } from '../types/scenario';
import { validateGeminiScenario } from '../lib/scenarioValidator';

const GEMINI_JSON_SCHEMA = {
  type: 'OBJECT',
  properties: {
    factory: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        type: { type: 'STRING' },
        description: { type: 'STRING' },
        shift: { type: 'STRING' },
        locationDescription: { type: 'STRING' },
      },
      required: ['name', 'type', 'description', 'shift'],
    },
    components: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          name: { type: 'STRING' },
          energyRole: { type: 'STRING', enum: ['generation', 'consumption'] },
          category: { type: 'STRING' },
          capacityMW: { type: 'NUMBER' },
          currentPowerMW: { type: 'NUMBER' },
          status: {
            type: 'STRING',
            enum: ['ONLINE', 'STANDBY', 'TRIPPED', 'ACTIVE', 'CURTAILED', 'OFFLINE'],
          },
          critical: { type: 'BOOLEAN' },
          shedCapacityMW: { type: 'NUMBER' },
        },
        required: [
          'id',
          'name',
          'energyRole',
          'category',
          'capacityMW',
          'currentPowerMW',
          'status',
          'critical',
          'shedCapacityMW',
        ],
      },
    },
    initialState: {
      type: 'OBJECT',
      properties: {
        gridImportLimitMW: { type: 'NUMBER' },
        totalDemandMW: { type: 'NUMBER' },
        policyBeta: { type: 'NUMBER' },
        simulationDurationMinutes: { type: 'NUMBER' },
      },
      required: ['gridImportLimitMW', 'totalDemandMW', 'policyBeta', 'simulationDurationMinutes'],
    },
    events: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          timeOffsetMinutes: { type: 'NUMBER' },
          eventType: { type: 'STRING' },
          targetComponentId: { type: 'STRING' },
          value: { type: 'NUMBER' },
          description: { type: 'STRING' },
        },
        required: [
          'timeOffsetMinutes',
          'eventType',
          'targetComponentId',
          'value',
          'description',
        ],
      },
    },
    metadata: {
      type: 'OBJECT',
      properties: {
        scenarioSeed: { type: 'NUMBER' },
        difficulty: { type: 'STRING' },
        severity: { type: 'STRING' },
        generatedBy: { type: 'STRING' },
        situationTitle: { type: 'STRING' },
        situationDescription: { type: 'STRING' },
        whyThisScenario: { type: 'STRING' },
      },
      required: [
        'scenarioSeed',
        'difficulty',
        'severity',
        'generatedBy',
        'situationTitle',
        'situationDescription',
      ],
    },
  },
  required: ['factory', 'components', 'initialState', 'events', 'metadata'],
};

// Seeded pseudorandom generator for reproducible randomness
function createSeededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generate a realistic, physically-consistent industrial factory scenario
 * Used when GEMINI_API_KEY is not configured or as fallback if the remote AI API fails
 */
export function generateLocalSeededScenario(req: GenerateScenarioRequest): GeminiScenario {
  const seed = req.seed ?? Math.floor(100000 + Math.random() * 900000);
  const rnd = createSeededRandom(seed);

  const factoryArchetypes = [
    {
      name: 'ArcelorVanguard Heavy Steel Works',
      type: 'Steel Manufacturing',
      desc: 'Tier-1 electric arc furnace steel mill with continuous slab casting and heavy plate rolling.',
      shift: 'Afternoon Heat Run',
      sources: [
        { name: 'Rooftop Solar PV Array', cat: 'solar', cap: 45, pwr: 28 },
        { name: 'Hillside Wind Turbine Farm', cat: 'wind', cap: 35, pwr: 21 },
        { name: 'High-Voltage Grid Substation', cat: 'grid', cap: 60, pwr: 40 },
        { name: 'Quick-Start DGU Genset 4', cat: 'dgu', cap: 25, pwr: 0, status: 'STANDBY' },
        { name: 'Factory BESS Lithium Storage', cat: 'bess', cap: 20, pwr: 12, soc: 82 },
      ],
      loads: [
        { name: 'Electric Arc Furnace #1', cat: 'furnace', cap: 42, pwr: 38.5, crit: true, shed: 0 },
        { name: 'Roughing & Finishing Rolling Mill', cat: 'rolling_mill', cap: 28, pwr: 24.2, crit: false, shed: 18 },
        { name: 'Slag Quench & Process Water Pumps', cat: 'pumps', cap: 18, pwr: 14.8, crit: false, shed: 8 },
        { name: 'Heavy Industrial HVAC & Scrubber', cat: 'hvac', cap: 12, pwr: 8.5, crit: false, shed: 6 },
        { name: 'Central Smelter Induction Feeder', cat: 'furnace', cap: 22, pwr: 18.0, crit: true, shed: 0 },
      ],
    },
    {
      name: 'Apex Giga-Battery & EV Assembly Plant',
      type: 'Automotive Manufacturing',
      desc: 'Next-generation automated electric vehicle assembly plant with high-precision stamping and robotic welding.',
      shift: 'First Shift Production Surge',
      sources: [
        { name: 'Carport Bifacial Solar Canopy', cat: 'solar', cap: 30, pwr: 24.5 },
        { name: 'Substation Interconnect Feeder A', cat: 'grid', cap: 50, pwr: 32 },
        { name: 'On-Site Aeroderivative Gas Turbine', cat: 'dgu', catType: 'dgu', cap: 25, pwr: 10 },
        { name: 'Microgrid Battery Reserve', cat: 'bess', cap: 30, pwr: 15, soc: 91 },
      ],
      loads: [
        { name: 'Robotic Stamping & Body Press', cat: 'rolling_mill', cap: 26, pwr: 22.4, crit: false, shed: 14 },
        { name: 'Cathode Cleanroom HVAC & Desiccant', cat: 'hvac', cap: 20, pwr: 18.2, crit: true, shed: 0 },
        { name: 'Paint Shop Curing Ovens', cat: 'furnace', cap: 16, pwr: 14.1, crit: false, shed: 10 },
        { name: 'High-Speed Automated Assembly Line', cat: 'custom_load', cap: 24, pwr: 20.8, crit: true, shed: 0 },
        { name: 'Electrolyte Filling Vacuum Pumps', cat: 'pumps', cap: 10, pwr: 8.2, crit: false, shed: 4 },
      ],
    },
    {
      name: 'Titan Horizon Semiconductor Fabrication',
      type: 'Semiconductor Fabrication',
      desc: 'High-purity 300mm wafer semiconductor foundry with zero-interruption cleanroom requirements.',
      shift: 'Continuous 24/7 Run',
      sources: [
        { name: 'Cleanroom Solar Glass Array', cat: 'solar', cap: 25, pwr: 16.5 },
        { name: 'Dual-Feed Utility Substation Primary', cat: 'grid', cap: 55, pwr: 38 },
        { name: 'Dual-Feed Utility Substation Backup', cat: 'grid', cap: 45, pwr: 0, status: 'STANDBY' },
        { name: 'Emergency Diesel Generation Bank', cat: 'dgu', cap: 30, pwr: 0, status: 'STANDBY' },
        { name: 'Flywheel & Lithium BESS UPS', cat: 'bess', cap: 25, pwr: 8.0, soc: 95 },
      ],
      loads: [
        { name: 'EUV Photolithography Steppers', cat: 'critical', cap: 22, pwr: 21.0, crit: true, shed: 0 },
        { name: 'Ultra-Pure Water & Chemical Chillers', cat: 'pumps', cap: 18, pwr: 16.5, crit: true, shed: 0 },
        { name: 'Sub-Fab Cryogenic Vacuum Pumps', cat: 'pumps', cap: 14, pwr: 12.0, crit: false, shed: 6 },
        { name: 'Cleanroom ISO-1 Air Recirculation', cat: 'hvac', cap: 20, pwr: 17.5, crit: false, shed: 5 },
      ],
    },
    {
      name: 'BioSynthetica Continuous Chemical Works',
      type: 'Chemical Processing',
      desc: 'High-temperature exothermic chemical cracking and fractional distillation plant.',
      shift: 'Night Operations Run',
      sources: [
        { name: 'Industrial Combined Heat & Power (CHP)', cat: 'dgu', cap: 40, pwr: 34 },
        { name: 'Utility Grid Intertie', cat: 'grid', cap: 40, pwr: 22 },
        { name: 'On-Site Bio-Gas Microturbine', cat: 'custom_gen', cap: 15, pwr: 11 },
        { name: 'Buffer Battery Reserve', cat: 'bess', cap: 15, pwr: 4, soc: 75 },
      ],
      loads: [
        { name: 'Primary Catalytic Cracking Reactor', cat: 'furnace', cap: 32, pwr: 30.5, crit: true, shed: 0 },
        { name: 'Cryogenic Distillation Column Reboilers', cat: 'hvac', cap: 22, pwr: 19.8, crit: false, shed: 12 },
        { name: 'Hazardous Flare & Safety Blowers', cat: 'critical', cap: 8, pwr: 7.2, crit: true, shed: 0 },
        { name: 'Feedstock Metering Injection Pumps', cat: 'pumps', cap: 14, pwr: 11.0, crit: false, shed: 7 },
      ],
    },
  ];

  // Pick or filter archetype
  let archetype = factoryArchetypes[Math.floor(rnd() * factoryArchetypes.length)];
  if (req.factoryType && req.factoryType !== 'Auto') {
    const match = factoryArchetypes.find((a) =>
      a.type.toLowerCase().includes(req.factoryType!.toLowerCase())
    );
    if (match) archetype = match;
  }

  // Situations
  const situations = [
    {
      title: 'Cloud Incursion + Furnace Ramp Surge',
      desc: 'Dense marine cloud layer approaches on-site solar PV while production schedule initiates dual furnace tap.',
      severity: 'WARNING' as const,
      diff: 'NORMAL' as const,
      events: [
        { time: 3, type: 'GENERATION_DROP' as const, targetIdx: 0, val: -12, desc: 'Heavy cloud band covers rooftop solar panels.' },
        { time: 8, type: 'DEMAND_INCREASE' as const, targetIdx: 0, val: 5, desc: 'Furnace preheater accelerates melting cycle.' },
        { time: 13, type: 'GENERATION_DROP' as const, targetIdx: 1, val: -6, desc: 'Wind speed drops below turbine cut-in velocity.' },
      ],
    },
    {
      title: 'Transmission Substation Curtailment & Heatwave',
      desc: 'Regional ISO imposes emergency transmission import limits due to regional heatwave stress.',
      severity: 'CRITICAL' as const,
      diff: 'COMPLEX' as const,
      events: [
        { time: 2, type: 'GRID_CURTAILMENT' as const, targetIdx: 2, val: -18, desc: 'Utility issues transmission constraint directive (-18 MW).' },
        { time: 6, type: 'DEMAND_INCREASE' as const, targetIdx: 3, val: 4, desc: 'Ambient temperature spikes; chiller load increases.' },
        { time: 11, type: 'EQUIPMENT_OUTAGE' as const, targetIdx: 1, val: -10, desc: 'Substation circuit breaker tripped on thermal overload.' },
      ],
    },
    {
      title: 'Peak Wind Surge & Renewable Surplus Export',
      desc: 'Nighttime cold front delivers high sustained winds exceeding plant base load.',
      severity: 'NORMAL' as const,
      diff: 'EASY' as const,
      events: [
        { time: 4, type: 'GENERATION_INCREASE' as const, targetIdx: 1, val: 12, desc: 'Wind speeds surge to 14 m/s; wind farm reaches full capacity.' },
        { time: 9, type: 'DEMAND_DROP' as const, targetIdx: 1, val: -8, desc: 'Rolling mill finishes scheduled batch run.' },
      ],
    },
  ];

  const sit = situations[Math.floor(rnd() * situations.length)];
  const difficulty = req.difficulty && req.difficulty !== 'AUTO' ? req.difficulty : sit.diff;
  const severity = req.severity && req.severity !== 'RANDOM' ? req.severity : sit.severity;

  // Build Component list
  const components: ScenarioComponent[] = [];

  // Sources
  archetype.sources.forEach((s: any, idx: number) => {
    const id = `GEN-${String(idx + 1).padStart(2, '0')}`;
    const jitter = (rnd() - 0.5) * 4;
    const pwr = Math.max(0, Math.min(s.cap, Math.round((s.pwr + jitter) * 10) / 10));
    components.push({
      id,
      name: s.name,
      energyRole: 'generation',
      category: s.cat,
      capacityMW: s.cap,
      currentPowerMW: s.status === 'STANDBY' ? 0 : pwr,
      status: (s.status as any) || 'ONLINE',
      critical: false,
      shedCapacityMW: 0,
      soc: s.soc,
    });
  });

  // Loads
  archetype.loads.forEach((l: any, idx: number) => {
    const id = `LOAD-${String(idx + 1).padStart(2, '0')}`;
    const jitter = (rnd() - 0.48) * 3;
    const pwr = Math.max(2, Math.min(l.cap, Math.round((l.pwr + jitter) * 10) / 10));
    components.push({
      id,
      name: l.name,
      energyRole: 'consumption',
      category: l.cat,
      capacityMW: l.cap,
      currentPowerMW: pwr,
      status: 'ONLINE',
      critical: l.crit,
      shedCapacityMW: l.crit ? 0 : l.shed,
    });
  });

  // Build timeline events mapped to created components
  const genComponents = components.filter((c) => c.energyRole === 'generation');
  const loadComponents = components.filter((c) => c.energyRole === 'consumption');

  const events: ScenarioEvent[] = sit.events.map((ev) => {
    const isGenEvent = ev.type.includes('GENERATION') || ev.type.includes('GRID');
    const targetList = isGenEvent ? genComponents : loadComponents;
    const targetComp = targetList[Math.min(ev.targetIdx, targetList.length - 1)] || components[0];

    return {
      timeOffsetMinutes: ev.time,
      eventType: ev.type,
      targetComponentId: targetComp.id,
      value: ev.val,
      description: ev.desc,
    };
  });

  const totalDemand = loadComponents.reduce((sum, c) => sum + c.currentPowerMW, 0);

  return {
    factory: {
      name: archetype.name,
      type: archetype.type,
      description: archetype.desc,
      shift: archetype.shift,
      locationDescription: 'North American Interconnection / Midwest Grid Zone',
    },
    components,
    initialState: {
      gridImportLimitMW: 45,
      totalDemandMW: Math.round(totalDemand * 10) / 10,
      policyBeta: 1,
      simulationDurationMinutes: 15,
    },
    events,
    metadata: {
      scenarioSeed: seed,
      difficulty,
      severity,
      generatedBy: 'Gemini AI Industrial Simulation Model (Deterministic Fallback)',
      situationTitle: sit.title,
      situationDescription: sit.desc,
      whyThisScenario: `Demonstrates industrial energy dynamics where stochastic renewable fluctuations interact with inflexible process heat loads under utility interconnection caps.`,
    },
  };
}

/**
 * Call Google Gemini API with Structured Output JSON Schema
 */
export async function callGeminiApiForScenario(
  req: GenerateScenarioRequest,
  apiKey: string
): Promise<GeminiScenario> {
  const seed = req.seed ?? Math.floor(100000 + Math.random() * 900000);
  const prompt = `You are the VOLTRIX AI Industrial Energy Simulator.
Generate a realistic, complex, physically consistent factory energy scenario.

Parameters:
- Target Factory Type: ${req.factoryType || 'Auto (Choose a realistic heavy manufacturing or high-tech industrial plant)'}
- Difficulty Level: ${req.difficulty || 'Normal'}
- Situation: ${req.situation || 'Random realistic industrial energy challenge'}
- Severity: ${req.severity || 'Warning'}
- Seed: ${seed}

Rules:
1. Components must be split into 'generation' and 'consumption'.
2. Capacities must be realistic for industrial plants (10 MW to 100 MW).
3. currentPowerMW must never exceed capacityMW.
4. If a load is marked 'critical: true', its shedCapacityMW MUST be 0.
5. Provide 2 to 5 chronological events with timeOffsetMinutes between 1 and 15 minutes.
6. Return structured JSON matching the provided schema.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

  const requestBody = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.8,
      response_mime_type: 'application/json',
      response_schema: GEMINI_JSON_SCHEMA,
    },
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini API HTTP ${response.status}: ${errorText}`);
  }

  const json = await response.json();
  const textContent = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!textContent) {
    throw new Error('Gemini API returned empty response content.');
  }

  const parsedScenario: GeminiScenario = JSON.parse(textContent);

  // Validate semantics
  const valResult = validateGeminiScenario(parsedScenario);
  if (!valResult.valid) {
    throw new Error(`Gemini scenario failed validation: ${valResult.errors.join('; ')}`);
  }

  parsedScenario.metadata.generatedBy = 'Google Gemini 1.5 Flash (Live API)';
  parsedScenario.metadata.scenarioSeed = seed;

  return parsedScenario;
}
