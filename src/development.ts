import type { GameStats, TileData } from './types';
import { BALANCE } from './gameData';
import { natureWork, tileQuality } from './funding';
import type { River } from './river';
import { reach, type Reach } from './rurtal';

/** What a field can grow into over the years. */
export type DevelopmentKind = 'town' | 'industry' | 'nature' | 'leisure' | 'farm';

export function developmentKind(t: TileData): DevelopmentKind | null {
  const id = t.buildingId;
  if (id === 'intensiv_farm' || id === 'extensive_weide') return 'farm';
  if (id && natureWork.includes(id)) return 'nature';
  if (id) return null;
  if (t.terrain === 'Siedlung') return 'town';
  if (t.terrain === 'Gewerbe') return 'industry';
  if (t.terrain === 'Acker') return 'farm';
  if (t.terrain === 'Wiese' && t.hasRiverConnection) return 'leisure';
  return null;
}

/**
 * 0 = as at the start, 3 = fully developed. `growth` runs from 0 to 100 and changes slowly.
 * Every field is up to 5 points early or late, or the whole valley would change in the same quarter.
 */
export const developmentStage = (t: TileData) => {
  const growth = developmentKind(t) ? (t.growth ?? 0) + ((t.x * 7 + t.y * 13) % 11) - 5 : 0;
  return growth >= 80 ? 3 : growth >= 50 ? 2 : growth >= 20 ? 1 : 0;
};

export type Development = { kind: DevelopmentKind; fields: number; growth: number; income: number };
/** Average growth of each kind, and what the region earns with it. Nature pays in water quality instead. */
export function regionalDevelopment(grid: TileData[][]): Development[] {
  const sums = new Map<DevelopmentKind, [number, number]>();
  for (const row of grid)
    for (const t of row) {
      const kind = developmentKind(t);
      if (!kind) continue;
      const sum = sums.get(kind) ?? [0, 0];
      sums.set(kind, [sum[0] + 1, sum[1] + (t.growth ?? 0)]);
    }
  return (['town', 'leisure', 'farm', 'industry', 'nature'] as const).map((kind) => {
    const [fields, total] = sums.get(kind) ?? [0, 0];
    const growth = fields ? Math.round(total / fields) : 0;
    const steps = BALANCE.development.income[kind].filter((step) => growth >= step).length;
    return { kind, fields, growth, income: steps };
  });
}

/** What the quarter just played does to one field. Floods set it back at once, good years build up slowly. */
export function growthChange(t: TileData, quarter: Quarter) {
  const kind = developmentKind(t);
  if (!kind) return 0;
  const { rate, flood } = BALANCE.development;
  if (t.flooded && kind !== 'nature') return -flood;
  const r = reach(t.y);
  const supplied = quarter.river[r].volume >= BALANCE.weather.lowWater;
  switch (kind) {
    case 'town':
      return supplied ? rate.town * (quarter.acceptance >= 60 ? 1 : 0.5) : -rate.town;
    case 'farm':
      return supplied ? rate.farm : -2 * rate.farm;
    case 'industry':
      // Firms follow research and investment. Without either nothing happens.
      return Math.min(rate.industry, quarter.research * 0.5 + Number(quarter.energy >= 30) * 0.5);
    case 'leisure':
      return quarter.quality[r] >= BALANCE.development.clean
        ? rate.leisure * (quarter.tourism.has(r) ? 1.5 : 1)
        : -rate.leisure / 2;
    case 'nature':
      return supplied ? rate.nature : rate.nature / 2;
  }
}

export type Quarter = {
  river: River;
  acceptance: number;
  /** Unlocked technologies. */
  research: number;
  energy: number;
  quality: Record<Reach, number>;
  /** Reaches with an open tourist facility. */
  tourism: Set<Reach>;
};
const tourism = ['besucherzentrum', 'oeko_tourismus', 'kanuverleih', 'campingplatz'];
export function quarterOf(grid: TileData[][], stats: GameStats, river: River, research: number): Quarter {
  const cells = grid.flat();
  const quality = Object.fromEntries(
    (['Oberlauf', 'Mittellauf', 'Unterlauf'] as const).map((r) => [
      r,
      tileQuality(cells.filter((t) => t.terrain === 'Water' && reach(t.y) === r)),
    ]),
  ) as Record<Reach, number>;
  return {
    river,
    research,
    quality,
    acceptance: stats.citizenAcceptance,
    energy: stats.renewableEnergy,
    tourism: new Set(
      cells.filter((t) => tourism.includes(t.buildingId ?? '') && !t.paused && !t.flooded).map((t) => reach(t.y)),
    ),
  };
}
export const grow = (t: TileData, quarter: Quarter) =>
  Math.max(0, Math.min(100, (t.growth ?? 0) + growthChange(t, quarter)));
