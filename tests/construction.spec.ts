import { test, expect } from '@playwright/test';
import { enter, experienced, stat, value } from './start';
import { BUILDINGS_CATALOG } from '../src/gameData';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
});
test.setTimeout(120000);
for (const [width, height] of [
  [390, 844],
  [1366, 800],
  [320, 640],
  [740, 360],
]) {
  test('Flussatlas Bauvorschau ' + width, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000');
    await enter(page);
    await expect(page.locator('.game')).toHaveAttribute('data-design', 'premium');
    const build = page.locator('.rur-actions').getByRole('button', { name: 'Bauen' });
    const catalog = page.locator('aside.build');
    const pass = value(page, 'Durchgängigkeit');
    await expect(pass).toContainText('12%');
    await build.click();
    await expect(catalog.locator('img')).toHaveCount(BUILDINGS_CATALOG.length, { timeout: 15000 });
    expect(
      await catalog
        .locator('img')
        .evaluateAll((imgs) => new Set(imgs.map((el) => el.getAttribute('src'))).size),
    ).toBe(BUILDINGS_CATALOG.length);
    await page.screenshot({ path: info.outputPath('catalog.png') });
    for (const item of ['.rur-head', '.rur-foot', '.build section'])
      expect(await page.locator(item).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
        1,
      );
    if (width < 400) {
      // A sheet that starts half open and never hides the measures.
      const high = () => catalog.evaluate((el) => el.clientHeight / el.parentElement!.clientHeight);
      const half = await high();
      if (height > 800) expect(half).toBeLessThan(0.56);
      await catalog.getByTitle('Aufklappen').click();
      expect(await high()).toBeCloseTo(0.88, 1);
      expect(await high()).toBeGreaterThan(half);
      await catalog.getByTitle('Einklappen').click();
      expect(await high()).toBeCloseTo(half, 2);
      await expect(catalog.locator('section')).toBeVisible();
    } else {
      await catalog.getByTitle('Einklappen').click();
      await expect(catalog.locator('section')).toBeHidden();
      await catalog.getByTitle('Aufklappen').click();
    }
    await catalog.getByRole('button', { name: 'Wasser', exact: true }).click();
    await expect(catalog.locator('.rur-row')).toHaveCount(
      BUILDINGS_CATALOG.filter((b) => b.category === 'water').length,
    );
    await catalog.getByLabel('Favorit: fischpass').click();
    await catalog.getByTitle('Schließen').click();
    await build.click();
    const offer = catalog.locator('.rur-row').first();
    await expect(offer).toContainText('Fischpass');
    const price = parseInt(await offer.locator('b').innerText());
    await offer.click();
    await page.getByTitle('Serienbau').click();
    const map = page.locator('canvas[tabindex]');
    await map.hover();
    await page.screenshot({ path: info.outputPath('hover.png') });
    await map.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('12% → 20%');
    await page.screenshot({ path: info.outputPath('confirm.png') });
    await dialog.getByText('Abbrechen').click();
    await expect(pass).toContainText('12%');
    await map.click();
    await dialog.getByText('Errichten').click();
    await expect(pass).toContainText('20%');
    await expect(page.locator('.placing b')).toHaveText(price + 5 + ' €');
    await page.getByTitle('Platzierung abbrechen').click();
    await page.getByTitle('Rückgängig').click();
    await expect(pass).toContainText('12%');
    expect(errors).toEqual([]);
  });
}
test('Das Baumenü lässt sich am Handy aufziehen und wegziehen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  const build = page.locator('.rur-actions').getByRole('button', { name: 'Bauen' });
  const catalog = page.locator('aside.build');
  const height = async () => (await catalog.boundingBox())!.height;
  const pull = async (dy: number) => {
    const grip = (await catalog.locator('header').boundingBox())!;
    await page.mouse.move(grip.x + 200, grip.y + 20);
    await page.mouse.down();
    await page.mouse.move(grip.x + 200, grip.y + 20 + dy, { steps: 4 });
  };
  await build.click();
  const half = await height();
  await pull(-90);
  // The sheet follows before the finger lifts.
  expect(await height()).toBeCloseTo(half + 90, 0);
  await page.mouse.up();
  const tall = await height();
  expect(tall).toBeGreaterThan(half + 150);
  await pull(12);
  await page.mouse.up();
  expect(await height()).toBeCloseTo(tall, 0);
  await pull(120);
  await page.mouse.up();
  expect(await height()).toBeCloseTo(half, 0);
  await pull(120);
  await page.mouse.up();
  await expect(catalog).toHaveCount(0);
  await build.click();
  await catalog.getByTitle('Aufklappen').click();
  await pull(430);
  await page.mouse.up();
  await expect(catalog).toHaveCount(0);
  // Coming back from the map, the chosen filter is in view, though it lies far to the right.
  await build.click();
  await catalog.getByRole('button', { name: 'Tourismus', exact: true }).click();
  await catalog.locator('.rur-row:enabled').first().click();
  await page.locator('.placing button').first().click();
  await expect(catalog.getByRole('button', { name: 'Tourismus', exact: true })).toBeInViewport({
    ratio: 0.99,
  });
});
test('Die Eingabetaste zeigt erst die Vorschau und baut beim zweiten Druck', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page.getByTitle('Missionen').click();
  await page.locator('article').filter({ hasText: 'Mikroschadstoffe drosseln' }).getByRole('button').click();
  const map = page.locator('canvas[tabindex]');
  await map.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('25 € → 19 €');
  await expect(value(page, 'Budget')).toHaveText('25 €');
  await map.press('Enter');
  await expect(value(page, 'Budget')).toHaveText('19 €');
});

