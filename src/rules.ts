import type {
  ActionCard,
  BuildingType,
  ClimateEvent,
  ClimateEventChoice,
  Difficulty,
  GameStats,
  Quest,
  QuestArea,
  ResearchNode,
  TileData,
} from './types';
import {
  BALANCE,
  BUILDINGS_CATALOG,
  CLIMATE_EVENTS_DATA,
  DIFFICULTIES,
  FACTORY_MODES,
  getEffectiveCost,
  type Goals,
} from './gameData';
import { center, COLS, DAM, FACTORY, isDam, isLake, PLACES, reach, riverAt, ROWS, terrainAt } from './rurtal';
import { ageFacility, damBoost, damRelease, facility, maintenanceCost, needsMoreWater, operatingLevel,
  productionBonus, runningCost, upgradePrice, type FacilityAction } from './facilities';
import { emptyStores, floodEffect, inundated, nextStores, reaches, riverFlow, transport, type River } from './river';
import { assessContract } from './regional';
import { developmentKind, developmentStage, grow, quarterOf, regionalDevelopment } from './development';
import { natureFunding, natureWork, waterFee } from './funding';

/** Water quality for the third star. The hardest level asks for less than a clean river. */
export const starWater = (difficulty: Difficulty) => DIFFICULTIES[difficulty].starWater ?? BALANCE.stars.three.water;

export const LAST_YEAR = BALANCE.stages[BALANCE.stages.length - 1].year;
/** What decides the game at the end of the last stage. */
export const FINAL_GOALS = BALANCE.stages[BALANCE.stages.length - 1].goals;
/** The stage a year belongs to, counted from 0. */
export const stageIndex = (year: number) =>
  Math.min(BALANCE.stages.filter((s) => s.year < year).length, BALANCE.stages.length - 1);
export const stageOf = (stats: Pick<GameStats, 'year'>) => BALANCE.stages[stageIndex(stats.year)];

export const percent = (n: number) => Math.max(0, Math.min(100, n));
export const quality = (n: number) => Math.max(1, Math.min(5, n));
export function waterScore(grid: TileData[][]) {
  const water = grid.flat().filter((t) => t.terrain === 'Water');
  return Math.round(125 - (25 * water.reduce((sum, t) => sum + t.wrrl_quality, 0)) / water.length);
}
const avgFfh = (grid: TileData[][]) => {
  const cells = grid.flat();
  return Math.round(cells.reduce((sum, t) => sum + t.ffh_value, 0) / (cells.length || 1));
};
export function neighbors(grid: TileData[][], x: number, y: number) {
  const left = x - 1 + (y % 2);
  return [
    grid[y][x - 1],
    grid[y][x + 1],
    grid[y - 1]?.[left],
    grid[y - 1]?.[left + 1],
    grid[y + 1]?.[left],
    grid[y + 1]?.[left + 1],
  ].filter(Boolean);
}
export const terrainName = (s: string) => (s === 'Water' ? 'Gewässer' : s);
/** Woods away from the river are ordinary Eifel forest, although they follow the same rules. */
export const tileName = (t: TileData) =>
  t.terrain === 'Auwald' && !t.hasRiverConnection ? 'Wald' : terrainName(t.terrain);
export function placementProblem(tile: TileData, b: BuildingType) {
  if (isDam(tile.x, tile.y)) return 'Die Staumauer ist ein festes Bauwerk.';
  if (tile.buildingId) return 'Dieses Feld ist bereits belegt.';
  if (tile.flooded) return 'Erst nach dem Rückgang des Hochwassers bebaubar.';
  if (b.id === 'polder' && !tile.hasRiverConnection) return 'Ein Polder braucht direkten Anschluss an die Rur.';
  if (b.allowedTerrain && !b.allowedTerrain.includes(tile.terrain))
    return 'Geeignet: ' + b.allowedTerrain.map(terrainName).join(', ');
  return '';
}

export const income: Record<string, number> = {
  oeko_tourismus: 1,
  besucherzentrum: 2,
  campingplatz: 1,
  kanuverleih: 1,
  wasserkraft: 2,
  intensiv_farm: 2,
  extensive_weide: 1,
};
const acceptance: Record<string, number> = {
  eisvogel_nist: 4,
  natura_zentrum: 22,
  oeko_tourismus: 6,
  besucherzentrum: 12,
  campingplatz: 5,
  kanuverleih: 4,
};
const energy: Record<string, number> = { wasserkraft: 10, solarpark: 12, windkraft: 15 };
const carbon: Record<string, number> = { windkraft: 35, solarpark: 25, auenwald: 5, rurtalbahn_halt: 10 };
export function emissions(grid: TileData[][], nodes: ResearchNode[]) {
  return Math.max(
    30,
    142 -
      grid.flat().reduce((sum, t) => sum + (carbon[t.buildingId ?? ''] ?? 0), 0) -
      (nodes.some((n) => n.unlocked && n.id === 'zerkall_faserzentrum') ? 15 : 0),
  );
}

/** Measures that let fish pass. */
export const passages = ['fischpass', 'sohlgleite', 'altarm'];
/** What a player can look for in the catalogue: the three goals and money. */
export type Benefit = 'water' | 'continuity' | 'acceptance' | 'income';
/** Whether a measure brings you closer to it, anywhere or on the given field. */
export function helps(b: BuildingType, benefit: Benefit, tile?: TileData) {
  if (benefit === 'continuity') return passages.includes(b.id);
  if (benefit === 'acceptance') return b.id in acceptance;
  if (benefit === 'income') return b.id in income;
  // Only river tiles count for the water quality.
  const inRiver = tile ? tile.terrain === 'Water' : !b.allowedTerrain || b.allowedTerrain.includes('Water');
  return b.id === 'klaerwerk_upgrade' || (inRiver && (b.category === 'ecology' || b.category === 'water'));
}
const extras: Record<string, string> = {
  auenwald: 'Biotopwert +15',
  totholz: 'Biotopwert +15',
  ufer_entfesselung: 'Eisvogel +10',
  kiesbett: 'Bachforelle +10',
  deichrueck: 'Weniger Flutrisiko',
  polder: 'Klimarisiko −15',
  regenbecken: 'Biotopsicherheit +5',
  biber_station: 'Biber +20 · Rückstau',
  lachs_zucht: 'Rückkehr des Lachses',
  eisvogel_nist: 'Eisvogel +15',
  insektenhotel: 'Feuerfalter +15',
  extensive_weide: 'Feuerfalter +12',
  rurtalbahn_halt: 'Nachbarbauten −1 €',
  intensiv_farm: 'Gewässergüte sinkt',
  wasserkraft: 'Gewässergüte sinkt',
};
/** The two most important effects of a measure in a few words, goals first. */
export function highlights(b: BuildingType, grid: TileData[][], tile?: TileData) {
  const earns = extraIncome(grid, b.id);
  return [
    helps(b, 'continuity') && 'Durchgängigkeit +' + BALANCE.continuityPerMeasure,
    helps(b, 'income') && (earns ? '+' + earns + ' €/Quartal' : 'Einnahmen +0 €'),
    helps(b, 'acceptance') && 'Akzeptanz +' + acceptance[b.id],
    helps(b, 'water', tile) && 'Gewässergüte steigt',
    b.id === 'biber_station' && 'Rückstau · Flutschutz',
    extras[b.id],
    energy[b.id] && 'Erneuerbare +' + energy[b.id],
    carbon[b.id] && 'CO₂ −' + carbon[b.id] + ' t',
  ]
    .filter((text): text is string => !!text)
    .slice(0, 2);
}

