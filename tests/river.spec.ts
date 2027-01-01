import { test, expect } from '@playwright/test';
import { enter, experienced, value } from './start';
import {
  createGrid,
  endTurn,
  initialStats,
  rememberEvent,
  forecast,
  resolveChoice,
  operateDam,
  placementProblem,
  choiceAvailable,
} from '../src/rules';

import { riverFlow } from '../src/river';
import { BUILDINGS_CATALOG, CLIMATE_EVENTS_DATA } from '../src/gameData';
import { FACTORY, reach } from '../src/rurtal';

const polder = BUILDINGS_CATALOG.find((b) => b.id === 'polder')!;
const flood = CLIMATE_EVENTS_DATA.find((e) => e.id === 'hochwasser')!;

test('Regen endet auch ohne Folgeereignis, die Ereignissperre bleibt', () => {
  for (const id of ['hochwasser', 'starkregen_welle']) {
    const wet = rememberEvent(initialStats(), id);
    expect(wet.storm).toBe(true);
    const next = endTurn(createGrid(), wet, []).stats;
    expect(next.storm).toBe(false);
    expect(next.recentEvents).toEqual([id]);
  }
});

test('Polder puffern die Welle und geben gespeichertes Wasser bei Trockenheit ab', () => {
  const grid = createGrid();
  const stats = rememberEvent(initialStats(), 'starkregen_welle');
  const rain = CLIMATE_EVENTS_DATA.find((e) => e.id === 'starkregen_welle')!;
  const exposed = resolveChoice(grid, stats, rain.choices[0]);
  const count = (g: typeof grid) => g.flat().filter((t) => t.flooded).length;
  expect(count(exposed.grid)).toBeGreaterThan(0);
  expect(
    exposed.grid
      .flat()
      .filter((t) => t.flooded)
      .every((t) => t.hasRiverConnection && t.terrain !== 'Water'),
  ).toBe(true);
  expect(count(resolveChoice(grid, stats, rain.choices[1]).grid)).toBe(0);
  grid.flat().find((t) => reach(t.y) === 'Oberlauf' && !placementProblem(t, polder))!.buildingId = 'polder';
  const buffered = resolveChoice(grid, stats, rain.choices[0]);
  expect(count(buffered.grid)).toBeLessThan(count(exposed.grid));
  const settled = endTurn(buffered.grid, buffered.stats, []);
  expect(settled.stats.retention.Oberlauf).toBe(10);
  expect(settled.stats.surge).toBe(0);
  expect(count(settled.grid)).toBe(0);
  const bank = buffered.grid.flat().find((t) => t.flooded)!;
  expect(settled.grid[bank.y][bank.x]).toMatchObject({ moisture: 100, ffh_value: bank.ffh_value });
  expect(settled.report.flooded).toBe(count(buffered.grid));
  const dry = endTurn(settled.grid, { ...settled.stats, season: 2, waterLevel: 65, droughtRounds: 1 }, []);
  expect(dry.report.flooded).toBe(0);
  expect(dry.grid[bank.y][bank.x].ffh_value).toBe(bank.ffh_value);
  expect(dry.report.river.Oberlauf.volume).toBe(72);
  expect(dry.stats.retention.Oberlauf).toBe(3);
});

test('Entnahme und Abgabe ändern den Durchfluss nur ab ihrem Abschnitt', () => {
  const grid = createGrid();
  const stats = { ...initialStats(), waterLevel: 65, droughtRounds: 2 };
  grid[16][5].buildingId = 'intensiv_farm';
  const low = riverFlow(grid, stats);
  const release = riverFlow(grid, operateDam(stats, 'release'));
  expect(low.Mittellauf.volume).toBeLessThan(low.Oberlauf.volume);
  expect(release.Oberlauf).toEqual(low.Oberlauf);
  expect(release.Unterlauf.volume).toBe(low.Unterlauf.volume + 25);
  expect(release.Unterlauf.speed).toBeGreaterThan(low.Unterlauf.speed);
  const after = endTurn(grid, operateDam(stats, 'release'), []);
  expect(after.stats.waterLevel).toBe(68);
  expect(after.stats.releaseBoost).toBe(0);
  expect(riverFlow(grid, after.stats)).toEqual(riverFlow(grid, endTurn(grid, stats, []).stats));
});

