import type { ActionCard, ClimateEvent, GameStats, Quest, ResearchNode, TileData } from './types';
import {
  BALANCE,
  BUILDINGS_CATALOG,
  CLIMATE_EVENTS_DATA,
  DIFFICULTIES,
  FACTORY_MODES,
  INITIAL_ACTION_CARDS,
  RESEARCH_TECH_TREE,
  STAKEHOLDER_QUESTS_DATA,
} from './gameData';
import { initialStats } from './rules';
import { restoreRegion } from './regional';
import { COLS, DAM, isDam, LAKE, ROWS } from './rurtal';
import { emptyStores, reaches } from './river';
import { damBoost, facility, operatingLevel } from './facilities';

const KEY = 'rurnova-save';
/** Raise this when older saves can no longer be read. They are then ignored. */
const VERSION = 3;

export interface SavedGame {
  grid: TileData[][];
  stats: GameStats;
  cards: ActionCard[];
  researchNodes: ResearchNode[];
  quests: Quest[];
  /** An event still waiting for an answer. */
  event: ClimateEvent | null;
  rolls: Rolls;
}
/** What fate held for each quarter: whether an event strikes and which. Ending a quarter again changes nothing. */
export type Rolls = Record<number, [number, number]>;

/** Returns false if the browser refuses to store data. */
export function saveGame({ grid, stats, cards, researchNodes, quests, event, rolls }: SavedGame) {
  // Names, prices and texts stay in gameData.ts, so later changes there also reach saved games.
  const data = {
    version: VERSION,
    grid,
    stats,
    cards: cards.map(({ id, position, strength, usedInRound }) => ({ id, position, strength, usedInRound })),
    research: researchNodes.filter((n) => n.unlocked).map((n) => n.id),
    quests: quests.filter((q) => q.status === 'completed').map((q) => q.id),
    event: event?.id ?? null,
    rolls,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Without storage there is nothing to clear.
  }
}

const terrains = ['Water', 'Wiese', 'Auwald', 'Acker', 'Gewerbe', 'Siedlung'];
const floodRisks = ['Niedrig', 'Mittel', 'Hoch'];
function normalizeUpgrade(fields: TileData) {
  if (typeof fields.growth === 'number' && fields.growth > 0) fields.growth = Math.min(100, fields.growth);
  else delete fields.growth;
  const maxBonus = fields.buildingId === 'besucherzentrum' ? 12 : fields.buildingId === 'wasserkraft' ? 10 : 0;
  if (!maxBonus || !Number.isFinite(fields.creditedBonus)) delete fields.creditedBonus;
  else fields.creditedBonus = Math.min(maxBonus, Math.max(0, fields.creditedBonus!));
  if (fields.buildingId === 'klaerwerk_upgrade') fields.treated = true;
  if (!facility(fields)) {
    delete fields.level;
    delete fields.wear;
    delete fields.paused;
    return;
  }
  fields.level = fields.level === 2 || fields.level === 3 ? fields.level : 1;
  fields.wear = typeof fields.wear === 'number' && Number.isFinite(fields.wear)
    ? Math.max(0, Math.min(100, fields.wear)) : 0;
  if (fields.buildingId === 'dam') delete fields.paused;
  else fields.paused = fields.paused === true;
}

const validTile = (t: TileData, x: number, y: number) =>
  t.x === x &&
  t.y === y &&
  terrains.includes(t.terrain) &&
  floodRisks.includes(t.flood_risk) &&
  [t.wrrl_quality, t.ffh_value, t.moisture].every(Number.isFinite) &&
  (t.impound === undefined || Number.isFinite(t.impound)) &&
  (t.flooded === undefined || typeof t.flooded === 'boolean') &&
  (t.buildingId === null ||
    t.buildingId === 'factory' ||
    (t.buildingId === 'dam' && isDam(x, y)) ||
    BUILDINGS_CATALOG.some((b) => b.id === t.buildingId));

const validRoll = (roll: unknown) =>
  Array.isArray(roll) && roll.length === 2 && roll.every((r) => typeof r === 'number' && r >= 0 && r < 1);

function validStats(stats: GameStats) {
  const numbers = Object.entries(initialStats()).filter(([, value]) => typeof value === 'number');
  return (
    numbers.every(([key]) => Number.isFinite(stats[key as keyof GameStats])) &&
    Object.hasOwn(DIFFICULTIES, stats.difficulty) &&
    Object.hasOwn(FACTORY_MODES, stats.paperFactoryMode) &&
    stats.gamePhase === 'playing'
  );
}