const count = (grid: TileData[][], ...ids: string[]) =>
  grid.flat().filter((t) => ids.includes(t.buildingId ?? '')).length;
/** What one more measure of this kind would earn per quarter. */
export const extraIncome = (grid: TileData[][], id: string) =>
  count(grid, id) < BALANCE.earningCopies ? (income[id] ?? 0) : 0;
export function facilityAccounts(grid: TileData[][], stats: GameStats = initialStats()) {
  const best = new Map<string,number>();
  let upkeep = 0, research = 0;
  for (const row of grid) for (const t of row) {
    const id = t.buildingId;
    if (!id || t.paused) continue;
    upkeep += runningCost(t, stats);
    if (income[id]) best.set(id,Math.max(best.get(id) ?? 0, income[id]+productionBonus(t)));
    if (id==='besucherzentrum' && operatingLevel(t)===3 && !t.flooded) research = 1;
  }
  return {measures:Array.from(best.values()).reduce((a,b)=>a+b,0),upkeep,research};
}
export const measureIncome = (grid: TileData[][]) => facilityAccounts(grid).measures;

/** Building actions never mutate the previous grid: undo and save use its original tiles. */
export function manageFacility(grid:TileData[][],stats:GameStats,tile:TileData,action:FacilityAction,strength:number) {
  const {x,y}=tile;
  const t=grid[y]?.[x];
  if (!t || !facility(t) || t.flooded || t.buildingId!==tile.buildingId) return null;
  const dam=t.buildingId==='dam';
  if (dam && (action==='remove'||action==='toggle'||stats.surge || stats.damAction)) return null;
  const level=t.level??1;
  const next={...t};
  const state={...stats};
  let cost=0;
  if (action==='upgrade') {
    if (level===3) return null;
    cost=upgradePrice(t,strength);
    next.level=level===1?2:3;
    next.wear=0;
  } else if (action==='service') {
    if (!t.wear) return null;
    cost=maintenanceCost(t);
    next.wear=0;
  } else if (action==='toggle') {
    next.paused=!t.paused;
  } else {
    cost=2;
    const id=t.buildingId!;
    if (acceptance[id]) state.citizenAcceptance=percent(state.citizenAcceptance-(t.creditedBonus ?? acceptance[id]));
    if (energy[id]) state.renewableEnergy=percent(state.renewableEnergy-(t.creditedBonus ?? energy[id]));
    delete next.creditedBonus;
    if (id==='klaerwerk_upgrade') next.treated=true;
    if (id==='polder') {
      const [cx,cz]=center(x,y);
      next.flood_risk=(t.impound??0)>=35 || Math.abs(riverAt(cx,cz))>=4.2 ? 'Niedrig':'Mittel';
    }
    next.buildingId=null;
    delete next.growth;
    delete next.level;
    delete next.wear;
    delete next.paused;
  }
  if (cost>stats.budget) return null;
  state.budget-=cost;
  if (dam) state.damLevel=operatingLevel(next);
  const changed=grid.slice();
  changed[y]=grid[y].slice();
  changed[y][x]=next;
  if (t.buildingId==='polder' && (action==='remove'||next.paused)) {
    const r=reach(y);
    if (stats.retention[r]>riverFlow(changed,state)[r].capacity) return null;
  }
  return {grid:changed,stats:state,cost};
}

/** The river is cleaner near the source and worst in the lower course. */
const startQuality = { Unterlauf: 4.1, Mittellauf: 3.5, Oberlauf: 1.9 };

/** Builds the starting map. Row 0 is Linnich in the north, the last row the Rursee in the Eifel. */
export function createGrid(random: () => number = Math.random): TileData[][] {
  const grid = Array.from({ length: ROWS }, (_, y) =>
    Array.from({ length: COLS }, (_, x): TileData => {
      const terrain = terrainAt(x, y);
      const [cx, cz] = center(x, y);
      const water = terrain === 'Water';
      return {
        x,
        y,
        terrain,
        baseTerrain: terrain,
        wrrl_quality: water ? startQuality[reach(y)] : 2.2 + random() * 2.5,
        ffh_value: Math.round(18 + random() * 64),
        flood_risk: water ? 'Hoch' : Math.abs(riverAt(cx, cz)) < 4.2 ? 'Mittel' : 'Niedrig',
        moisture: water ? 100 : Math.round(30 + random() * 50),
        biodiversity: terrain === 'Auwald' ? 85 : terrain === 'Siedlung' || terrain === 'Gewerbe' ? 20 : 50,
        buildingId: null,
        cityName: null,
        hasRiverConnection: false,
      };
    }),
  );
  for (const { x, y, name } of PLACES) grid[y][x].cityName = name;
  grid[FACTORY.y][FACTORY.x].buildingId = 'factory';
  grid[DAM.y][DAM.x].buildingId = 'dam';
  for (const t of grid.flat())
    t.hasRiverConnection =
      t.terrain === 'Water' || neighbors(grid, t.x, t.y).some((n) => n.terrain === 'Water');
  return grid;
}

