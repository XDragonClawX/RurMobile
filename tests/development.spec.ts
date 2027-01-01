import { test, expect } from '@playwright/test';
import {
  developmentKind,
  developmentStage,
  grow,
  growthChange,
  quarterOf,
  regionalDevelopment,
  type DevelopmentKind,
  type Quarter,
} from '../src/development';
import { createGrid, endTurn, initialStats, manageFacility, preview, quarterAccounts } from '../src/rules';
import { riverFlow, type River } from '../src/river';
import { loadGame, saveGame } from '../src/save';
import {
  BALANCE,
  BUILDINGS_CATALOG,
  INITIAL_ACTION_CARDS,
  RESEARCH_TECH_TREE,
  STAKEHOLDER_QUESTS_DATA,
} from '../src/gameData';
import { reach, type Reach } from '../src/rurtal';
import type { GameStats, TerrainType, TileData } from '../src/types';

const { rate, flood, clean, income, water } = BALANCE.development;
const map = () => createGrid(() => 0.5);
const find = (grid: TileData[][], match: (t: TileData) => boolean) => grid.flat().find(match)!;
const field = (grid: TileData[][], terrain: TerrainType) =>
  find(grid, (t) => t.terrain === terrain && !t.buildingId && t.hasRiverConnection);

/** One field of each kind. */
const samples: Record<DevelopmentKind, (grid: TileData[][]) => TileData> = {
  town: (g) => field(g, 'Siedlung'),
  industry: (g) => field(g, 'Gewerbe'),
  farm: (g) => field(g, 'Acker'),
  leisure: (g) => field(g, 'Wiese'),
  nature: (g) => Object.assign(field(g, 'Water'), { buildingId: 'totholz' }),
};
const kinds = Object.keys(samples) as DevelopmentKind[];

/** A quarter with normal water, content citizens and nothing else going on. */
function quarter({ volume = 100, quality = clean, tourism = false, ...over }: Partial<Omit<Quarter, 'quality' | 'tourism'>> & {
  volume?: number;
  quality?: number;
  tourism?: boolean;
} = {}): Quarter {
  const flow = riverFlow(map(), initialStats());
  const reaches: Reach[] = ['Oberlauf', 'Mittellauf', 'Unterlauf'];
  const each = <T>(value: (r: Reach) => T) => Object.fromEntries(reaches.map((r) => [r, value(r)])) as Record<Reach, T>;
  return {
    river: each((r) => ({ ...flow[r], volume })) as River,
    acceptance: 60,
    research: 0,
    energy: 0,
    ...over,
    quality: each(() => quality),
    tourism: new Set(tourism ? reaches : []),
  };
}
const low = BALANCE.weather.lowWater - 1;

test('Jedes Feld entwickelt sich nach Gelände oder Maßnahme', () => {
  const grid = map();
  for (const kind of kinds) expect(developmentKind(samples[kind](grid)), kind).toBe(kind);
  const meadow = field(map(), 'Wiese');
  expect(developmentKind({ ...meadow, hasRiverConnection: false })).toBeNull();
  expect(developmentKind({ ...meadow, buildingId: 'extensive_weide' })).toBe('farm');
  expect(developmentKind({ ...meadow, buildingId: 'solarpark' })).toBeNull();
});

test('Gute Bedingungen lassen wachsen, schlechte bremsen oder werfen zurück', () => {
  const cases: [DevelopmentKind, Parameters<typeof quarter>[0], number][] = [
    ['town', {}, rate.town],
    ['town', { acceptance: 59 }, rate.town / 2],
    ['town', { volume: low }, -rate.town],
    ['farm', {}, rate.farm],
    ['farm', { volume: low }, -2 * rate.farm],
    ['industry', {}, 0],
    ['industry', { research: 1 }, 0.5],
    ['industry', { energy: 30 }, 0.5],
    ['industry', { energy: 29 }, 0],
    ['industry', { research: 2, energy: 30 }, Math.min(rate.industry, 1.5)],
    ['industry', { research: 99, energy: 99 }, rate.industry],
    ['leisure', {}, rate.leisure],
    ['leisure', { tourism: true }, rate.leisure * 1.5],
    ['leisure', { quality: clean - 1, tourism: true }, -rate.leisure / 2],
    ['nature', {}, rate.nature],
    ['nature', { volume: low }, rate.nature / 2],
  ];
  for (const [kind, over, change] of cases)
    expect(growthChange(samples[kind](map()), quarter(over)), `${kind} ${JSON.stringify(over)}`).toBe(change);
});

