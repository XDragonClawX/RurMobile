import { test, expect, type Page } from '@playwright/test';
import { enter, experienced, stat, value } from './start';
import { BUILDINGS_CATALOG, DIFFICULTIES } from '../src/gameData';
import {
  createGrid,
  helps,
  highlights,
  initialStats,
  continuityScore,
  placementProblem,
  preview,
} from '../src/rules';
import type { TileData } from '../src/types';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
});

test('Filter und Kacheltexte stimmen mit den Spielregeln überein', () => {
  const grid = createGrid(() => 0.5);
  const stats = initialStats();
  // Sum instead of the rounded score, so that a single tile already shows.
  const river = (g: TileData[][]) =>
    g.flat().reduce((sum, t) => sum + (t.terrain === 'Water' ? t.wrrl_quality : 0), 0);
  for (const b of BUILDINGS_CATALOG)
    for (const terrain of b.allowedTerrain ?? []) {
      const tile = grid.flat().find((t) => t.terrain === terrain && !placementProblem(t, b))!;
      const { next, changes } = preview(grid, stats, [], tile, b, 1);
      const text = highlights(b, grid, tile).join(' ');
      const where = b.id + ' auf ' + terrain;
      expect(helps(b, 'water', tile), where).toBe(river(next) < river(grid) - 1e-9);
      expect(helps(b, 'continuity', tile), where).toBe(continuityScore(next) > continuityScore(grid));
      const gain = changes.citizenAcceptance - stats.citizenAcceptance;
      expect(helps(b, 'acceptance', tile), where).toBe(gain > 0);
      if (text.includes('Akzeptanz')) expect(text, where).toContain('Akzeptanz +' + gain);
      if (text.includes('Erneuerbare'))
        expect(text, where).toContain('Erneuerbare +' + (changes.renewableEnergy - stats.renewableEnergy));
      if (text.includes('CO₂'))
        expect(text, where).toContain('−' + (stats.co2Footprint - changes.co2Footprint) + ' t');
      if (river(next) > river(grid) + 1e-9) expect(text, where).toContain('Gewässergüte sinkt');
      expect(text, where).not.toBe('');
    }
});

async function start(page: Page, width: number, height: number, design = '') {
  await page.setViewportSize({ width, height });
  await page.goto('http://127.0.0.1:3000/' + (design && '?design=' + design));
  await enter(page);
  await expect(page.locator('#rur-3d')).toBeVisible();
}
const action = (page: Page, name: string) => page.locator('.rur-actions').getByRole('button', { name });

for (const [width, height] of [
  [390, 844],
  [1366, 800],
])
  test('Vom Feld direkt bauen ' + width, async ({ page }) => {
    await start(page, width, height);
    const map = page.locator('canvas[tabindex]');
    const sheet = page.locator('.rur-sheet');
    const tiles = page.locator('.blueprint');
    await page.waitForTimeout(500);
    await map.click();
    await expect(sheet.locator('h2')).toHaveText('Gewässer');
    const place = (await sheet.innerText()).match(/Feld \d+ \/ \d+/)![0];
    await page.getByRole('button', { name: 'Passende Maßnahmen' }).click();
    await expect(page.locator('.site')).toContainText(place);
    await expect(tiles).toHaveCount(
      BUILDINGS_CATALOG.filter((b) => b.allowedTerrain?.includes('Water')).length,
    );
    await page.getByRole('button', { name: 'Durchgängigkeit', exact: true }).last().click();
    await expect(tiles).toHaveCount(3);
    const pass = tiles.filter({ hasText: 'Fischpass' });
    await expect(pass).toContainText('Durchgängigkeit +8');
    await expect(pass.locator('s')).toHaveText('7 €');
    await expect(pass.locator('b')).toHaveText('5 €');
    await pass.locator('.rur-row').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Standort: ' + place);

    // Cancelling leads back to the same list.
    await dialog.getByText('Abbrechen').click();
    await page.locator('.placing button').first().click();
    await expect(page.locator('.site')).toContainText(place);
    await tiles.filter({ hasText: 'Fischpass' }).locator('.rur-row').click();
    await dialog.getByText('Errichten').click();
    await expect(value(page, 'Budget')).toHaveText('20 €');
    await expect(value(page, 'Durchgängigkeit')).toHaveText('20%');
    await expect(page.locator('.placing')).toHaveCount(0);

    // The bar opens the whole catalogue again.
    await action(page, 'Bauen').click();
    await expect(page.locator('.site')).toHaveCount(0);
    await expect(tiles).toHaveCount(BUILDINGS_CATALOG.length);
  });

