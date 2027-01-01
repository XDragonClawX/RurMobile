import { test, expect } from '@playwright/test';
import { enter, experienced, stat } from './start';
import {
  canAccept,
  contracts,
  selectContract,
  type Contract,
  type ContractId,
} from '../src/regional';
import {
  continuityScore,
  createGrid,
  endTurn,
  initialStats,
  LAST_YEAR,
  placementProblem,
  quarterAccounts,
  starCount,
  starWater,
} from '../src/rules';
import { maintenanceCost, runningCost, ageFacility } from '../src/facilities';
import { natureFunding, natureWork, tileQuality, waterFee } from '../src/funding';
import { loadGame, saveGame } from '../src/save';
import {
  BALANCE,
  BUILDINGS_CATALOG,
  DIFFICULTIES,
  INITIAL_ACTION_CARDS,
  RESEARCH_TECH_TREE,
  STAKEHOLDER_QUESTS_DATA,
} from '../src/gameData';
import { DAM, FACTORY, reach, type Reach } from '../src/rurtal';
import type { Difficulty, GameStats, TileData } from '../src/types';

// Only the one test with a page needs a browser.
test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  viewport: { width: 800, height: 640 },
  reducedMotion: 'reduce',
});

const map = () => createGrid(() => 0.5);
const rich = (over: Partial<GameStats> = {}): GameStats => ({ ...initialStats(), budget: 200, ...over });
const contract = (id: ContractId) => contracts.find((c) => c.id === id)!;

function site(grid: TileData[][], id: string) {
  if (id === 'dam') return grid[DAM.y][DAM.x];
  const building = BUILDINGS_CATALOG.find((b) => b.id === id)!;
  const tile = grid.flat().find((t) => t.y > 3 && !placementProblem(t, building));
  if (!tile) throw new Error('Kein geeigneter Bauplatz: ' + id);
  return tile;
}
function place(grid: TileData[][], id: string, extra: Partial<TileData> = {}) {
  const tile = site(grid, id);
  return Object.assign(tile, { buildingId: id, ...extra });
}
const setWater = (grid: TileData[][], wrrl: number) =>
  grid.flat().filter((t) => t.terrain === 'Water').forEach((t) => (t.wrrl_quality = wrrl));

// ── Regionale Aufträge ──

/** `good` fulfils the goal every quarter, otherwise the same valley misses it. */
const scenarios: Record<ContractId, { progress: () => number[]; grid: (good: boolean) => TileData[][] }> = {
  flood: {
    progress: () => Array.from({ length: contract('flood').target }, (_, i) => i + 1),
    grid: (good) => {
      const grid = map();
      place(grid, 'polder', { paused: !good });
      return grid;
    },
  },
  clean: {
    progress: () => [1, 2],
    grid: (good) => {
      const grid = map();
      Object.assign(grid[FACTORY.y - 1][0], { buildingId: 'klaerwerk_upgrade', level: 3, paused: !good });
      return grid;
    },
  },
  farm: {
    // Only the two summers count.
    progress: () => [0, 1, 1, 1, 1, 2],
    grid: (good) => {
      const grid = map();
      place(grid, 'intensiv_farm', { paused: !good });
      return grid;
    },
  },
  fish: {
    progress: () => [continuityScore(scenarios.fish.grid(true))],
    grid: (good) => {
      const grid = map();
      const water = grid.flat().filter((t) => t.terrain === 'Water' && !t.buildingId);
      let n = 0;
      while (continuityScore(grid) < contract('fish').target) water[n++].buildingId = 'sohlgleite';
      if (!good) water[n - 1].buildingId = null;
      return grid;
    },
  },
  visit: {
    progress: () => [1, 2, 3, 4],
    grid: (good) => {
      const grid = map();
      setWater(grid, good ? 1 : 5);
      place(grid, 'besucherzentrum');
      return grid;
    },
  },
};

/** Plays the same valley for some quarters, so that only the contract differs between two runs. */
function play(grid: TileData[][], stats: GameStats, quarters: number) {
  return Array.from({ length: quarters }, () => {
    const turn = endTurn(grid, stats, []);
    stats = turn.stats;
    return turn;
  });
}

