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
import { finalCall, SALMON_CALL, stageCall } from '../src/story';
import type { GameStats, TileData } from '../src/types';
import { enter, experienced, stat, value } from './start';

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

test('Marlene lobt oder nennt das Ziel, das am weitesten weg ist', () => {
  const calls = BALANCE.stages.slice(0, -1).flatMap(({ goals }, i) => {
    const praise = stageCall(i, goals, goals);
    const water = stageCall(i, goals, { ...goals, water: goals.water - 1 });
    const weirs = stageCall(i, goals, { ...goals, water: goals.water - 1, continuity: 12 });
    const people = stageCall(i, goals, { ...goals, acceptance: 10 });
    expect(water).toContain('Das Wasser ist zu schlecht');
    expect(weirs).toContain('Es hängt an den Wehren');
    expect(people).toContain('Die Leute ziehen nicht mit');
    // Far above one goal does not make up for another.
    expect(stageCall(i, goals, { water: 100, acceptance: 100, continuity: 0 })).toBe(weirs);
    return [praise, water, weirs, people];
  });
  const last = [true, false].flatMap((won) => [true, false].map((salmon) => finalCall(won, salmon)));
  const all = [...calls, ...last, SALMON_CALL];
  expect(new Set(all).size).toBe(all.length);
  expect(all.join()).not.toContain('undefined');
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
/** Everything the salmon needs except the breeding station. */
const prepareSalmon = (page: Page, station: boolean) =>
  page.evaluate((built) => {
    const save = JSON.parse(localStorage.getItem('rurnova-save')!);
    save.stats.paperFactoryMode = 'Umrüstung';
    save.stats.budget = 90;
    save.research.push('lachs_nrw', 'sohlgleiten');
    const water = save.grid.flat().filter((t: TileData) => t.terrain === 'Water' && !t.buildingId);
    water.slice(0, 9).forEach((t: TileData) => (t.buildingId = 'sohlgleite'));
    water.forEach((t: TileData) => (t.wrrl_quality = 1.5));
    if (built) water[20].buildingId = 'lachs_zucht';
    localStorage.setItem('rurnova-save', JSON.stringify(save));
  }, station);
const marlene = (page: Page) => page.locator('.marlene blockquote');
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
    // Her call is in sight at once, and so is the button.
    await expect(marlene(page)).toContainText('Es hängt an den Wehren');
    await expect(report.getByRole('heading')).toBeInViewport({ ratio: 1 });
    await expect(marlene(page)).toBeInViewport({ ratio: 1 });
    await expect(report.getByRole('button', { name: 'Weiter' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await expect(stat(page, 'Durchgängigkeit')).toHaveAttribute('aria-label', /Ziel 60%$/);
    await expect(value(page, 'Akzeptanz')).toHaveText('68%');
    await page.getByTitle('Missionen').click();
    const sheet = page.locator('.rur-sheet.quests');
    await expect(sheet.locator('.rur-stages li')).toHaveText([
      /2028\s*verpasst/,
      /2032\s*läuft/,
      /2036\s*offen/,
      /2040\s*offen/,
    ]);
    await expect(sheet.locator('.rur-stars')).toContainText('Nicht mehr möglich');
    await expect(sheet.locator('article:not(.species-card) .mission-link')).toHaveCount(4);
    for (const el of [sheet.locator('section'), sheet.locator('.rur-stages')])
      expect(await el.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    // Undo gives the quarter and the lost acceptance back.
    await page.getByTitle('Schließen').click();
    await page.getByTitle('Rückgängig').click();
    await expect(value(page, 'Akzeptanz')).toHaveText('73%');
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

test('Der Anruf zum Lachs kommt einmal, auch in älteren Spielständen', async ({ page }) => {
  const call = page.getByRole('dialog', { name: 'Der Lachs ist da' });
  await resumeAt(page, { year: 2031, round: 21, season: 0, salmonHome: null });
  await expect(call).toHaveCount(0);
  await prepareSalmon(page, true);
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(call).toContainText(SALMON_CALL);
  // The picture leaves room for her words and the button, even on a phone held sideways.
  for (const [width, height] of [
    [1366, 800],
    [390, 844],
    [320, 568],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    expect((await call.locator('.salmon-cascade svg').boundingBox())!.width).toBeGreaterThan(150);
    await expect(call.getByRole('button', { name: 'Weiter' })).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press('Escape');
  await expect(call).toHaveCount(0);
  // The next quarter and the next visit pass without another call.
  await luck(page, 0.99);
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await expect(page.getByRole('dialog', { name: 'Quartal abgeschlossen!' })).toBeVisible();
  await expect(marlene(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(page.getByRole('button', { name: 'Runde beenden' })).toBeVisible();
  await expect(call).toHaveCount(0);
});

test('Die Zuchtstation löst den Anruf aus, danach erscheint die erfüllte Mission', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 640 });
  await resumeAt(page, { year: 2031, round: 21, season: 0 });
  await prepareSalmon(page, false);
  // The mission comes with the third stage, and here it is the only one left.
  await tamper(page, { year: 2034, round: 33 });
  await page.evaluate(
    (ids) => {
      const save = JSON.parse(localStorage.getItem('rurnova-save')!);
      localStorage.setItem('rurnova-save', JSON.stringify({ ...save, quests: ids }));
    },
    STAKEHOLDER_QUESTS_DATA.map((q) => q.id).filter((id) => id !== 'quest_lachs'),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await page.getByTitle('Missionen').click();
  await page
    .locator('article')
    .filter({ hasText: 'Der Lachs kehrt heim' })
    .getByRole('button', { name: 'Bauplatz anzeigen' })
    .click();
  await page.locator('canvas[tabindex]').press('Enter');
  await page.getByRole('button', { name: 'Errichten' }).click();
  await expect(page.getByRole('dialog', { name: 'Der Lachs ist da' })).toBeVisible();
  // Longer than a notice usually stays: it waits behind the call.
  await page.waitForTimeout(6000);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const notice = page.locator('.notice');
  await expect(notice).toContainText('Der Lachs kehrt heim');
  // The message about the salmon stock stands above it and does not cover it.
  for (const width of [800, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const toast = (await page.locator('.rur-species-toast').boundingBox())!;
    expect(toast.y + toast.height).toBeLessThan((await notice.boundingBox())!.y);
  }
});

for (const salmon of [true, false])
  test('Marlene hat das letzte Wort ' + (salmon ? 'mit' : 'ohne') + ' Lachs', async ({ page }) => {
    await resumeAt(page, { year: 2040, round: 60, season: 3 });
    if (salmon) {
      await prepareSalmon(page, true);
      await page.reload();
      await page.getByRole('button', { name: 'Fortsetzen' }).click();
      await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    await expect(marlene(page)).toHaveText(finalCall(salmon, salmon));
  });
