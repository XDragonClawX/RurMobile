import type { GameStats, TileData } from './types';
import { damHold, farmDemand, filterRate, operatingLevel, polderCapacity } from './facilities';
import { FACTORY, ROWS, reach, type Reach } from './rurtal';

export const reaches: Reach[] = ['Oberlauf', 'Mittellauf', 'Unterlauf'];
export const emptyStores = () => ({ Oberlauf: 0, Mittellauf: 0, Unterlauf: 0 });
const capacity: Record<string, number> = {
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
  evaporation: number;
  polder: number;
  regenbecken: number;
  /** Points of a flood wave that the reservoir keeps back before this reach. */
  dam: number;
};
export type River = Record<Reach, Flow>;

/** Relative game units: 100 is normal discharge, not a physical gauge reading. */
export function riverFlow(grid: TileData[][], stats: GameStats): River {
  const limits = emptyStores();
  const demand = emptyStores();
  const polder = emptyStores();
  const regenbecken = emptyStores();
  const dry = !!stats.droughtRounds;
  for (const row of grid) {
    for (const t of row) {
      if (!t.buildingId || t.paused) continue;
      const r = reach(t.y);
      if (t.buildingId === 'polder') {
        if (!t.hasRiverConnection) continue;
        polder[r] += polderCapacity(t);
      }
      if (t.buildingId === 'regenbecken') regenbecken[r] += capacity.regenbecken;
      if ((t.buildingId === 'auenwald' || t.buildingId === 'altarm') && !t.hasRiverConnection) continue;
      limits[r] += t.buildingId === 'polder' ? polderCapacity(t) : capacity[t.buildingId] ?? 0;
      if (t.buildingId === 'biber_station') limits[r] += Math.floor((t.impound ?? 0) / 15);
      if (t.buildingId === 'intensiv_farm') demand[r] += farmDemand(t,dry);
      if (t.buildingId === 'extensive_weide') demand[r] += dry ? 2 : 1;
    }
  }

  const result = {} as River;
  // The Rur gauge already includes the dam release. Apply that boost only below Obermaubach.
  let incoming = (stats.waterLevel ?? 100) - stats.releaseBoost + stats.surge;
  for (const r of reaches) {
    let dam = 0;
    if (r === 'Mittellauf') {
      incoming += stats.releaseBoost;
      if (stats.surge) dam = Math.max(0, Math.min(damHold(stats.damLevel), 100 - stats.reservoir, incoming - 100));
      incoming -= dam;
    }
    const limit = Math.min(35, limits[r]);
    // A worn polder keeps its contents, but cannot take more until it drains.
    const stored = stats.retention[r];
    const space = Math.max(0, limit - stored);
    const available = Math.max(30, incoming - demand[r]);
    // At normal flow the storage drains gradually; never empty into a passing flood.
    const discharge = Math.min(
      stored,
      7,
      !stats.surge && available >= 100 && available <= 102 ? 2 : Math.max(0, 100 - available),
    );
    const evaporation = stats.season === 1 && !stats.storm ? Math.min(1, stored - discharge) : 0;
    const captured = Math.min(space, stats.surge ? Math.max(0, available - 100) : 0);
    const volume = available + discharge - captured;
    const speed = Math.round((gradient[r] * volume * 100) / (100 + 0.65 * limit));
    result[r] = {
      volume,
      speed,
      demand: demand[r],
      stored,
      capacity: limit,
      discharge,
      captured,
      evaporation,
      polder: Math.min(polder[r], space),
      regenbecken: Math.min(regenbecken[r], space),
      dam,
    };
    incoming = volume;
  }
  return result;
}

export function nextStores(river: River) {
  const stores = emptyStores();
  for (const r of reaches) {
    const { stored, captured, discharge, evaporation } = river[r];
    stores[r] = stored + captured - discharge - evaporation;
  }
  return stores;
}

/** Take a snapshot at the event, so later construction cannot undo a flooded bank. */
export type StorageKind = 'polder' | 'regenbecken';
export function inundated(t: TileData, river: River, activated?: StorageKind) {
  if (!t.hasRiverConnection || t.terrain === 'Water' || t.flood_risk === 'Niedrig') return false;
  const threshold =
    t.terrain === 'Siedlung' || t.terrain === 'Gewerbe' ? 45 : t.terrain === 'Auwald' ? 35 : 22;
  const bank = threshold + ((t.x * 7 + t.y * 11) % 12) + Math.floor((t.impound ?? 0) / 4);
  const f = river[reach(t.y)];
  const protection = activated ? Math.min(f.captured, f[activated]) : 0;
  return f.volume >= 100 + bank + protection;
}

export const floodLabels = {
  harvest: 'Ernteausfall',
  habitat: 'Biotop +3',
  housing: 'Reparatur und Akzeptanzverlust',
  industry: 'Produktionsausfall',
  meadow: 'Wiese vernässt',
};
export function floodEffect(t: TileData): keyof typeof floodLabels {
  if (t.buildingId === 'intensiv_farm' || t.buildingId === 'extensive_weide') return 'harvest';
  if (t.terrain === 'Auwald' || t.buildingId === 'altarm' || t.buildingId === 'deichrueck') return 'habitat';
  if (t.terrain === 'Siedlung') return 'housing';
  if (t.terrain === 'Gewerbe') return 'industry';
  if (t.terrain === 'Acker') return 'harvest';
  return 'meadow';
}

/** Advection uses only the previous quarter, never an already updated downstream row. */
export function transport(grid: TileData[][], stats: GameStats, river: River, filtered?: Map<TileData, number>, naturalOnly = false) {
  const plume = Array<number>(ROWS).fill(0);
  for (const row of grid) {
    const y = row[0].y;
    const { speed } = river[reach(y)];
    let load = stats.plume[y] ?? 0;
    if (y === FACTORY.y && stats.paperFactoryMode === 'Vollbetrieb') load += 1;
    for (const t of row) {
      if (t.buildingId === 'intensiv_farm' && !t.paused) load += (stats.storm ? 2.4 : 1.1) * (4-operatingLevel(t))/3;
    }
    if (load < 0.01) continue;
    const distance = Math.max(1, Math.round(speed / 29));
    for (let d = 1; d <= distance && y >= d; d++) {
      const row = grid[y - d];
      let removal = 12;
      let plant: TileData | undefined;
      let background = 12;
      if (!naturalOnly) for (const t of row) {
        if (t.paused) continue;
        if (t.buildingId === 'klaerwerk_upgrade' && filterRate(t) > removal) {
          removal = filterRate(t);
          plant = t;
        }
        if (t.hasRiverConnection && ['altarm','auenwald'].includes(t.buildingId ?? '')) background = 52;
      }
      if (filtered && plant && removal > background)
        filtered.set(plant, (filtered.get(plant) ?? 0) + load * (removal - background) / 100);
      removal = Math.max(removal, background);
      load *= (100-removal)/100;
      // Faster currents spread the same pulse over more cells.
      plume[y - d] += load * (d === distance ? 0.58 : 0.32 / distance);
    }
  }
  return plume.map((v) => Math.min(2, v));
}
