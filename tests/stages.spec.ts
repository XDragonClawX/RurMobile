import { test, expect, type Page } from '@playwright/test';
import {
  BALANCE,
  BUILDINGS_CATALOG,
  CLIMATE_EVENTS_DATA,
  RESEARCH_TECH_TREE,
  STAKEHOLDER_QUESTS_DATA,
} from '../src/gameData';
import {
  choiceAvailable,
  createGrid,
  endTurn,
  initialStats,
  inQuestArea,
  openQuests,
  pickEvent,
  placementProblem,
  questMeasures,
  questProgress,
  rememberEvent,
  settleQuests,
  stageIndex,
  starCount,
} from '../src/rules';
import type { GameStats, TileData } from '../src/types';
import { enter, experienced } from './start';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  reducedMotion: 'reduce',
});
const [first, second] = BALANCE.stages;
const seeded = () => createGrid(() => 0.5);
const stats = (change: Partial<GameStats> = {}): GameStats => ({ ...initialStats(), ...change });
/** Puts measures on the first fields that fit. */
function build(grid: TileData[][], id: string, times = 1, fits: (t: TileData) => boolean = () => true) {
  const b = BUILDINGS_CATALOG.find((x) => x.id === id)!;
  for (const t of grid
    .flat()
    .filter((t) => !placementProblem(t, b) && fits(t))
    .slice(0, times))
    t.buildingId = id;
}
const clean = (grid: TileData[][]) =>
  grid.flat().forEach((t) => {
    if (t.terrain === 'Water') t.wrrl_quality = 1.5;
  });

test('Eine Etappe wird genau am Jahresende abgerechnet', () => {
  const grid = seeded();
  clean(grid);
  build(grid, 'sohlgleite', 5);
  const early = endTurn(grid, stats({ year: first.year, season: 2 }), RESEARCH_TECH_TREE);
  expect(early.report.stage).toBeNull();
  const before = stats({ year: first.year, season: 3 });
  const met = endTurn(grid, before, RESEARCH_TECH_TREE);
  expect(met.report.stage?.met).toBe(true);
  expect(met.stats.stages).toEqual([true]);
  expect(met.stats.budget).toBe(before.budget + met.report.net + first.reward.budget!);
  expect(met.stats.researchPoints).toBe(before.researchPoints + first.reward.research!);
  expect(stageIndex(met.stats.year)).toBe(1);

  const missed = endTurn(seeded(), before, RESEARCH_TECH_TREE);
  expect(missed.stats.stages).toEqual([false]);
  expect(missed.stats.citizenAcceptance).toBe(before.citizenAcceptance - BALANCE.stageMissed);
  expect(missed.stats.gamePhase).toBe('playing');
});

test('Die Ziele steigen von Etappe zu Etappe', () => {
  for (const [i, { goals, year }] of BALANCE.stages.entries()) {
    const previous = BALANCE.stages[i - 1];
    if (!previous) continue;
    expect(year).toBeGreaterThan(previous.year);
    for (const key of ['water', 'acceptance', 'continuity'] as const)
      expect(goals[key]).toBeGreaterThan(previous.goals[key]);
  }
});

test('Erfüllte Missionen machen Platz, und schon Gebautes zählt', () => {
  const quests = STAKEHOLDER_QUESTS_DATA;
  const titles = (year: number, list = quests) => openQuests(list, year).map((q) => q.id);
  expect(titles(2026)).toEqual(['quest_schoellershammer', 'quest_mikroschadstoffe', 'quest_rurtalbahn']);
  const grid = seeded();
  build(grid, 'sohlgleite', 3); // The first river tiles are in the lower course.
  expect(settleQuests(quests, grid, stats()).completed).toEqual([]);
  const result = settleQuests(quests, grid, stats({ paperFactoryMode: 'Umrüstung' }));
  expect(result.completed.map((q) => q.id)).toEqual(['quest_schoellershammer', 'quest_wanderfische']);
  expect(titles(2026, result.quests)).toEqual([
    'quest_mikroschadstoffe',
    'quest_rurtalbahn',
    'quest_erholung',
  ]);
  expect(settleQuests(result.quests, grid, result.stats).completed).toEqual([]);
  BALANCE.stages.forEach((s, i) => expect(titles(s.year)).toHaveLength(BALANCE.openQuests[i]));
});

test('Jede Mission ist auf der Karte erfüllbar', () => {
  for (const q of STAKEHOLDER_QUESTS_DATA) {
    const { task } = q;
    const grid = seeded();
    const now = stats();
    expect(questProgress(q, grid, now).met, q.id).toBe(false);
    if (task.type === 'factory') now.paperFactoryMode = task.modes[0];
    else if (task.type === 'value') now[task.key] = task.target;
    else
      for (let i = 0; i < task.count; i++) {
        const measures = questMeasures(q, grid);
        const distinct = task.type === 'variety' || task.distinct;
        build(grid, measures[distinct ? 0 : i % measures.length].id, 1, (t) => inQuestArea(q, t));
      }
    expect(questProgress(q, grid, now).met, q.id).toBe(true);
  }
});

test('Ereignisse passen zu Jahreszeit, Etappe und Bauten', () => {
  const grid = seeded();
  const all = (year: number, season: number) =>
    new Set(Array.from({ length: 100 }, (_, i) => pickEvent(grid, stats({ year, season }), i / 100).id));
  expect(all(2026, 1)).toContain('duerre');
  expect(all(2026, 3)).not.toContain('duerre');
  expect(all(2026, 3)).toContain('eisgang');
  expect(all(2026, 1)).not.toContain('gewerbegebiet');
  expect(all(second.year, 1)).toContain('gewerbegebiet');
  expect(all(2026, 1)).not.toContain('kanustau');
  build(grid, 'kanuverleih');
  expect(all(2026, 1)).toContain('kanustau');
});

