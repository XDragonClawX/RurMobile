import { test, expect } from '@playwright/test';
import { enter, experienced, value, wear } from './start';
import { walls } from '../src/eifel';
import { createGrid } from '../src/rules';
import { reach, START } from '../src/rurtal';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
});
test.setTimeout(120000);
for (const width of [1440, 390, 320]) {
  test('Designs ' + width, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 800));
    });
    await page.setViewportSize({ width, height: width === 1440 ? 900 : width === 390 ? 844 : 640 });
    await page.addInitScript(() => {
      let seed = 54321;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto('http://127.0.0.1:3000');
    await enter(page);
    await page.getByTitle('Karte neigen').click();
    const tilt = page.getByRole('slider');
    await tilt.press('Home');
    await tilt.press('Escape');
    const budget = await value(page, 'Budget').innerText();
    for (const [key, label] of [
      ['morgen', 'Eifelmorgen'],
      ['chronik', 'Rurchronik'],
      ['atlas', 'Flussatlas'],
      ['premium', 'Flussatlas Premium'],
      ['bluete', 'Blütenfest'],
    ]) {
      await wear(page, label);
      await expect(page.locator('.game')).toHaveAttribute('data-design', key);
      await expect(value(page, 'Budget')).toHaveText(budget);
      await page.screenshot({ path: info.outputPath(key + '.png') });
      expect(errors).toEqual([]);
      for (const el of ['.rur-head', '.rur-foot', '.rur-actions']) {
        expect(
          await page.locator(el).evaluate((el) => el.scrollWidth - el.clientWidth),
          el,
        ).toBeLessThanOrEqual(1);
      }
      await page.getByTitle('Missionen').click();
      await page.screenshot({ path: info.outputPath(key + '-menu.png') });
      await page.getByTitle('Schließen').click();
    }
    await page.getByTitle('Karte neigen').click();
    await expect(tilt).toHaveValue('30');
  });
}
for (const [width, height, design] of [
  [1366, 800, 'morgen'],
  [390, 844, 'morgen'],
  [740, 360, 'morgen'],
  [1366, 800, 'premium'],
  [390, 844, 'premium'],
] as const) {
  test('Diorama ' + design + ' ' + width, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 800));
    });
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      let seed = 54321;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto('http://127.0.0.1:3000/?design=' + design, { waitUntil: 'domcontentloaded' });
    await enter(page);
    const canvas = page.locator('#rur-3d');
    await expect(canvas).toBeVisible({ timeout: 20000 });
    const pixels = () =>
      canvas.evaluate(async (el: HTMLCanvasElement) => {
        const ctx = el.getContext('webgl2')!;
        return new Promise<number[]>((resolve) => {
          let attempts = 0;
          const read = () => {
            const data = new Uint8Array(4 * el.width * el.height);
            ctx.readPixels(0, 0, el.width, el.height, ctx.RGBA, ctx.UNSIGNED_BYTE, data);
            const samples = [];
            for (let i = 0; i < data.length; i += 4 * 79)
              samples.push(data[i] * 65536 + data[i + 1] * 256 + data[i + 2]);
            if (new Set(samples).size < 32 && attempts++ < 60) requestAnimationFrame(read);
            else resolve(samples);
          };
          requestAnimationFrame(read);
        });
      });
    const first = await pixels();
    await page.screenshot({ path: info.outputPath('start.png') });
    const second = await pixels();
    const distinct = new Set(first).size,
      moving = second.filter((v, i) => first[i] !== v).length;
    console.log({ width, distinct, moving, errors });
    expect(errors).toEqual([]);
    expect(distinct).toBeGreaterThan(100);
    expect(moving).toBeGreaterThan(20);
    const map = page.locator('canvas[tabindex]');
    await page.getByTitle('Vergrößern').click();
    const zoom = await pixels();
    expect(second.filter((v, i) => zoom[i] !== v).length).toBeGreaterThan(first.length * 0.25);
    await page.getByTitle('Karte zentrieren').click();
    const tilt = page.getByTitle('Karte neigen');
    const slider = page.getByRole('slider', { name: 'Kartenneigung' });
    await tilt.click();
    await expect(slider).toHaveValue(design === 'morgen' ? '65' : '53');
    await slider.press('End');
    await expect(slider).toHaveValue('80');
    const steep = await pixels();
    await slider.press('Home');
    await expect(slider).toHaveValue('30');
    const low = await pixels();
    expect(steep.filter((value, i) => value !== low[i]).length).toBeGreaterThan(low.length / 2);
    await page.screenshot({ path: info.outputPath('tilt.png') });
    await slider.press('Escape');
    await map.click();
    await expect(page.locator('aside.field')).toBeVisible();
    const field = (await page.locator('aside.field').innerText()).match(/Feld \d+ \/ \d+/)?.[0];
    expect(field).toBeTruthy();
    await page.getByTitle('Schließen').click();
    await page.getByTitle('Pflanzen & Aufwerten', { exact: false }).click();
    await page.getByRole('button', { name: /Totholz-Eintrag/ }).click();
    await map.click();
    await expect(page.locator('dialog')).toBeVisible();
    await expect(page.locator('dialog')).toContainText(field!);
    await page.getByRole('button', { name: 'Errichten' }).click();
    await expect(value(page, 'Budget')).toHaveText('23 €');
    await page.getByTitle('Karte zentrieren').click();
    await tilt.click();
    await expect(slider).toHaveValue(design === 'morgen' ? '65' : '53');
    await tilt.click();
    await page.getByTitle('Rückgängig').click();
    await expect(value(page, 'Budget')).toHaveText('25 €');
    await page.evaluate(() => {
      Math.random = () => 0.01;
    });
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    await page.getByRole('button', { name: 'Weiter' }).click();
    await page.getByRole('button', { name: /Notdeiche/ }).click();
    await expect(value(page, 'Budget')).toHaveText('28 €');
    await page.getByTitle('Rückgängig').click();
    await expect(value(page, 'Budget')).toHaveText('25 €');
    expect(errors).toEqual([]);
  });
}

