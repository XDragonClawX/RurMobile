import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { enter, experienced } from './start';

test.use({
  storageState: experienced,
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  hasTouch: true,
  reducedMotion: 'reduce',
});

for (const width of [390, 1366]) test('Feedback in Menü und Karte ' + width, async ({ page }, info) => {
  test.setTimeout(80000);
  await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  // Exercise the configured UI, but never initialize a real Firebase app in a browser test.
  await page.route(/\/src\/feedback\.ts(\?|$)/, async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/export const enabled = .*?;/, 'export const enabled = true;');
    await route.fulfill({ response, body });
  });
  await page.route(/\/src\/feedbackFirebase\.ts(\?|$)/, route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      let changed;
      export function subscribeFeedbackAuth(cb) { changed = cb; cb(null); return () => {}; }
      export async function signInForFeedback() { changed({ uid: 'tester', email: 'admin@example.org' }); }
      export async function signOutFeedback() { changed(null); }
      export async function listFeedbackEntries() {
        return [{id:'12345678', topic:'Balancing', message:'Test', status:'reviewed', delivery:'Telegram'}];
      }
      export async function updateFeedbackStatus(id, status) { window.savedStatus = [id, status]; }
      export async function deliver(d) { window.submitted = d; if (!window.retry) throw Error(); return '12345678'; }
    `
  }));
  await page.goto('http://127.0.0.1:3000/?design=premium');
  await page.locator('.main-menu').getByText('Feedback geben').click();
  const dialog = page.locator('.player-feedback');
  await expect(dialog).toBeVisible();
  await dialog.getByText('Entwickler-Eingang (Google)').click();
  await dialog.getByRole('tab', {name: 'Eingang'}).click();
  await expect(dialog).toContainText('Telegram');
  await dialog.getByRole('combobox').selectOption('done');
  await expect.poll(() => page.evaluate(() => (window as any).savedStatus)).toEqual(['12345678', 'done']);
  await dialog.getByTitle('Abmelden').click();
  await expect(dialog.getByRole('tab')).toHaveCount(0);
  await dialog.getByTitle('Feedback schließen').click();
  await enter(page);
  await page.getByTitle('Feedback geben (F)').click();
  await dialog.getByTitle('4 Sterne').click();
  await dialog.getByLabel('Kategorie').selectOption({ label: 'Balancing' });
  await dialog.locator('textarea').fill('Die Staumauer ist im ersten Jahr teuer.');
  const send = dialog.getByRole('button', { name: 'Feedback senden' });
  await send.click();
  await expect(dialog).toContainText('nicht bestätigt');
  expect(await page.evaluate(() => (window as any).submitted)).toMatchObject({
    topic: 'Balancing', rating: 4, context: '', contact: '',
  });
  await dialog.getByRole('checkbox').check();
  await dialog.locator('input[type=email]').fill('test@example.org');
  await page.evaluate(() => { (window as any).retry = true; });
  await expect(dialog).toContainText('Flussatlas Premium');
  await expect(dialog).toContainText('Q1 2026');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('dialog.png') });
  await send.click();
  await expect(dialog).toContainText('RN-12345678');
  await dialog.getByText('Fertig').click();
  expect(errors).toEqual([]);
});

for (const [width, height] of [[320, 640], [390, 844], [844, 390], [1366, 800]])
  test('Auf der Karte gibt es genau einen Feedback-Knopf ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    const button = page.locator('.map-feedback, .head-feedback').filter({ visible: true });
    await expect(button).toHaveCount(1);
    await button.click();
    await expect(page.locator('.player-feedback')).toBeVisible();
  });

test('Telegram, Ersatzmail und Quittung nach unterbrochenem Rückschreiben', () => {
  const source = readFileSync('tools/feedback/Code.gs', 'utf8');
  let telegram = 0, mail = 0, writes = 0;
  const props = new Map<string, string>();
  const mock: any = {
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k: string) => props.get(k), setProperty: (k: string, v: string) => props.set(k, v),
      deleteProperty: (k: string) => props.delete(k)
    }) },
  };
  runInNewContext(source, mock);
  mock.sendTelegram_ = () => { telegram++; };
  mock.sendMail_ = () => { mail++; };
  expect(mock.notify_('ok')).toBe('telegram');
  expect(mail).toBe(0);
  mock.sendTelegram_ = () => { telegram++; throw Error('unreachable'); };
  mock.pending_ = () => [{ name: 'feedback/abc' }];
  mock.format_ = () => 'Test';
  mock.firestore_ = (path: string, method: string, payload: any) => {
    if (++writes === 1) throw Error('offline');
    expect(method).toBe('patch');
    expect(path).not.toContain('fieldPaths=status');
    expect(payload.fields).not.toHaveProperty('status');
    expect(payload.fields.delivery.stringValue).toBe('sent');
    expect(payload.fields.channel.stringValue).toBe('gmail');
  };
  expect(() => mock.processFeedback()).toThrow();
  expect(props.get('receipt_abc')).toBe('gmail');
  props.delete('retryAt');
  mock.processFeedback();
  expect([telegram, mail, writes]).toEqual([2, 1, 2]);
  expect(props.size).toBe(0);
  mock.sendMail_ = () => { throw Error('quota'); };
  expect(() => mock.processFeedback()).toThrow();
  expect(writes).toBe(2);
});

test('Apps Script fragt den Versandstatus in der Datenbank des Spiels ab', () => {
  const config = JSON.parse(readFileSync('firebase-applet-config.json', 'utf8'));
  const settings: Record<string,string> = { FIREBASE_PROJECT_ID: config.projectId };
  const script: any = { PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => settings[k] }) } };
  runInNewContext(readFileSync('tools/feedback/Code.gs', 'utf8'), script);
  expect(script.database_()).toBe('projects/' + config.projectId + '/databases/' + config.firestoreDatabaseId);
  settings.FIRESTORE_DATABASE_ID = '(default)';
  expect(script.database_()).toContain('/databases/(default)');
  script.firestore_ = (_: string, method: string, data: any) => {
    expect(method).toBe('post');
    expect(data.structuredQuery.where.fieldFilter.field.fieldPath).toBe('delivery');
    return [{ document: { name: 'feedback/one' } }];
  };
  expect(script.pending_()).toHaveLength(1);
});
