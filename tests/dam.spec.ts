import { test, expect } from '@playwright/test';
import { enter, experienced } from './start';
import { BUILDINGS_CATALOG, CLIMATE_EVENTS_DATA } from '../src/gameData';
import {
  createGrid,
  initialStats,
  operateDam,
  endTurn,
  choiceAvailable,
  resolveChoice,
  placementProblem,
} from '../src/rules';
import { DAM, LAKE } from '../src/rurtal';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
  hasTouch: true,
});

test('Obermaubach: Regenraum, Zufluss und eine Entscheidung pro Quartal', () => {
  const grid = createGrid();
  const tile = grid[DAM.y][DAM.x];
  expect(tile).toMatchObject({ terrain: 'Water', buildingId: 'dam' });
  expect(BUILDINGS_CATALOG.every((b) => placementProblem(tile, b))).toBe(true);
  const stats = { ...initialStats(), reservoir: 100 };
  const rain = CLIMATE_EVENTS_DATA.find((e) => e.id === 'starkregen_welle')!.choices.find(
    (c) => c.requiredStorageSpace,
  )!;
  expect(choiceAvailable(grid, stats, rain)).toBe(false);
  expect(operateDam(stats, 'release')).toBe(stats);
  const reserved = operateDam(stats, 'reserve');
  expect(reserved.reservoir).toBe(60);
  expect(operateDam(reserved, 'reserve')).toBe(reserved);
  const next = endTurn(grid, reserved, []).stats;
  expect(next).toMatchObject({ reservoir: 70, damAction: null });
  expect(choiceAvailable(grid, next, rain)).toBe(true);
  const filled = resolveChoice(grid, next, rain);
  expect(filled.stats).toMatchObject({ reservoir: 100, budget: next.budget, waterLevel: 100 });
  expect(filled.grid).toBe(grid);
});

test('Bei Dürre kostet die Pegelstützung Reserve und kann den Seeschutz aufheben', () => {
  const grid = createGrid();
  const dry = { ...initialStats(), waterLevel: 65, droughtRounds: 2 };
  const release = operateDam(dry, 'release');
  expect(release).toMatchObject({ reservoir: 45, waterLevel: 77 });
  expect(operateDam(release, 'release')).toBe(release);
  expect(operateDam(dry, 'reserve')).toBe(dry);
  const normal = endTurn(grid, dry, []);
  const next = endTurn(grid, release, []);
  expect(next.stats.reservoir).toBe(45);
  expect(next.stats.budget).toBe(normal.stats.budget + 1);
  expect(next.grid[LAKE.y][LAKE.x].wrrl_quality).toBeGreaterThan(normal.grid[LAKE.y][LAKE.x].wrrl_quality);
  expect(next.grid[0][2].wrrl_quality).toBe(normal.grid[0][2].wrrl_quality);
  const low = { ...dry, reservoir: 24 };
  expect(operateDam(low, 'release')).toBe(low);
});

for (const [width, height] of [
  [390, 844],
  [1366, 800],
]) {
  test('Staumauer direkt antippen ' + width, async ({ page }, info) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    const dam = page.locator('aside.dam');
    const map = page.locator('canvas[tabindex]');
    const open = async () => {
      await page.getByTitle('Bilanz', { exact: true }).tap();
      await page.getByRole('button', { name: /^Staumauer Obermaubach/ }).tap();
      await expect(dam).toBeVisible();
    };
    await open();
    await page.screenshot({ path: info.outputPath('dam.png') });
    await dam.getByTitle('Schließen').tap();
    await page.screenshot({ path: info.outputPath('map.png') });
    const box = (await map.boundingBox())!;
    const scale = Math.max(box.width / 18, box.height / 12, 46) * 1.35;
    // Hit the right half of the 3D crest, outside the central hex.
    await map.tap({ position: { x: box.width / 2 + 1.25 * scale, y: box.height / 2 + 0.12 * scale } });
    await expect(dam).toContainText('Staumauer Obermaubach');
    await dam.getByRole('button', { name: /Hochwasserraum/ }).tap();
    await expect(dam).toContainText('Hochwasserraum geschaffen');
    await page.getByTitle('Rückgängig').tap();
    await open();
    await expect(dam.locator('.dam-levels')).toContainText('70 %');
    await dam.getByTitle('Schließen').tap();
    await map.tap({ position: { x: box.width / 2 - 0.8 * scale, y: box.height / 2 + 1.2 * scale } });
    await expect(page.locator('aside.field')).toContainText('Stausee Obermaubach');
    await page.getByRole('button', { name: /^Staumauer Obermaubach/ }).tap();
    await dam.getByRole('button', { name: /Hochwasserraum/ }).tap();
    await page.reload();
    await page.getByRole('button', { name: 'Fortsetzen' }).click();
    await open();
    await expect(dam).toContainText('Hochwasserraum geschaffen');
    await expect(dam.locator('.dam-levels')).toContainText('60 %');
    // Simulate a saved game from before the landmark became an interactive building.
    await page.evaluate(({ x, y }) => {
      const save = JSON.parse(localStorage.getItem('rurnova-save')!);
      delete save.stats.reservoir;
      delete save.stats.damAction;
      save.grid[y][x].buildingId = 'fischpass';
      save.grid[y][x].cityName = null;
      localStorage.setItem('rurnova-save', JSON.stringify(save));
    }, DAM);
    await page.reload();
    await page.getByRole('button', { name: 'Fortsetzen' }).click();
    await open();
    await expect(dam.locator('.dam-levels')).toContainText('70 %');
    await dam.getByRole('button', { name: /Hochwasserraum/ }).tap();
    await expect
      .poll(() =>
        page.evaluate(
          ({ x, y }) => JSON.parse(localStorage.getItem('rurnova-save')!).grid[y][x].buildingId,
          DAM,
        ),
      )
      .toBe('fischpass');
  });
}

test('Am Handy sind der freie Regenraum und das Risiko einer Abgabe sichtbar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Math.random = () => 0.99;
  });
  await page.goto('http://127.0.0.1:3000/?design=premium');
  await enter(page);
  await page.getByRole('button', { name: 'Runde beenden' }).tap();
  await page.getByRole('button', { name: 'Weiter' }).tap();
  const resume = async (rain: boolean) => {
    await page.evaluate((rain) => {
      const save = JSON.parse(localStorage.getItem('rurnova-save')!);
      save.event = rain ? 'starkregen_welle' : null;
      Object.assign(save.stats, { reservoir: 70, droughtRounds: rain ? 0 : 2, waterLevel: 65 });
      localStorage.setItem('rurnova-save', JSON.stringify(save));
    }, rain);
    await page.reload();
    await page.getByRole('button', { name: 'Fortsetzen' }).tap();
  };
  await resume(true);
  const catchRain = page.getByRole('button', { name: /Starkregen in Obermaubach/ });
  await expect(catchRain).toContainText('30 % frei');
  await catchRain.tap();
  await page.getByTitle('Bilanz', { exact: true }).tap();
  await expect(page.getByRole('button', { name: /^Staumauer Obermaubach/ })).toContainText('Stausee 100 %');
  await resume(false);
  await page.getByTitle('Bilanz', { exact: true }).tap();
  await page.getByRole('button', { name: /^Staumauer Obermaubach/ }).tap();
  const release = page.getByRole('button', { name: /Wasser abgeben/ });
  await expect(release).toContainText('Dürreschutz des Sees entfällt');
  await release.tap();
  await expect(page.locator('.dam-levels')).toContainText('45 %');
  await expect(page.locator('.dam-levels')).toContainText('77 %');
});
