import { test, expect } from '@playwright/test';
import { enter, experienced, stat } from './start';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  hasTouch: true,
  isMobile: true,
  reducedMotion: 'reduce',
});

for (const [width, height] of [
  [390, 844],
  [320, 640],
  [740, 360],
  [667, 375],
]) {
  test('Mobile Menüs ' + width, async ({ page }, info) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    const map = page.locator('.rur-world');
    const sheet = page.locator('.rur-sheet');
    const close = sheet.getByTitle('Schließen');
    const inspect = async (id: string) => {
      await expect(sheet).toHaveClass(new RegExp(id));
      const b = (await sheet.boundingBox())!;
      const area = (await map.boundingBox())!;
      const covered = (b.width * b.height) / (area.width * area.height);
      expect(covered, id).toBeLessThan(0.49);
      await expect(sheet.getByTitle('Menü vergrößern')).toBeInViewport({ ratio: 0.99 });
      await page.screenshot({ path: info.outputPath(id + '.png') });
      await expect(close).toBeInViewport({ ratio: 0.99 });
      expect(
        await sheet.locator('section').evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    };
    await page.locator('canvas[tabindex]').tap();
    await inspect('field');
    await expect(sheet.getByRole('button', { name: 'Passende Maßnahmen' })).toBeInViewport({ ratio: 0.99 });
    const portrait = height > width;
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (x: number, y: number, dx: number, dy: number) => {
      for (let i = 0; i <= 6; i++)
        await cdp.send('Input.dispatchTouchEvent', {
          type: i === 0 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x: Math.round(x + (i * dx) / 6), y: Math.round(y + (i * dy) / 6) }],
        });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const pull = async (delta: number) => {
      const header = (await sheet.locator('header').boundingBox())!;
      await swipe(header.x + header.width / 2, header.y + 22, portrait ? 0 : delta, portrait ? delta : 0);
    };
    const area = (await map.boundingBox())!;
    const view = () => page.locator('.rur-mini').evaluate((el: HTMLCanvasElement) => el.toDataURL());
    const before = await view();
    await swipe(area.width * (portrait ? 0.48 : 0.28), area.y + 90, 50, 0);
    await expect.poll(view).not.toBe(before);
    await expect(sheet).toContainText('Feld 14 / 17');
    await pull(-80);
    await expect(sheet).toHaveAttribute('data-tall', 'true');
    await pull(70);
    await expect(sheet).toHaveAttribute('data-tall', 'false');
    await pull(70);
    await expect(sheet).toHaveCount(0);
    for (const [name, id] of [
      ['Budget', 'metric'],
      ['Spielregeln', 'help'],
      ['Technologien', 'research'],
      ['Missionen', 'quests'],
      ['Bilanz', 'stats'],
    ]) {
      await (name === 'Budget' ? stat(page, name) : page.getByTitle(name, { exact: true })).tap();
      await inspect(id);
      await sheet.getByTitle('Menü vergrößern').tap();
      await expect(sheet).toHaveAttribute('data-tall', 'true');
      await sheet.locator('section').evaluate((el) => (el.scrollTop = el.scrollHeight));
      await sheet.getByTitle('Menü verkleinern').tap();
      await expect(sheet).toHaveAttribute('data-tall', 'false');
    }
    await sheet.getByRole('button', { name: /^Schoellershammer/ }).tap();
    await inspect('factory');
    await close.tap();
    await page.getByTitle('Hauptmenü').tap();
    await page.screenshot({ path: info.outputPath('pause.png') });
    await page.getByTitle('Menü schließen').tap();
    await page.locator('.rur-actions').getByRole('button', { name: 'Förderung' }).tap();
    await page.screenshot({ path: info.outputPath('action.png') });
    await page.getByRole('button', { name: 'Abbrechen' }).tap();
  });
}