for (const c of contracts) {
  test(`Auftrag ${c.name}: Fortschritt und Belohnung genau einmal`, () => {
    const grid = scenarios[c.id].grid(true);
    const expected = scenarios[c.id].progress();
    const accepted = selectContract(rich(), c.id);
    expect(accepted.region?.active).toEqual({ id: c.id, start: 1, progress: 0 });
    const quarters = expected.length + 2;
    const turns = play(grid, accepted, quarters);
    const plain = play(grid, rich(), quarters);

    expect(turns.slice(0, expected.length).map((t) => t.report.order?.progress)).toEqual(expected);
    turns.forEach((turn, i) => {
      const won = i >= expected.length - 1;
      expect(turn.report.order?.won ?? false).toBe(i === expected.length - 1);
      expect(turn.stats.budget - plain[i].stats.budget).toBe(won ? c.budget : 0);
      expect(turn.stats.researchPoints - plain[i].stats.researchPoints).toBe(won ? c.research : 0);
    });
    const end = turns.at(-1)!.stats;
    expect(end.region).toEqual({ done: [c.id] });
    expect(canAccept(end, c)).toBe(false);
    expect(selectContract(end, c.id)).toBe(end);
  });

  test(`Auftrag ${c.name}: Fristablauf ohne Belohnung`, () => {
    const grid = scenarios[c.id].grid(false);
    const turns = play(grid, selectContract(rich(), c.id), c.duration);
    const plain = play(grid, rich(), c.duration);

    expect(turns.map((t) => t.report.order?.expired)).toEqual(turns.map((_, i) => i === c.duration - 1));
    expect(turns.some((t) => t.report.order?.won)).toBe(false);
    const end = turns.at(-1)!.stats;
    expect(end.region).toEqual({ done: [] });
    expect(end.budget).toBe(plain.at(-1)!.stats.budget);
    expect(end.researchPoints).toBe(plain.at(-1)!.stats.researchPoints);
    expect(canAccept(end, c)).toBe(true);
  });
}

test('Hochwasserauftrag zählt Quartale in Folge, nur überflutete Wohngebiete setzen zurück', () => {
  const grid = scenarios.flood.grid(true);
  const before = play(grid, selectContract(rich(), 'flood'), 3).at(-1)!.stats;
  const flooded = (terrain: TileData['terrain']) => {
    const next = grid.map((row) => row.map((t) => ({ ...t })));
    next.flat().find((t) => t.terrain === terrain && t.hasRiverConnection && !t.buildingId)!.flooded = true;
    return endTurn(next, before, []);
  };
  expect(flooded('Wiese').report.order?.progress).toBe(4);
  const reset = flooded('Siedlung');
  expect(reset.report.order?.progress).toBe(0);
  expect(endTurn(grid, reset.stats, []).report.order?.progress).toBe(1);
});

test('Nur ein Auftrag läuft; Aufgeben verwirft den Fortschritt', () => {
  const grid = scenarios.flood.grid(true);
  const running = play(grid, selectContract(rich(), 'flood'), 3).at(-1)!.stats;
  for (const c of contracts) expect(canAccept(running, c), c.id).toBe(false);
  expect(selectContract(running, 'clean')).toBe(running);

  const dropped = selectContract(running, null);
  expect(dropped.region).toEqual({ done: [] });
  expect(selectContract(dropped, 'flood').region?.active).toEqual({ id: 'flood', start: dropped.round, progress: 0 });
});