test('Escape schließt Menüs, Platzierung und nur den Neigungsregler', async ({ page }) => {
  await start(page, 1366, 800);
  const sheet = page.locator('.rur-sheet');
  for (const name of ['Bilanz', 'Missionen', 'Technologien']) {
    await page.getByTitle(name, { exact: true }).click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  }
  await action(page, 'Bauen').click();
  await page.getByTitle('Karte neigen').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.locator('.rur-tilt')).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await page.locator('.blueprint .rur-row').first().click();
  await expect(page.locator('.placing')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.placing')).toHaveCount(0);
});

for (const [width, height] of [
  [1366, 800],
  [390, 844],
  [320, 640],
  [667, 375],
  [740, 360],
])
  test('Etappe und beschriftete Kartenwerkzeuge ' + width, async ({ page }) => {
    await start(page, width, height);
    const stage = page.locator('.rur-goal');
    await expect(stage).toHaveText(/Etappe 1 bis 2028/);
    await expect(page.locator('.rur-tools.layers button[aria-pressed]')).toHaveText(['Karte', 'Güte', 'Biotop', 'Flut']);
    const feedback = page.locator('.rur-tools.layers').getByTitle('Feedback geben');
    if (height > 520) await expect(feedback).toBeVisible();
    else await expect(feedback).toBeHidden();
    await expect(page.locator('.rur-tools.zoom button')).toHaveText(['Tal', 'Neigen', '', 'Mitte', '']);
    const map = (await page.locator('.rur-world').boundingBox())!;
    const parts = await Promise.all(
      ['.rur-goal', '.rur-tools.layers', '.rur-tools.zoom'].map((s) => page.locator(s).boundingBox()),
    );
    for (const part of parts) {
      expect(part!.y).toBeGreaterThanOrEqual(map.y);
      expect(part!.y + part!.height).toBeLessThanOrEqual(map.y + map.height);
    }
    expect(parts[0]!.height).toBeGreaterThanOrEqual(43.5);
    expect(parts[0]!.y + parts[0]!.height).toBeLessThanOrEqual(parts[1]!.y);
    for (const button of await page.locator('.rur-tools button:visible').all()) {
      const { width: w, height: h } = (await button.boundingBox())!;
      expect(Math.min(w, h)).toBeGreaterThanOrEqual(43.5);
      expect(await button.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
    }
    // The header names the goals once, the missions show them in full.
    await stage.click();
    await expect(page.locator('.rur-sheet.quests .rur-bar').first()).toBeVisible();
  });

test('Kopfzeile passt in jede Fensterbreite', async ({ page }) => {
  await start(page, 1440, 800);
  for (const width of [900, 1000, 1051, 1100, 1231, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const wide = await page.locator('.rur-head').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(wide, String(width)).toBeLessThanOrEqual(0);
  }
});

for (const design of ['premium', 'atlas', 'morgen', 'chronik', 'bluete'])
  test('Offener Aktionsknopf bleibt lesbar: ' + design, async ({ page }) => {
    await start(page, 1366, 800, design);
    for (const name of ['Bauen', 'Pflanzen', 'Wasser']) {
      const button = action(page, name);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await page.mouse.move(5, 300);
      const contrast = await button.evaluate((el) => {
        const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
        const light = (color: string) => {
          canvas.fillStyle = color;
          canvas.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) =>
            v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
          );
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const back = light(getComputedStyle(el).backgroundColor);
        const ratio = (color: string) =>
          (Math.max(back, light(color)) + 0.05) / (Math.min(back, light(color)) + 0.05);
        return {
          text: ratio(getComputedStyle(el.querySelector('span')!).color),
          icon: ratio(getComputedStyle(el.querySelector('svg')!).stroke),
        };
      });
      expect(contrast.text, name).toBeGreaterThan(4.5);
      expect(contrast.icon, name).toBeGreaterThan(3);
    }
  });

for (const [width, height] of [
  [390, 844],
  [320, 640],
  [667, 375],
  [740, 360],
])
  test('Tippflächen sind groß genug ' + width, async ({ page }) => {
    await start(page, width, height);
    await action(page, 'Bauen').click();
    const small = await page.locator('.game button').evaluateAll((all) =>
      all
        .map((el) => ({ name: el.getAttribute('title') || el.textContent, box: el.getBoundingClientRect() }))
        .filter(({ box }) => box.width && (box.width < 43.5 || box.height < 43.5))
        .map(({ name }) => name),
    );
    expect(small).toEqual([]);
    expect(await page.locator('.rur-options').evaluate((el) => (el as HTMLElement).offsetTop)).toBeLessThan(
      20,
    );
  });

const sheet = (page: Page) => page.locator('.rur-sheet');

test('Kopfwerte erklären sich und führen zu passenden Maßnahmen', async ({ page }) => {
  await start(page, 1366, 800);
  for (const [name, button, count] of [
    ['Gewässergüte', 'Maßnahmen für die Güte', BUILDINGS_CATALOG.filter((b) => helps(b, 'water')).length],
    ['Durchgängigkeit', 'Maßnahmen für Fische', 3],
    ['Akzeptanz', 'Maßnahmen für Akzeptanz', BUILDINGS_CATALOG.filter((b) => helps(b, 'acceptance')).length],
    [
      'Biodiversität',
      'Maßnahmen für die Natur',
      BUILDINGS_CATALOG.filter((b) => b.category === 'ecology').length,
    ],
    ['Budget', 'Maßnahmen mit Einnahmen', BUILDINGS_CATALOG.filter((b) => helps(b, 'income')).length],
  ] as const) {
    await stat(page, name).click();
    await expect(sheet(page).locator('h2')).toHaveText(name);
    await expect(stat(page, name)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: button }).click();
    await expect(page.locator('.blueprint')).toHaveCount(count);
  }
  // A second tap closes the explanation again.
  await stat(page, 'Budget').click();
  await stat(page, 'Budget').click();
  await expect(sheet(page)).toHaveCount(0);
});

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [740, 360],
  [1366, 800],
])
  test('Der Dürre-Hinweis verdeckt nichts, und das Budget nennt die Bewässerung ' + width, async ({ page }) => {
    await page.addInitScript(() => {
      Math.random = () => 0.99;
    });
    await start(page, width, height);
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    await page.getByRole('button', { name: 'Weiter' }).click();
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('rurnova-save')!);
      Object.assign(save.stats, { droughtRounds: 3, waterLevel: 65 });
      localStorage.setItem('rurnova-save', JSON.stringify(save));
    });
    await page.reload();
    await page.getByRole('button', { name: 'Fortsetzen' }).click();
    const notice = page.locator('.rur-drought');
    await expect(notice).toContainText('Pegel 65 %');
    const covered = await notice.evaluate((el) => {
      const a = el.getBoundingClientRect();
      const others = document.querySelectorAll('.rur-goal, .rur-mini, .rur-tools, .rur-head, .rur-foot');
      return [...others]
        .filter((other) => {
          const b = other.getBoundingClientRect();
          return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        })
        .map((other) => other.className);
    });
    expect(covered).toEqual([]);
    await stat(page, 'Budget').click();
    await expect(sheet(page).locator('.rur-line', { hasText: 'Bewässerung' })).toContainText('−1 €');
    // The paper mill earns 2 € less at low water.
    await expect(sheet(page).locator('.rur-line', { hasText: 'Ausfälle' })).toContainText('−2 €');
    await expect(sheet(page).locator('.rur-line', { hasText: 'Zusammen' })).toContainText('+6 €');
  });