export const initialStats = (difficulty: Difficulty = 'normal'): GameStats => ({
  difficulty,
  round: 1,
  year: 2026,
  season: 0,
  budget: DIFFICULTIES[difficulty].startBudget,
  researchPoints: 3,
  naturePoints: 0,
  bonusNature: 0,
  globalWrrl: 42,
  globalFfh: 61,
  continuity: 12,
  climateRisk: 35,
  citizenAcceptance: 73,
  biosecurity: 62,
  renewableEnergy: 8,
  co2Footprint: 142,
  paperFactoryMode: 'Vollbetrieb',
  factoryCooldown: 0,
  stages: [],
  recentEvents: [],
  storm: false,
  surge: 0,
  retention: emptyStores(),
  releaseBoost: 0,
  plume: [],
  salmonHome: false,
  droughtRounds: 0,
  waterLevel: 100,
  reservoir: 70,
  damAction: null,
  history: [],
  gamePhase: 'playing',
});

export const continuityScore = (grid: TileData[][]) =>
  percent(12 + grid.flat().filter(t=>passages.includes(t.buildingId??'') ||
    (t.buildingId==='wasserkraft' && !t.paused && operatingLevel(t)===3)).length * BALANCE.continuityPerMeasure);

export const goalsMet = (grid: TileData[][], acceptance: number, goals: Goals = FINAL_GOALS) =>
  waterScore(grid) >= goals.water &&
  continuityScore(grid) >= goals.continuity &&
  acceptance >= goals.acceptance;
export const questsDone = (quests: Quest[]) => quests.filter((q) => q.status === 'completed').length;
/** What the present state would earn if the game ended now. Every star needs the one before it. */
export function starCount(grid: TileData[][], stats: GameStats, quests: Quest[]) {
  const { two, three } = BALANCE.stars;
  if (!goalsMet(grid, stats.citizenAcceptance)) return 0;
  if (!stats.stages.every(Boolean) || questsDone(quests) < two.quests) return 1;
  return questsDone(quests) >= three.quests && waterScore(grid) >= starWater(stats.difficulty) ? 3 : 2;
}

export const fundingReward = (card: ActionCard) => BALANCE.fundingBase + card.strength;
export const researchReward = (card: ActionCard) => Math.ceil(card.strength / 1.5);
export const eventStrikes = (risk: number, roll: number) =>
  roll < BALANCE.events.base + risk * BALANCE.events.perRisk;

const floods = ['hochwasser', 'starkregen_welle'];
const droughts = ['duerre', 'sommerduerre'];
const isWeather = (id: string) => floods.includes(id) || droughts.includes(id);

/** Chooses among the events that fit the season and the map. Recent ones have to wait. */
function eventPool(grid: TileData[][], stats: GameStats) {
  const possible = CLIMATE_EVENTS_DATA.filter(
    (e) =>
      (!e.seasons || e.seasons.includes(stats.season)) &&
      (e.stage ?? 0) <= stageIndex(stats.year) &&
      (!e.needs || count(grid, ...e.needs) > 0),
  );
  const { weight, memory } = BALANCE.weather;
  const latest = stats.recentEvents.slice(-memory);
  const fresh = possible.filter((e) => !(isWeather(e.id) ? latest : stats.recentEvents).includes(e.id));
  if (fresh.length) {
    const heat = fresh.filter((e) => droughts.includes(e.id));
    const wet = fresh.filter((e) => floods.includes(e.id));
    const pool = [...fresh];
    for (let i = 1; i < weight; i++) pool.push(...wet, ...heat);
    for (let i = 1; i < DIFFICULTIES[stats.difficulty].heatWeight; i++) pool.push(...heat);
    // On expert a dry summer can be followed by flash flooding on hard ground.
    const wave = fresh.find(e => e.id === 'starkregen_welle');
    if (wave && stats.difficulty === 'expert' && stats.droughtRounds) pool.push(wave, wave);
    return pool;
  }
  return possible.sort((a, b) => stats.recentEvents.indexOf(a.id) - stats.recentEvents.indexOf(b.id)).slice(0, 1);
}
export function pickEvent(grid: TileData[][], stats: GameStats, roll: number): ClimateEvent {
  const pool = eventPool(grid, stats);
  return pool[Math.floor(roll * pool.length)];
}

function nextRisk(grid: TileData[][], nodes: ResearchNode[], year: number) {
  const damping =
    grid.flat().filter(t=>t.buildingId==='polder' && !t.paused && t.hasRiverConnection).length * 15 +
    (nodes.some((n) => n.id === 'auen_vitalisierung' && n.unlocked) ? 10 : 0);
  return Math.min(100, Math.max(5, 35 + (year - 2026) * 6 - damping));
}

export function forecast(grid: TileData[][], stats: GameStats, nodes: ResearchNode[]) {
  const season = (stats.season + 1) % 4;
  const year = stats.year + Number(season === 0);
  if (year > LAST_YEAR) return null;
  const pool = eventPool(grid, { ...stats, year, season, droughtRounds: Math.max(0,(stats.droughtRounds ?? 0)-1) });
  const chance = BALANCE.events.base + nextRisk(grid, nodes, year) * BALANCE.events.perRisk;
  const probability = (...ids: string[]) =>
    Math.round(1000 * chance * pool.filter(e => ids.includes(e.id)).length / pool.length) / 10;
  return { season, year, rain: probability('starkregen_welle'), flood: probability('hochwasser'),
    heat: probability('sommerduerre', 'duerre'), dry: (stats.droughtRounds ?? 0) > 1 };
}
export const rememberEvent = (stats: GameStats, id: string): GameStats => ({
  ...stats,
  storm: floods.includes(id),
  recentEvents: [...stats.recentEvents.filter((e) => e !== id), id].slice(-BALANCE.eventMemory),
});

function storageKind(choice: ClimateEventChoice) {
  const id = choice.requiredBuildingId;
  return choice.effect.surge && (id === 'polder' || id === 'regenbecken') ? id : undefined;
}

export function freeStorage(grid: TileData[][], stats: GameStats, choice: ClimateEventChoice) {
  const kind = storageKind(choice);
  if (!kind) return null;
  const river = riverFlow(grid, stats);
  return reaches.reduce((total, r) => total + river[r][kind], 0);
}

export const choiceAvailable = (grid: TileData[][], stats: GameStats, choice: ClimateEventChoice) =>
  100 - stats.reservoir >= (choice.requiredStorageSpace ?? 0) &&
  stats.budget >= choice.cost &&
  stats.researchPoints >= (choice.researchCost || 0) &&
  (!choice.requiredBuildingId || (freeStorage(grid,stats,choice) ?? count(grid, choice.requiredBuildingId)) > 0);