test('Eine Flut wirft alles außer der Natur zurück, die Entwicklung bleibt zwischen 0 und 100', () => {
  for (const kind of kinds) {
    const tile = { ...samples[kind](map()), flooded: true };
    expect(growthChange(tile, quarter()), kind).toBe(kind === 'nature' ? rate.nature : -flood);
  }
  const town = samples.town(map());
  expect(grow({ ...town, growth: 1, flooded: true }, quarter())).toBe(0);
  expect(grow({ ...town, growth: 99 }, quarter())).toBe(100);
  expect(grow({ ...town, growth: 100 }, quarter())).toBe(100);
});

test('Nur offene Ausflugsziele zählen für ihren Abschnitt', () => {
  const grid = map();
  const tile = samples.leisure(grid);
  const open = () => quarterOf(grid, initialStats(), riverFlow(grid, initialStats()), 0).tourism;
  expect(open().size).toBe(0);
  const site = find(grid, (t) => !t.buildingId && t !== tile);
  site.buildingId = 'kanuverleih';
  expect([...open()]).toEqual([reach(site.y)]);
  for (const closed of [{ paused: true }, { flooded: true }]) {
    Object.assign(site, { paused: false, flooded: false }, closed);
    expect(open().size, JSON.stringify(closed)).toBe(0);
  }
});

test('Ausbaustufen beginnen bei 20, 50 und 80, je Feld bis zu 5 Punkte früher oder später', () => {
  const grid = map();
  const town = samples.town(grid);
  for (const t of grid.flat()) {
    const stages = Array.from({ length: 101 }, (_, growth) => developmentStage({ ...town, x: t.x, y: t.y, growth }));
    const where = t.x + '/' + t.y;
    expect([stages[0], stages[100]], where).toEqual([0, 3]);
    expect(stages.every((stage, g) => !g || stage >= stages[g - 1]), where).toBe(true);
    [20, 50, 80].forEach((limit, i) => {
      const first = stages.findIndex((stage) => stage > i);
      expect(Math.abs(first - limit), `${where}, Stufe ${i + 1} ab ${first}`).toBeLessThanOrEqual(5);
    });
  }
  expect(developmentStage({ ...town, buildingId: 'solarpark', growth: 100 })).toBe(0);
});

test('Bei gleichem Wachstum wechseln nicht alle Felder im selben Schritt die Stufe', () => {
  const grid = map();
  const town = samples.town(grid);
  for (const [i, limit] of [20, 50, 80].entries()) {
    /** Share of the map that has reached the next stage at this growth. */
    const share = (growth: number) =>
      grid.flat().filter((t) => developmentStage({ ...town, x: t.x, y: t.y, growth }) > i).length / grid.flat().length;
    for (let growth = limit - 7; growth <= limit + 5; growth++)
      expect(share(growth + 2) - share(growth), `${limit}: ${growth}`).toBeLessThan(1);
  }
});

test('Einnahmen gibt es erst ab der Schwelle, für Natur gar keine', () => {
  for (const kind of kinds) {
    const at = (growth: number) => {
      const grid = map();
      samples.nature(grid);
      grid.flat().filter((t) => developmentKind(t) === kind).forEach((t) => (t.growth = growth));
      return { grid, entry: regionalDevelopment(grid).find((d) => d.kind === kind)! };
    };
    const steps = income[kind] as number[];
    if (!steps.length) expect(at(100).entry.income, kind).toBe(0);
    steps.forEach((step, i) => {
      expect(at(step - 1).entry.income, kind).toBe(i);
      expect(at(step).entry.income, kind).toBe(i + 1);
      const grid = at(step).grid;
      expect(quarterAccounts(grid, initialStats()).development, kind).toBe(i + 1);
      const without = endTurn(at(step - 1).grid, initialStats(), []).stats.budget;
      expect(endTurn(grid, initialStats(), []).stats.budget - without, kind).toBe(1);
    });
  }
});

test('Entwickelte Natur am Fluss verbessert die Gewässergüte', () => {
  const after = (growth: number) => {
    const grid = map();
    const tile = samples.nature(grid);
    Object.assign(tile, { growth, wrrl_quality: 3 });
    return endTurn(grid, initialStats(), []).grid[tile.y][tile.x].wrrl_quality;
  };
  expect(after(0) - after(100)).toBeCloseTo(3 * water, 10);
});

