import { test, expect } from '@playwright/test';
import { BUILDINGS_CATALOG } from '../src/gameData';
import { ageFacility, damRelease, farmDemand, maintenanceCost, operatingLevel } from '../src/facilities';
import {
  continuityScore,
  createGrid,
  endTurn,
  initialStats,
  manageFacility,
  measureIncome,
  operateDam,
  placementProblem,
} from '../src/rules';
import { riverFlow, transport } from '../src/river';
import { DAM, reach } from '../src/rurtal';
import type { TileData } from '../src/types';
import { measureMesh } from '../src/measures';
import { preview, waterScore } from '../src/rules';

test('Alle sechs Ausbaureihen ändern das 3D-Modell in beiden Stufen', () => {
  for (const id of [
    'klaerwerk_upgrade',
    'besucherzentrum',
    'polder',
    'wasserkraft',
    'intensiv_farm',
    'dam',
  ]) {
    const sizes = [1, 2, 3].map((level) => {
      const mesh = measureMesh(id, id === 'wasserkraft', true, { level }, id === 'dam');
      const size = mesh.geometry.attributes.position.count;
      mesh.geometry.dispose();
      mesh.material.dispose();
      return size;
    });
    expect(sizes[1], id).toBeGreaterThan(sizes[0]);
    expect(sizes[2], id).toBeGreaterThan(sizes[1]);
  }
});

test('Nur der beste aktive Betrieb bringt Einnahmen, Wartung kostet je Anlage', () => {
  const { grid, tile } = built('besucherzentrum');
  const other = site(grid, 'besucherzentrum');
  Object.assign(tile, { level: 3, hasRiverConnection: true });
  Object.assign(other, { buildingId: 'besucherzentrum', level: 2, hasRiverConnection: false });
  const turn = endTurn(grid, initialStats(), []);
  expect(turn.report.measures).toBe(6);
  expect(turn.report.upkeep).toBe(3);
  expect(turn.report.research).toBe(1);
  tile.paused = true;
  expect(endTurn(grid, initialStats(), []).report).toMatchObject({ measures: 4, upkeep: 1, research: 0 });
});

test('Rückbau erlaubt Umnutzung ohne wiederholbare Flussreinigung', () => {
  const grid = createGrid();
  const stats = { ...initialStats(), budget: 100 };
  const id = 'klaerwerk_upgrade';
  const b = BUILDINGS_CATALOG.find((x) => x.id === id)!;
  const first = preview(grid, stats, [], site(grid, id), b, 1);
  const removed = manageFacility(first.next, { ...stats, ...first.changes }, first.target, 'remove', 1)!;
  const empty = removed.grid[first.target.y][first.target.x];
  const rebuilt = preview(removed.grid, removed.stats, [], empty, b, 1);
  expect(waterScore(first.next)).toBeGreaterThan(waterScore(grid));
  expect(waterScore(rebuilt.next)).toBe(waterScore(first.next));
});

function site(grid: TileData[][], id: string) {
  const building = BUILDINGS_CATALOG.find((b) => b.id === id)!;
  const tile = grid.flat().find((t) => t.y > 3 && !placementProblem(t, building));
  if (!tile) throw new Error('Kein geeigneter Bauplatz: ' + id);
  return tile;
}

function built(id: string) {
  const grid = createGrid(() => 0.5);
  const tile = site(grid, id);
  tile.buildingId = id;
  return { grid, tile };
}

test('Letztes Betriebsquartal zählt bei Etappen und Schlusswertung', () => {
  const { grid, tile } = built('wasserkraft');
  Object.assign(tile, { level: 3, wear: 95 });
  const water = grid.flat().filter(t => t.terrain === 'Water' && !t.buildingId);
  for (const t of water) t.wrrl_quality = 1;
  for (const t of water.slice(0, 8)) t.buildingId = 'sohlgleite';
  const final = endTurn(grid, { ...initialStats(), year: 2040, season: 3 }, []);
  expect(final.stats.gamePhase).toBe('end_win');
  expect(continuityScore(final.grid)).toBe(84);
  water[7].buildingId = null;
  const stage = endTurn(grid, { ...initialStats(), year: 2036, season: 3 }, []);
  expect(stage.report.stage?.met).toBe(true);
  expect(stage.report.continuity).toBe(76);
  expect(continuityScore(stage.grid)).toBe(68);
});

test('Überfällige Polder verlieren kein gespeichertes Wasser', () => {
  const { grid, tile } = built('polder');
  Object.assign(tile, { level: 3, wear: 95, terrain: 'Auwald' });
  const r = reach(tile.y);
  const stats = initialStats();
  stats.retention[r] = 25;
  const turn = endTurn(grid, stats, []);
  expect(turn.stats.retention[r]).toBe(23);
  const flow = riverFlow(turn.grid, { ...turn.stats, surge: 50 })[r];
  expect(flow).toMatchObject({ stored: 23, capacity: 10, captured: 0, polder: 0 });
});

test('Rückbau zieht nur gutgeschriebene Prozentpunkte ab', () => {
  for (const id of ['besucherzentrum', 'wasserkraft']) {
    const grid = createGrid();
    const stats = { ...initialStats(), budget: 100, citizenAcceptance: 99, renewableEnergy: 100 };
    const plan = preview(grid, stats, [], site(grid, id), BUILDINGS_CATALOG.find(b => b.id === id)!, 1);
    const result = manageFacility(plan.next, { ...stats, ...plan.changes }, plan.target, 'remove', 1)!;
    expect(result.stats).toMatchObject({ citizenAcceptance: 99, renewableEnergy: 100 });
  }
});