test('Die Vorschau für Budget und Güte trifft ein', async ({ page }) => {
  // No event, so that only the quarter itself changes the values.
  await page.addInitScript(() => {
    Math.random = () => 0.99;
  });
  await start(page, 1366, 800);
  await stat(page, 'Gewässergüte').click();
  const water = (await sheet(page).innerText()).match(/→ (\d+) %/)![1];
  await stat(page, 'Budget').click();
  const net = +(await sheet(page).locator('.rur-line', { hasText: 'Zusammen' }).innerText()).match(
    /\+(\d+) €/,
  )![1];
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(value(page, 'Budget')).toHaveText(25 + net + ' €');
  await expect(value(page, 'Gewässergüte')).toHaveText(water + '%');
});

for (const [width, height] of [
  [390, 844],
  [320, 640],
  [667, 375],
  [740, 360],
])
  test('Zielbalken in der Kopfzeile ' + width, async ({ page }) => {
    await start(page, width, height);
    const bars = page.locator('.rur-stats .progress');
    await expect(bars).toHaveCount(3);
    for (const bar of await bars.all()) await expect(bar).toBeVisible();
    const share = (name: string) =>
      stat(page, name)
        .locator('.progress')
        .evaluate(
          (el) => el.firstElementChild!.getBoundingClientRect().width / el.getBoundingClientRect().width,
        );
    expect(await share('Akzeptanz')).toBeCloseTo(1, 1);
    expect(await share('Durchgängigkeit')).toBeCloseTo(12 / 36, 1);
    await expect(stat(page, 'Akzeptanz')).toHaveAttribute('aria-label', /Ziel 50% erreicht/);
    await expect(stat(page, 'Durchgängigkeit')).toHaveAttribute('aria-label', /Ziel 36%$/);
    // The bar may not run through the number.
    const clear = await stat(page, 'Durchgängigkeit').evaluate(
      (el) =>
        el.querySelector('.progress')!.getBoundingClientRect().top -
        el.querySelector('b')!.getBoundingClientRect().bottom,
    );
    expect(clear).toBeGreaterThanOrEqual(0);
  });

