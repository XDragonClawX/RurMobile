import { test, expect } from '@playwright/test';
import { enter, experienced } from './start';
import { BUILDINGS_CATALOG } from '../src/gameData';
import { createGrid, neighbors, placementProblem } from '../src/rules';
import { center, COLS, DAM, FACTORY, LAKE, PLACES, riverAt, ROWS } from '../src/rurtal';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
});

const place = (name: string) => PLACES.find((p) => p.name === name)!;
const bank = (name: string) => {
  const { x, y } = place(name);
  const [cx, cz] = center(x, y);
  return riverAt(cx, cz) > 0 ? 'rechts' : 'links';
};

test('Die Rur fließt ohne Lücke vom Rursee bis hinter Linnich', () => {
  const grid = createGrid();
  const seen = new Set([grid[ROWS - 1].find((t) => t.terrain === 'Water')!]);
  for (const t of seen)
    for (const n of neighbors(grid, t.x, t.y)) if (n.terrain === 'Water') seen.add(n);
  expect(seen.size).toBe(grid.flat().filter((t) => t.terrain === 'Water').length);
  expect([...seen].some((t) => t.y === 0)).toBe(true);
});

test('Die Rur ist überall mindestens zwei Felder breit', () => {
  const grid = createGrid();
  const side = (t: { x: number; y: number }) => Math.sign(riverAt(...(center(t.x, t.y) as [number, number])));
  for (const start of grid.flat()) {
    if (start.terrain === 'Water') continue;
    // Water tiles next to the bank must not touch the opposite bank.
    for (const water of neighbors(grid, start.x, start.y).filter((t) => t.terrain === 'Water'))
      for (const t of neighbors(grid, water.x, water.y))
        if (t.terrain !== 'Water') expect(side(t), `${start.x}/${start.y} und ${t.x}/${t.y}`).toBe(side(start));
  }
});

test('Orte und Fabriken liegen am richtigen Ufer und in der richtigen Reihenfolge', () => {
  for (const name of ['Heimbach', 'Nideggen', 'Kreuzau', 'Schoellershammer', 'Düren', 'Jülich', 'Zuckerfabrik Jülich'])
    expect(bank(name), name).toBe('rechts');
  for (const name of ['Obermaubach', 'Papierfabrik Zerkall', 'Lendersdorf', 'Merken', 'Kirchberg', 'Koslar', 'Linnich'])
    expect(bank(name), name).toBe('links');
  const south = ['Heimbach', 'Nideggen', 'Obermaubach', 'Kreuzau', 'Schoellershammer', 'Düren', 'Jülich', 'Linnich'];
  const rows = south.map((name) => place(name).y);
  expect(rows).toEqual([...rows].sort((a, b) => b - a));
});

test('Jeder Ort steht passend auf der Karte, die Fabrik direkt am Fluss', () => {
  const grid = createGrid();
  expect(new Set(PLACES.map((p) => p.x + ',' + p.y)).size).toBe(PLACES.length);
  for (const p of PLACES) {
    const works = p.works || p.name === 'Schoellershammer';
    const water = [DAM.name, LAKE.name, 'Rursee'].includes(p.name);
    expect(grid[p.y][p.x].terrain, p.name).toBe(water ? 'Water' : works ? 'Gewerbe' : 'Siedlung');
  }
  expect(grid[FACTORY.y][FACTORY.x]).toMatchObject({ cityName: 'Schoellershammer', hasRiverConnection: true });
});

test('Für jede Maßnahme gibt es genug Standorte', () => {
  const tiles = createGrid().flat();
  expect(tiles).toHaveLength(COLS * ROWS);
  for (const b of BUILDINGS_CATALOG)
    expect(tiles.filter((t) => !placementProblem(t, b)).length, b.name).toBeGreaterThan(20);
});

for (const [width, height] of [
  [1366, 800],
  [390, 844],
])
  test('Überblick und Minikarte ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000');
    await enter(page);
    const map = page.locator('canvas[tabindex]');
    const field = page.locator('aside.field');
    const overview = page.getByTitle('Ganzes Tal zeigen');
    // From above, a tap brings the place closer. Only the next one opens the tile.
    await overview.click();
    await map.click();
    await expect(field).toBeHidden();
    await map.click();
    await expect(field).toContainText(/Feld (9|10) \/ (16|17)/);
    await page.getByTitle('Schließen').click();
    const mini = page.getByLabel('Minikarte');
    const box = (await mini.boundingBox())!;
    const { x, y } = place('Obermaubach');
    await mini.click({
      position: {
        x: 6 + ((x + (y % 2) / 2 + 0.5) / (COLS + 0.5)) * (box.width - 12),
        y: 6 + ((y + 0.5) / ROWS) * (box.height - 12),
      },
    });
    await map.click();
    await expect(field).toContainText('Obermaubach');
    // The button also leads back from the overview.
    await page.getByTitle('Schließen').click();
    await overview.click();
    await overview.click();
    await map.click();
    await expect(field).toBeVisible();
  });

test('Kompass und Maßstab entfallen auf Handys im Querformat und bleiben am Rechner', async ({ page }) => {
  await page.addInitScript(() => {
    const labels: string[] = [];
    Object.assign(window, { labels });
    const write = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      labels.push(args[0]);
      write.apply(this, args);
    };
  });
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('http://127.0.0.1:3000/?design=premium');
  await enter(page);
  /** Whether zooming in once draws the compass and the scale. */
  const drawn = async () => {
    await page.evaluate(() => void ((window as Window & { labels?: string[] }).labels!.length = 0));
    await page.getByTitle('Vergrößern').click();
    await page.waitForTimeout(300);
    const labels = await page.evaluate(() => (window as Window & { labels?: string[] }).labels!);
    expect(labels.length).toBeGreaterThan(0);
    return [labels.includes('N'), labels.some((l) => / km$/.test(l))];
  };
  expect(await drawn()).toEqual([true, true]);
  await page.setViewportSize({ width: 844, height: 390 });
  expect(await drawn()).toEqual([false, false]);
  await page.setViewportSize({ width: 1366, height: 800 });
  expect(await drawn()).toEqual([true, true]);
});