test('Kurz vor Ende 2040 werden Aufträge mit zu wenig Zeit abgelehnt', () => {
  /** Stats with `left` quarters to play, the present one included. */
  const withLeft = (left: number) =>
    rich({ year: LAST_YEAR - Math.floor((left - 1) / 4), season: 3 - ((left - 1) % 4), round: 61 - left });
  /** What the goal needs at least, counted from the present season. */
  const enough = (c: Contract, left: number, season: number) => {
    if (c.id === 'fish') return left >= 1;
    if (c.id !== 'farm') return left >= c.target;
    const summers = Array.from({ length: Math.min(left, c.duration) }, (_, q) => (season + q) % 4).filter((s) => s === 1);
    return summers.length >= c.target;
  };
  for (const c of contracts)
    for (let left = 1; left <= 14; left++) {
      const stats = withLeft(left);
      expect(canAccept(stats, c), `${c.id}, ${left} Quartale`).toBe(enough(c, left, stats.season));
    }
});

test('Landwirtschaft sichern: auch Weiden zählen, überflutete Höfe und knappes Wasser nicht', () => {
  const summer = (id: string, over: Partial<GameStats> = {}, flooded = false) => {
    const grid = map();
    place(grid, id, { flooded });
    const stats = selectContract(rich({ season: 1, ...over }), 'farm');
    return endTurn(grid, stats, []).report.order?.progress;
  };
  for (const id of ['intensiv_farm', 'extensive_weide']) {
    expect(summer(id), id).toBe(1);
    expect(summer(id, {}, true), id).toBe(0);
    expect(summer(id, { waterLevel: BALANCE.weather.lowWater - 10 }), id).toBe(0);
    expect(summer(id, { season: 0 }), id).toBe(0);
  }
});

// ── Sterne ──

test('Der dritte Stern verlangt auf Schwer mehr und auf Experte weniger Gewässergüte', () => {
  const normal = BALANCE.stars.three.water;
  expect(DIFFICULTIES.hard.starWater).toBeGreaterThan(normal);
  expect(DIFFICULTIES.expert.starWater).toBeLessThan(normal);
  const grid = map();
  const water = grid.flat().filter((t) => t.terrain === 'Water' && !t.buildingId);
  for (let n = 0; continuityScore(grid) < BALANCE.stages.at(-1)!.goals.continuity; n++) water[n].buildingId = 'sohlgleite';
  const quests = STAKEHOLDER_QUESTS_DATA.map((q, i) =>
    i < BALANCE.stars.three.quests ? { ...q, status: 'completed' as const } : q,
  );
  const stars = (difficulty: Difficulty, quality: number) => {
    setWater(grid, (125 - quality) / 25);
    return starCount(grid, { ...initialStats(difficulty), citizenAcceptance: 100 }, quests);
  };
  for (const difficulty of Object.keys(DIFFICULTIES) as Difficulty[]) {
    const needed = DIFFICULTIES[difficulty].starWater ?? normal;
    expect(starWater(difficulty)).toBe(needed);
    expect(stars(difficulty, needed), difficulty).toBe(3);
    expect(stars(difficulty, needed - 1), difficulty).toBe(2);
  }
});

// ── Finanzen ──

/** Every line of the quarterly account, and every kind of money at once. */
function busyQuarter() {
  const grid = scenarios.visit.grid(true);
  natureWork.slice(0, BALANCE.nature.kinds).forEach((id) => {
    grid.flat().find((t) => t.terrain !== 'Water' && !t.buildingId && reach(t.y) === 'Oberlauf')!.buildingId = id;
  });
  grid[DAM.y][DAM.x].level = 2;
  const worn = place(grid, 'intensiv_farm', { level: 3, wear: 95 });
  grid[FACTORY.y - 1][0] = { ...grid[FACTORY.y - 1][0], buildingId: 'klaerwerk_upgrade', level: 2 };
  // Grown towns pay as well.
  grid.flat().filter((t) => t.terrain === 'Siedlung' && !t.buildingId).forEach((t) => (t.growth = 100));
  const order = { done: [], active: { id: 'visit' as const, start: 1, progress: contract('visit').target - 1 } };
  return { grid, worn, stats: rich({ region: order, serviceReserve: 0, citizenAcceptance: 30, year: 2027 }) };
}