test('Fabrik und Technologien zeigen, was möglich ist', async ({ page }) => {
  await start(page, 390, 844);
  await page.locator('.rur-foot').getByTitle('Technologien').click();
  const stage = (i: number) => page.locator('.stage[data-stage="' + i + '"]');
  // Three points at the start: nothing is affordable yet.
  await expect(stage(0)).toHaveCount(0);
  await expect(stage(1).locator('.technology')).toHaveCount(4);
  await expect(stage(1)).toContainText('Noch 2 Punkte');
  await expect(stage(2).locator('.technology')).toHaveCount(4);

  await page.locator('.rur-foot').getByTitle('Bilanz').click();
  await expect(page.getByRole('button', { name: /^Umrüstung/ })).toHaveCount(0);
  await sheet(page)
    .getByRole('button', { name: /^Schoellershammer/ })
    .click();
  await expect(page.getByRole('button', { name: /^Vollbetrieb/ })).toContainText('Läuft gerade');
  await expect(page.getByRole('button', { name: /^Renaturierung/ })).toBeDisabled();
  await page.getByRole('button', { name: /^Umrüstung/ }).click();
  await expect(sheet(page)).toContainText('in 2 Quartalen möglich');

  await page.locator('.rur-foot').getByTitle('Technologien').click();
  await stage(0)
    .getByRole('button', { name: /^Sohlgleiten-Technologie/ })
    .click();
  await expect(stage(3)).toContainText('Sohlgleiten-Technologie');
  await expect(stage(0)).toHaveCount(0);
});

