import { test, expect, type Page } from '@playwright/test';
import { createGrid } from '../src/rules';
import { SCENES, valleys } from '../src/story';

test.use({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
});

const intro = (page: Page) => page.getByRole('dialog', { name: 'Vorgeschichte' });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const guide = (page: Page) => page.getByRole('checkbox', { name: 'Einführung in den ersten Zug' });
const text = (page: Page, i: number) =>
  expect(intro(page).locator('[aria-live] p')).toHaveText(SCENES[i].text);
/** The frame on the small map tells what the camera sees. */
const watchCamera = (page: Page) =>
  page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.strokeRect;
    CanvasRenderingContext2D.prototype.strokeRect = function (...frame) {
      if (this.canvas.className === 'rur-mini') Object.assign(window, { frame });
      return draw.apply(this, frame);
    };
  });
const camera = (page: Page) =>
  page.evaluate(() => (window as unknown as { frame: number[] }).frame.map(Math.round));

test('Die Täler der Geschichte lassen die Karte des Spiels unberührt', () => {
  const grid = createGrid(() => 0.5);
  const before = JSON.stringify(grid);
  const { today, past, flood } = valleys(grid);
  expect(JSON.stringify(today)).toBe(before);
  const count = (g: typeof grid, terrain: string) => g.flat().filter((t) => t.terrain === terrain).length;
  expect(count(past, 'Gewerbe')).toBe(0);
  expect(past.flat().filter((t) => t.buildingId)).toEqual([]);
  expect(count(flood, 'Water')).toBeGreaterThan(count(today, 'Water'));
  for (const name of ['Düren', 'Jülich', 'Linnich', 'Heimbach'])
    for (const valley of [past, flood]) {
      const town = valley.flat().find((t) => t.cityName === name);
      expect(town?.terrain, name).toBe('Siedlung');
    }
  // Every row of the old river touches the next one.
  const rows = past.map((row) => row.filter((t) => t.terrain === 'Water').map((t) => t.x));
  for (let y = 1; y < rows.length; y++)
    expect(rows[y].some((x) => rows[y - 1].some((n) => n === x || n === x + (y % 2 ? 1 : -1)))).toBe(true);
});

for (const [width, height, design] of [
  [1366, 800, 'premium'],
  [390, 844, 'morgen'],
  [320, 640, 'chronik'],
  [667, 375, 'bluete'],
] as const)
  test('Die Vorgeschichte führt in den ersten Zug ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000/?design=' + design);
    await press(page, 'Spiel starten');
    const next = intro(page).locator('.rur-primary');
    await expect(next).toBeFocused();
    const place = await next.evaluate((b) => b.getBoundingClientRect().bottom);
    for (let i = 0; i < SCENES.length; i++) {
      await text(page, i);
      const box = (await intro(page).locator('section').boundingBox())!;
      expect(box.y).toBeGreaterThan(height * 0.25);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const part of await intro(page).locator('section, footer, footer button').all())
        expect(await part.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      // One line of text in the button.
      expect(await next.evaluate((b) => b.clientHeight)).toBeLessThan(52);
      expect(await next.evaluate((b) => b.getBoundingClientRect().bottom)).toBe(place);
      await page.keyboard.press('Enter');
    }
    await expect(intro(page)).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Einführung' })).toBeVisible();
    // It is told once. The introduction is offered until it has been completed.
    await page.reload();
    await press(page, 'Spiel starten');
    await expect(page.getByRole('region', { name: 'Einführung' })).toBeVisible();
    await expect(intro(page)).toHaveCount(0);
  });

test('Zurückblättern und Überspringen', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000');
  await guide(page).uncheck();
  await press(page, 'Spiel starten');
  await expect(intro(page).getByTitle('Zurück')).toHaveCount(0);
  await press(page, 'Weiter');
  await text(page, 1);
  await intro(page).getByTitle('Zurück').click();
  await text(page, 0);
  await expect(intro(page).locator('.rur-primary')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await text(page, 2);
  await page.keyboard.press('Escape');
  await expect(intro(page)).toHaveCount(0);
  // Without the introduction the first quarter begins right away.
  await expect(page.getByRole('region', { name: 'Einführung' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Runde beenden' })).toBeVisible();
});

test('Aus dem Menü lässt sich die Vorgeschichte jederzeit wieder ansehen', async ({ page }) => {
  await watchCamera(page);
  await page.goto('http://127.0.0.1:3000');
  await press(page, 'Experte');
  await press(page, 'Vorgeschichte');
  await press(page, 'Überspringen');
  // Back in the menu, with the level that was chosen before.
  await expect(page.getByRole('button', { name: 'Vorgeschichte' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Experte' })).toHaveAttribute('aria-pressed', 'true');
  await guide(page).uncheck();
  await press(page, 'Spiel starten');
  await expect(intro(page)).toHaveCount(0);

  await page.evaluate(() => {
    Math.random = () => 0.99;
  });
  await press(page, 'Runde beenden');
  await press(page, 'Weiter');
  await page.getByTitle('Vergrößern').click();
  await page.getByTitle('Hauptmenü').click();
  const before = await camera(page);
  const save = await page.evaluate(() => localStorage.getItem('rurnova-save'));
  await press(page, 'Vorgeschichte');
  expect(await camera(page)).not.toEqual(before);
  for (let i = 1; i < SCENES.length; i++) await press(page, 'Weiter');
  await press(page, 'Zum Menü');
  await expect(page.getByRole('button', { name: 'Fortsetzen' })).toBeVisible();
  expect(await camera(page)).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('rurnova-save'))).toBe(save);
});

test.describe('Mit Bewegung', () => {
  test.use({ reducedMotion: 'no-preference', viewport: { width: 390, height: 600 } });
  test('Die Kamera fliegt von Ort zu Ort und danach zurück', async ({ page }) => {
    await watchCamera(page);
    await page.goto('http://127.0.0.1:3000');
    await guide(page).uncheck();
    const start = await camera(page);
    await press(page, 'Spiel starten');
    /** Waits until the camera stands still and returns every height it was seen at. */
    const land = async () => {
      const seen: number[] = [];
      await expect
        .poll(async () => seen.push((await camera(page))[1]) > 3 && new Set(seen.slice(-4)).size === 1, {
          intervals: [120],
          timeout: 20000,
        })
        .toBe(true);
      return seen;
    };
    const south = await land();
    expect(south.at(-1)).toBeGreaterThan(start[1]);
    // It passes places on the way instead of jumping.
    expect(new Set(south).size).toBeGreaterThan(3);
    await press(page, 'Überspringen');
    await land();
    const back = await camera(page);
    await page.getByTitle('Karte zentrieren').click();
    expect(back).toEqual(await camera(page));
  });
});

test('Ohne WebGL wird die Geschichte vor der Ersatzkarte erzählt', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      return type === 'webgl2' ? null : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  await page.goto('http://127.0.0.1:3000');
  await expect(page.locator('#game-map-canvas')).toBeVisible();
  await press(page, 'Spiel starten');
  for (let i = 0; i < SCENES.length; i++) {
    await text(page, i);
    await intro(page).locator('.rur-primary').click();
  }
  await expect(page.getByRole('region', { name: 'Einführung' })).toBeVisible();
});
