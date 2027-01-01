import { test, expect } from '@playwright/test';
import { enter, experienced, value } from './start';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  hasTouch: true,
  reducedMotion: 'reduce',
});

for (const width of [390, 1366])
  test('Gebäudeverwaltung im Premiumatlas ' + width, async ({ page }, info) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await page.addInitScript(() => {
      Math.random = () => 0.99;
    });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    const button = (name: string | RegExp) =>
      page.getByRole('button', { name, exact: typeof name === 'string' });
    const round = async () => {
      await button('Runde beenden').tap();
      await button('Weiter').tap();
    };
    await round();
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('rurnova-save')!);
      save.stats.budget = 150;
      save.grid[16][15].buildingId = 'wasserkraft';
      localStorage.setItem('rurnova-save', JSON.stringify(save));
    });
    await page.reload();
    await enter(page);
    const map = page.locator('canvas[tabindex]');
    await map.press('ArrowLeft');
    const panel = page.locator('.facility');
    await expect(panel).toContainText('Stufe 1/3');
    const upgrade = panel.getByRole('button', { name: /Ausbauen/ });
    await expect(panel.locator('img')).toBeVisible();
    await page.screenshot({ path: info.outputPath('base.png') });
    await upgrade.tap();
    await expect(panel).toContainText('Stufe 2/3');
    await expect(value(page, 'Budget')).toHaveText('138 €');
    await upgrade.tap();
    await expect(panel).toContainText('Stufe 3/3');
    await page.screenshot({ path: info.outputPath('stage3.png') });
    await expect(value(page, 'Budget')).toHaveText('117 €');
    await button('Pausieren').tap();
    await expect(panel).toContainText('Pausiert');
    await panel.getByRole('button', { name: 'Fortsetzen' }).tap();
    await page.getByTitle('Schließen').tap();
    await round();
    await map.press('Enter');
    await expect(panel).toContainText('5 %');
    await panel.getByRole('button', { name: /Warten/ }).tap();
    await expect(panel).toContainText('0 %');
    await button('Rückbau').tap();
    await button('Zurückbauen').tap();
    await expect(page.locator('aside.build')).toBeVisible();
    await page.getByTitle('Schließen').tap();
    await page.getByTitle('Rückgängig').tap();
    await map.press('Enter');
    await expect(panel).toContainText('Stufe 3/3');
    await page.getByTitle('Schließen').tap();
    await page.getByTitle('Bilanz', { exact: true }).tap();
    await button(/^Staumauer Obermaubach/).tap();
    await upgrade.tap();
    await upgrade.tap();
    await expect(panel).toContainText('Intelligente Steuerung');
    await page.getByTitle('Schließen').tap();
    await page.screenshot({ path: info.outputPath('dam3.png') });
    expect(errors).toEqual([]);
  });
