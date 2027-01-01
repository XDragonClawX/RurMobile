/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Reach } from './rurtal';

export type TerrainType = 'Water' | 'Wiese' | 'Auwald' | 'Acker' | 'Gewerbe' | 'Siedlung';

export type ActionCardType = 'BUILD' | 'PLANT' | 'HYDROLOGY' | 'FUNDING' | 'RESEARCH';

export interface ActionCard {
  usedInRound?: number;
  id: string;
  type: ActionCardType;
  name: string;
  emoji: string;
  strength: number; // 1 to 5
  position: number; // 0 to 4 inside the action ribbon
}

export interface TileData {
  x: number;
  y: number;
  terrain: TerrainType;
  baseTerrain: TerrainType;
  wrrl_quality: number; // 1.0 (sehr gut) bis 5.0 (sehr schlecht)
  ffh_value: number; // 0 bis 100
  flood_risk: 'Niedrig' | 'Mittel' | 'Hoch';
  moisture: number; // 0 bis 100
  biodiversity: number; // 0 bis 100
  buildingId: string | null;
  cityName: string | null;
  hasRiverConnection: boolean;
  upgradeLevel?: number;
  /** Dynamic beaver backwater / water-retention level (0 to 100 %). */
  impound?: number;
  flooded?: boolean;
  level?: 1 | 2 | 3;
  paused?: boolean;
  wear?: number;
  /** Actual gain at construction, after the 100% cap. */
  creditedBonus?: number;
  /** One-time cleanup cannot be repeated by demolishing the same treatment plant. */
  treated?: boolean;
  /** Regional development of this field, 0 to 100. Missing = 0. */
  growth?: number;
}

export interface BuildingType {
  id: string;
  name: string;
  cost: number;
  category: 'ecology' | 'water' | 'fauna' | 'economy' | 'infrastructure' | 'tourism';
  icon: string;
  description: string;
  effect: string;
  researchRequired?: string | null;
  /** Terrain types this building may be placed on. Undefined = no restriction. */
  allowedTerrain?: TerrainType[];
}

export interface ResearchNode {
  id: string;
  name: string;
  cost: number; // in 🧪
  unlocked: boolean;
  requirements: string[]; // ids of predecessor research
  effect: string;
  progress: number; // 0 to 100
  /** Flat cost reduction (in €) applied to a specific building via getEffectiveCost(). */
  buildingCostReduction?: { buildingId: string; reduction: number };
}

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';

export interface HistoryPoint {
  round: number;
  water: number;
  ffh: number;
  budget: number;
}

export interface GameStats {
  /** Chosen before the first quarter and fixed from then on. */
  difficulty: Difficulty;
  round: number;
  year: number;
  season: number; // 0 = FRÜHJAHR, 1 = SOMMER, 2 = HERBST, 3 = WINTER
  budget: number;
  researchPoints: number;
  naturePoints: number;
  bonusNature: number;
  globalWrrl: number; // 0 to 100%
  globalFfh: number; // 0 to 100%
  continuity: number; // 0 to 100%
  climateRisk: number; // 0 to 100%
  citizenAcceptance: number; // 0 to 100%
  biosecurity: number; // 0 to 100%
  renewableEnergy: number; // 0 to 100%
  co2Footprint: number; // in tons
  paperFactoryMode: 'Vollbetrieb' | 'Umrüstung' | 'Stilllegung' | 'Renaturierung';
  /** Rounds remaining until factory mode can be changed again (0 = free). */
  factoryCooldown: number;
  /** One entry per settled stage: whether its goals were met. */
  stages: boolean[];
  /** Ids of the latest events, so that they do not come back right away. */
  recentEvents: string[];
  /** Rain is local to the current quarter, unlike the event cooldown list. */
  storm: boolean;
  /** Surplus after the response to a flood, in percentage points of normal flow. */
  surge: number;
  retention: Record<Reach, number>;
  /** Residual pollutant load by river row, travelling north each quarter. */
  plume: number[];
  releaseBoost: number;
  damLevel?: 1 | 2 | 3;
  /** Omitted when maintenance is manual. */
  serviceReserve?: number;
  region?: import('./regional').RegionalState;
  /** Whether the salmon has returned and Marlene Esser knows about it. */
  salmonHome: boolean;
  /** Remaining quarters of active Sommerdürre surcharge & low water (0/undefined = normal). */
  droughtRounds?: number;
  /** Current Rur river water level in percent (100 = normal, lowered during Sommerdürre). */
  waterLevel?: number;
  /** Obermaubach storage, independent of the downstream river gauge. */
  reservoir: number;
  damAction: 'release' | 'reserve' | null;
  /** Compact quarterly history for trend sparklines in Bilanz. */
  history?: HistoryPoint[];
  /** Current game phase — controls which UI layers are visible. */
  gamePhase: 'playing' | 'end_win' | 'end_collapse';
}

export interface ClimateEventChoice {
  text: string;
  cost: number;
  researchCost?: number;
  /** Only available once this building stands on the map. */
  requiredBuildingId?: string;
  requiredStorageSpace?: number;
  effectText: string;
  effect: {
    budgetChange?: number;
    researchChange?: number;
    natureChange?: number;
    wrrlChange?: number;
    ffhChange?: number;
    acceptanceChange?: number;
    riskChange?: number;
    biosecurityChange?: number;
    droughtRounds?: number;
    waterLevelChange?: number;
    reservoirChange?: number;
    surge?: number;
  };
}

export interface ClimateEvent {
  id: string;
  /** Only in these seasons. Undefined = all year. */
  seasons?: number[];
  /** Only once one of these measures stands on the map. */
  needs?: string[];
  /** First stage (from 0) in which it can happen. */
  stage?: number;
  title: string;
  type: string;
  description: string;
  choices: ClimateEventChoice[];
}

export type QuestTask =
  /** Build one of these measures, `count` in total or, with `distinct`, of so many different kinds. */
  | { type: 'build'; ids: string[]; count: number; distinct?: boolean; area?: QuestArea }
  /** Have so many different kinds of measures. */
  | { type: 'variety'; count: number }
  | { type: 'factory'; modes: GameStats['paperFactoryMode'][] }
  /** Reach a value, upwards or downwards. `ids` are measures that help. */
  | { type: 'value'; key: 'renewableEnergy' | 'co2Footprint'; target: number; ids: string[] };
/** A reach of the river, or everything south of the factory. */
export type QuestArea = 'Oberlauf' | 'Mittellauf' | 'Unterlauf' | 'Süden';

export interface Quest {
  id: string;
  title: string;
  description: string;
  status: 'available' | 'completed';
  /** Stage (from 0) in which the mission is offered for the first time. */
  stage: number;
  task: QuestTask;
  reward: {
    budget?: number;
    research?: number;
    nature?: number;
    acceptance?: number;
  };
}

export interface Species {
  name: string;
  pct: number; // current percentage 0 to 100
  color: string;
  dotColor: string;
  locked: boolean;
  requirementsText: string;
}
