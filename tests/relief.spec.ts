import { test, expect } from '@playwright/test';
import { GROUND, reliefMap, type Ground } from '../src/relief';

const map = reliefMap(true);
const kinds = Object.keys(GROUND) as Ground[];

test('Das Relief endet am Feldrand auf gleicher Höhe', () => {
  for (const kind of ['meadow', 'forest'] as const)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      // Middle of an edge and the corner beside it.
      for (const [x, z] of [
        [0.866 * Math.cos(a), 0.866 * Math.sin(a)],
        [Math.sin(a), Math.cos(a)],
      ])
        expect(Math.abs(map.lift(kind, 0.21, 7.3 + x, 11.9 + z, x, z))).toBeLessThan(1e-6);
    }
});

test('Wiese und Wald haben sichtbare, aber begrenzte Höhen', () => {
  for (const kind of ['meadow', 'forest'] as const) {
    const heights = Array.from({ length: 900 }, (_, i) =>
      map.lift(kind, 0.2, (i % 30) * 0.31, Math.floor(i / 30) * 0.31, 0, 0),
    );
    const low = Math.min(...heights),
      high = Math.max(...heights);
    expect(high - low).toBeGreaterThan(0.08);
    expect(low).toBeGreaterThan(-0.1);
    expect(high).toBeLessThan(0.13);
  }
});

test('Jede Geländeart hat eine eigene Ebene in der Displacement-Map', () => {
  const { data, width, height, depth } = map.texture.image;
  expect(depth).toBe(kinds.length);
  const layer = width * height * 4;
  const seen = new Set<string>();
  for (let k = 0; k < depth; k++) {
    const part = (data as Uint8Array).subarray(k * layer, (k + 1) * layer);
    let low = 255,
      high = 0;
    for (let i = 0; i < part.length; i += 4) {
      low = Math.min(low, part[i]);
      high = Math.max(high, part[i]);
    }
    // The full range is used, so that the 8 bits resolve the height well.
    expect([low, high]).toEqual([0, 255]);
    seen.add(part.subarray(0, 4000).join());
  }
  expect(seen.size).toBe(depth);
});
