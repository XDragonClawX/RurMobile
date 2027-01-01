import { BALANCE } from './gameData';
import { floodEffect, transport, type River } from './river';
import { reach } from './rurtal';
import type { GameStats, TileData } from './types';

export const contracts = [
  { id: 'flood', name: 'Hochwassersicherheit', client: 'Kommunen', duration: 12, target: 8, budget: 18, research: 0,
    goal: '8 Quartale in Folge mit aktivem Uferpolder und ohne überflutete Wohngebiete.' },
  { id: 'clean', name: 'Saubere Rur', client: 'Wasserverband', duration: 8, target: 2, budget: 15, research: 0,
    goal: 'In 2 Quartalen mindestens 50 % der Schadstofffracht durch Klärwerke oder naturnahe Ufer vermeiden.' },
  { id: 'farm', name: 'Landwirtschaft sichern', client: 'Landwirtschaft', duration: 8, target: 2, budget: 12, research: 0,
    goal: 'In 2 Sommern alle Höfe versorgen: mindestens eine aktive Farm oder Weide, kein Ausfall und mindestens 80 % Abfluss vor Ort.' },
  { id: 'fish', name: 'Fischwanderung', client: 'Naturschutz', duration: 8, target: 76, budget: 10, research: 4,
    goal: 'Zum Quartalsende mindestens 76 % Durchgängigkeit erreichen.' },
  { id: 'visit', name: 'Nachhaltiger Tourismus', client: 'Tourismusverband', duration: 8, target: 4, budget: 16, research: 0,
    goal: '4 Quartale mit geöffnetem Besucherzentrum und mindestens 65 % Gewässergüte.' },
] as const;

export type Contract = typeof contracts[number];
export type ContractId = Contract['id'];
export interface RegionalState {
  done: ContractId[];
  active?: { id: ContractId; start: number; progress: number };
}
export const lastRound = (s: GameStats) => s.round + (BALANCE.stages.at(-1)!.year - s.year) * 4 + 3 - s.season;
export const deadline = (s: GameStats, c: Contract, start = s.round) =>
  Math.min(lastRound(s), start + c.duration - 1);
export function canAccept(s: GameStats, c: Contract) {
  if (s.gamePhase !== 'playing' || s.region?.active || s.region?.done.includes(c.id)) return false;
  const left = deadline(s, c) - s.round + 1;
  if (c.id === 'farm') return left >= (1 - s.season + 4) % 4 + 5;
  return left >= (c.id === 'fish' ? 1 : c.target);
}

export function selectContract(s: GameStats, id: ContractId | null): GameStats {
  const done = s.region?.done ?? [];
  if (!id) return s.region?.active ? { ...s, region: { done } } : s;
  const c = contracts.find(c => c.id === id);
  if (!c || !canAccept(s, c)) return s;
  return { ...s, region: { done, active: { id, start: s.round, progress: 0 } } };
}

export function restoreRegion(s: GameStats): RegionalState | undefined {
  if (!s.region) return;
  const done = contracts.filter(c => Array.isArray(s.region?.done) && s.region.done.includes(c.id)).map(c => c.id);
  const a = s.region.active;
  const c = contracts.find(c => c.id === a?.id);
  if (!a || !c || done.includes(c.id) || !Number.isInteger(a.start) || a.start < 1 ||
      a.start > s.round || deadline(s, c, a.start) < s.round) return { done };
  const progress = Number.isInteger(a.progress) && a.progress >= 0 && a.progress < c.target ? a.progress : 0;
  return { done, active: { id: c.id, start: a.start, progress } };
}

/** Evaluated on the quarter just played, before the next quarter's wear or weather. */
export function assessContract(s: GameStats, grid: TileData[][], river: River, plume: number[], water: number, continuity: number) {
  const a = s.region?.active;
  const contract = contracts.find(c => c.id === a?.id);
  if (!a || !contract) return;
  const fields = grid.flat();
  let progress = a.progress;
  switch (contract.id) {
    case 'flood':
      progress = fields.some(t => t.buildingId === 'polder' && t.hasRiverConnection && !t.paused) &&
        !fields.some(t => t.flooded && floodEffect(t) === 'housing') ? progress + 1 : 0;
      break;
    case 'clean': {
      const total = (p: number[]) => p.reduce((sum, v) => sum + v, 0);
      const baseline = total(transport(grid, s, river, undefined, true));
      if (baseline >= 0.01 && total(plume) <= baseline / 2) progress++;
      break;
    }
    case 'farm': {
      const farms = fields.filter(t => t.buildingId === 'intensiv_farm' || t.buildingId === 'extensive_weide');
      if (s.season === 1 && farms.length && farms.every(t =>
        !t.paused && !t.flooded && river[reach(t.y)].volume >= BALANCE.weather.lowWater)) progress++;
      break;
    }
    case 'fish': progress = continuity; break;
    case 'visit':
      if (water >= 65 && fields.some(t => t.buildingId === 'besucherzentrum' && !t.flooded && !t.paused)) progress++;
  }
  const won = progress >= contract.target;
  const expired = !won && s.round >= deadline(s, contract, a.start);
  const done = s.region!.done;
  const region: RegionalState = won ? { done: [...done, contract.id] } :
    expired ? { done } : { done, active: { ...a, progress } };
  return { contract, region, won, expired, progress, budget: won ? contract.budget : 0, research: won ? contract.research : 0 };
}