test('Ausbau kostet Budget und endet auf Stufe 3', () => {
  const { grid, tile } = built('intensiv_farm');
  const stats = { ...initialStats(), budget: 100 };
  const second = manageFacility(grid, stats, tile, 'upgrade', 1)!;
  expect(second).not.toBeNull();
  expect(second.cost).toBeGreaterThan(0);
  expect(second.stats.budget).toBe(stats.budget - second.cost);
  const t2 = second.grid[tile.y][tile.x];
  expect(t2.level).toBe(2);
  const third = manageFacility(second.grid, second.stats, t2, 'upgrade', 1)!;
  expect(third.grid[tile.y][tile.x].level).toBe(3);
  expect(third.stats.budget).toBe(second.stats.budget - third.cost);
  expect(manageFacility(third.grid, third.stats, third.grid[tile.y][tile.x], 'upgrade', 1)).toBeNull();
  expect(manageFacility(grid, { ...stats, budget: 0 }, tile, 'upgrade', 1)).toBeNull();
});

test('Staumauer bleibt bestehen und in Betrieb; Ausbau senkt Abgabekosten', () => {
  const grid = createGrid(() => 0.5);
  const dam = grid[DAM.y][DAM.x];
  const stats = { ...initialStats(), budget: 100, droughtRounds: 2, waterLevel: 65 };
  expect(manageFacility(grid, stats, dam, 'remove', 1)).toBeNull();
  expect(manageFacility(grid, stats, dam, 'toggle', 1)).toBeNull();
  expect(damRelease()).toBe(40);
  const second = manageFacility(grid, stats, dam, 'upgrade', 1)!;
  expect(second.stats.damLevel).toBe(2);
  expect(damRelease(second.stats.damLevel)).toBe(35);
  expect(operateDam(second.stats, 'release').reservoir).toBe(stats.reservoir - 35);
  const third = manageFacility(second.grid, second.stats, second.grid[DAM.y][DAM.x], 'upgrade', 1)!;
  expect(third.stats.damLevel).toBe(3);
  expect(damRelease(third.stats.damLevel)).toBe(30);
  expect(operateDam(third.stats, 'release').reservoir).toBe(stats.reservoir - 30);
});

test('Verschleiß steigt pro Quartal bis zum Rückfall auf Stufe 1; Service stellt Leistung wieder her', () => {
  const { grid, tile } = built('intensiv_farm');
  Object.assign(tile, { level: 3, wear: 90 });
  const worn = ageFacility(tile);
  expect(worn.wear).toBe(95);
  const overdue = ageFacility(worn);
  expect(overdue.wear).toBe(100);
  expect(ageFacility(overdue).wear).toBe(100);
  expect(operatingLevel(overdue)).toBe(1);
  grid[tile.y][tile.x] = overdue;
  const stats = { ...initialStats(), budget: 100 };
  const serviced = manageFacility(grid, stats, overdue, 'service', 1)!;
  expect(serviced.cost).toBe(maintenanceCost(overdue));
  expect(serviced.stats.budget).toBe(stats.budget - serviced.cost);
  const restored = serviced.grid[tile.y][tile.x];
  expect(restored.wear ?? 0).toBe(0);
  expect(operatingLevel(restored)).toBe(3);
  expect(manageFacility(grid, { ...stats, budget: 0 }, overdue, 'service', 1)).toBeNull();
});

test('Pause stoppt Nachfrage, Ertrag, Dünger, Verschleiß und Betriebskosten; Abriss gibt Land frei', () => {
  const { grid, tile } = built('intensiv_farm');
  Object.assign(tile, { level: 3, wear: 20 });
  const stats = { ...initialStats(), budget: 100, droughtRounds: 2, plume: [] };
  const paused = manageFacility(grid, stats, tile, 'toggle', 1)!;
  const off = paused.grid[tile.y][tile.x];
  expect(off.paused).toBe(true);
  expect(ageFacility(off).wear).toBe(20);
  expect(farmDemand(tile, true)).toBeLessThan(6);
  const demand = (g: TileData[][]) => Object.values(riverFlow(g, stats)).reduce((n, r) => n + r.demand, 0);
  expect(demand(grid)).toBeGreaterThan(demand(paused.grid));
  expect(measureIncome(grid)).toBeGreaterThan(measureIncome(paused.grid));
  const load = (g: TileData[][]) => transport(g, stats, riverFlow(g, stats)).reduce((a, b) => a + b, 0);
  expect(load(grid)).toBeGreaterThan(load(paused.grid));
  expect(endTurn(grid, stats, []).report.upkeep).toBeGreaterThan(
    endTurn(paused.grid, paused.stats, []).report.upkeep,
  );
  const resumed = manageFacility(paused.grid, paused.stats, off, 'toggle', 1)!;
  expect(resumed.grid[tile.y][tile.x].paused).toBeFalsy();
  const removed = manageFacility(resumed.grid, resumed.stats, resumed.grid[tile.y][tile.x], 'remove', 1)!;
  const empty = removed.grid[tile.y][tile.x];
  expect(empty.buildingId).toBeFalsy();
  expect(empty.terrain).toBe(tile.baseTerrain);
  expect(placementProblem(empty, BUILDINGS_CATALOG.find((b) => b.id === 'intensiv_farm')!)).toBe('');
});

test('Fischfreundliche Turbine erhöht Durchgängigkeit um 8', () => {
  const { grid, tile } = built('wasserkraft');
  const stats = { ...initialStats(), budget: 100 };
  const second = manageFacility(grid, stats, tile, 'upgrade', 1)!;
  const third = manageFacility(second.grid, second.stats, second.grid[tile.y][tile.x], 'upgrade', 1)!;
  expect(continuityScore(third.grid) - continuityScore(grid)).toBe(8);
});