test('Ein Ereignis kommt nicht gleich wieder', () => {
  const grid = seeded();
  // The start of spring has the smallest choice.
  let now = stats();
  let last = '';
  for (let i = 0; i < 60; i++) {
    const { id } = pickEvent(grid, now, (i * 0.37) % 1);
    expect(id).not.toBe(last);
    now = rememberEvent(now, (last = id));
    expect(now.recentEvents.length).toBeLessThanOrEqual(BALANCE.eventMemory);
  }
});

test('Jedes Ereignis lässt sich ohne Geld und Bauten beantworten', () => {
  const broke = stats({ budget: 0, researchPoints: 0 });
  for (const e of CLIMATE_EVENTS_DATA)
    expect(
      e.choices.some((c) => choiceAvailable(seeded(), broke, c)),
      e.id,
    ).toBe(true);
});

test('Sterne verlangen Etappen, Missionen und Güte', () => {
  const grid = seeded();
  const done = (n: number) =>
    STAKEHOLDER_QUESTS_DATA.map((q, i) => (i < n ? { ...q, status: 'completed' as const } : q));
  const good = stats({ stages: [true, true, true] });
  const { two, three } = BALANCE.stars;
  expect(starCount(grid, good, done(three.quests))).toBe(0);
  clean(grid);
  build(grid, 'sohlgleite', 10);
  expect(starCount(grid, good, done(0))).toBe(1);
  expect(starCount(grid, good, done(two.quests))).toBe(2);
  expect(starCount(grid, good, done(three.quests))).toBe(3);
  expect(starCount(grid, stats({ stages: [true, false, true] }), done(three.quests))).toBe(1);
});

// ── In the browser ──
const luck = (page: Page, value: number) =>
  page.evaluate((v) => {
    Math.random = () => v;
  }, value);
const tamper = (page: Page, change: object) =>
  page.evaluate((c) => {
    const save = JSON.parse(localStorage.getItem('rurnova-save')!);
    Object.assign(save.stats, c);
    localStorage.setItem('rurnova-save', JSON.stringify(save));
  }, change);
async function resumeAt(page: Page, change: object) {
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await luck(page, 0.99);
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await tamper(page, change);
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await luck(page, 0.99);
}

for (const [width, height] of [
  [320, 640],
  [1366, 800],
]) {
  test('Etappenbericht und Missionsliste ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await resumeAt(page, { year: first.year, round: 12, season: 3 });
    await expect(page.locator('.rur-goal')).toContainText('Etappe 1 bis 2028');
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    const report = page.getByRole('dialog', { name: 'Etappe 1 verpasst' });
    await expect(report).toContainText('12 % / 36 % ✗');
    await expect(report).toContainText('Neue Ziele bis Ende 2032: 56 % Gewässergüte');
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await expect(page.getByTitle('Durchgängigkeit')).toHaveAttribute('aria-label', /Ziel 60%$/);
    await expect(page.getByTitle('Akzeptanz').locator('b')).toHaveText('68%');
    await page.getByTitle('Missionen').click();
    const sheet = page.locator('.rur-sheet.quests');
    await expect(sheet.locator('.rur-stages li')).toHaveText([
      /2028\s*verpasst/,
      /2032\s*läuft/,
      /2036\s*offen/,
      /2040\s*offen/,
    ]);
    await expect(sheet.locator('.rur-stars')).toContainText('Nicht mehr möglich');
    await expect(sheet.locator('.mission-link')).toHaveCount(4);
    for (const el of [sheet.locator('section'), sheet.locator('.rur-stages')])
      expect(await el.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    // Undo gives the quarter and the lost acceptance back.
    await page.getByTitle('Schließen').click();
    await page.getByTitle('Rückgängig').click();
    await expect(page.getByTitle('Akzeptanz').locator('b')).toHaveText('73%');
    await expect(page.locator('.rur-goal')).toContainText('Etappe 1');
  });
}

test('Eine erfüllte Mission nennt ihre Nachfolgerin', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 640 });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page.getByTitle('Missionen').click();
  await page.locator('article').filter({ hasText: 'Schoellershammer Pfad' }).getByRole('button').click();
  await page.getByRole('button', { name: /^Umrüstung/ }).click();
  await expect(page.getByRole('status')).toContainText(
    'Mission erfüllt: Schoellershammer Pfad. Neu: Freie Bahn ab Linnich',
  );
  await page.getByTitle('Missionen').click();
  const next = page.locator('article').filter({ hasText: 'Freie Bahn ab Linnich' });
  await expect(next).toContainText('0 von 3');
  await next.getByRole('button', { name: 'Bauplatz anzeigen' }).click();
  await page.locator('canvas[tabindex]').press('Enter');
  await expect(page.getByRole('dialog')).toContainText('1 von 3');
});

test('Spielstände ohne Etappen laufen ohne Nachteil weiter', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 640 });
  // undefined would vanish on the way to the page; null stands for a save without these values.
  await resumeAt(page, { year: 2034, round: 33, season: 0, stages: null, recentEvents: null });
  await page.getByTitle('Missionen').click();
  await expect(page.locator('.rur-stages li')).toHaveText([/geschafft/, /geschafft/, /läuft/, /offen/]);
});
