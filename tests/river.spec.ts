import { test, expect } from '@playwright/test';
import { enter, experienced } from './start';
import {
  createGrid,
  endTurn,
  initialStats,
  rememberEvent,
  forecast,
  resolveChoice,
  operateDam,
} from '../src/rules';

import { riverFlow } from '../src/river';
import { CLIMATE_EVENTS_DATA } from '../src/gameData';
import { FACTORY } from '../src/rurtal';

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
  grid[24][8].buildingId = 'polder';
  const buffered = resolveChoice(grid, stats, rain.choices[0]);
  expect(count(buffered.grid)).toBeLessThan(count(exposed.grid));
  const settled = endTurn(buffered.grid, buffered.stats, []);
  expect(settled.stats.retention.Oberlauf).toBe(10);
  expect(settled.stats.surge).toBe(0);
  expect(count(settled.grid)).toBe(0);
  const bank = buffered.grid.flat().find((t) => t.flooded && t.ffh_value >= 2)!;
  expect(settled.grid[bank.y][bank.x]).toMatchObject({ moisture: 100, ffh_value: bank.ffh_value - 2 });
  expect(settled.report.flooded).toBe(count(buffered.grid));
  const dry = endTurn(settled.grid, { ...settled.stats, waterLevel: 65, droughtRounds: 1 }, []);
  expect(dry.report.flooded).toBe(0);
  expect(dry.grid[bank.y][bank.x].ffh_value).toBe(bank.ffh_value - 2);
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
  expect(release.Unterlauf.volume).toBe(low.Unterlauf.volume + 12);
  expect(release.Unterlauf.speed).toBeGreaterThan(low.Unterlauf.speed);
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
    await page.evaluate(() => {
      Math.random = () => 0.99;
    });
    await next();
    await expect(alert).toBeHidden();
    await page.getByTitle('Rückgängig').tap();
    await expect(alert).toContainText(count + ' Felder');
    expect(errors).toEqual([]);
  });
}