const menu = (page: Page) => page.getByRole('dialog', { name: 'RurNova' });
const logo = (page: Page) => page.getByTitle('Hauptmenü');
const round = (page: Page) => page.locator('.rur-date small');
async function endRound(page: Page) {
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
}
const calm = (page: Page) =>
  page.addInitScript(() => {
    Math.random = () => 0.99;
  });

test('Das Hauptmenü begrüßt beim Start und öffnet sich über das Logo', async ({ page }) => {
  await calm(page);
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('http://127.0.0.1:3000/');
  await expect(menu(page)).toBeVisible();
  await expect(page.locator('.rur-foot')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Fortsetzen' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Neues Spiel' })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator('.rur-foot')).toBeVisible();

  await endRound(page);
  await page.locator('.rur-foot').getByTitle('Bilanz').click();
  // The lettering is part of the button, not just the sign.
  await logo(page).getByText('RurNova').click();
  await expect(menu(page)).toContainText('Runde 2 / 60');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(logo(page)).toBeFocused();
  await expect(round(page)).toHaveText('Runde 2 / 60');
  await expect(page.getByTitle('Rückgängig')).toBeEnabled();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(round(page)).toHaveText('Runde 2 / 60');
  await logo(page).click();
  await page.getByTitle('Menü schließen').click();
  await expect(menu(page)).toHaveCount(0);
});

test('Neues Spiel aus dem Menü lässt sich bis zum ersten Zug zurücknehmen', async ({ page }) => {
  await calm(page);
  await start(page, 1366, 800);
  await endRound(page);
  await logo(page).click();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(round(page)).toHaveText('Runde 1 / 60');
  await expect(value(page, 'Budget')).toHaveText('25 €');
  await expect(page.getByTitle('Rückgängig')).toBeDisabled();
  // Closing keeps the new game, continuing brings the old one back.
  await logo(page).click();
  await expect(menu(page)).toContainText('Runde 2 / 60');
  await page.keyboard.press('Escape');
  await expect(round(page)).toHaveText('Runde 1 / 60');
  await logo(page).click();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(round(page)).toHaveText('Runde 2 / 60');
  await expect(value(page, 'Budget')).toHaveText('34 €');

  // After a move, the new game takes the place of the old one.
  await endRound(page);
  await logo(page).click();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await endRound(page);
  await logo(page).click();
  await expect(menu(page)).toContainText('Runde 2 / 60');
});

test('Eine nicht gespeicherte Partie wird nur nach Rückfrage verworfen', async ({ page }) => {
  await calm(page);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('voll', 'QuotaExceededError');
    };
  });
  await start(page, 1366, 800);
  await endRound(page);
  await logo(page).click();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await expect(menu(page)).toContainText('nicht gespeichert und geht dabei verloren');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Fortsetzen' })).toBeFocused();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(round(page)).toHaveText('Runde 1 / 60');
});

test('Regeln und Design im Hauptmenü', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/');
  await page.getByRole('button', { name: 'Spielregeln' }).click();
  // Topics to open, with the aim of the game first. The logo stays on the first page.
  const text = (words: string) => menu(page).getByText(words);
  await expect(menu(page).getByRole('heading')).toHaveText('Spielregeln');
  await expect(text('Du hast 60 Quartale Zeit')).toBeVisible();
  await expect(text('Flussfelder ohne Maßnahme')).toBeHidden();
  await menu(page).getByText('Der Fluss unter Druck').click();
  await expect(text('Flussfelder ohne Maßnahme')).toBeVisible();
  // The way back stays in reach at the end of the page.
  await menu(page).locator('summary').last().click();
  await page.locator('.menu-panel').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(page.getByRole('button', { name: 'Zurück' })).toBeInViewport({ ratio: 1 });
  // Escape goes back one step before it leaves the menu.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.getByRole('button', { name: 'Rurchronik' }).click();
  await expect(page.locator('.game')).toHaveAttribute('data-design', 'chronik');
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByRole('button', { name: 'Spiel starten' })).toBeFocused();
});

