import { test, expect, type Page } from '@playwright/test';
import { experienced, stat } from './start';
import { BUILDINGS_CATALOG, DIFFICULTIES, getEffectiveCost, INITIAL_ACTION_CARDS } from '../src/gameData';
import { createGrid, initialStats } from '../src/rules';
import type { Difficulty } from '../src/types';

test.use({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
});

const box = (page: Page) => page.getByRole('region', { name: 'Einführung' });
const step = (page: Page, title: string) => expect(box(page).locator('strong')).toHaveText(title);
const next = (page: Page) => box(page).getByRole('button', { name: 'Weiter', exact: true }).click();
const action = (page: Page, name: string) => page.locator('.rur-actions').getByRole('button', { name });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const tip = (page: Page) => page.locator('[data-tour="sohlgleite"] .rur-row');
const guide = (page: Page) => page.getByRole('checkbox', { name: 'Einführung in den ersten Zug' });
async function site(page: Page) {
  const r = (await page.locator('.rur-spot').boundingBox())!;
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
}
async function start(page: Page, width = 1366, height = 800, design = '', roll = 0.99) {
  await page.addInitScript((value) => {
    Math.random = () => value;
    localStorage.setItem('rurnova-intro', 'seen');
  }, roll);
  await page.setViewportSize({ width, height });
  await page.goto('http://127.0.0.1:3000/' + (design && '?design=' + design));
  await press(page, 'Spiel starten');
}

test('Der Tipp ist auf jeder Stufe sofort bezahlbar', () => {
  const tip = BUILDINGS_CATALOG.find((b) => b.id === 'sohlgleite')!;
  const { strength } = INITIAL_ACTION_CARDS.find((c) => c.type === 'BUILD')!;
  const price = getEffectiveCost(tip, strength, [], createGrid());
  expect(tip.researchRequired).toBeFalsy();
  for (const level of Object.keys(DIFFICULTIES) as Difficulty[])
    expect(price, level).toBeLessThanOrEqual(initialStats(level).budget);
});

for (const [width, height, design] of [
  [1366, 800, ''],
  [390, 844, 'bluete'],
  [320, 640, 'chronik'],
  [740, 360, ''],
  [667, 375, 'atlas'],
] as const)
  test('Die Infoboxen führen durch den ersten Zug ' + width, async ({ page }) => {
    // The first quarter then also ends with a climate event.
    await start(page, width, height, design, 0.05);
    /** The box is on screen, hides nothing it talks about and the target can be clicked. */
    const seen = async (title: string) => {
      await step(page, title);
      await expect
        .poll(() =>
          page.evaluate(() => {
            const [b, r] = ['.tour-box', '.tour-ring'].map((s) =>
              document.querySelector(s)!.getBoundingClientRect(),
            );
            const inside =
              b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5;
            const apart =
              b.right <= r.left + 5 ||
              b.left >= r.right - 5 ||
              b.bottom <= r.top + 5 ||
              b.top >= r.bottom - 5;
            return [inside, apart, r.width > 20].join();
          }),
        )
        .toBe('true,true,true');
    };
    await seen('Etappenziel bis 2028');
    await next(page);
    await seen('Budget & Live-Tooltips');
    await expect(box(page)).toContainText('+9 € / Q');
    await next(page);
    await seen('Erste Aktion wählen');
    await action(page, 'Bauen').click();
    await seen('Maßnahme auswählen');
    await expect(box(page)).toContainText('für 3 €');
    await tip(page).click();
    await seen('Bauplatz auf der Karte');
    await page.getByTitle('Platzierung abbrechen').click({ trial: true });
    await site(page);
    await expect(page.locator('dialog[open] .tour-hint')).toContainText('Abbrechen kostet nichts');
    await expect(box(page)).toBeHidden();
    await press(page, 'Errichten');
    await seen('Förderung sichern (optional)');
    await expect(box(page)).toContainText('sofort 3 €');
    await action(page, 'Förderung').click();
    await expect(page.locator('dialog[open] .tour-hint')).toContainText('bei 1 Strich');
    await expect(page.locator('dialog[open]')).toContainText('+3 €');
    await press(page, 'Bestätigen');
    await seen('Forschungspunkte sammeln');
    await expect(box(page)).toContainText('4 Punkte');
    await action(page, 'Forschung').click();
    await expect(page.locator('dialog[open]')).toContainText('+4');
    await press(page, 'Bestätigen');
    await seen('Quartal abschließen');
    await press(page, 'Runde beenden');
    // Exactly the income that the second box announced.
    await expect(page.locator('dialog[open]')).toContainText('+9 €');
    await expect(page.locator('dialog[open] .tour-hint')).toContainText('Quartalswechsel');
    await press(page, 'Weiter');
    await expect(page.locator('dialog[open] .tour-hint')).toContainText('Jede Antwort');
    await page.locator('dialog[open] .rur-row:not(:disabled)').first().click();
    await seen('Erstes Quartal gemeistert!');
    await press(page, 'Weiterspielen');
    await expect(box(page)).toBeHidden();
    // Only once: the next game starts without it.
    await page.reload();
    await press(page, 'Fortsetzen');
    await expect(stat(page, 'Budget')).toBeVisible();
    await expect(box(page)).toBeHidden();
    await page.getByTitle('Hauptmenü').click();
    await press(page, 'Neues Spiel');
    await expect(guide(page)).not.toBeChecked();
  });