test('Der Hinweis zur Durchgängigkeit zählt gebaute Fischpässe', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await expect(stat(page, 'Durchgängigkeit').getByRole('tooltip', { includeHidden: true })).toContainText('0 im Tal');
  await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).click();
  await page.locator('aside.build .rur-row').filter({ hasText: 'Fischpass' }).click();
  // One step to the left of Düren, where the game starts, lies the river.
  const map = page.locator('canvas[tabindex]');
  await map.press('ArrowLeft');
  await map.press('Enter');
  await page.getByRole('button', { name: 'Errichten' }).click();
  await expect(stat(page, 'Durchgängigkeit').getByRole('tooltip', { includeHidden: true })).toContainText('1 im Tal');
});

test('Mission führt ins richtige Flusssegment, Bauen bleibt optional', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page.getByTitle('Missionen').click();
  await page.locator('article').filter({ hasText: 'Mikroschadstoffe drosseln' }).getByRole('button').click();
  await expect(page.locator('.placing')).toContainText('Kläranlagen-Upgrade');
  await page.locator('canvas[tabindex]').press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Kläranlagen-Upgrade');
  await expect(page.getByRole('dialog')).toContainText('25 € → 19 €');
  await page.getByText('Abbrechen').click();
  await expect(value(page, 'Budget')).toHaveText('25 €');
  await page.locator('canvas[tabindex]').press('Enter');
  await page.getByRole('button', { name: 'Errichten' }).click();
  await expect(value(page, 'Budget')).toHaveText('19 €');
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByText('Budget im Detail').click();
  await expect(page.getByText('Einnahmen Basis')).toBeVisible();
});