test('Nur Uferpolder mit freiem Speicher wirken, nie flussaufwärts', () => {
  const grid = createGrid();
  // A full lake leaves the lower reaches to the polder.
  const stats = { ...rememberEvent(initialStats(), 'hochwasser'), reservoir: 100 };
  const inland = grid.flat().find((t) => !t.hasRiverConnection && t.terrain === 'Wiese')!;
  expect(placementProblem(inland, polder)).toContain('Anschluss');
  inland.buildingId = 'polder'; // legacy save
  expect(choiceAvailable(grid, stats, flood.choices[2])).toBe(false);
  const lower = grid.flat().find((t) => reach(t.y) === 'Unterlauf' && !placementProblem(t, polder))!;
  lower.buildingId = 'polder';
  expect(choiceAvailable(grid, stats, flood.choices[2])).toBe(true);
  const active = resolveChoice(grid, stats, flood.choices[2]);
  const passive = resolveChoice(grid, stats, flood.choices[0]);
  const cells = (g: typeof grid, down: boolean) =>
    g.flat().filter((t) => t.flooded && (reach(t.y) === 'Unterlauf') === down).length;
  expect(cells(active.grid, false)).toBeGreaterThan(0);
  expect(cells(active.grid, false)).toBe(cells(passive.grid, false));
  expect(cells(active.grid, true)).toBeLessThan(cells(passive.grid, true));
  const full = endTurn(active.grid, active.stats, []);
  expect(full.stats.retention.Unterlauf).toBe(10);
  expect(choiceAvailable(grid, full.stats, flood.choices[2])).toBe(false);
  const summer = endTurn(full.grid, full.stats, []);
  expect(summer.report.river.Unterlauf).toMatchObject({ discharge: 2, evaporation: 1 });
  expect(summer.stats.retention.Unterlauf).toBe(7);
  expect(choiceAvailable(grid, summer.stats, flood.choices[2])).toBe(true);
});

test('Beide Dürreereignisse senken bei jeder Antwort den Pegel, Prognose steigt mit der Stufe', () => {
  const grid = createGrid();
  let prev = 0;
  for (const d of ['easy', 'normal', 'hard', 'expert'] as const) {
    const stats = initialStats(d);
    const heat = forecast(grid, stats, [])!.heat;
    expect(heat).toBeGreaterThan(prev);
    prev = heat;
    for (const id of ['duerre', 'sommerduerre']) {
      for (const c of CLIMATE_EVENTS_DATA.find((e) => e.id === id)!.choices) {
        const result = resolveChoice(grid, { ...stats, season: 1 }, c);
        expect(result.stats.droughtRounds).toBeGreaterThan(0);
        expect(result.stats.waterLevel).toBeLessThan(100);
      }
    }
  }
});

test('Flutschäden, Auenbonus und Ernteausfall werden einmal abgerechnet', () => {
  const grid = createGrid();
  const stats = { ...rememberEvent(initialStats(), 'hochwasser'), reservoir: 100 };
  const wave = resolveChoice(grid, stats, flood.choices[0]);
  const habitat = wave.grid.flat().find((t) => t.flooded && t.terrain === 'Auwald')!;
  expect(placementProblem(habitat, polder)).toContain('Hochwasser');
  const first = endTurn(wave.grid, wave.stats, []);
  const { losses } = first.report;
  expect(losses.repairs).toBeGreaterThan(0);
  expect(losses.production).toBeGreaterThan(0);
  expect(losses.acceptance).toBeGreaterThan(0);
  expect(first.stats.citizenAcceptance).toBe(wave.stats.citizenAcceptance - losses.acceptance);
  expect(first.grid[habitat.y][habitat.x].ffh_value).toBe(habitat.ffh_value + 3);
  expect(endTurn(first.grid, first.stats, []).report.losses.cost).toBe(0);
  const safe = resolveChoice(grid, stats, flood.choices[1]);
  expect(safe.grid.flat().some((t) => t.flooded)).toBe(true);
  expect(safe.grid.flat().some((t) => t.flooded && t.terrain === 'Siedlung')).toBe(false);
  const expert = endTurn(wave.grid, { ...wave.stats, difficulty: 'expert' }, []);
  expect(expert.report.losses.cost).toBeGreaterThan(losses.cost);
});

test('Eine Abgabe rettet eine Ernte im Mittellauf, nicht im Oberlauf', () => {
  for (const r of ['Oberlauf', 'Mittellauf']) {
    const grid = createGrid();
    // Without the mill, which would also suffer from low water.
    const dry = { ...initialStats(), paperFactoryMode: 'Stilllegung' as const, waterLevel: 75, droughtRounds: 2 };
    grid.flat().find((t) => reach(t.y) === r && t.terrain === 'Wiese')!.buildingId = 'intensiv_farm';
    const before = endTurn(grid, dry, []);
    const after = endTurn(grid, operateDam(dry, 'release'), []);
    expect(before.report.losses.shortage).toBe(2);
    expect(after.report.losses.shortage).toBe(r === 'Oberlauf' ? 2 : 0);
    expect(after.report.net - before.report.net).toBe(r === 'Oberlauf' ? 1 : 3);
  }
});