test('Ruhige Jahre bringen die Orte auf 100, wiederholt überflutete Felder bleiben klein', () => {
  let grid = map();
  const wet = samples.town(grid);
  let highest = 0;
  for (let round = 0; round < 100; round++) {
    if (round % 4 === 3) grid[wet.y][wet.x].flooded = true;
    grid = endTurn(grid, initialStats(), []).grid;
    highest = Math.max(highest, grid[wet.y][wet.x].growth ?? 0);
  }
  const dry = grid.flat().filter((t) => developmentKind(t) === 'town' && (t.x !== wet.x || t.y !== wet.y));
  expect(dry.length).toBeGreaterThan(0);
  expect(dry.filter((t) => t.growth !== 100)).toEqual([]);
  expect(developmentStage({ ...wet, growth: highest })).toBe(0);
});

test('Quartalsende, Bauen und Rückbau verändern die alte Karte nicht', () => {
  const grid = map();
  grid.flat().forEach((t) => (t.growth = 40));
  const farm = Object.assign(field(grid, 'Acker'), { buildingId: 'intensiv_farm' });
  const before = JSON.stringify(grid);
  const turn = endTurn(grid, initialStats(), []);
  manageFacility(grid, { ...initialStats(), budget: 100 }, farm, 'remove', 1);
  const building = BUILDINGS_CATALOG.find((b) => b.id === 'solarpark')!;
  preview(grid, initialStats(), [], field(grid, 'Acker'), building, 1);
  expect(JSON.stringify(grid)).toBe(before);
  expect(turn.grid.flat().some((t) => t.growth !== undefined && t.growth !== 40)).toBe(true);
});

test('Nur ein Hof auf dem Acker behält das Gewachsene, jeder andere Bau und der Rückbau beginnen neu', () => {
  const build = (terrain: TerrainType, id: string) => {
    const grid = map();
    const tile = Object.assign(field(grid, terrain), { growth: 70 });
    const building = BUILDINGS_CATALOG.find((b) => b.id === id)!;
    const plan = preview(grid, { ...initialStats(), budget: 100 }, [], tile, building, 1);
    return { plan, target: plan.next[tile.y][tile.x] };
  };
  expect(build('Acker', 'intensiv_farm').target.growth).toBe(70);
  expect(build('Acker', 'extensive_weide').target.growth).toBe(70);
  expect(build('Acker', 'solarpark').target.growth).toBeUndefined();
  expect(build('Wiese', 'extensive_weide').target.growth).toBeUndefined();

  const { plan, target } = build('Acker', 'intensiv_farm');
  const removed = manageFacility(plan.next, { ...initialStats(), budget: 100 }, target, 'remove', 1)!;
  expect(removed.grid[target.y][target.x].growth).toBeUndefined();
});

/** Saves to memory in place of the browser's storage and loads again. */
function reload(grid: TileData[][], change?: (save: any) => void, stats: GameStats = initialStats()) {
  const data = new Map<string, string>();
  const global = globalThis as any;
  const before = Object.getOwnPropertyDescriptor(global, 'localStorage');
  Object.defineProperty(global, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) },
  });
  try {
    saveGame({
      grid,
      stats,
      cards: INITIAL_ACTION_CARDS,
      researchNodes: RESEARCH_TECH_TREE,
      quests: STAKEHOLDER_QUESTS_DATA,
      event: null,
      rolls: {},
    });
    const [key, raw] = [...data][0];
    const save = JSON.parse(raw);
    change?.(save);
    data.set(key, JSON.stringify(save));
    return loadGame()!;
  } finally {
    if (before) Object.defineProperty(global, 'localStorage', before);
    else delete global.localStorage;
  }
}

test('Die Entwicklung übersteht das Speichern, kaputte Werte werden repariert', () => {
  const grid = map();
  const { x, y } = samples.town(grid);
  const load = (growth: unknown) => reload(grid, (save) => (save.grid[y][x].growth = growth)).grid[y][x].growth;
  for (const [value, loaded] of [[42.5, 42.5], [100, 100], [150, 100], [0, undefined], [-5, undefined], ['50', undefined], [null, undefined]])
    expect(load(value), String(value)).toBe(loaded);
});

test('Ältere Spielstände ohne Entwicklung lassen sich laden', () => {
  const saved = reload(map());
  expect(saved).not.toBeNull();
  expect(saved.grid.flat().filter((t) => 'growth' in t)).toEqual([]);
  expect(quarterAccounts(saved.grid, saved.stats).development).toBe(0);
});
