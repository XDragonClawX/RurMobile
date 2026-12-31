import { test, expect } from '@playwright/test';
import * as T from 'three';
import { landscape } from '../src/landscape';
import { createGrid, neighbors } from '../src/rules';
import type { TileData } from '../src/types';

const grain = new T.Texture();
const valley = (grid: TileData[][], design: 'premium' | 'atlas', mode = 'Vollbetrieb' as const) =>
  landscape(grid, 0, mode, grain, design, true);
type Valley = ReturnType<typeof valley>;

const change = (grid: TileData[][], x: number, y: number, values: Partial<TileData>) =>
  grid.map((row) => row.map((t) => (t.x === x && t.y === y ? { ...t, ...values } : t)));

/** Everything the graphics card receives, in an order that does not depend on when a mesh was built. */
function content({ group, water }: Valley) {
  const meshes = (group.children as T.InstancedMesh[]).map((mesh) => {
    const own = Object.entries(mesh.geometry.attributes)
      .filter(
        ([, a]) => !('isInterleavedBufferAttribute' in a) || a.data instanceof T.InstancedInterleavedBuffer,
      )
      .filter(([, a]) => 'isInterleavedBufferAttribute' in a || a instanceof T.InstancedBufferAttribute)
      .map(([name, a]) => name + Array.from('data' in a ? a.data.array : a.array));
    return [
      mesh.name,
      mesh.count,
      Array.from(mesh.instanceMatrix.array),
      Array.from(mesh.instanceColor?.array ?? []),
      own,
    ].join('|');
  });
  const field = water.uniforms.uField?.value.image.data as Uint8Array | undefined;
  return { meshes: meshes.sort(), field: field ? Buffer.from(field).toString('base64') : '' };
}

for (const design of ['premium', 'atlas'] as const)
  test(`Ein teilweise erneuertes Tal gleicht einem neu gebauten: ${design}`, () => {
    const start = createGrid(() => 0.5);
    const river = start.flat().filter((t) => t.terrain === 'Water');
    const ford = river[Math.floor(river.length / 2)];
    const bank = neighbors(start, ford.x, ford.y).find((t) => t.terrain !== 'Water') ?? start[0][0];
    const built = change(start, ford.x, ford.y, { buildingId: 'fischpass', wrrl_quality: 2 });
    const wooded = change(built, bank.x, bank.y, { terrain: 'Auwald', moisture: 90 });

    const model = valley(start, design);
    for (const grid of [built, wooded, start]) {
      model.update(grid, 'Vollbetrieb');
      const fresh = valley(grid, design);
      expect(content(model)).toEqual(content(fresh));
      fresh.dispose();
    }
    model.dispose();
  });

test('Ein Bauwerk erneuert nur die Abschnitte in seiner Umgebung', () => {
  const start = createGrid(() => 0.5);
  const river = start.flat().filter((t) => t.terrain === 'Water');
  const ford = river[Math.floor(river.length / 2)];
  const model = valley(start, 'premium');
  const before = new Set(model.group.children);
  model.update(change(start, ford.x, ford.y, { buildingId: 'fischpass' }), 'Vollbetrieb');
  const renewed = model.group.children.filter((mesh) => !before.has(mesh)).length;
  expect(renewed).toBeGreaterThan(0);
  expect(renewed).toBeLessThan(before.size / 4);
  model.dispose();
});

test('Ohne sichtbare Änderung bleibt das Tal unberührt', () => {
  const start = createGrid(() => 0.5);
  const model = valley(start, 'premium');
  const before = [...model.group.children];
  model.update(change(start, 3, 3, { ffh_value: 99 }), 'Vollbetrieb');
  expect(model.group.children).toEqual(before);
  model.dispose();
});