export function switchFactory(stats: GameStats, mode: GameStats['paperFactoryMode']): GameStats {
  const next = FACTORY_MODES[mode];
  const change = next.acceptanceLevel - FACTORY_MODES[stats.paperFactoryMode].acceptanceLevel;
  return {
    ...stats,
    paperFactoryMode: mode,
    budget: Math.max(0, stats.budget - next.switchCost),
    citizenAcceptance: percent(stats.citizenAcceptance + change),
    factoryCooldown: next.cooldownRounds,
  };
}

/** River rows that carry the waste water of the factory: its own and the next ones downstream. */
export const dischargeAt = (y: number) => y <= FACTORY.y && y > FACTORY.y - 3;

/** Live status of the river section affected by the Schoellershammer paper factory. */
export function factoryDownstream(grid: TileData[][], mode: GameStats['paperFactoryMode']) {
  const tiles = grid.flat().filter((t) => t.terrain === 'Water' && dischargeAt(t.y));
  const avgQuality = tiles.length
    ? tiles.reduce((sum, t) => sum + t.wrrl_quality, 0) / tiles.length
    : 0;
  const score = Math.round(125 - 25 * avgQuality);
  const delta = FACTORY_MODES[mode].wrrlEffectPerTurn;
  const trend = delta > 0 ? 'Belastung' : delta < 0 ? 'Reinigung' : 'Stabil';
  const qualityPtsPerTurn = Math.round(-25 * delta);
  return { tiles, avgQuality, score, trend, qualityPtsPerTurn };
}

/** Lowers a tile's flood risk by the specified number of tiers. */
export function reduceFloodRisk(
  risk: TileData['flood_risk'],
  steps = 1,
): TileData['flood_risk'] {
  const order: TileData['flood_risk'][] = ['Niedrig', 'Mittel', 'Hoch'];
  return order[Math.max(0, order.indexOf(risk) - steps)];
}

/** Live summary of beaver backwater pools and local flood protection across the valley. */
export function beaverFloodStats(grid: TileData[][]) {
  const cells = grid.flat();
  const dams = cells.filter((t) => t.buildingId === 'biber_station').length;
  const active = cells.filter((t) => (t.impound ?? 0) >= 25);
  const protectedTiles = active.filter((t) => (t.impound ?? 0) >= 35).length;
  const avgImpound = active.length
    ? Math.round(active.reduce((sum, t) => sum + (t.impound ?? 0), 0) / active.length)
    : 0;
  const maxImpound = cells.reduce((max, t) => Math.max(max, t.impound ?? 0), 0);
  return { dams, activeTiles: active.length, protectedTiles, avgImpound, maxImpound };
}

/** Applies one quarter of dynamic beaver dam backwater growth and local flood attenuation. */
function advanceBeaverBackwaters(grid: TileData[][], season: number, nodes: ResearchNode[]) {
  const managed = nodes.some((n) => n.id === 'biber_management' && n.unlocked);
  const wetSeason = season === 0 || season === 2; // Spring snowmelt & autumn rain boost impounding
  const damGrowth = (managed ? 18 : 12) + (wetSeason ? 4 : 0);
  const spreadStep = (managed ? 14 : 10) + (wetSeason ? 3 : 0);
  const next = grid.map((row) => row.map((t) => ({ ...t })));
  const dams = next.flat().filter((t) => t.buildingId === 'biber_station');
  if (!dams.length) return next;

  for (const dam of dams) {
    const level = Math.min(100, (dam.impound ?? 0) + damGrowth);
    dam.impound = level;
    dam.moisture = percent(dam.moisture + 3);
    dam.flood_risk = reduceFloodRisk(dam.flood_risk, level >= 75 ? 2 : 1);

    // Once a beaver dam holds enough water, backwater spreads to adjacent river & floodplain tiles.
    if (level < 35) continue;
    for (const nb of neighbors(next, dam.x, dam.y)) {
      if (!['Water', 'Auwald', 'Wiese', 'Acker'].includes(nb.terrain)) continue;
      if (!nb.hasRiverConnection && nb.terrain !== 'Auwald' && nb.terrain !== 'Wiese') continue;
      const cap = nb.terrain === 'Water' ? 95 : nb.terrain === 'Auwald' ? 85 : 70;
      const prevImpound = nb.impound ?? 0;
      const nextImpound = Math.min(cap, Math.max(prevImpound, prevImpound + spreadStep));
      nb.impound = nextImpound;
      nb.moisture = percent(Math.min(nb.terrain === 'Water' ? 100 : 95, nb.moisture + 2));
      if (nextImpound >= 35) {
        const steps = nextImpound >= 75 && nb.terrain !== 'Water' ? 2 : 1;
        nb.flood_risk = reduceFloodRisk(nb.flood_risk, steps);
      }
    }
  }
  return next;
}

export type DamAction = NonNullable<GameStats['damAction']>;

/** A single release now, or space for a rain event after the next inflow. */
export function operateDam(stats: GameStats, action: DamAction): GameStats {
  if (stats.damAction) return stats;
  if (action === 'release') {
    const boost = damBoost(stats.damLevel);
    const release = damRelease(stats.damLevel);
    if (!stats.droughtRounds || stats.reservoir < release) return stats;
    const gain = Math.min(boost, 100 - (stats.waterLevel ?? 100));
    return {
      ...stats,
      reservoir: stats.reservoir - release,
      releaseBoost: gain,
      waterLevel: percent((stats.waterLevel ?? 100) + gain),
      damAction: action,
    };
  }
  // Nobody opens the gates into a flood.
  if (stats.droughtRounds || stats.surge || stats.reservoir <= BALANCE.dam.reserve) return stats;
  return { ...stats, reservoir: BALANCE.dam.reserve, damAction: action };
}

/** Level at the end of the quarter, with what the dam keeps back of a flood. */
export const nextStorage = (s: GameStats, held = 0) =>
  percent(s.reservoir + held + (s.droughtRounds ? 0 : BALANCE.dam.inflow));