test('Eine Uferentfesselung entfernt die Betonwand, andere Bauten nicht', () => {
  const grid = createGrid();
  const before = walls(grid);
  expect(before.length).toBeGreaterThan(8);
  const { x, y } = before[0];
  const here = () => walls(grid).filter((w) => w.x === x && w.y === y).length;
  const count = here();
  grid[y][x].buildingId = 'insektenhotel';
  expect(here()).toBe(count);
  grid[y][x].buildingId = 'ufer_entfesselung';
  expect(here()).toBe(0);
  expect(walls(grid)).toHaveLength(before.length - count);
});

test('Die Neigung folgt dem Design, bis man sie selbst einstellt', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  const design = (name: string) => wear(page, name);
  const angle = async (value: string) => {
    await page.getByTitle('Karte neigen').click();
    await expect(page.getByRole('slider')).toHaveValue(value);
  };
  await design('Flussatlas');
  await angle('53');
  await page.getByRole('slider').press('Home');
  await page.getByRole('slider').press('Escape');
  await design('Eifelmorgen');
  await angle('30');
});

test('Mittlere Maustaste neigt am selben Ort, speichert und setzt nur die Neigung zurück', async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:3000/?design=premium');
  await enter(page);
  const tilt = page.getByTitle('Karte neigen');
  const slider = page.getByRole('slider', { name: 'Kartenneigung' });
  const mini = () => page.locator('.rur-mini').evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const drag = async (dy: number) => {
    await page.mouse.move(620, 400);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(695, 400 + dy, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
  };
  await page.mouse.move(620, 400);
  const initial = await mini();
  await page.mouse.wheel(0, -180);
  await expect.poll(mini).not.toBe(initial);
  const zoomed = await mini();
  await tilt.click();
  await drag(-160);
  await expect(slider).toHaveValue('80');
  await expect.poll(mini).not.toBe(zoomed);
  await page.screenshot({ path: info.outputPath('steep.png') });
  await drag(240);
  await expect(slider).toHaveValue('30');
  await page.screenshot({ path: info.outputPath('low.png') });
  await drag(-60);
  await expect(slider).toHaveValue('45');
  await expect(page.locator('aside.field')).toBeHidden();
  await page.mouse.dblclick(630, 400, { button: 'middle' });
  await expect(slider).toHaveValue('53');
  await expect.poll(mini).toBe(zoomed);
  await drag(-48);
  await expect(slider).toHaveValue('65');
  await page.reload();
  await enter(page);
  await tilt.click();
  await expect(slider).toHaveValue('65');
  await slider.press('ArrowDown');
  await expect(slider).toHaveValue('64');
  await drag(-12);
  await expect(slider).toHaveValue('67');
  await wear(page, 'Eifelmorgen');
  await page.mouse.dblclick(630, 400, { button: 'middle' });
  await tilt.click();
  await expect(slider).toHaveValue('65');
  await wear(page, 'Flussatlas Premium');
  await tilt.click();
  await expect(slider).toHaveValue('53');
  const overview = page.getByTitle('Ganzes Tal zeigen');
  await overview.click();
  await drag(-160);
  const tiltedOverview = await mini();
  await overview.click();
  await overview.click();
  expect(await mini()).toBe(tiltedOverview);
});

