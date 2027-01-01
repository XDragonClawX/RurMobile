import { test, expect, type Page } from '@playwright/test';
import { enter, experienced, value, wear } from './start';
import { loadGame, saveGame, type SavedGame } from '../src/save';
import { createGrid, endTurn, initialStats, operateDam } from '../src/rules';
import { riverFlow } from '../src/river';
import { INITIAL_ACTION_CARDS, RESEARCH_TECH_TREE, STAKEHOLDER_QUESTS_DATA } from '../src/gameData';
import { DAM } from '../src/rurtal';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  viewport: { width: 800, height: 640 },
  reducedMotion: 'reduce',
});

const KEY = 'rurnova-save';
const budget = (page: Page) => value(page, 'Budget');
const round = (page: Page) => page.locator('.rur-date small');
const resume = (page: Page) =>
  page
    .getByRole('dialog', { name: 'RurNova' })
    .filter({ has: page.getByRole('button', { name: 'Fortsetzen' }) });
const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);
const luck = (page: Page, value: number) =>
  page.evaluate((v) => {
    Math.random = () => v;
  }, value);
async function open(page: Page) {
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await expect(budget(page)).toBeVisible();
}
async function endRound(page: Page) {
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
}
/** Rewrites the stored game before the next start. */
async function tamper(page: Page, change: (save: any) => void) {
  await page.evaluate(
    ([key, fn]) => {
      const save = JSON.parse(localStorage.getItem(key)!);
      new Function('save', `(${fn})(save)`)(save);
      localStorage.setItem(key, JSON.stringify(save));
    },
    [KEY, change.toString()],
  );
}

test('Alte Spielstände ohne Flussdaten behalten die Ereignisfolge, aber keinen Dauerregen', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  await tamper(page, ({ stats }) => {
    for (const key of ['storm', 'surge', 'retention', 'plume', 'releaseBoost']) delete stats[key];
    stats.recentEvents = ['starkregen_welle', 'hochwasser'];
  });
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await luck(page, 0.99);
  await endRound(page);
  await expect(round(page)).toHaveText('Runde 3 / 60');
  expect(JSON.parse((await stored(page))!).stats).toMatchObject({
    storm: false, surge: 0, releaseBoost: 0,
    retention: { Oberlauf: 0, Mittellauf: 0, Unterlauf: 0 },
    recentEvents: ['starkregen_welle', 'hochwasser'],
  });
});

test('Fortsetzen stellt die ganze Partie wieder her', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await page.getByTitle('Bilanz').click();
  await page.locator('.rur-sheet').getByRole('button', { name: /^Schoellershammer/ }).click();
  await page.getByRole('button', { name: /^Umrüstung/ }).click();
  await page.getByTitle('Technologien').click();
  await page.getByRole('button', { name: /^Sohlgleiten-Technologie/ }).click();
  await endRound(page);
  // Build on a river tile: one step to the left of Düren, where the game starts.
  const map = page.locator('canvas[tabindex]');
  await map.press('ArrowLeft');
  await expect(page.locator('aside.field')).toContainText('Feld 15 / 16 · Gewässer');
  const actions = page.locator('.rur-actions');
  await actions.getByRole('button', { name: 'Pflanzen' }).click();
  await page.getByRole('button', { name: /Totholz-Eintrag/ }).click();
  await map.press('Enter');
  await page.getByRole('button', { name: 'Errichten' }).click();
  await actions.getByRole('button', { name: 'Förderung' }).click();
  await page.getByRole('button', { name: 'Bestätigen' }).click();
  const before = {
    stats: await page.locator('.rur-stats').innerText(),
    strengths: await actions.locator('button').evaluateAll((all) => all.map((b) => (b as HTMLElement).title)),
  };

  await page.reload();
  await expect(resume(page)).toContainText('Runde 2 / 60');
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(resume(page)).toBeHidden();
  await expect(round(page)).toHaveText('Runde 2 / 60');
  expect(await page.locator('.rur-stats').innerText()).toBe(before.stats);
  expect(
    await actions.locator('button').evaluateAll((all) => all.map((b) => (b as HTMLElement).title)),
  ).toEqual(before.strengths);
  await expect(actions.getByRole('button', { name: 'Förderung' })).toBeDisabled();
  await expect(page.getByTitle('Rückgängig')).toBeDisabled();
  await page.getByTitle('Technologien').click();
  await expect(page.getByRole('button', { name: /^Sohlgleiten-Technologie/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTitle('Missionen').click();
  await expect(page.locator('aside .quests-done')).toContainText('Schoellershammer Pfad');
  await page.getByTitle('Schließen').click();
  await map.press('ArrowLeft');
  await expect(page.locator('aside.field')).toContainText('Totholz-Eintrag');
});

test('Neues Spiel ersetzt den alten Stand erst mit dem ersten Zug', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  await endRound(page);
  await page.reload();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(round(page)).toHaveText('Runde 1 / 60');
  await expect(budget(page)).toHaveText('25 €');
  // Clicked by mistake: the old game is still there.
  await page.reload();
  await expect(resume(page)).toContainText('Runde 3 / 60');
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await luck(page, 0.99);
  await endRound(page);
  await page.reload();
  await expect(resume(page)).toContainText('Runde 2 / 60');
});

test('Ohne Zug wird nichts gespeichert', async ({ page }) => {
  await open(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Spiel starten' })).toBeVisible();
  await expect(resume(page)).toBeHidden();
  expect(await stored(page)).toBeNull();
});

test('Ein offenes Ereignis lässt sich nicht durch Neuladen umgehen', async ({ page }) => {
  await open(page);
  await luck(page, 0.01);
  await endRound(page);
  const event = page.getByRole('dialog', { name: /Hochwasser/ });
  await expect(event).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await expect(event).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await page.getByRole('button', { name: /Notdeiche/ }).click();
  await expect(budget(page)).toHaveText('28 €');
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(budget(page)).toHaveText('28 €');
});

test('Escape setzt fort und Eingabetaste startet nicht versehentlich neu', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  for (const key of ['Escape', 'Enter']) {
    await page.reload();
    await expect(resume(page)).toBeVisible();
    await page.keyboard.press(key);
    await expect(resume(page)).toBeHidden();
    await expect(round(page)).toHaveText('Runde 2 / 60');
  }
});

test('Beschädigte Spielstände werden ignoriert', async ({ page }) => {
  // The game starts ten times.
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  const good = (await stored(page))!;
  const broken: ((save: any) => void)[] = [
    (save) => (save.version = 999),
    (save) => save.grid.pop(),
    (save) => (save.grid[3][3].buildingId = 'gibt_es_nicht'),
    (save) => (save.grid[3][3].wrrl_quality = null),
    (save) => (save.stats.budget = 'viel'),
    (save) => (save.stats.paperFactoryMode = 'Unbekannt'),
    (save) => save.cards.pop(),
    (save) => delete save.quests,
  ];
  for (const change of broken) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, good]);
    await tamper(page, change);
    await page.reload();
    await expect(round(page)).toHaveText('Runde 1 / 60');
    await expect(resume(page), change.toString()).toBeHidden();
  }
  await page.evaluate((key) => localStorage.setItem(key, '{kaputt'), KEY);
  await page.reload();
  await expect(round(page)).toHaveText('Runde 1 / 60');
  await expect(resume(page)).toBeHidden();
  expect(errors).toEqual([]);
});