/** Temporary quarterly irrigation surcharge during an active Sommerdürre event. */
export function irrigationSurcharge(grid: TileData[][], stats: Pick<GameStats, 'droughtRounds' | 'damAction'>) {
  if ((stats.droughtRounds ?? 0) <= 0) return 0;
  const cells = grid.flat();
  const intensive = cells.reduce((sum,t) => sum + (t.buildingId === 'intensiv_farm' && !t.paused
    ? (operatingLevel(t)===3 ? 1 : 2) : 0),0);
  const pastures = cells.filter((t) => t.buildingId === 'extensive_weide').length;
  const buffers = cells.filter((t) => t.buildingId === 'biber_station' || t.buildingId === 'regenbecken' ||
    (t.buildingId === 'polder' && !t.paused && t.hasRiverConnection)).length;
  const raw = 1 + intensive + pastures;
  return Math.max(1, raw - buffers) - Number(stats.damAction === 'release');
}


/** Losses are settled once, in the same quarter as the flood. Never dock a business twice. */
export function riverLosses(grid: TileData[][], stats: GameStats, river: River) {
  const { lowWater, millLoss } = BALANCE.weather;
  let homes = 0, industry = 0, crops = 0, habitat = 0, flooded = 0;
  const lost = new Set<string>();
  const producers = new Map<string,number>();
  const operating = new Map<string,TileData>();
  const earningsOf = (t?: TileData) => t ? income[t.buildingId!] + productionBonus(t) : 0;
  let shortage = 0;
  for (const row of grid) for (const t of row) {
    const id = t.buildingId;
    const volume = river[reach(t.y)].volume;
    if (t.flooded) {
      flooded++;
      const effect = floodEffect(t);
      if (effect === 'housing') homes++;
      if (effect === 'industry' && !income[id ?? '']) industry++;
      if (effect === 'harvest' && !id) crops++;
      if (effect === 'habitat') habitat++;
    }
    if (!id || !income[id] || t.paused) continue;
    const earnings=income[id]+productionBonus(t);
    producers.set(id,Math.max(producers.get(id)??0,earnings));
    const dry = needsMoreWater(t,volume);
    if (dry) lost.add(id);
    if (!t.flooded && !dry && earnings > earningsOf(operating.get(id))) operating.set(id,t);
  }
  let business = 0;
  for (const [id,gross] of producers) {
    const loss=gross-earningsOf(operating.get(id));
    if (lost.has(id)) shortage += loss;
    else business += loss;
  }
  // The mill at Düren draws its process water from the river.
  if (river[reach(FACTORY.y)].volume < lowWater)
    shortage += Math.min(millLoss, Math.max(0, FACTORY_MODES[stats.paperFactoryMode].roundIncome));
  const scale = DIFFICULTIES[stats.difficulty].floodLoss;
  const repairs = Math.ceil(Math.min(10, homes / 2) * scale);
  const production = Math.ceil(Math.min(8, industry / 2 + crops / 3) * scale) + business;
  const acceptance = Math.ceil(Math.min(8, homes / 3) * scale);
  return { flooded, habitat, repairs, production, shortage, acceptance, cost: repairs + production + shortage, operating };
}

/** Recurring cash flow, excluding one-off rewards, purchases and repairs to facilities. */
export function quarterAccounts(grid: TileData[][], stats: GameStats) {
  const mode = FACTORY_MODES[stats.paperFactoryMode];
  const { baseIncome } = DIFFICULTIES[stats.difficulty];
  const { measures, upkeep, research } = facilityAccounts(grid, stats);
  const protest = (stats.year > 2026 || stats.season === 3) && stats.citizenAcceptance < 40 ? 2 : 0;
  const irrigationCost = irrigationSurcharge(grid, stats);
  const river = riverFlow(grid, stats);
  const losses = riverLosses(grid, stats, river);
  const filtered = new Map<TileData, number>();
  const plume = transport(grid, stats, river, filtered);
  const grants = new Map<TileData, number>();
  for (const [plant, amount] of filtered) {
    if (amount >= 0.05 && operatingLevel(plant) > 1) grants.set(plant, runningCost(plant, stats));
  }
  const subsidy = Array.from(grants.values()).reduce((sum, n) => sum + n, 0);
  const nature = natureFunding(grid).reduce((sum, f) => sum + f.amount, 0);
  const drinking = waterFee(operatingLevel(grid[DAM.y][DAM.x]), stats);
  const development = regionalDevelopment(grid).reduce((sum, d) => sum + d.income, 0);
  const recurring = baseIncome + mode.roundIncome + measures + subsidy + nature + drinking + development -
    upkeep - protest - irrigationCost - losses.cost;
  return { nature, drinking, development, mode, baseIncome, measures, upkeep, research, protest, irrigationCost, river, losses, plume, filtered, grants, subsidy, recurring };
}

export function facilityBalance(t: TileData, stats: GameStats, accounts: ReturnType<typeof quarterAccounts>) {
  const id = t.buildingId!;
  const earned = id === 'dam' ? accounts.drinking
    : accounts.losses.operating.get(id) === t ? income[id] + productionBonus(t) : 0;
  const cost = runningCost(t, stats);
  const grant = accounts.grants.get(t) ?? 0;
  return { earned, cost, grant, net: earned + grant - cost };
}

