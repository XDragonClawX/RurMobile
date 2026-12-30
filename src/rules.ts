import type {
  ActionCard,
  BuildingType,
  ClimateEventChoice,
  Difficulty,
  GameStats,
  Quest,
  ResearchNode,
  TileData,
} from './types';
import { BALANCE, DIFFICULTIES, FACTORY_MODES, getEffectiveCost } from './gameData';
import { center, COLS, FACTORY, PLACES, reach, riverAt, ROWS, terrainAt } from './rurtal';

export const LAST_YEAR = 2040;

export const percent = (n: number) => Math.max(0, Math.min(100, n));
export const quality = (n: number) => Math.max(1, Math.min(5, n));
export function waterScore(grid: TileData[][]) {
  const water = grid.flat().filter((t) => t.terrain === 'Water');
  return Math.round(125 - (25 * water.reduce((sum, t) => sum + t.wrrl_quality, 0)) / water.length);
}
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
  if (tile.buildingId) return 'Dieses Feld ist bereits belegt.';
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

const passages = ['fischpass', 'sohlgleite', 'altarm'];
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
  biber_station: 'Biber +20',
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
export const measureIncome = (grid: TileData[][]) =>
  Object.entries(income).reduce(
    (sum, [id, value]) => sum + value * Math.min(BALANCE.earningCopies, count(grid, id)),
    0,
  );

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
  gamePhase: 'playing',
});

export const continuityScore = (grid: TileData[][]) =>
  percent(12 + count(grid, ...passages) * BALANCE.continuityPerMeasure);

export const goalsMet = (grid: TileData[][], acceptance: number) =>
  waterScore(grid) >= BALANCE.goals.water &&
  continuityScore(grid) >= BALANCE.goals.continuity &&
  acceptance >= BALANCE.goals.acceptance;

export const fundingReward = (card: ActionCard) => BALANCE.fundingBase + card.strength;
export const researchReward = (card: ActionCard) => Math.ceil(card.strength / 1.5);
export const eventStrikes = (risk: number, roll: number) =>
  roll < BALANCE.events.base + risk * BALANCE.events.perRisk;

export const choiceAvailable = (grid: TileData[][], stats: GameStats, choice: ClimateEventChoice) =>
  stats.budget >= choice.cost &&
  stats.researchPoints >= (choice.researchCost || 0) &&
  (!choice.requiredBuildingId || count(grid, choice.requiredBuildingId) > 0);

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
const dischargeAt = (y: number) => y <= FACTORY.y && y > FACTORY.y - 3;

export function endTurn(grid: TileData[][], stats: GameStats, nodes: ResearchNode[]) {
  const mode = FACTORY_MODES[stats.paperFactoryMode];
  const { baseIncome, pressure } = DIFFICULTIES[stats.difficulty];
  const season = (stats.season + 1) % 4;
  const year = stats.year + Number(season === 0);
  const measures = measureIncome(grid);
  const protest = year > 2026 && stats.citizenAcceptance < 40 ? 2 : 0;
  const net = baseIncome + mode.roundIncome + measures - protest;
  // Climate stress wears down river tiles without a measure. The factory discharges into the river at Düren.
  const stress = stats.climateRisk * BALANCE.riverPressure * pressure;
  const next = grid.map((row, y) =>
    row.map((t) => {
      if (t.terrain !== 'Water') return t;
      const change = (t.buildingId ? 0 : stress) + (dischargeAt(y) ? mode.wrrlEffectPerTurn : 0);
      return change ? { ...t, wrrl_quality: quality(t.wrrl_quality + change) } : t;
    }),
  );
  const damping =
    count(grid, 'polder') * 15 + (nodes.some((n) => n.id === 'auen_vitalisierung' && n.unlocked) ? 10 : 0);
  const climateRisk = Math.min(100, Math.max(5, 35 + (year - 2026) * 6 - damping));
  const over = year > LAST_YEAR;
  const nextStats: GameStats = {
    ...stats,
    season,
    year,
    round: stats.round + 1,
    budget: Math.max(0, stats.budget + net),
    researchPoints: stats.researchPoints + mode.researchPerRound,
    climateRisk,
    co2Footprint: emissions(grid, nodes),
    factoryCooldown: Math.max(0, stats.factoryCooldown - 1),
    gamePhase: !over ? stats.gamePhase : goalsMet(next, stats.citizenAcceptance) ? 'end_win' : 'end_collapse',
  };
  return { grid: next, stats: nextStats, over, report: { mode, baseIncome, measures, protest, net } };
}