test('Eine Partie von der alten Karte wird erklärt statt still verworfen', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  await tamper(page, (save) => (save.version = 1));
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Neue Karte');
  await expect(resume(page)).toBeHidden();
  await expect(round(page)).toHaveText('Runde 1 / 60');
});

test('Nach dem Partieende gibt es nichts fortzusetzen', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  await tamper(page, (save) => Object.assign(save.stats, { round: 60, year: 2040, season: 3 }));
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(round(page)).toHaveText('Runde 60 / 60');
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await expect(page.getByRole('heading', { name: 'Ökologischer Kollaps' })).toBeVisible();
  expect(await stored(page)).toBeNull();
  await page.getByRole('button', { name: /Neues Spiel starten/ }).click();
  await expect(round(page)).toHaveText('Runde 1 / 60');
  expect(await stored(page)).toBeNull();
});

test('Ganz gesperrter Speicher verhindert den Start nicht', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('gesperrt', 'SecurityError');
      },
    });
  });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  // Nobody can know that the story has been told, but once per visit is enough.
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await page.getByTitle('Hauptmenü').click();
  await enter(page);
  await expect(budget(page)).toBeVisible();
  await wear(page, 'Rurchronik');
  await expect(page.locator('.game')).toHaveAttribute('data-design', 'chronik');
});

test('Blockierter Speicher wird gemeldet und das Spiel läuft weiter', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('voll', 'QuotaExceededError');
    };
  });
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  await expect(page.getByRole('status')).toContainText('nicht gespeichert');
  await endRound(page);
  await expect(round(page)).toHaveText('Runde 3 / 60');
});

test('Alte Spielstände ohne Stufe laufen auf Normal weiter, unbekannte Stufen nicht', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  await tamper(page, (save) => delete save.stats.difficulty);
  await page.reload();
  await expect(resume(page)).toContainText('Normal · Runde 2 / 60');
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await endRound(page);
  await expect(budget(page)).toHaveText('43 €');
  await tamper(page, (save) => (save.stats.difficulty = 'gibt_es_nicht'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Spiel starten' })).toBeVisible();
  await expect(resume(page)).toBeHidden();
});

test('Rückgängig machen würfelt das Ereignis nicht neu aus, auch nicht nach Neuladen', async ({ page }) => {
  await open(page);
  const event = page.locator('.rur-dialog').filter({ has: page.locator('.rur-row') });
  const undo = page.getByTitle('Rückgängig');
  await luck(page, 0.01);
  await endRound(page);
  const title = await event.getByRole('heading').first().innerText();
  await event.locator('.rur-row:enabled').last().click();
  await expect(event).toBeHidden();

  // A better roll must not help, neither at once nor after a detour through the menu.
  await undo.click();
  await luck(page, 0.99);
  await endRound(page);
  await expect(event.getByRole('heading').first()).toHaveText(title);
  await event.locator('.rur-row:enabled').last().click();
  await undo.click();
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await luck(page, 0.99);
  await endRound(page);
  await expect(event.getByRole('heading').first()).toHaveText(title);
  await event.locator('.rur-row:enabled').last().click();

  // The next quarter has a roll of its own.
  await endRound(page);
  await expect(round(page)).toHaveText('Runde 3 / 60');
  await expect(event).toBeHidden();
});

test('Spielstände ohne gemerkte Würfe laufen weiter', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await endRound(page);
  await tamper(page, (save) => delete save.rolls);
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await luck(page, 0.99);
  await endRound(page);
  await expect(round(page)).toHaveText('Runde 3 / 60');
});