/** A game on an earlier map. Its measures have no place on the present one. */
export function hasOldSave() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')?.version < VERSION;
  } catch {
    return false;
  }
}

/** Returns null if there is no save or if it cannot be used. */
export function loadGame(): SavedGame | null {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (data?.version !== VERSION) return null;
    const grid: TileData[][] = data.grid;
    // Games from before there were levels were all played on what is now the normal one.
    const stats: GameStats = { difficulty: 'normal', ...data.stats };
    stats.region = restoreRegion(stats);
    if (Number.isFinite(stats.serviceReserve)) stats.serviceReserve = Math.min(50, Math.max(0, Math.round(stats.serviceReserve!)));
    else delete stats.serviceReserve;
    // Older games know no stages. Nobody is blamed for one that did not exist yet.
    stats.stages = BALANCE.stages
      .filter((s) => s.year < stats.year)
      .map((_, i) => data.stats.stages?.[i] !== false);
    stats.recentEvents = Array.isArray(data.stats.recentEvents)
      ? data.stats.recentEvents.filter((id: string) => CLIMATE_EVENTS_DATA.some((e) => e.id === id))
          .slice(-BALANCE.eventMemory)
      : [];
    stats.storm = stats.storm === true || data.event === 'starkregen_welle' || data.event === 'hochwasser';
    const bounded = (n: unknown, max: number) =>
      typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
    stats.surge = stats.storm ? bounded(stats.surge, 54) : 0;
    stats.releaseBoost = stats.damAction === 'release' ? bounded(stats.releaseBoost, damBoost(3)) : 0;
    stats.retention = emptyStores();
    for (const r of reaches) stats.retention[r] = bounded(data.stats.retention?.[r], 35);
    stats.plume = Array.isArray(stats.plume) ? stats.plume.slice(0, ROWS).map(v => bounded(v, 2)) : [];
    stats.salmonHome = data.stats.salmonHome === true;
    stats.droughtRounds = Number.isFinite(data.stats.droughtRounds)
      ? Math.max(0, Math.round(data.stats.droughtRounds))
      : 0;
    stats.waterLevel = Number.isFinite(data.stats.waterLevel)
      ? Math.max(50, Math.min(100, Math.round(data.stats.waterLevel)))
      : 100;
    stats.reservoir = Number.isFinite(data.stats.reservoir)
      ? Math.max(0, Math.min(100, Math.round(data.stats.reservoir)))
      : 70;
    stats.damAction = stats.damAction === 'release' || stats.damAction === 'reserve' ? stats.damAction : null;
    stats.history = Array.isArray(data.stats.history)
      ? data.stats.history
          .filter(
            (p: unknown): p is NonNullable<GameStats['history']>[number] =>
              !!p &&
              typeof p === 'object' &&
              ['round', 'water', 'ffh', 'budget'].every((k) => Number.isFinite((p as Record<string, unknown>)[k])),
          )
          .slice(-24)
      : [];
    const gridValid =
      grid.length === ROWS &&
      grid.every((row, y) => row.length === COLS && row.every((t, x) => validTile(t, x, y)));
    if (!gridValid || !validStats(stats)) return null;
    // Keep a measure built on the site before the dam became playable.
    const dam = grid[DAM.y][DAM.x];
    dam.buildingId ??= 'dam';
    dam.cityName = DAM.name;
    for (const row of grid) for (const tile of row) normalizeUpgrade(tile);
    stats.damLevel = dam.buildingId === 'dam' ? operatingLevel(dam) : 1;
    grid[LAKE.y][LAKE.x].cityName = LAKE.name;

    const cards = INITIAL_ACTION_CARDS.map((card) => {
      const saved = data.cards.find((c: ActionCard) => c.id === card.id);
      return { ...card, position: saved.position, strength: saved.strength, usedInRound: saved.usedInRound };
    }).sort((a, b) => a.position - b.position);
    if (!cards.every((c, i) => c.position === i && c.strength === i + 1)) return null;

    return {
      grid,
      stats,
      cards,
      researchNodes: RESEARCH_TECH_TREE.map((n) =>
        data.research.includes(n.id) ? { ...n, unlocked: true, progress: 100 } : n,
      ),
      quests: STAKEHOLDER_QUESTS_DATA.map((q) =>
        data.quests.includes(q.id) ? { ...q, status: 'completed' } : q,
      ),
      event: CLIMATE_EVENTS_DATA.find((e) => e.id === data.event) ?? null,
      // Older games have none yet.
      rolls: Object.fromEntries(Object.entries<any>(data.rolls ?? {}).filter(([, r]) => validRoll(r))),
    };
  } catch {
    return null;
  }
}