for (const [width, height] of [
  [1366, 800],
  [390, 844],
  [320, 640],
  [667, 375],
  [740, 360],
])
  test('Hauptmenü und Logo passen auf den Bildschirm ' + width, async ({ page }) => {
    await calm(page);
    await start(page, width, height);
    await endRound(page);
    const sign = (await logo(page).boundingBox())!;
    expect(Math.min(sign.width, sign.height)).toBeGreaterThanOrEqual(43.5);
    await logo(page).click();
    await expect(page.getByRole('button', { name: 'Fortsetzen' })).toBeInViewport({ ratio: 0.99 });
    const { small, wide } = await page.locator('.menu-panel').evaluate((el) => ({
      wide: el.scrollWidth - el.clientWidth,
      small: [...el.querySelectorAll('button')]
        .filter((b) => b.offsetHeight < 44 || b.offsetWidth < 44)
        .map((b) => b.textContent || b.title),
    }));
    expect(small).toEqual([]);
    expect(wide).toBe(0);
    await page.getByRole('button', { name: 'Neues Spiel' }).click();
    for (const { label } of Object.values(DIFFICULTIES)) {
      await page.getByRole('button', { name: label, exact: true }).click();
      await expect(page.getByRole('button', { name: 'Spiel starten' })).toBeInViewport({ ratio: 0.99 });
    }
    await page.getByRole('button', { name: 'Zurück' }).click();
    await page.getByRole('button', { name: 'Design', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Zurück' })).toBeInViewport({ ratio: 0.99 });
  });

test('Kopfzeile bricht auf keinem Handy um', async ({ page }) => {
  for (const design of ['premium', 'atlas', 'morgen', 'chronik', 'bluete']) {
    await start(page, 390, 844, design);
    for (const width of [320, 351, 360, 375, 390, 412]) {
      await page.setViewportSize({ width, height: 740 });
      const top = () => page.locator('.rur-options').evaluate((el) => (el as HTMLElement).offsetTop);
      expect(await top(), design + ' ' + width).toBeLessThan(20);
    }
  }
});

test('Jede Stufe startet mit ihren eigenen Werten und bleibt erhalten', async ({ page }) => {
  await calm(page);
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('http://127.0.0.1:3000/');
  const level = (name: string) => menu(page).getByRole('button', { name, exact: true });
  const money = value(page, 'Budget');
  await expect(level('Normal')).toHaveAttribute('aria-pressed', 'true');
  for (const { label, startBudget, baseIncome } of Object.values(DIFFICULTIES)) {
    await level(label).click();
    await expect(menu(page)).toContainText(startBudget + ' € Startgeld');
    await page.getByRole('button', { name: 'Spiel starten' }).click();
    await expect(money).toHaveText(startBudget + ' €');
    // The preview in the header and the quarter itself agree on the income.
    await stat(page, 'Budget').click();
    await expect(sheet(page).locator('.rur-line', { hasText: 'Grundeinnahmen' })).toContainText(
      '+' + baseIncome + ' €',
    );
    await endRound(page);
    await expect(money).toHaveText(startBudget + baseIncome + 6 + ' €');
    await page.reload();
    await expect(menu(page)).toContainText(label + ' · Runde 2 / 60');
    await page.getByRole('button', { name: 'Fortsetzen' }).click();
    await endRound(page);
    await expect(money).toHaveText(startBudget + 2 * (baseIncome + 6) + ' €');
    await logo(page).click();
    await page.getByRole('button', { name: 'Neues Spiel' }).click();
    // The last level stays selected for the next game.
    await expect(level(label)).toHaveAttribute('aria-pressed', 'true');
  }
});