test('Die Posten des Quartalsberichts ergeben zusammen den Saldo', () => {
  const { grid, stats } = busyQuarter();
  const { report, stats: after } = endTurn(grid, stats, []);
  for (const line of [report.nature, report.drinking, report.development, report.subsidy, report.service, report.upkeep, report.protest])
    expect(line).toBeGreaterThan(0);
  expect(report.order?.budget).toBeGreaterThan(0);
  const sum =
    report.baseIncome + report.mode.roundIncome + report.measures + report.subsidy + report.nature + report.drinking + report.development +
    report.order!.budget - report.upkeep - report.service - report.protest - report.irrigationCost - report.losses.cost;
  expect(report.net).toBe(sum);
  expect(after.budget).toBe(stats.budget + report.net);
});

/** Memory storage in place of the browser's. */
function stored(grid: TileData[][], stats: GameStats, change?: (data: any) => void) {
  const data = new Map<string, string>();
  const global = globalThis as any;
  const before = Object.getOwnPropertyDescriptor(global, 'localStorage');
  Object.defineProperty(global, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
      removeItem: (k: string) => data.delete(k),
    },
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
    if (change) {
      const save = JSON.parse(raw);
      change(save);
      data.set(key, JSON.stringify(save));
    }
    return { key, raw: data.get(key)!, loaded: loadGame() };
  } finally {
    if (before) Object.defineProperty(global, 'localStorage', before);
    else delete global.localStorage;
  }
}

test('Die Zeilen der Budgetübersicht ergeben die Summe, auch mit Förderung und Trinkwassergeld', async ({ page }) => {
  const { grid, stats } = busyQuarter();
  const { key, raw } = stored(grid, stats);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, raw]);
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await stat(page, 'Budget').click();
  const total = page.locator('.rur-line').filter({ hasText: 'Zusammen' });
  await expect(total).toBeVisible();
  const amounts = (await page.locator('.rur-line').filter({ hasText: '€' }).allInnerTexts()).map((text) => ({
    text,
    value: Number(text.match(/([+−-]?)\s*(\d+)\s*€/)!.slice(1).join('').replace('−', '-')),
  }));
  const lines = amounts.filter((a) => !a.text.startsWith('Zusammen'));
  const shown = amounts.find((a) => a.text.startsWith('Zusammen'))!.value;
  expect(lines.reduce((sum, a) => sum + a.value, 0), lines.map((a) => a.text.replace('\n', ' ')).join(', ')).toBe(shown);
});

// ── Automatische Wartung ──

function wornFarm(extra: Partial<TileData> = {}) {
  const grid = map();
  const tile = place(grid, 'intensiv_farm', { level: 3, wear: 95, ...extra });
  return { grid, tile };
}

test('Automatische Wartung zahlt genau die Wartungskosten, solange die Rücklage bleibt', () => {
  for (const wear of [95, 100]) {
    const { grid, tile } = wornFarm({ wear });
    const stats = rich({ budget: 20 });
    const manual = endTurn(grid, stats, []);
    const cost = maintenanceCost(ageFacility(tile));
    const limit = manual.stats.budget - cost;
    const paid = endTurn(grid, { ...stats, serviceReserve: limit }, []);
    expect(paid.report.service).toBe(cost);
    expect(paid.report.net).toBe(manual.report.net - cost);
    expect(paid.stats.budget).toBe(limit);
    expect(paid.grid[tile.y][tile.x].wear).toBe(0);

    const short = endTurn(grid, { ...stats, serviceReserve: limit + 1 }, []);
    expect(short.report.service).toBe(0);
    expect(short.stats.budget).toBe(manual.stats.budget);
    expect(short.grid[tile.y][tile.x].wear).toBe(100);
  }
});

test('Keine Wartung für pausierte Anlagen oder ohne Auftrag, das Budget wird nie negativ', () => {
  const paused = wornFarm({ wear: 100, paused: true });
  expect(endTurn(paused.grid, rich({ serviceReserve: 0 }), []).report.service).toBe(0);

  const off = wornFarm();
  const manual = endTurn(off.grid, rich(), []);
  expect(manual.report.service).toBe(0);
  expect(manual.grid[off.tile.y][off.tile.x].wear).toBe(100);

  const poor = endTurn(off.grid, rich({ budget: 0, serviceReserve: 0, paperFactoryMode: 'Stilllegung' }), []);
  expect(poor.stats.budget).toBeGreaterThanOrEqual(0);
  expect(poor.report.service).toBeLessThanOrEqual(Math.max(0, poor.report.net + poor.report.service));
});

