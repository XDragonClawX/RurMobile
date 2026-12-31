import { test, expect, type Page } from '@playwright/test';
import { enter, experienced } from './start';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  // A player who set the text of the browser to one and a half times the usual size.
  launchOptions: { args: ['--enable-unsafe-swiftshader', '--blink-settings=defaultFontSize=24'] },
  reducedMotion: 'reduce',
});

const sizes = (page: Page) =>
  page
    .locator('.game *')
    .evaluateAll((all) =>
      all
        .filter(
          (el) =>
            !el.closest('svg') &&
            el.checkVisibility({ visibilityProperty: true }) &&
            [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()),
        )
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    );

for (const [width, height] of [
  [390, 844],
  [1366, 800],
])
  test('Die Schrift folgt der Einstellung im Browser ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000');
    expect(Math.min(...(await sizes(page)))).toBeGreaterThanOrEqual(18);
    await enter(page);
    await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).click();
    // Five actions share the width of a phone, so their names stop growing where the next one begins.
    expect(Math.min(...(await sizes(page)))).toBeGreaterThanOrEqual(width < 400 ? 14 : 18);
    for (const bar of ['.rur-head', '.rur-foot'])
      expect(
        await page.locator(bar).evaluate((el) => el.scrollWidth - el.clientWidth),
        bar,
      ).toBeLessThanOrEqual(1);
  });