test('Schadstofffahne wandert nach Norden, auch wenn die Fabrik schließt', () => {
  const grid = createGrid();
  const first = endTurn(grid, initialStats(), []);
  expect(first.stats.plume.slice(FACTORY.y).some(Boolean)).toBe(false);
  expect(first.stats.plume[FACTORY.y - 3]).toBeGreaterThan(0);
  const closed = { ...first.stats, paperFactoryMode: 'Stilllegung' as const };
  const next = endTurn(first.grid, closed, []);
  const clean = endTurn(first.grid, { ...closed, plume: [] }, []);
  const tile = next.grid[FACTORY.y - 6].find((t) => t.terrain === 'Water')!;
  expect(tile.wrrl_quality).toBeGreaterThan(clean.grid[tile.y][tile.x].wrrl_quality);
  expect(next.stats.plume[FACTORY.y - 1]).toBe(0);
});

test('Niedrigwasser konzentriert Schadstoffe, auch nach Stilllegung', () => {
  const grid = createGrid();
  const tile = grid[FACTORY.y - 4].find((t) => t.terrain === 'Water')!;
  const stats = { ...initialStats(), paperFactoryMode: 'Stilllegung' as const };
  const plume = grid.map((_, y) => (y === tile.y + 1 ? 1 : 0));
  const damage = (waterLevel: number) => {
    const withLoad = endTurn(grid, { ...stats, waterLevel, plume }, []);
    const clean = endTurn(grid, { ...stats, waterLevel }, []);
    return withLoad.grid[tile.y][tile.x].wrrl_quality - clean.grid[tile.y][tile.x].wrrl_quality;
  };
  expect(damage(65)).toBeGreaterThan(damage(100));
});

test('Vorhersage beachtet Jahreszeit, Sperrfrist und das Ende der Partie', () => {
  const grid = createGrid();
  const start = initialStats();
  expect(forecast(grid, start, [])!.heat).toBeGreaterThan(0);
  expect(forecast(grid, start, [])!.rain).toBe(0);
  const autumn = { ...start, season: 1 };
  expect(forecast(grid, autumn, [])!.rain).toBeGreaterThan(0);
  expect(forecast(grid, rememberEvent(autumn, 'starkregen_welle'), [])!.rain).toBe(0);
  expect(forecast(grid, { ...start, year: 2040, season: 3 }, [])).toBeNull();
});

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
  hasTouch: true,
});

for (const [width, height] of [
  [390, 844],
  [1366, 800],
]) {
  test('Hochwasser von der Vorhersage bis zum Rückgang ' + width, async ({ page }, info) => {
    test.setTimeout(60000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    const weather = page.getByTitle('Fluss und Wetter', { exact: true });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const next = async () => {
      await button('Runde beenden').tap();
      await button('Weiter').tap();
    };
    await weather.tap();
    await expect(page.locator('.river-profile')).toContainText('Oberlauf');
    await expect(page.locator('aside.river')).toContainText('Sommer 2026');
    await page.screenshot({ path: info.outputPath('forecast.png') });
    await page.getByTitle('Schließen').tap();
    await page.evaluate(() => {
      Math.random = () => 0.001;
    });
    await next();
    const choice = page.getByRole('button', { name: /Nichts tun/ });
    const count = Number((await choice.innerText()).match(/Überflutete Felder: (\d+)/)?.[1]);
    const cost = Number((await choice.innerText()).match(/Reparaturen: −(\d+)/)?.[1]);
    expect(cost).toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath('choice.png') });
    expect(count).toBeGreaterThan(0);
    await choice.tap();
    const alert = page.locator('.river-alert');
    await expect(alert).toContainText(count + ' Felder');
    await page.screenshot({ path: info.outputPath('flood.png') });
    await alert.tap();
    await expect(page.locator('aside.field')).toContainText('Überflutet');
    await page.getByTitle('Schließen').tap();
    await page.reload();
    await button('Fortsetzen').tap();
    await expect(alert).toContainText(count + ' Felder');
    const budget = async () => parseInt(await value(page, 'Budget').innerText());
    const previous = await budget();
    await page.evaluate(() => {
      Math.random = () => 0.99;
    });
    await next();
    await expect(alert).toBeHidden();
    expect(await budget()).toBe(previous + 9 - cost);
    await page.getByTitle('Rückgängig').tap();
    await expect(alert).toContainText(count + ' Felder');
    expect(errors).toEqual([]);
  });
}