test.describe('Bauen per Touch', () => {
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('Oberste Flussreihe bleibt auf kleinen Handys erreichbar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).tap();
    await page.locator('aside.build .rur-row').filter({ hasText: 'Fischpass' }).tap();
    const mini = page.locator('.rur-mini');
    await mini.tap({ position: { x: 13, y: 6 } });
    const map = page.locator('canvas[tabindex]');
    const box = (await map.boundingBox())!;
    await map.tap({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(page.getByRole('dialog')).toContainText('Feld 2 / 0');
    await page.getByTitle('Bauplatz zentrieren').tap();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.locator('.placing')).toContainText('Fischpass');
    await expect(value(page, 'Budget')).toHaveText('25 €');
  });

  for (const [width, height] of [[390, 844], [740, 360]]) {
    test('Karte bleibt in der Bauvorschau beweglich ' + width, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await page.goto('http://127.0.0.1:3000/?design=premium');
      await enter(page);
      await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).tap();
      await page.locator('aside.build .rur-row').filter({ hasText: 'Fischpass' }).tap();
      const map = page.locator('canvas[tabindex]');
      const box = (await map.boundingBox())!;
      const preview = page.getByRole('dialog');
      const budget = value(page, 'Budget');
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', xs: number[], y: number) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: xs.map((x, id) => ({ id, x: Math.round(x), y: Math.round(y) })),
        });
      const drag = async (x: number, y: number, dx: number) => {
        await touch('touchStart', [x], y);
        for (let i = 1; i <= 8; i++) await touch('touchMove', [x + dx * i / 8], y);
        await touch('touchEnd', [], y);
      };
      const mid = box.y + box.height / 2;
      await drag(width / 2, mid, 34);
      await expect(preview).toBeHidden();
      await page.getByTitle('Karte zentrieren').tap();
      await map.tap();
      await expect(preview).toContainText('Feld 14 / 17');
      await expect(page.locator('.rur-foot')).toHaveAttribute('inert', '');
      const portrait = height > width;
      if (portrait) {
        await page.getByTitle('Details anzeigen').tap();
        await expect(page.locator('#site-effects')).toBeVisible();
        await page.screenshot({ path: info.outputPath('details.png'), scale: 'css' });
        await page.getByTitle('Details ausblenden').tap();
      }
      // Track the viewport drawn on the minimap even when the controls are compact.
      const viewport = () => page.locator('.rur-mini').evaluate((el: HTMLCanvasElement) => el.toDataURL());
      const initial = await viewport();
      const x = width * (portrait ? 0.5 : 0.27);
      const y = box.y + box.height * (portrait ? 0.38 : 0.5);
      await drag(x, y, -80);
      await expect.poll(viewport).not.toBe(initial);
      await expect(preview).toContainText('Feld 14 / 17');
      const panned = await viewport();
      await touch('touchStart', [x - 30, x + 30], y);
      for (let d = 33; d <= 48; d += 3) await touch('touchMove', [x - d, x + d], y);
      await touch('touchEnd', [], y);
      await expect.poll(viewport).not.toBe(panned);
      await expect(preview).toContainText('Feld 14 / 17');
      await expect(budget).toHaveText('25 €');
      await page.getByTitle('Bauplatz zentrieren').tap();
      // The left neighbour is land. It must disarm the previous purchase.
      await page.touchscreen.tap(x - 104, y);
      await expect(preview).toBeHidden();
      await expect(page.getByRole('status')).toContainText('Geeignet: Gewässer');
      await expect(page.locator('.placing')).toContainText('Fischpass');
      await page.getByTitle('Karte zentrieren').tap();
      await map.tap();
      await drag(x, y, -80);
      await page.touchscreen.tap(x, y);
      await expect(preview).toContainText('Feld 15 / 17');
      await expect(budget).toHaveText('25 €');
      await page.screenshot({ path: info.outputPath('changed.png'), scale: 'css' });
      await preview.getByRole('button', { name: 'Errichten' }).tap();
      await expect(budget).toHaveText('20 €');
      await expect.poll(() => page.evaluate(() => {
        const row = JSON.parse(localStorage.getItem('rurnova-save')!).grid[17];
        return [row[14].buildingId ?? null, row[15].buildingId];
      })).toEqual([null, 'fischpass']);
    });
  }
});

for (const [width, height] of [
  [667, 375],
  [740, 360],
  [844, 390],
])
  test(
    'Das Baumenü lässt im Querformat die halbe Karte frei und zeigt ganze Einträge ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('http://127.0.0.1:3000/?design=premium');
      await enter(page);
      await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).click();
      const catalog = page.locator('aside.build');
      await expect(catalog.locator('img')).toHaveCount(BUILDINGS_CATALOG.length, { timeout: 15000 });
      const map = (await page.locator('.rur-world').boundingBox())!;
      const menu = (await catalog.boundingBox())!;
      expect((menu.width * menu.height) / (map.width * map.height)).toBeLessThan(0.5);
      const list = (await catalog.locator('section').boundingBox())!;
      for (const i of [0, 1]) {
        const row = catalog.locator('.rur-row').nth(i);
        const box = (await row.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(list.y + list.height + 1);
        expect(box.height).toBeGreaterThanOrEqual(44);
        await expect(row.locator('.price b')).toBeInViewport({ ratio: 0.99 });
        // Neither the text nor the price may run under the star.
        const star = (await catalog.locator('.pin svg').nth(i).boundingBox())!;
        for (const part of ['strong', '.gains', '.price']) {
          const text = (await row.locator(part).boundingBox())!;
          const apart = text.x + text.width <= star.x + 1 || text.y >= star.y + star.height - 1;
          expect(apart, part).toBe(true);
        }
      }
      expect(
        await catalog.locator('section').evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    },
  );

for (const [width, height] of [
  [390, 844],
  [667, 375],
  [740, 360],
  [1366, 800],
])
  test('Das Lachsbild füllt die Karte, der Preis hält Abstand zum Namen ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    await page.getByTitle('Missionen').click();
    const salmon = page.locator('.species-card').filter({ hasText: 'Lachs' });
    const card = (await salmon.boundingBox())!;
    const picture = (await salmon.locator('.salmon-cascade svg').boundingBox())!;
    expect(picture.width).toBeGreaterThan(card.width * 0.9);
    expect(picture.width / picture.height).toBeCloseTo(360 / 164, 1);
    await page.getByTitle('Schließen').click();
    await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).click();
    await page.locator('aside.build .rur-row').filter({ hasText: 'Fischpass' }).click();
    const text = await page.locator('.placing button span').evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().right;
    });
    const price = (await page.locator('.placing b').boundingBox())!;
    expect(price.x - text).toBeGreaterThanOrEqual(6);
  });