export function endTurn(grid: TileData[][], stats: GameStats, nodes: ResearchNode[]) {
  const accounts = quarterAccounts(grid, stats);
  const { mode, research, river, losses, plume, recurring } = accounts;
  const { pressure } = DIFFICULTIES[stats.difficulty];
  const season = (stats.season + 1) % 4;
  const year = stats.year + Number(season === 0);
  const droughtActive = (stats.droughtRounds ?? 0) > 0;
  const nextDroughtRounds = Math.max(0, (stats.droughtRounds ?? 0) - 1);
  const prevWaterLevel = (stats.waterLevel ?? 100) - stats.releaseBoost;
  const nextWaterLevel = droughtActive
    ? Math.min(100, prevWaterLevel + BALANCE.weather.recovery.dry)
    : Math.min(100, prevWaterLevel + BALANCE.weather.recovery.wet);
  // Climate stress wears down river tiles without a measure. The factory discharges into the river at Düren.
  // Mature beaver backwaters buffer summer drought stress on impounded river tiles.
  const stress = stats.climateRisk * BALANCE.riverPressure * pressure;
  // Harder levels already lose more money. Only the easy one spares the river itself.
  const mercy = Math.min(1, DIFFICULTIES[stats.difficulty].pollution);
  // What a treatment plant filters out lets the next rows downstream recover.
  const recovery = Array<number>(ROWS).fill(0);
  for (const [plant, amount] of accounts.filtered) {
    if (amount < 0.05) continue;
    for (let d = 1; d <= BALANCE.plant.rows && plant.y >= d; d++)
      recovery[plant.y - d] = Math.max(recovery[plant.y - d], BALANCE.plant.recovery * operatingLevel(plant));
  }
  const weathered = grid.map((row, y) =>
    row.map((t) => {
      if (t.terrain !== 'Water') {
        if (t.flooded) {
          return { ...t, flooded: false, moisture: 100, ffh_value: percent(t.ffh_value + (floodEffect(t)==='habitat' ? 3 : 0)) };
        }
        if (!droughtActive) return t;
        const buffered = (t.impound ?? 0) >= 35 || river[reach(y)].discharge > 0;
        return { ...t, moisture: percent(t.moisture - (buffered ? 1 : 4)) };
      }
      const lakeBuffer = isLake(t.x, t.y) && stats.reservoir >= 50;
      const droughtBuffer = (season === 1 || droughtActive) && (t.impound ?? 0) >= 50 ? 0.45 : 1;
      const { volume, demand, discharge } = river[reach(y)];
      const droughtExtra = droughtActive && !lakeBuffer
        ? BALANCE.droughtWear * droughtBuffer * Math.max(0.5, 1 + (demand - discharge) / 15) *
          Math.max(0.5, (100 - volume) / 15) * mercy
        : 0;
      const silt = stats.surge ? (Math.max(0, volume - 110) / 100) * BALANCE.weather.silt * mercy : 0;
      const pollution = plume[y] * .012 * DIFFICULTIES[stats.difficulty].pollution * (100 / volume) ** 2;
      const grown = natureWork.includes(t.buildingId ?? '') ? BALANCE.development.water * developmentStage(t) : 0;
      const change = -recovery[y] - grown +
        (t.buildingId && !t.paused && t.buildingId !== 'dam' ? 0 : stress * droughtBuffer + droughtExtra + silt) +
        (dischargeAt(y) ? mode.wrrlEffectPerTurn * (mode.wrrlEffectPerTurn > 0 ? 100 / volume : 1) : 0) + pollution;
      return change ? { ...t, wrrl_quality: quality(t.wrrl_quality + change) } : t;
    }),
  );
  // Growth belongs to the quarter just played: its floods, its water and its visitors.
  const quarter = quarterOf(grid, stats, river, nodes.filter((n) => n.unlocked).length);
  const next = advanceBeaverBackwaters(weathered, season, nodes);
  for (const row of next)
    for (const t of row) {
      const growth = grow(grid[t.y][t.x], quarter);
      if (growth) t.growth = growth;
      else delete t.growth;
    }
  const climateRisk = nextRisk(grid, nodes, year);
  const over = year > LAST_YEAR;
  const current = stageOf(stats);
  const settled = year > current.year;
  const continuity = continuityScore(next);
  const nextWater = waterScore(next);
  const order = assessContract(stats, grid, river, plume, nextWater, continuity);
  let net = recurring + (order?.budget ?? 0);
  const unpaid = Math.min(losses.cost, Math.max(0, -(stats.budget + net)));
  const acceptance = percent(stats.citizenAcceptance - losses.acceptance - unpaid);
  const met = settled && goalsMet(next, acceptance, current.goals);
  // The completed quarter counts at its operating level, including the final score.
  let service = 0;
  if (!over) for (const row of next) for (const t of row) {
    const aged = ageFacility(t);
    row[t.x] = aged;
    if (aged.wear !== 100 || aged.paused || stats.serviceReserve === undefined) continue;
    const cost = maintenanceCost(aged);
    if (stats.budget + net - cost < stats.serviceReserve) continue;
    row[t.x] = { ...aged, wear: 0 };
    service += cost;
    net -= cost;
  }
  const nextFfh = avgFfh(next);
  const nextBudget = Math.max(0, stats.budget + net);
  const nextHistory = [
    ...(stats.history ?? []),
    { round: stats.round, water: nextWater, ffh: nextFfh, budget: nextBudget },
  ].slice(-24);
  let nextStats: GameStats = {
    ...stats,
    season,
    year,
    round: stats.round + 1,
    budget: nextBudget,
    citizenAcceptance: acceptance,
    researchPoints: stats.researchPoints + mode.researchPerRound + research + (order?.research ?? 0),
    region: order?.region ?? stats.region,
    damLevel: operatingLevel(next[DAM.y][DAM.x]),
    climateRisk,
    co2Footprint: emissions(grid, nodes),
    factoryCooldown: Math.max(0, stats.factoryCooldown - 1),
    droughtRounds: nextDroughtRounds,
    storm: false,
    surge: 0,
    retention: nextStores(river),
    plume,
    releaseBoost: 0,
    waterLevel: nextWaterLevel,
    reservoir: nextStorage(stats, river.Mittellauf.dam),
    damAction: null,
    history: nextHistory,
    gamePhase: !over ? stats.gamePhase : met ? 'end_win' : 'end_collapse',
  };
  if (settled && !over) {
    nextStats.stages = [...stats.stages, met];
    nextStats = withReward(nextStats, met ? current.reward : { acceptance: -BALANCE.stageMissed });
  }
  /** Only in the quarter that ends a stage. */
  const stage = settled ? { ...current, met } : null;
  return {
    grid: next,
    stats: nextStats,
    over,
    report: { ...accounts, order, service, waterLevel: nextWaterLevel, net, stage, continuity, flooded: losses.flooded, unpaid },
  };
}

const inArea = (t: TileData, area?: QuestArea) =>
  !area || (area === 'Süden' ? t.y > FACTORY.y : reach(t.y) === area);
export const inQuestArea = ({ task }: Quest, t: TileData) => task.type !== 'build' || inArea(t, task.area);