test('Reicht das Geld nur für eine Anlage, wird nur eine gewartet', () => {
  const { grid, tile } = wornFarm();
  place(grid, 'besucherzentrum', { level: 2, wear: 95 });
  const stats = rich({ budget: 20 });
  const manual = endTurn(grid, stats, []);
  const cost = maintenanceCost(ageFacility(tile));
  const turn = endTurn(grid, { ...stats, serviceReserve: manual.stats.budget - cost }, []);
  expect(turn.report.service).toBe(cost);
  expect(turn.grid.flat().filter((t) => t.wear === 100)).toHaveLength(1);
});

// ── Betriebskosten und Zuschüsse ──

test('Staumauer kostet im Winter den Grundbetrag und je Eingriff 1 € mehr', () => {
  for (const level of [1, 2, 3] as const)
    for (const season of [0, 1, 2, 3])
      for (const damAction of [null, 'release', 'reserve'] as const) {
        const dam = { ...map()[DAM.y][DAM.x], level };
        const expected = level === 1 ? 0 : (season === 3 ? level - 1 : 0) + (damAction ? 1 : 0);
        expect(runningCost(dam, { season, damAction }), `${level}/${season}/${damAction}`).toBe(expected);
      }
});

test('Polder: auf Stufe 2 jedes zweite Betriebsquartal 1 €, auf Stufe 3 jedes Quartal', () => {
  for (const level of [2, 3] as const) {
    let tile: TileData = { ...site(map(), 'polder'), buildingId: 'polder', level, wear: 0 };
    const costs = Array.from({ length: 8 }, () => {
      const cost = runningCost(tile, initialStats());
      tile = ageFacility(tile);
      return cost;
    });
    expect(costs).toEqual(level === 2 ? [1, 0, 1, 0, 1, 0, 1, 0] : Array(8).fill(1));
  }
});

/** A plant below the factory and a pulse of pollution just upstream of it. */
function plantBelow(load: number, paused = false) {
  const grid = map();
  const plant = place(grid, 'klaerwerk_upgrade', { level: 2, paused });
  const plume = Array<number>(grid.length).fill(0);
  plume[plant.y + 1] = load;
  return { grid, plant, stats: rich({ plume, paperFactoryMode: 'Stilllegung' }) };
}

test('Das Klärwerk wird nur erstattet, wenn es mindestens 0,05 herausfiltert', () => {
  const cases = [0, 0.02, 0.05, 0.1, 0.5].map((load) => {
    const { grid, plant, stats } = plantBelow(load);
    const { filtered, subsidy } = quarterAccounts(grid, stats);
    const amount = filtered.get(plant) ?? 0;
    expect(subsidy, String(load)).toBe(amount >= 0.05 ? runningCost(plant, stats) : 0);
    return amount;
  });
  expect(cases.some((a) => a > 0 && a < 0.05)).toBe(true);
  expect(cases.some((a) => a >= 0.05)).toBe(true);
});

test('Klärwerk: Flussfelder direkt flussabwärts erholen sich, wenn Fracht ankommt', () => {
  const quarter = (load: number, paused: boolean) => {
    const { grid, plant, stats } = plantBelow(load, paused);
    setWater(grid, 3);
    const next = endTurn(grid, stats, []).grid;
    return next
      .slice(Math.max(0, plant.y - BALANCE.plant.rows), plant.y)
      .map((row) => row.filter((t) => t.terrain === 'Water' && !t.buildingId));
  };
  const cleaned = quarter(1, false);
  const dirty = quarter(1, true);
  expect(cleaned).toHaveLength(BALANCE.plant.rows);
  cleaned.forEach((row, y) => {
    expect(row.length).toBeGreaterThan(0);
    row.forEach((t, i) =>
      expect(dirty[y][i].wrrl_quality - t.wrrl_quality).toBeGreaterThanOrEqual(BALANCE.plant.recovery * 2 - 1e-9),
    );
  });
  // Without any load there is nothing to recover from.
  expect(quarter(0, false).flat().map((t) => t.wrrl_quality)).toEqual(quarter(0, true).flat().map((t) => t.wrrl_quality));
});

