import { test, expect } from '@playwright/test';
import { enter, experienced } from './start';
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
    const pass = page.getByTitle('Durchgängigkeit', { exact: true });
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
test('Mission führt ins richtige Flusssegment, Bauen bleibt optional', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page.getByTitle('Missionen').click();
  await page.locator('article').filter({ hasText: 'Mikroschadstoffe drosseln' }).getByRole('button').click();
  await expect(page.locator('.placing')).toContainText('Kläranlagen-Upgrade');
  await page.locator('canvas[tabindex]').press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Kläranlagen-Upgrade');
  await expect(page.getByRole('dialog')).toContainText('25 € → 17 €');
  await page.getByText('Abbrechen').click();
  await expect(page.getByTitle('Budget').locator('b')).toHaveText('25 €');
  await page.locator('canvas[tabindex]').press('Enter');
  await page.getByRole('button', { name: 'Errichten' }).click();
  await expect(page.getByTitle('Budget').locator('b')).toHaveText('17 €');
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByText('Budget im Detail').click();
  await expect(page.getByText('Einnahmen Basis')).toBeVisible();
});