/** The measures a mission counts, each with its field. */
const questTiles = (q: Quest, grid: TileData[][]) => {
  const { task } = q;
  if (task.type === 'build')
    return grid.flat().filter((t) => task.ids.includes(t.buildingId ?? '') && inQuestArea(q, t));
  return grid.flat().filter((t) => t.buildingId && t.buildingId !== 'factory' && t.buildingId !== 'dam');
};
export function questProgress(q: Quest, grid: TileData[][], stats: GameStats) {
  const { task } = q;
  if (task.type === 'factory') {
    const met = task.modes.includes(stats.paperFactoryMode);
    return { value: Number(met), target: 1, met };
  }
  if (task.type === 'value') {
    const value = stats[task.key];
    // Emissions have to fall, everything else has to rise.
    const met = task.key === 'co2Footprint' ? value <= task.target : value >= task.target;
    return { value, target: task.target, met };
  }
  const tiles = questTiles(q, grid);
  const distinct = task.type === 'variety' || task.distinct;
  const value = distinct ? new Set(tiles.map((t) => t.buildingId)).size : tiles.length;
  return { value, target: task.count, met: value >= task.count };
}
/** Measures that bring a mission closer. Those that already count fully are left out. */
export function questMeasures(q: Quest, grid: TileData[][]) {
  const { task } = q;
  if (task.type === 'factory') return [];
  const built = new Set(questTiles(q, grid).map((t) => t.buildingId));
  const useful = (b: BuildingType) =>
    task.type === 'variety'
      ? !built.has(b.id)
      : task.ids.includes(b.id) && !(task.type === 'build' && task.distinct && built.has(b.id));
  return BUILDINGS_CATALOG.filter(useful);
}
/** The missions on offer. A completed one makes room for the next. */
export function openQuests(quests: Quest[], year: number) {
  const stage = stageIndex(year);
  return quests
    .filter((q) => q.status !== 'completed' && q.stage <= stage)
    .slice(0, BALANCE.openQuests[stage]);
}
/** Completes the missions on offer that are met and pays their rewards. One that moves up may be met already. */
export function settleQuests(quests: Quest[], grid: TileData[][], stats: GameStats) {
  const completed: Quest[] = [];
  for (;;) {
    const met = openQuests(quests, stats.year).filter((q) => questProgress(q, grid, stats).met);
    if (!met.length) return { completed, quests, stats };
    completed.push(...met);
    quests = quests.map((q) => (met.includes(q) ? { ...q, status: 'completed' as const } : q));
    stats = met.reduce((s, q) => withReward(s, q.reward), stats);
  }
}
export const rewardLabel = (r: Quest['reward']) =>
  [
    r.budget && r.budget + ' €',
    r.research && r.research + (r.research === 1 ? ' Forschungspunkt' : ' Forschungspunkte'),
    r.nature && r.nature + ' Naturpunkte',
    r.acceptance && r.acceptance + ' % Akzeptanz',
  ]
    .filter(Boolean)
    .join(' · ');
export const withReward = (stats: GameStats, reward: Quest['reward']): GameStats => ({
  ...stats,
  budget: stats.budget + (reward.budget || 0),
  researchPoints: stats.researchPoints + (reward.research || 0),
  citizenAcceptance: percent(stats.citizenAcceptance + (reward.acceptance || 0)),
  bonusNature: stats.bonusNature + (reward.nature || 0),
  naturePoints: stats.naturePoints + (reward.nature || 0),
});

export function resolveChoice(grid: TileData[][], stats: GameStats, choice: ClimateEventChoice) {
  const e = choice.effect;
  const next: GameStats = {
      ...stats,
      surge: e.surge ?? 0,
      budget: stats.budget + (e.budgetChange ?? -choice.cost),
      researchPoints: stats.researchPoints + (e.researchChange ?? -(choice.researchCost || 0)),
      naturePoints: stats.naturePoints + (e.natureChange || 0),
      bonusNature: stats.bonusNature + (e.natureChange || 0),
      citizenAcceptance: percent(stats.citizenAcceptance + (e.acceptanceChange || 0)),
      biosecurity: percent(stats.biosecurity + (e.biosecurityChange || 0)),
      climateRisk: percent(stats.climateRisk + (e.riskChange || 0)),
      droughtRounds: e.droughtRounds
        ? Math.max(stats.droughtRounds ?? 0, e.droughtRounds)
        : stats.droughtRounds,
      reservoir: percent(stats.reservoir + (e.reservoirChange ?? 0)),
      waterLevel: e.waterLevelChange
        ? Math.max(50, Math.min(100, (stats.waterLevel ?? 100) + e.waterLevelChange))
        : stats.waterLevel,
  };
  const river = next.surge ? riverFlow(grid, next) : null;
  const changed = e.ffhChange || e.wrrlChange || river
    ? grid.map(row => row.map(t => ({
        ...t,
        flooded: !!river && inundated(t, river, storageKind(choice)),
        ffh_value: percent(t.ffh_value + (e.ffhChange || 0)),
        wrrl_quality: t.terrain === 'Water' ? quality(t.wrrl_quality - (e.wrrlChange || 0) / 25) : t.wrrl_quality,
      })))
    : grid;
  return { grid: changed, stats: next };
}

/** A measure in the river also helps the water next to it, just less. */
function improveWater(grid: TileData[][], target: TileData, amount: number) {
  target.wrrl_quality = quality(target.wrrl_quality - amount);
  if (target.terrain !== 'Water') return;
  for (const t of neighbors(grid, target.x, target.y))
    if (t.terrain === 'Water') t.wrrl_quality = quality(t.wrrl_quality - amount * BALANCE.waterSpread);
}