// ── Verschleißwarnung ──

test('Ausgebaute Anlagen erreichen 85 und 95 % Verschleiß einzeln vor 100 %', () => {
  for (const id of ['intensiv_farm', 'wasserkraft', 'besucherzentrum', 'polder', 'klaerwerk_upgrade', 'dam']) {
    let grid = map();
    const { x, y } = place(grid, id, { level: 2, wear: 0 });
    let stats = rich();
    const wear = Array.from({ length: 22 }, () => {
      const turn = endTurn(grid, stats, []);
      ({ grid, stats } = turn);
      return grid[y][x].wear!;
    });
    const at = [85, 95, 100].map((w) => wear.indexOf(w));
    expect(at[0], id).toBeGreaterThanOrEqual(0);
    expect(at[1], id).toBeGreaterThan(at[0]);
    expect(at[2], id).toBeGreaterThan(at[1]);
  }
});

// ── Förderung ──

const free = (grid: TileData[][], r: Reach) =>
  grid.flat().filter((t) => reach(t.y) === r && t.terrain !== 'Water' && !t.buildingId);
/** A valley with `kinds` nature measures in the upper reach and the given water quality. */
function green(kinds: number, quality: number = BALANCE.nature.quality) {
  const grid = map();
  setWater(grid, (125 - quality) / 25);
  natureWork.slice(0, kinds).forEach((id, i) => (free(grid, 'Oberlauf')[0].buildingId = id));
  return grid;
}
const funded = (grid: TileData[][]) => natureFunding(grid).find((f) => f.reach === 'Oberlauf')!.amount;

test('Umweltförderung: Schwellen für Vielfalt und Güte, gedeckelt', () => {
  const { kinds, quality, most } = BALANCE.nature;
  expect(natureWork.length).toBeGreaterThanOrEqual(kinds + most);
  const table = [
    [kinds - 1, quality, 0],
    [kinds, quality, 1],
    [kinds + 1, quality, Math.min(most, 2)],
    [kinds + most - 1, quality, most],
    [kinds + most, quality, most],
    [kinds, quality - 1, 0],
    [kinds, quality + 1, 1],
  ];
  for (const [n, q, amount] of table) expect(funded(green(n, q)), `${n} Arten, ${q} %`).toBe(amount);
  expect(tileQuality(green(0).flat().filter((t) => t.terrain === 'Water'))).toBe(quality);

  // The same measure twice is still one kind.
  const twice = green(kinds - 1);
  free(twice, 'Oberlauf')[0].buildingId = natureWork[0];
  expect(funded(twice)).toBe(0);
});

test('Umweltförderung: nur ein arbeitender Hof im selben Abschnitt sperrt sie', () => {
  const farm = (r: Reach, paused: boolean) => {
    const grid = green(BALANCE.nature.kinds);
    Object.assign(free(grid, r)[0], { buildingId: 'intensiv_farm', paused });
    return funded(grid);
  };
  expect(farm('Oberlauf', false)).toBe(0);
  expect(farm('Oberlauf', true)).toBe(1);
  expect(farm('Mittellauf', false)).toBe(1);
});

test('Trinkwassergeld nur mit ausgebauter Staumauer und genug Wasser', () => {
  const { drinking, fee } = BALANCE.dam;
  for (const level of [1, 2, 3]) {
    expect(waterFee(level, { reservoir: drinking - 1 })).toBe(0);
    expect(waterFee(level, { reservoir: drinking })).toBe(fee[level - 1]);
    expect(waterFee(level, { reservoir: 100 })).toBe(fee[level - 1]);
  }
  expect(fee[0]).toBe(0);
  expect(fee[1]).toBeGreaterThan(0);
});