export function inQuestArea(q: Quest, t: TileData) {
  if (q.id === 'quest_rurtalbahn') return t.y > FACTORY.y;
  if (q.id === 'quest_mikroschadstoffe') return reach(t.y) === 'Mittellauf';
  return true;
}

export function questMet(q: Quest, grid: TileData[][], mode: GameStats['paperFactoryMode']) {
  if (q.id === 'quest_schoellershammer') return mode !== 'Vollbetrieb';
  return grid.flat().some((t) => t.buildingId === q.requiredBuildingId && inQuestArea(q, t));
}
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
  return {
    grid:
      e.ffhChange || e.wrrlChange
        ? grid.map((row) =>
            row.map((t) => ({
              ...t,
              ffh_value: percent(t.ffh_value + (e.ffhChange || 0)),
              wrrl_quality:
                t.terrain === 'Water' ? quality(t.wrrl_quality - (e.wrrlChange || 0) / 25) : t.wrrl_quality,
            })),
          )
        : grid,
    stats: {
      ...stats,
      budget: stats.budget + (e.budgetChange ?? -choice.cost),
      researchPoints: stats.researchPoints + (e.researchChange ?? -(choice.researchCost || 0)),
      naturePoints: stats.naturePoints + (e.natureChange || 0),
      bonusNature: stats.bonusNature + (e.natureChange || 0),
      citizenAcceptance: percent(stats.citizenAcceptance + (e.acceptanceChange || 0)),
      biosecurity: percent(stats.biosecurity + (e.biosecurityChange || 0)),
      climateRisk: percent(stats.climateRisk + (e.riskChange || 0)),
    },
  };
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
  const next = grid.map((row) => row.map((t) => ({ ...t })));
  const target = next[y][x];
  target.buildingId = b.id;
  if (b.category === 'ecology') {
    target.ffh_value = percent(target.ffh_value + 15);
    if (target.hasRiverConnection) improveWater(next, target, 0.8);
  }
  if (b.category === 'water') improveWater(next, target, 1.2);
  if (b.id === 'auenwald') {
    target.terrain = 'Auwald';
    target.moisture = percent(target.moisture + 5);
  }
  if (b.id === 'extensive_weide') target.ffh_value = percent(target.ffh_value + 5);
  if (b.id === 'wasserkraft') target.wrrl_quality = quality(target.wrrl_quality + 0.2);
  if (b.id === 'intensiv_farm' || b.id === 'klaerwerk_upgrade') {
    for (const t of next.flat()) {
      if (t.terrain !== 'Water') continue;
      if (b.id === 'klaerwerk_upgrade' && reach(t.y) === 'Mittellauf') {
        const bonus = nodes.some((n) => n.id === 'mikroschadstoffe' && n.unlocked) ? 0.4 : 0;
        t.wrrl_quality = quality(t.wrrl_quality - 0.48 - bonus);
      }
      if (b.id === 'intensiv_farm' && Math.abs(t.y - y) < 2) t.wrrl_quality = quality(t.wrrl_quality + 0.32);
    }
  }
  if (['deichrueck', 'polder', 'ufer_entfesselung'].includes(b.id)) {
    target.flood_risk = 'Niedrig';
    if (b.id === 'deichrueck') for (const t of neighbors(next, x, y)) t.flood_risk = 'Niedrig';
  }
  const changes = {
    budget: stats.budget - cost + refund,
    renewableEnergy: percent(stats.renewableEnergy + (energy[b.id] || 0)),
    citizenAcceptance: percent(stats.citizenAcceptance + (acceptance[b.id] || 0)),
    biosecurity: percent(stats.biosecurity + (b.id === 'regenbecken' ? 5 : 0)),
    co2Footprint: emissions(next, nodes),
  };
  return { next, changes, cost, refund, target };
}
