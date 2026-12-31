import { test, expect, type Page } from '@playwright/test';
import { designKeys } from '../src/design';
import { BUILDINGS_CATALOG, CLIMATE_EVENTS_DATA } from '../src/gameData';
import { enter, experienced } from './start';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
});
const emoji = /\p{Emoji_Presentation}|\uFE0F/u;

/** The fonts the browser really draws with, not the ones the stylesheet asks for. */
async function drawn(page: Page, selector: string) {
  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  const { root } = await session.send('DOM.getDocument');
  const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
  const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
  return fonts.map((f) => f.familyName.replace(' Variable', '') + (f.isCustomFont ? '' : ' (System)'));
}

/** Continues a saved game in its last quarter, with the goals reached. */
async function lastQuarter(page: Page) {
  await page.evaluate(() => {
    Math.random = () => 0.99;
  });
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('rurnova-save')!);
    for (const t of save.grid.flat())
      if (t.terrain === 'Water') {
        t.wrrl_quality = 1.7;
        if (t.y < 24) t.buildingId = 'sohlgleite';
      }
    Object.assign(save.stats, { year: 2040, round: 60, season: 3, citizenAcceptance: 100, budget: 120 });
    localStorage.setItem('rurnova-save', JSON.stringify(save));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await page.getByRole('button', { name: 'Runde beenden' }).click();
}

for (const design of designKeys)
  test('Eigene Schriften und Platz auf dem kleinsten Handy: ' + design, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const foreign: string[] = [];
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== '127.0.0.1') foreign.push(r.url());
    });
    await page.goto('http://127.0.0.1:3000/?design=' + design);
    await enter(page);
    await page.getByTitle('Missionen').click();
    await page.evaluate(() => document.fonts.ready);
    for (const title of ['.rur-head .rur-brand b', '.rur-sheet h2'])
      expect((await drawn(page, title))[0]).toMatch(/^Vollkorn[^(]*$/);
    for (const text of ['.rur-sheet h3', '.rur-stats b', '.rur-foot nav button', '.rur-sheet p'])
      expect((await drawn(page, text))[0]).toMatch(/^Fira Sans[^(]*$/);
    const head = page.locator('.rur-head');
    const height = (await head.boundingBox())!.height;
    await page.getByTitle('Schließen').click();
    await lastQuarter(page);
    // "Frühling 2041" is the widest date.
    await expect(head).toContainText('Frühling 2041');
    expect((await head.boundingBox())!.height).toBe(height);
    for (const button of await page.locator('.rur-foot button').all())
      expect(await button.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
    expect(foreign).toEqual([]);
  });

test('Knöpfe antworten auf Druck, nichts ist kleiner als 12 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const design of designKeys) {
    await page.goto('http://127.0.0.1:3000/?design=' + design);
    await enter(page);
    const next = page.getByRole('button', { name: 'Runde beenden' });
    const look = () =>
      next.evaluate((el) => [getComputedStyle(el).filter, getComputedStyle(el).transform].join());
    await next.hover();
    const hover = await look();
    await page.mouse.down();
    expect(await look(), design).not.toBe(hover);
    // Letting go beside the button cancels it.
    await page.mouse.move(150, 300);
    await page.mouse.up();
    await expect(page.locator('.rur-date small')).toHaveText('Runde 1 / 60');
    await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).click();
    const small = await page
      .locator('.game *')
      .evaluateAll((all) =>
        all
          .filter(
            (el) =>
              !el.closest('svg') &&
              [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) &&
              parseFloat(getComputedStyle(el).fontSize) < 12,
          )
          .map((el) => el.textContent),
      );
    expect(small, design).toEqual([]);
  }
});

test('Symbole statt Emojis, auch am Spielende', async ({ page }) => {
  for (const e of CLIMATE_EVENTS_DATA)
    for (const text of [e.title, e.description, ...e.choices.flatMap((c) => [c.text, c.effectText])])
      expect(text).not.toMatch(emoji);
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page
    .locator('.rur-actions')
    .getByRole('button', { name: /^Forschung/ })
    .click();
  await expect(page.getByRole('dialog')).toContainText('Erwartete Forschungspunkte');
  expect(await page.locator('body').innerText()).not.toMatch(emoji);
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await lastQuarter(page);
  const end = page.locator('.rur-panel');
  await expect(end.getByRole('heading', { name: 'Renaturierung erfolgreich!' })).toBeVisible();
  expect(await end.innerText()).not.toMatch(emoji);
  await expect(end.getByRole('img', { name: 'erreicht' })).not.toHaveCount(0);
  expect((await end.locator('.lucide-trophy').boundingBox())!.width).toBe(56);
});

test('Jeder Filter im Baumenü hat ein eigenes Symbol', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page
    .locator('.rur-actions')
    .getByRole('button', { name: /^Bauen/ })
    .click();
  const symbols = await page
    .locator('.build-filters button svg')
    .evaluateAll((all) => all.map((s) => s.innerHTML));
  expect(symbols.length).toBe(11);
  expect(new Set(symbols).size).toBe(symbols.length);
});

test('Die Ersatzkarte zeichnet Symbole und Ortsnamen ohne Emojis', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      return type === 'webgl2' ? null : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
    const texts = ((window as unknown as { texts: Set<string> }).texts = new Set());
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text: string, ...rest: [number, number]) {
      texts.add(text);
      return fill.call(this, text, ...rest);
    };
  });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await expect(page.locator('#game-map-canvas')).toBeVisible();
  await page.evaluate(() => {
    Math.random = () => 0.99;
  });
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.evaluate(
    (ids) => {
      const save = JSON.parse(localStorage.getItem('rurnova-save')!);
      save.grid.flat().forEach((t: { buildingId?: string; terrain: string }, i: number) => {
        if (t.terrain !== 'Siedlung' && !t.buildingId) t.buildingId = ids[i % ids.length];
      });
      localStorage.setItem('rurnova-save', JSON.stringify(save));
    },
    BUILDINGS_CATALOG.map((b) => b.id),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await page.getByTitle('Hochwasser').click();
  const texts = () => page.evaluate(() => [...(window as unknown as { texts: Set<string> }).texts]);
  await expect.poll(texts).toContain('Mittel');
  expect((await texts()).filter((t) => emoji.test(t))).toEqual([]);
  await page.getByTitle('Landschaft').click();
});