test('Neigen mit dem Mausrad verändert weder Bauplatz noch Budget', async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('http://127.0.0.1:3000/?design=premium');
  await enter(page);
  await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).click();
  await page.locator('aside.build .rur-row').filter({ hasText: 'Fischpass' }).click();
  const map = page.locator('canvas[tabindex]');
  const preview = page.getByRole('dialog');
  const mini = () => page.locator('.rur-mini').evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await map.click();
  await expect(preview).toContainText('Feld 14 / 17');
  const initial = await mini();
  await page.mouse.move(460, 315);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(460, 440, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await expect.poll(mini).not.toBe(initial);
  await expect(preview).toContainText('Feld 14 / 17');
  await expect(value(page, 'Budget')).toHaveText('25 €');
  await page.screenshot({ path: info.outputPath('preview.png') });
  await page.keyboard.press('Escape');
  await page.getByTitle('Karte neigen').click();
  await expect(page.getByRole('slider', { name: 'Kartenneigung' })).toHaveValue('30');
});

test('Förderung und Forschung je einmal pro Quartal, Baukarten bleiben frei', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  const actions = page.locator('.rur-actions');
  const funding = actions.getByRole('button', { name: 'Förderung' });
  const research = actions.getByRole('button', { name: 'Forschung' });
  const confirm = page.getByRole('button', { name: 'Bestätigen' });
  const undo = page.getByTitle('Rückgängig');
  await funding.click();
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(funding).toBeEnabled();
  await expect(undo).toBeDisabled();
  await funding.click();
  await confirm.click();
  await expect(funding).toBeDisabled();
  await expect(value(page, 'Budget')).toHaveText('27 €');
  await research.click();
  await confirm.click();
  await expect(research).toBeDisabled();
  await expect(value(page, 'Forschungspunkte')).toHaveText('6');
  await undo.click();
  await expect(funding).toBeDisabled();
  await expect(research).toBeEnabled();
  await research.click();
  await confirm.click();

  const plants = actions.getByRole('button', { name: 'Pflanzen' });
  await plants.click();
  await page.getByRole('button', { name: /Totholz-Eintrag/ }).click();
  await page.locator('canvas[tabindex]').click();
  await page.getByRole('button', { name: 'Errichten' }).click();
  await expect(plants).toBeEnabled();
  await expect(actions.getByRole('button', { name: 'Bauen' })).toBeEnabled();
  await expect(actions.getByRole('button', { name: 'Wasser' })).toBeEnabled();
  await expect(funding).toBeDisabled();
  await expect(research).toBeDisabled();

  await page.evaluate(() => {
    Math.random = () => 0.99;
  });
  await page.getByRole('button', { name: 'Runde beenden' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(funding).toBeEnabled();
  await expect(research).toBeEnabled();
  await undo.click();
  await expect(funding).toBeDisabled();
  await expect(research).toBeDisabled();
});

test('60 Quartale, Fabrik, Forschung und Neustart', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page.evaluate(() => {
    Math.random = () => 0.99;
  });
  await page.getByTitle('Bilanz').click();
  await page
    .locator('.rur-sheet')
    .getByRole('button', { name: /^Schoellershammer/ })
    .click();
  const retrofit = page.getByRole('button', { name: /Umrüstung/ });
  await retrofit.click();
  await expect(value(page, 'Forschungspunkte')).toHaveText('9');
  await expect(page.getByRole('button', { name: /Stilllegung/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Renaturierung/ })).toBeDisabled();
  await page.getByTitle('Technologien').click();
  await page.getByRole('button', { name: /^Sohlgleiten-Technologie/ }).click();
  await expect(value(page, 'Forschungspunkte')).toHaveText('3');
  await page.getByTitle('Bilanz').click();
  const points = await page.locator('aside p').filter({ hasText: 'Naturpunkte' }).innerText();
  for (let turn = 1; turn <= 60; turn++) {
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    if (turn === 60) break;
    await page.getByRole('button', { name: 'Weiter' }).click();
    if (turn === 2) {
      await page.getByTitle('Bilanz').click();
      await expect(page.locator('aside p').filter({ hasText: 'Naturpunkte' })).toHaveText(points);
      await page
        .locator('.rur-sheet')
        .getByRole('button', { name: /^Schoellershammer/ })
        .click();
      await expect(page.getByRole('button', { name: /Stilllegung/ })).toBeEnabled();
    }
  }
  await expect(page.getByRole('heading', { name: 'Ökologischer Kollaps' })).toBeVisible();
  await page.getByRole('button', { name: /Neues Spiel starten/ }).click();
  await expect(value(page, 'Budget')).toHaveText('25 €');
  await expect(page.getByTitle('Rückgängig')).toBeDisabled();
  await expect(page.locator('.rur-date')).toContainText('Runde 1 / 60');
});