test('Abbrechen, Rückgängig und eigene Wege behalten den richtigen Schritt', async ({ page }) => {
  await start(page);
  // Another window hides the box until it is closed again.
  await page.locator('.rur-goal').click();
  await expect(page.locator('.rur-sheet.quests')).toBeVisible();
  await expect(box(page)).toBeHidden();
  await page.getByTitle('Schließen').click();
  await step(page, 'Etappenziel bis 2028');
  await next(page);
  await next(page);
  await action(page, 'Bauen').click();
  await page.locator('.rur-sheet.build').getByTitle('Schließen').click();
  await step(page, 'Erste Aktion wählen');
  // The plants have no weir, so the box must not recommend it there.
  await action(page, 'Pflanzen').click();
  await step(page, 'Maßnahme auswählen');
  await expect(box(page)).not.toContainText('Sohlgleite');
  await action(page, 'Bauen').click();
  await tip(page).click();
  await site(page);
  await press(page, 'Abbrechen');
  await step(page, 'Bauplatz auf der Karte');
  await page.getByTitle('Platzierung abbrechen').click();
  await step(page, 'Erste Aktion wählen');
  await action(page, 'Bauen').click();
  await tip(page).click();
  await site(page);
  await press(page, 'Errichten');
  await step(page, 'Förderung sichern (optional)');
  await page.getByTitle('Rückgängig').click();
  await step(page, 'Erste Aktion wählen');
  // Ending the quarter right away is a complete first turn, too.
  await press(page, 'Runde beenden');
  await press(page, 'Weiter');
  await step(page, 'Erstes Quartal gemeistert!');
});

test('Die Einführung lässt sich beenden und wieder einschalten', async ({ page }) => {
  await start(page);
  await box(page).getByTitle('Einführung beenden').click();
  await expect(box(page)).toBeHidden();
  await action(page, 'Förderung').click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await expect(page.locator('.tour-hint')).toBeHidden();
  await press(page, 'Bestätigen');
  await page.getByTitle('Hauptmenü').click();
  await press(page, 'Neues Spiel');
  await expect(guide(page)).not.toBeChecked();
  await guide(page).check();
  await press(page, 'Spiel starten');
  await step(page, 'Etappenziel bis 2028');
});

test('Wer im ersten Quartal unterbricht, wird danach weitergeführt', async ({ page }) => {
  await start(page);
  await next(page);
  await next(page);
  await action(page, 'Bauen').click();
  await tip(page).click();
  await site(page);
  await press(page, 'Errichten');
  await step(page, 'Förderung sichern (optional)');
  await page.reload();
  await press(page, 'Fortsetzen');
  await next(page);
  await next(page);
  await step(page, 'Förderung sichern (optional)');
});

test('Der erste Zug geht auch nur mit der Tastatur', async ({ page }) => {
  await start(page);
  const enter = () => page.keyboard.press('Enter');
  await expect(box(page).getByRole('button', { name: 'Weiter' })).toBeFocused();
  await enter();
  await step(page, 'Budget & Live-Tooltips');
  await expect(box(page).getByRole('button', { name: 'Weiter' })).toBeFocused();
  await enter();
  await expect(action(page, 'Bauen')).toBeFocused();
  await enter();
  await expect(tip(page)).toBeFocused();
  await enter();
  await step(page, 'Bauplatz auf der Karte');
  await enter();
  await page.getByRole('button', { name: 'Errichten' }).focus();
  await enter();
  await expect(action(page, 'Förderung')).toBeFocused();
  await enter();
  await page.getByRole('button', { name: 'Bestätigen' }).focus();
  await enter();
  await expect(action(page, 'Forschung')).toBeFocused();
  await box(page).getByRole('button', { name: 'Auslassen' }).focus();
  await enter();
  await expect(page.locator('.next')).toBeFocused();
  await enter();
  await page.locator('dialog[open]').getByRole('button', { name: 'Weiter' }).focus();
  await enter();
  await expect(box(page).getByRole('button', { name: 'Weiterspielen' })).toBeFocused();
});

test.describe('Erfahrene', () => {
  test.use({ storageState: experienced });
  test('Wer die Einführung kennt, startet ohne sie', async ({ page }) => {
    await start(page);
    await expect(stat(page, 'Budget')).toBeVisible();
    await expect(box(page)).toBeHidden();
  });
});
