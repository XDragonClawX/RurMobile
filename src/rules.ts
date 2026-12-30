import type {
  ActionCard,
  BuildingType,
  ClimateEventChoice,
  GameStats,
  Quest,
  ResearchNode,
  TerrainType,
  TileData,
} from './types';
import { BALANCE, FACTORY_MODES, getEffectiveCost } from './gameData';

export const GRID_SIZE = 16;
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
      grid
        .flat()
        .reduce((sum, t) => sum + (carbon[t.buildingId ?? ''] ?? (t.terrain === 'Auwald' ? 2 : 0)), 0) -
      (nodes.some((n) => n.unlocked && n.id === 'zerkall_faserzentrum') ? 15 : 0),
  );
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

export const riverCenter = (y: number) => 3.5 + (y / 15) * 5.6 + Math.sin(y * 0.7 + 0.5) * 0.55;

/** Builds the starting map. y=0 is the lower course in the north, y=15 the Eifel source. */
export function createGrid(random: () => number = Math.random): TileData[][] {
  const grid = Array.from({ length: GRID_SIZE }, (_, y) =>
    Array.from({ length: GRID_SIZE }, (_, x): TileData => {
      const dist = Math.abs(x - riverCenter(y));
      let terrain: TerrainType;
      if (dist < 0.95 || (y >= 13 && dist < 1.5)) terrain = 'Water';
      else if (dist < 1.8) terrain = 'Auwald';
      else if (y >= 5 && y <= 10) terrain = random() < 0.18 ? 'Gewerbe' : 'Wiese';
      else if (y < 5) terrain = random() < 0.35 ? 'Acker' : random() < 0.08 ? 'Siedlung' : 'Wiese';
      else terrain = random() < 0.15 ? 'Auwald' : 'Wiese';
      const water = terrain === 'Water';
      return {
        x,
        y,
        terrain,
        baseTerrain: terrain,
        // The river is cleaner near the source and worst in the lower course.
        wrrl_quality: water ? (y < 5 ? 4.1 : y < 11 ? 3.5 : 1.9) : 2.2 + random() * 2.5,
        ffh_value: Math.round(18 + random() * 64),
        flood_risk: water ? 'Hoch' : dist < 2.5 ? 'Mittel' : 'Niedrig',
        moisture: water ? 100 : Math.round(30 + random() * 50),
        biodiversity: terrain === 'Auwald' ? 85 : terrain === 'Siedlung' || terrain === 'Gewerbe' ? 20 : 50,
        buildingId: null,
        cityName: null,
        hasRiverConnection: false,
      };
    }),
  );
  grid[14][12].cityName = 'Heimbach';
  grid[12][4].cityName = 'Kreuzau';
  grid[8][10].cityName = 'Düren Zentrum';
  grid[4][9].cityName = 'Jülich';
  grid[1][2].cityName = 'Linnich';
  Object.assign(grid[8][3], { terrain: 'Gewerbe', buildingId: 'factory', cityName: 'Schoellershammer' });
  for (const t of grid.flat())
    t.hasRiverConnection =
      t.terrain === 'Water' || neighbors(grid, t.x, t.y).some((n) => n.terrain === 'Water');
  return grid;
}

export const initialStats = (): GameStats => ({
  round: 1,
  year: 2026,
  season: 0,
  budget: 25,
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
  percent(12 + count(grid, 'fischpass', 'sohlgleite', 'altarm') * BALANCE.continuityPerMeasure);

export const goalsMet = (grid: TileData[][], acceptance: number) =>
  waterScore(grid) >= BALANCE.goals.water &&
  continuityScore(grid) >= BALANCE.goals.continuity &&
  acceptance >= BALANCE.goals.acceptance;

export const fundingReward = (card: ActionCard) => BALANCE.fundingBase + card.strength;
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

export function endTurn(grid: TileData[][], stats: GameStats, nodes: ResearchNode[]) {
  const mode = FACTORY_MODES[stats.paperFactoryMode];
  const season = (stats.season + 1) % 4;
  const year = stats.year + Number(season === 0);
  const measures = measureIncome(grid);
  const protest = year > 2026 && stats.citizenAcceptance < 40 ? 2 : 0;
  const net = BALANCE.baseIncome + mode.roundIncome + measures - protest;
  // Climate stress wears down river tiles without a measure. The factory discharges at Düren (row 8).
  const stress = stats.climateRisk * BALANCE.riverPressure;
  const next = grid.map((row, y) =>
    row.map((t) => {
      if (t.terrain !== 'Water') return t;
      const change = (t.buildingId ? 0 : stress) + (y === 8 ? mode.wrrlEffectPerTurn : 0);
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
  return { grid: next, stats: nextStats, over, report: { mode, measures, protest, net } };
}

export function questMet(q: Quest, grid: TileData[][], mode: GameStats['paperFactoryMode']) {
  if (q.id === 'quest_schoellershammer') return mode !== 'Vollbetrieb';
  return grid
    .flat()
    .some(
      (t) =>
        t.buildingId === q.requiredBuildingId &&
        (q.id === 'quest_rurtalbahn' ? t.y > 10 : q.id !== 'quest_mikroschadstoffe' || (t.y >= 5 && t.y <= 10)),
    );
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
    if (target.hasRiverConnection) target.wrrl_quality = quality(target.wrrl_quality - 0.8);
  }
  if (b.category === 'water') target.wrrl_quality = quality(target.wrrl_quality - 1.2);
  if (b.id === 'auenwald') {
    target.terrain = 'Auwald';
    target.moisture = percent(target.moisture + 5);
  }
  if (b.id === 'extensive_weide') target.ffh_value = percent(target.ffh_value + 5);
  if (b.id === 'wasserkraft') target.wrrl_quality = quality(target.wrrl_quality + 0.2);
  if (b.id === 'intensiv_farm' || b.id === 'klaerwerk_upgrade') {
    for (const t of next.flat()) {
      if (t.terrain !== 'Water') continue;
      if (b.id === 'klaerwerk_upgrade' && t.y >= 5 && t.y <= 10) {
        const bonus = nodes.some((n) => n.id === 'mikroschadstoffe' && n.unlocked) ? 0.4 : 0;
        t.wrrl_quality = quality(t.wrrl_quality - 0.48 - bonus);
      }
      if (b.id === 'intensiv_farm' && t.y === y) t.wrrl_quality = quality(t.wrrl_quality + 0.32);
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