test('Eine Meldung aus der alten Runde erscheint nach dem Bericht nicht wieder', async ({ page }) => {
  await open(page);
  await luck(page, 0.99);
  await page.locator('.rur-actions').getByRole('button', { name: 'Förderung' }).click();
  await page.getByRole('dialog').getByRole('button').last().click();
  await expect(page.getByRole('status')).toContainText('Förderung: +');
  await endRound(page);
  await expect(round(page)).toHaveText('Runde 2 / 60');
  // Without waiting: after a few seconds the notice would leave by itself.
  expect(await page.getByText('Förderung: +').count()).toBe(0);
});

// Node-only storage: restore the original global even when an assertion fails.
function withStorage(run: (storage: Map<string, string>) => void) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
  try {
    run(storage);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

function freshSave(): SavedGame {
  return {
    grid: createGrid(), stats: initialStats(), cards: INITIAL_ACTION_CARDS,
    researchNodes: RESEARCH_TECH_TREE, quests: STAKEHOLDER_QUESTS_DATA, event: null, rolls: {},
  };
}

test('25 Punkte Abgabe werden nach Laden nicht doppelt gezählt', () => {
  withStorage(() => {
    const game = freshSave();
    const dry = { ...game.stats, waterLevel: 65, droughtRounds: 2 };
    game.stats = operateDam(dry, 'release');
    expect(game.stats.releaseBoost).toBe(25);
    expect(saveGame(game)).toBe(true);
    const loaded = loadGame()!;
    expect(loaded.stats.releaseBoost).toBe(25);
    expect(riverFlow(loaded.grid, loaded.stats).Oberlauf.volume).toBe(65);
    expect(endTurn(loaded.grid, loaded.stats, []).stats.waterLevel).toBe(68);
  });
});

test('Ausbaustufen, Verschleiß und Pause werden gespeichert und normalisiert', () => {
  withStorage((storage) => {
    const game = freshSave();
    const ids = ['klaerwerk_upgrade', 'intensiv_farm', 'polder', 'wasserkraft', 'besucherzentrum'];
    const tiles = game.grid.flat().filter((t) => t.y !== DAM.y || t.x !== DAM.x).slice(0, ids.length);
    tiles.forEach((tile, i) => Object.assign(tile, { buildingId: ids[i], level: 2, wear: 42, paused: true }));
    Object.assign(game.grid[DAM.y][DAM.x], { buildingId: 'dam', level: 3, wear: 17, paused: true });
    expect(saveGame(game)).toBe(true);
    const loaded = loadGame()!;
    for (const tile of tiles) {
      expect(loaded.grid[tile.y][tile.x]).toMatchObject({ level: 2, wear: 42, paused: true });
    }
    expect(loaded.grid[DAM.y][DAM.x]).toMatchObject({ level: 3, wear: 17 });
    expect(loaded.grid[DAM.y][DAM.x]).not.toHaveProperty('paused');
    expect(loaded.stats).toHaveProperty('damLevel', 3);

    const raw = JSON.parse(storage.get(KEY)!);
    const at = (i: number) => raw.grid[tiles[i].y][tiles[i].x];
    delete at(0).level;
    delete at(0).wear;
    delete at(0).paused;
    Object.assign(at(1), { level: 9, wear: 200, paused: 'true' });
    Object.assign(at(2), { level: '3', wear: -4, paused: false });
    Object.assign(at(3), { level: 1.5, wear: '50', paused: 1 });
    Object.assign(at(4), { buildingId: null, level: 3, wear: 50, paused: true });
    delete raw.grid[DAM.y][DAM.x].level;
    raw.stats.damLevel = 3;
    storage.set(KEY, JSON.stringify(raw));
    const migrated = loadGame()!;
    const result = (i: number) => migrated.grid[tiles[i].y][tiles[i].x];
    expect(result(0)).toMatchObject({ level: 1, wear: 0, paused: false });
    expect(result(1)).toMatchObject({ level: 1, wear: 100, paused: false });
    expect(result(2)).toMatchObject({ level: 1, wear: 0, paused: false });
    expect(result(3)).toMatchObject({ level: 1, wear: 0, paused: false });
    for (const key of ['level', 'wear', 'paused']) expect(result(4)).not.toHaveProperty(key);
    expect(migrated.grid[DAM.y][DAM.x]).toMatchObject({ level: 1, wear: 17 });
    expect(migrated.stats).toHaveProperty('damLevel', 1);
  });
});
