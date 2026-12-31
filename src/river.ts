import type { GameStats, TileData } from './types';
import { FACTORY, ROWS, reach, type Reach } from './rurtal';

export const reaches: Reach[] = ['Oberlauf', 'Mittellauf', 'Unterlauf'];
export const emptyStores = () => ({ Oberlauf: 0, Mittellauf: 0, Unterlauf: 0 });
const capacity: Record<string, number> = {
  polder: 10,
  regenbecken: 6,
  deichrueck: 5,
  altarm: 4,
  auenwald: 4,
  ufer_entfesselung: 3,
};
const gradient = { Oberlauf: 1.16, Mittellauf: 1, Unterlauf: 0.85 };

export type Flow = {
  volume: number;
  speed: number;
  demand: number;
  stored: number;
  capacity: number;
  discharge: number;
  captured: number;
};
export type River = Record<Reach, Flow>;

/** Relative game units: 100 is normal discharge, not a physical gauge reading. */
export function riverFlow(grid: TileData[][], stats: GameStats): River {
  const limits = emptyStores();
  const demand = emptyStores();
  const dry = !!stats.droughtRounds;
  for (const row of grid) {
    for (const t of row) {
      if (!t.buildingId) continue;
      const r = reach(t.y);
      limits[r] += capacity[t.buildingId] ?? 0;
      if (t.buildingId === 'biber_station') limits[r] += Math.floor((t.impound ?? 0) / 15);
      if (t.buildingId === 'intensiv_farm') demand[r] += dry ? 6 : 3;
      if (t.buildingId === 'extensive_weide') demand[r] += dry ? 2 : 1;
    }
  }

  const result = {} as River;
  // The Rur gauge already includes the dam release. Apply that boost only below Obermaubach.
  let incoming = (stats.waterLevel ?? 100) - stats.releaseBoost + stats.surge;
  for (const r of reaches) {
    if (r === 'Mittellauf') incoming += stats.releaseBoost;
    const limit = Math.min(35, limits[r]);
    const stored = Math.min(stats.retention[r], limit);
    const available = Math.max(30, incoming - demand[r]);
    const discharge = Math.min(stored, 7, Math.max(0, 100 - available));
    const captured = Math.min(limit - stored, Math.max(0, available - 100));
    const volume = available + discharge - captured;
    const speed = Math.round((gradient[r] * volume * 100) / (100 + 0.65 * limit));
    result[r] = { volume, speed, demand: demand[r], stored, capacity: limit, discharge, captured };
    incoming = volume;
  }
  return result;
}

export function nextStores(river: River) {
  const stores = emptyStores();
  for (const r of reaches) {
    const { stored, captured, discharge } = river[r];
    stores[r] = stored + captured - discharge;
  }
  return stores;
}

/** Take a snapshot at the event, so later construction cannot undo a flooded bank. */
export function inundated(t: TileData, river: River) {
  if (!t.hasRiverConnection || t.terrain === 'Water' || t.flood_risk === 'Niedrig') return false;
  const threshold =
    t.terrain === 'Siedlung' || t.terrain === 'Gewerbe' ? 45 : t.terrain === 'Auwald' ? 35 : 22;
  const bank = threshold + ((t.x * 7 + t.y * 11) % 12) + Math.floor((t.impound ?? 0) / 4);
  return river[reach(t.y)].volume >= 100 + bank;
}

/** Advection uses only the previous quarter, never an already updated downstream row. */
export function transport(grid: TileData[][], stats: GameStats, river: River) {
  const plume = Array<number>(ROWS).fill(0);
  for (const row of grid) {
    const y = row[0].y;
    const { speed } = river[reach(y)];
    let load = stats.plume[y] ?? 0;
    if (y === FACTORY.y && stats.paperFactoryMode === 'Vollbetrieb') load += 1;
    for (const t of row) {
      if (t.buildingId === 'intensiv_farm') load += stats.storm ? 0.9 : 0.4;
    }
    if (load < 0.01) continue;
    const distance = Math.max(1, Math.round(speed / 29));
    for (let d = 1; d <= distance && y >= d; d++) {
      const row = grid[y - d];
      const filtered = row.some((t) =>
        ['klaerwerk_upgrade', 'altarm', 'auenwald'].includes(t.buildingId ?? ''),
      );
      load *= filtered ? 0.48 : 0.88;
      // Faster currents spread the same pulse over more cells.
      plume[y - d] += load * (d === distance ? 0.58 : 0.32 / distance);
    }
  }
  return plume.map((v) => Math.min(2, v));
}