test('Ohne Maßnahmen kein Sieg, auch mit guten Antworten', async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 680 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  // Below 0.29 an event comes every quarter.
  await page.evaluate(() => {
    Math.random = () => 0.26;
  });
  for (let turn = 1; turn <= 60; turn++) {
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    if (turn === 60) break;
    await page.getByRole('button', { name: 'Weiter' }).click();
    // The last answer that is possible is never the worst one.
    await page.locator('.rur-dialog .rur-row:enabled').last().click();
  }
  await expect(page.getByRole('heading', { name: 'Ökologischer Kollaps' })).toBeVisible();
});

test('Sieg durch Bauen am Fluss und Polder', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 800, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  await page.evaluate(() => {
    Math.random = () => 0.99;
  });
  const map = page.locator('canvas[tabindex]');
  const budget = async () => parseInt(await value(page, 'Budget').innerText());
  // The river and its bank forest are the same on every map.
  const tiles = createGrid().flat();
  const sites = tiles.filter((t) => t.terrain === 'Water').sort((a, b) => b.wrrl_quality - a.wrrl_quality);
  const bank = tiles.filter(
    (t) => t.terrain === 'Auwald' && t.hasRiverConnection && reach(t.y) === 'Mittellauf',
  );
  // Without polders this strategy misses the water goal by one point.
  [6, 11, 16, 21].forEach((at, i) => sites.splice(at, 0, bank[i]));
  const at = { ...START };
  const build = async (onRiver: boolean) => {
    await page.locator('.rur-actions').getByRole('button', { name: 'Bauen' }).click();
    const offers = page.locator('aside.build button.rur-row:enabled').filter({
      hasText: onRiver
        ? /Sohlgleite|Fischpass|Altarm|Totholz|Kieslaichbett|Ufer-Entfesselung/
        : /Retentionsraum/,
    });
    const prices = (await offers.locator('b').allInnerTexts()).map((s) => parseInt(s));
    if (!prices.length) {
      await page.getByTitle('Schließen').click();
      return false;
    }
    await offers.nth(prices.indexOf(Math.min(...prices))).click();
    await map.press('Enter');
    await page.getByRole('button', { name: 'Errichten' }).click();
    return true;
  };
  const goTo = async (x: number, y: number) => {
    for (; at.x !== x; at.x += Math.sign(x - at.x)) await map.press(x > at.x ? 'ArrowRight' : 'ArrowLeft');
    for (; at.y !== y; at.y += Math.sign(y - at.y)) await map.press(y > at.y ? 'ArrowDown' : 'ArrowUp');
    await map.press('Enter');
    await expect(page.locator('aside.field')).toContainText('Feld ' + x + ' / ' + y);
  };
  await page.getByTitle('Bilanz').click();
  await page
    .locator('.rur-sheet')
    .getByRole('button', { name: /^Schoellershammer/ })
    .click();
  await page.getByRole('button', { name: /^Umrüstung/ }).click();
  let built = 0;
  for (let turn = 1; turn <= 60; turn++) {
    if (built < sites.length) {
      await page.locator('.rur-actions').getByRole('button', { name: 'Förderung' }).click();
      await page.getByRole('button', { name: 'Bestätigen' }).click();
      while (built < sites.length && (await budget()) >= 3) {
        const site = sites[built];
        await goTo(site.x, site.y);
        if (!(await build(site.terrain === 'Water'))) break;
        built++;
      }
    }
    await page.getByRole('button', { name: 'Runde beenden' }).click();
    if (turn < 60) await page.getByRole('button', { name: 'Weiter' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Renaturierung erfolgreich!' })).toBeVisible();
});

test('Ersatzkarte ohne WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      return type === 'webgl2' ? null : Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  await page.goto('http://127.0.0.1:3000');
  await enter(page);
  const map = page.locator('#game-map-canvas');
  await expect(map).toBeVisible();
  await map.click();
  await expect(page.locator('aside.field')).toBeVisible();
});

test('Flussatlas bleibt wählbar und behält die gespeicherte Auswahl', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 640 });
  const url = 'http://127.0.0.1:3000/';
  await page.goto(url);
  await enter(page);
  const game = page.locator('.game');
  await expect(game).toHaveAttribute('data-design', 'premium');
  for (const [label, design] of [
    ['Flussatlas', 'atlas'],
    ['Flussatlas Premium', 'premium'],
  ]) {
    await page.getByTitle('Hauptmenü').click();
    await page.getByRole('button', { name: 'Design', exact: true }).click();
    const item = page.getByRole('button', { name: label, exact: true });
    await expect(item).toBeInViewport({ ratio: 0.99 });
    await item.click();
    await expect(game).toHaveAttribute('data-design', design);
    await page.goto(url);
    await enter(page);
    await expect(game).toHaveAttribute('data-design', design);
  }
  await page.goto(url + '?design=atlas');
  await enter(page);
  await expect(game).toHaveAttribute('data-design', 'atlas');
});