test('Förderung und Trinkwassergeld landen im Budget', () => {
  const quarter = (quality: number, level: 1 | 2, reservoir: number) => {
    const grid = green(BALANCE.nature.kinds, quality);
    grid[DAM.y][DAM.x].level = level;
    return endTurn(grid, rich({ reservoir }), []);
  };
  const { quality } = BALANCE.nature;
  const { drinking, fee } = BALANCE.dam;
  const none = quarter(quality - 1, 2, drinking - 1);
  const both = quarter(quality, 2, drinking);
  expect(both.report).toMatchObject({ nature: 1, drinking: fee[1] });
  expect(both.stats.budget - none.stats.budget).toBe(1 + fee[1]);
  expect(quarter(quality - 1, 1, drinking).report.drinking).toBe(0);
  // A dam worn down to base performance earns nothing.
  const worn = green(0);
  Object.assign(worn[DAM.y][DAM.x], { level: 2, wear: 100 });
  expect(endTurn(worn, rich({ reservoir: drinking }), []).report.drinking).toBe(0);
});

// ── Spielstände ──

test('Speichern behält Auftrag, Wartungsrücklage und gutgeschriebene Punkte', () => {
  const grid = map();
  const centre = place(grid, 'besucherzentrum', { level: 2, creditedBonus: 7 });
  const region = { done: ['fish' as const], active: { id: 'flood' as const, start: 3, progress: 2 } };
  const { loaded } = stored(grid, rich({ round: 6, region, serviceReserve: 12 }));
  expect(loaded?.stats.region).toEqual(region);
  expect(loaded?.stats.serviceReserve).toBe(12);
  expect(loaded?.grid[centre.y][centre.x].creditedBonus).toBe(7);
});

test('Kaputte Werte zu Auftrag, Rücklage und Punkten werden beim Laden repariert', () => {
  const grid = map();
  const centre = place(grid, 'besucherzentrum', { level: 2 });
  const stats = rich({ round: 6 });
  const load = (region: unknown, reserve?: unknown, bonus?: unknown) =>
    stored(grid, stats, (save) => {
      Object.assign(save.stats, { region, serviceReserve: reserve });
      save.grid[centre.y][centre.x].creditedBonus = bonus;
      save.grid[0][0].creditedBonus = 5;
    }).loaded!;
  const active = { id: 'flood', start: 3, progress: 2 };

  const regions: [unknown, unknown][] = [
    [{ done: 'x' }, { done: [] }],
    [{ done: ['nix', 'fish', 'fish'], active: { ...active, id: 'nix' } }, { done: ['fish'] }],
    [{ done: ['flood'], active }, { done: ['flood'] }],
    [{ done: [], active: { ...active, start: 7 } }, { done: [] }],
    [{ done: [], active: { ...active, start: 0 } }, { done: [] }],
    [{ done: [], active: { ...active, start: '3' } }, { done: [] }],
    // Its time is long over.
    [{ done: [], active: { id: 'clean', start: -20, progress: 1 } }, { done: [] }],
    [{ done: [], active: { ...active, progress: contract('flood').target } }, { done: [], active: { ...active, progress: 0 } }],
    [{ done: [], active: { ...active, progress: -1 } }, { done: [], active: { ...active, progress: 0 } }],
  ];
  for (const [broken, repaired] of regions)
    expect(load(broken).stats.region, JSON.stringify(broken)).toEqual(repaired);

  for (const [broken, repaired] of [[999, 50], [-3, 0], [7.4, 7], ['12', undefined], [null, undefined]])
    expect(load(undefined, broken).stats.serviceReserve, String(broken)).toBe(repaired);

  for (const [broken, repaired] of [[999, 12], [-1, 0], ['7', undefined]]) {
    const loaded = load(undefined, undefined, broken);
    expect(loaded.grid[centre.y][centre.x].creditedBonus, String(broken)).toBe(repaired);
    expect(loaded.grid[0][0].creditedBonus).toBeUndefined();
  }
});