export function preview(
  grid: TileData[][],
  stats: GameStats,
  nodes: ResearchNode[],
  tile: TileData,
  b: BuildingType,
  strength: number,
) {
  const { x, y } = tile;
  const cost = getEffectiveCost(b, strength, nodes, grid);
  const adjacent = neighbors(grid, x, y);
  const refund = Number(adjacent.some((t) => t.buildingId === 'rurtalbahn_halt'));
  const synergies: string[] = [];
  if (refund) synergies.push('Rurtalbahn-Rabatt +1 €');
  const next = grid.map((row) => row.map((t) => ({ ...t })));
  const target = next[y][x];
  const before = developmentKind(target);
  target.buildingId = b.id;
  // A farm on a field keeps what has grown there. Anything else starts anew.
  if (developmentKind(target) !== before) delete target.growth;
  if (b.category === 'ecology') {
    target.ffh_value = percent(target.ffh_value + 15);
    if (target.hasRiverConnection) improveWater(next, target, 0.8);
  }
  if (b.category === 'water') improveWater(next, target, 1.2);
  if (b.id === 'auenwald') {
    target.terrain = 'Auwald';
    target.moisture = percent(target.moisture + 5);
    let bufferedFields = 0;
    for (const nb of neighbors(next, x, y)) {
      if (nb.terrain === 'Acker' || nb.terrain === 'Water') {
        nb.moisture = percent(nb.moisture + 4);
        if (nb.terrain === 'Acker') {
          nb.ffh_value = percent(nb.ffh_value + 4);
          bufferedFields++;
        }
      }
    }
    if (bufferedFields > 0) synergies.push(`Auenwald-Puffer (${bufferedFields} Acker)`);
  }
  if (b.id === 'altarm' && adjacent.some((t) => t.buildingId === 'auenwald' || t.buildingId === 'biber_station')) {
    target.ffh_value = percent(target.ffh_value + 5);
    synergies.push('Altarm-Vernetzung (+5 FFH)');
  }
  if (b.id === 'kiesbett' && adjacent.some((t) => t.buildingId === 'sohlgleite' || t.buildingId === 'fischpass')) {
    improveWater(next, target, 0.3);
    synergies.push('Wanderhilfe + Laichkies');
  }
  if (
    b.id === 'eisvogel_nist' &&
    adjacent.some((t) => t.buildingId === 'ufer_entfesselung' || t.buildingId === 'altarm')
  ) {
    target.ffh_value = percent(target.ffh_value + 5);
    synergies.push('Steilufer-Verbund (+5 FFH)');
  }
  if (b.id === 'insektenhotel' && adjacent.some((t) => t.buildingId === 'extensive_weide')) {
    target.ffh_value = percent(target.ffh_value + 5);
    synergies.push('Bestäuber-Verbund (+5 FFH)');
  }
  if (b.id === 'extensive_weide') {
    target.ffh_value = percent(target.ffh_value + 5);
    if (adjacent.some((t) => t.buildingId === 'insektenhotel')) {
      target.ffh_value = percent(target.ffh_value + 4);
      synergies.push('Blühstreifen-Verbund (+4 FFH)');
    }
  }
  if (b.id === 'wasserkraft') target.wrrl_quality = quality(target.wrrl_quality + 0.2);
  if (b.id === 'intensiv_farm' || b.id === 'klaerwerk_upgrade') {
    for (const t of next.flat()) {
      if (t.terrain !== 'Water') continue;
      if (b.id === 'klaerwerk_upgrade' && !tile.treated && reach(t.y) === 'Mittellauf') {
        const bonus = nodes.some((n) => n.id === 'mikroschadstoffe' && n.unlocked) ? 0.4 : 0;
        t.wrrl_quality = quality(t.wrrl_quality - 0.48 - bonus);
      }
      if (b.id === 'intensiv_farm' && t.y <= y && t.y > y - 3) t.wrrl_quality = quality(t.wrrl_quality + 0.32);
    }
    if (b.id === 'klaerwerk_upgrade') {
      target.treated=true;
      synergies.push(tile.treated ? 'Standort bereits gereinigt' : 'Flussreinigung Mittellauf');
    }
  }
  if (['deichrueck', 'polder', 'ufer_entfesselung'].includes(b.id)) {
    target.flood_risk = 'Niedrig';
    if (b.id === 'deichrueck') {
      for (const t of neighbors(next, x, y)) t.flood_risk = 'Niedrig';
      synergies.push('Deichschutz im Umfeld');
    }
  }
  if (b.id === 'biber_station') {
    const managed = nodes.some((n) => n.id === 'biber_management' && n.unlocked);
    const initial = managed ? 65 : 45;
    target.impound = Math.max(target.impound ?? 0, initial);
    target.moisture = percent(target.moisture + 12);
    target.flood_risk = reduceFloodRisk(target.flood_risk, 1);
    for (const nb of neighbors(next, x, y)) {
      if (!['Water', 'Auwald', 'Wiese', 'Acker'].includes(nb.terrain)) continue;
      if (!nb.hasRiverConnection && nb.terrain !== 'Auwald' && nb.terrain !== 'Wiese') continue;
      const local = Math.max(nb.impound ?? 0, managed ? 40 : 25);
      nb.impound = local;
      nb.moisture = percent(Math.min(nb.terrain === 'Water' ? 100 : 95, nb.moisture + 8));
      if (local >= 35) nb.flood_risk = reduceFloodRisk(nb.flood_risk, 1);
    }
    synergies.push(managed ? 'Biber-Management-Rückstau' : 'Biber-Rückstau');
  }
  const changes = {
    budget: stats.budget - cost + refund,
    renewableEnergy: percent(stats.renewableEnergy + (energy[b.id] || 0)),
    citizenAcceptance: percent(stats.citizenAcceptance + (acceptance[b.id] || 0)),
    biosecurity: percent(stats.biosecurity + (b.id === 'regenbecken' ? 5 : 0)),
    co2Footprint: emissions(next, nodes),
  };
  if (b.id === 'besucherzentrum') target.creditedBonus = changes.citizenAcceptance - stats.citizenAcceptance;
  if (b.id === 'wasserkraft') target.creditedBonus = changes.renewableEnergy - stats.renewableEnergy;
  return { next, changes, cost, refund, target, synergies };
}

export interface TileForecast {
  cost: number;
  refund: number;
  localWrrlBefore: number;
  localWrrlAfter: number;
  globalWrrlBefore: number;
  globalWrrlAfter: number;
  localFfhBefore: number;
  localFfhAfter: number;
  globalFfhBefore: number;
  globalFfhAfter: number;
  neighborFfhCount: number;
  neighborWrrlCount: number;
  synergies: string[];
}

/** Static before/after water quality and FFH forecast for placing a measure on a specific tile. */
export function tileForecast(
  grid: TileData[][],
  stats: GameStats,
  nodes: ResearchNode[],
  tile: TileData,
  b: BuildingType,
  strength: number,
): TileForecast {
  const result = preview(grid, stats, nodes, tile, b, strength);
  const nbs = neighbors(grid, tile.x, tile.y);
  const neighborFfhCount = nbs.filter((t) => result.next[t.y][t.x].ffh_value !== t.ffh_value).length;
  const neighborWrrlCount = nbs.filter(
    (t) => t.terrain === 'Water' && Math.abs(result.next[t.y][t.x].wrrl_quality - t.wrrl_quality) > 0.01,
  ).length;
  return {
    cost: result.cost,
    refund: result.refund,
    localWrrlBefore: tile.wrrl_quality,
    localWrrlAfter: result.target.wrrl_quality,
    globalWrrlBefore: waterScore(grid),
    globalWrrlAfter: waterScore(result.next),
    localFfhBefore: tile.ffh_value,
    localFfhAfter: result.target.ffh_value,
    globalFfhBefore: avgFfh(grid),
    globalFfhAfter: avgFfh(result.next),
    neighborFfhCount,
    neighborWrrlCount,
    synergies: result.synergies,
  };
}

