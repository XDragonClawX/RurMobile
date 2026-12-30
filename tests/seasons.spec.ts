import { test, expect, type Page } from '@playwright/test';
import { enter, experienced } from './start';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  viewport: { width: 800, height: 640 },
  reducedMotion: 'reduce',
});

async function start(page: Page, url = 'http://127.0.0.1:3000') {
  await page.goto(url);
  await enter(page);
  await expect(page.locator('.rur-date')).toBeVisible();
  // No climate events
  await page.evaluate(() => {
    Math.random = () => 0.99;
  });
}
async function endRound(page: Page) {
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
}
/** Average colour of the fields, woods and houses west of the river. */
async function colour(page: Page) {
  const shot = await page.screenshot({ clip: { x: 100, y: 250, width: 200, height: 200 } });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return { r, g, b };
  }, shot.toString('base64'));
}

test('Jede Runde zeigt die nächste Jahreszeit an', async ({ page }) => {
  await start(page);
  const date = page.locator('.rur-date strong');
  const banner = page.locator('.rur-season');
  const quarter = () =>
    page.locator('.rur-dial circle').evaluateAll((all) => all.findIndex((c) => c.classList.contains('now')));
  const first = await date.innerText();
  expect(first).toMatch(/^Frühling \d+$/);
  const year = +first.split(' ')[1];
  await expect(banner).toHaveCount(0);
  for (const [i, name] of [
    `Sommer ${year}`,
    `Herbst ${year}`,
    `Winter ${year}`,
    `Frühling ${year + 1}`,
  ].entries()) {
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    await expect(page.getByRole('dialog')).toContainText('jetzt kommt ' + name);
    await expect(banner).toHaveCount(0);
    await page.getByRole('button', { name: 'Weiter' }).click();
    await expect(date).toHaveText(name);
    await expect(banner).toContainText(name);
    expect(await quarter()).toBe((i + 1) % 4);
  }
  await expect(banner).toHaveCount(0, { timeout: 5000 });
});

for (const design of ['morgen', 'atlas', 'premium'])
  test('Die Landschaft wechselt mit der Jahreszeit: ' + design, async ({ page }) => {
    await start(page, 'http://127.0.0.1:3000/?design=' + design);
    const seen = [];
    for (let season = 0; season < 4; season++) {
      if (season) await endRound(page);
      await expect(page.locator('.rur-season')).toHaveCount(0, { timeout: 5000 });
      await page.waitForTimeout(500);
      seen.push(await colour(page));
    }
    const [spring, summer, autumn, winter] = seen;
    const light = (c: typeof spring) => c.r + c.g + c.b;
    const warmth = (c: typeof spring) => c.r - c.g;
    for (const other of [spring, summer, autumn]) {
      expect(light(winter)).toBeGreaterThan(light(other) + 40);
      expect(winter.b - winter.r).toBeGreaterThan(other.b - other.r + 10);
    }
    for (const other of [spring, summer]) expect(warmth(autumn)).toBeGreaterThan(warmth(other) + 8);
    expect(light(spring)).toBeGreaterThan(light(summer));
  });

test('Schneefall nur, wenn Bewegung erwünscht ist', async ({ page }) => {
  await start(page);
  for (let i = 0; i < 3; i++) await endRound(page);
  await expect(page.locator('.rur-date strong')).toContainText('Winter');
  await expect(page.locator('.rur-season')).toHaveCount(0, { timeout: 5000 });
  const clip = { x: 230, y: 230, width: 340, height: 230 };
  const still = await page.screenshot({ clip });
  await page.waitForTimeout(700);
  expect((await page.screenshot({ clip })).equals(still)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForTimeout(700);
  expect((await page.screenshot({ clip })).equals(still)).toBe(false);
});

test('Vignette lässt die Bildmitte unverändert und dunkelt die Ecken leicht ab', async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.addInitScript(() => {
    let seed = 54321;
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  });
  const capture = async (pass: boolean) => {
    await page.goto('http://127.0.0.1:3000/?design=premium' + (pass ? '' : '&view=no-post'));
    await enter(page);
    await expect(page.locator('#rur-3d')).toBeVisible();
    await page.getByTitle('Karte zentrieren').click();
    const shot = await page.screenshot({ path: info.outputPath(pass ? 'final.png' : 'no-post.png') });
    return page.evaluate(async (data) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      function mean(x: number, y: number, w: number, h: number) {
        const pixels = ctx.getImageData(x, y, w, h).data;
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
        return sum / (w * h * 3);
      }
      return [mean(475, 300, 390, 166), mean(0, 68, 100, 14), mean(0, 0, 1366, 58)];
    }, shot.toString('base64'));
  };
  const base = await capture(false);
  const post = await capture(true);
  console.log({ base, post });
  expect(Math.abs(base[0] - post[0])).toBeLessThan(0.2);
  expect(post[1] / base[1]).toBeGreaterThan(0.85);
  expect(post[1] / base[1]).toBeLessThan(0.97);
  expect(post[2]).toBeCloseTo(base[2], 1);
});
