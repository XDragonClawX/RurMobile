import { test, expect } from '@playwright/test';
import { enter, experienced } from './start';

test.use({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  storageState: experienced,
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
  reducedMotion: 'reduce',
});

// A fixed gesture and seed allow a before/after comparison. Count submitted
// work separately from browser timings, which depend on the machine and GPU.
for (const [width, height] of [
  [390, 844],
  [844, 390],
]) {
  test('Mobile Karte ' + width, async ({ page }, info) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 500));
    });
    await page.addInitScript(() => {
      let seed = 54321;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      const stats = { triangles: 0, draws: 0, paths: 0, fills: 0 };
      Object.assign(window, { mapStats: stats });
      const gl = WebGL2RenderingContext.prototype;
      const indexed = gl.drawElementsInstanced,
        arrays = gl.drawArraysInstanced;
      gl.drawElementsInstanced = function (...args) {
        stats.draws++;
        if (args[0] === this.TRIANGLES) stats.triangles += (args[1] * args[4]) / 3;
        indexed.apply(this, args);
      };
      gl.drawArraysInstanced = function (...args) {
        stats.draws++;
        if (args[0] === this.TRIANGLES) stats.triangles += (args[2] * args[3]) / 3;
        arrays.apply(this, args);
      };
      const path = Path2D.prototype.closePath;
      Path2D.prototype.closePath = function () {
        stats.paths++;
        path.call(this);
      };
      const fill = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (...args) {
        stats.fills++;
        fill.apply(this, args);
      };
    });
    await page.goto('http://127.0.0.1:3000/?design=premium');
    await enter(page);
    const canvas = page.locator('#rur-3d');
    await expect(canvas).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath('start.png') });
    const measure = () =>
      page.locator('canvas[tabindex]').evaluate(async (hud: HTMLCanvasElement) => {
        const stats = (window as Window & typeof globalThis & { mapStats: Record<string, number> }).mapStats;
        const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
        const { x, y, width, height } = hud.getBoundingClientRect();
        const timings: number[] = [],
          frames: number[] = [];
        let prev = await frame();
        for (const key in stats) stats[key] = 0;
        for (let i = 0; i < 32; i++) {
          const start = performance.now();
          hud.dispatchEvent(
            new WheelEvent('wheel', {
              clientX: x + width * 0.48,
              clientY: y + height * 0.48,
              deltaY: i % 16 < 8 ? -22 : 22,
              cancelable: true,
              bubbles: true,
            }),
          );
          timings.push(performance.now() - start);
          const now = await frame();
          frames.push(now - prev);
          prev = now;
        }
        const median = (samples: number[]) => samples.sort((a, b) => a - b)[samples.length / 2];
        return {
          ms: median(timings),
          frameMs: median(frames),
          draws: stats.draws / 32,
          triangles: Math.round(stats.triangles / 32),
          paths: stats.paths / 32,
          fills: stats.fills / 32,
        };
      });
    const checkZoom = async (label: string) => {
      const result = await measure();
      console.log(width, label, result);
      // Check submitted work, not timing: CI and mobile GPUs have different speeds.
      expect(result.draws).toBeGreaterThan(0);
      expect(result.triangles).toBeGreaterThan(0);
      expect(result.triangles).toBeLessThan(width === 390 ? 300000 : 550000);
      expect(result.paths).toBeLessThan(5);
      expect(result.fills).toBe(0);
    };
    await checkZoom('zoom');
    await page.getByTitle('Karte zentrieren').click();
    const hud = page.locator('canvas[tabindex]');
    const box = (await hud.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchEnd' | 'touchMove', dx = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [{ x: Math.round(box.x + box.width * 0.5 + dx), y: Math.round(box.y + box.height * 0.5) }],
      });
    await touch('touchStart');
    for (let i = 1; i <= 12; i++) await touch('touchMove', i * 6);
    await touch('touchEnd');
    await page.screenshot({ path: info.outputPath('pan.png') });
    await page.getByTitle('Vergrößern').click();
    await page.screenshot({ path: info.outputPath('near.png') });
    await checkZoom('near');
    await page.getByTitle('Ganzes Tal zeigen').click();
    await page.screenshot({ path: info.outputPath('far.png') });
    await page.getByTitle('Karte zentrieren').click();
    const mini = page.locator('.rur-mini');
    const viewport = () => mini.evaluate((el: HTMLCanvasElement) => el.toDataURL());
    const beforePinch = await viewport();
    for (let d = 32; d <= 64; d += 4) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: d === 32 ? 'touchStart' : 'touchMove',
        touchPoints: [-1, 1].map((side, id) => ({
          id,
          x: Math.round(box.x + box.width * 0.5) + d * side,
          y: Math.round(box.y + box.height * 0.5),
        })),
      });
    }
    await touch('touchEnd');
    await expect.poll(viewport).not.toBe(beforePinch);
    expect(errors).toEqual([]);
  });
}
