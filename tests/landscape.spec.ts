import { test, expect } from '@playwright/test';
import * as T from 'three';
import { landscape, type Life } from '../src/landscape';
import { createGrid, neighbors } from '../src/rules';
import type { GameStats, TileData } from '../src/types';

const grain = new T.Texture();
const valley = (
  grid: TileData[][],
  design: 'premium' | 'atlas',
  mode: GameStats['paperFactoryMode'] = 'Vollbetrieb',
  life?: Life,
) => landscape(grid, 0, mode, grain, design, true, life);
type Valley = ReturnType<typeof valley>;

const change = (grid: TileData[][], x: number, y: number, values: Partial<TileData>) =>
  grid.map((row) => row.map((t) => (t.x === x && t.y === y ? { ...t, ...values } : t)));

/** Everything the graphics card receives, in an order that does not depend on when a mesh was built. */
function content({ group, water, animate }: Valley) {
  const batches = group.children.filter((child) => child instanceof T.InstancedMesh) as T.InstancedMesh[];
  const meshes = batches.map((mesh) => {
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
  // Birds, fish, smoke and wheels at one moment.
  animate(3.7);
  group.updateMatrixWorld(true);
  const living: string[] = [];
  for (const layer of group.children)
    if (!(layer instanceof T.InstancedMesh))
      layer.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        const { color, opacity } = part.material as T.MeshBasicMaterial;
        living.push(
          [
            part.geometry.type,
            color?.getHex() ?? part.material.type,
            opacity,
            part.visible,
            ...part.matrixWorld.elements,
          ].join(),
        );
      });
  return { meshes: meshes.sort(), living, field: field ? Buffer.from(field).toString('base64') : '' };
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

test('Tiere, Rauch und Biberteiche folgen Bauten, Artenbestand, Lachs und Fabrik', () => {
  const start = createGrid(() => 0.5);
  const river = start.flat().filter((t) => t.terrain === 'Water');
  const ford = river[Math.floor(river.length / 2)];
  const pass = change(start, ford.x, ford.y, { buildingId: 'fischpass' });
  const dam = change(start, ford.x, ford.y, { buildingId: 'biber_station', impound: 45 });
  const pond = change(dam, ford.x, ford.y, { impound: 80 });
  const model = valley(start, 'premium', 'Vollbetrieb', { salmonHome: false, wildlife: 40 });
  let last = content(model).living;
  const layers = () => model.group.children.filter((child) => child instanceof T.Group);
  for (const [grid, mode, life] of [
    [pass, 'Vollbetrieb', { salmonHome: false, wildlife: 40 }],
    [pass, 'Vollbetrieb', { salmonHome: false, wildlife: 90 }],
    [pass, 'Vollbetrieb', { salmonHome: true, wildlife: 90 }],
    [pass, 'Renaturierung', { salmonHome: true, wildlife: 90 }],
    [dam, 'Renaturierung', { salmonHome: true, wildlife: 90 }],
    // The water rises although the tile itself looks the same.
    [pond, 'Renaturierung', { salmonHome: true, wildlife: 90 }],
    [pond, 'Renaturierung', { salmonHome: true, wildlife: 90, waterLevel: 65, drought: true }],
    [pond, 'Renaturierung', { salmonHome: true, wildlife: 90, waterLevel: 83, drought: false }],
  ] as const) {
    const before = layers();
    const past = model.update(grid, mode, life);
    expect(past).toBeDefined();
    past!.dispose();
    const fresh = valley(grid, 'premium', mode, life);
    const now = content(model);
    expect(now).toEqual(content(fresh));
    expect(now.living).not.toEqual(last);
    expect(model.damGroup.parent).toBe(model.group);
    expect(past!.group.parent).toBeNull();
    expect(before.filter((layer) => !layers().includes(layer))).toEqual([past!.group]);
    expect(layers().filter((layer) => !before.includes(layer))).toHaveLength(1);
    last = now.living;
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

test('Die Schleusen öffnen vor der Absenkung und schließen beim Zurücknehmen', () => {
  const grid = createGrid(() => 0.5);
  const model = valley(grid, 'premium', 'Vollbetrieb', { reservoir: 70 });
  const dam = model.water.uniforms.uDam.value as T.Vector4;
  const state = { reservoir: 45, damAction: 'release' } as const;
  expect(model.update(grid, 'Vollbetrieb', state)).toBeUndefined();
  model.animate(10);
  expect([dam.z, dam.w]).toEqual([0.7, 0]);
  model.animate(10.2);
  expect(dam.w).toBeGreaterThan(0);
  expect(dam.z).toBe(0.7);
  model.animate(11);
  expect(dam.w).toBe(1);
  expect(dam.z).toBeLessThan(0.7);
  expect(dam.z).toBeGreaterThan(0.45);
  model.animate(13);
  expect(dam.z).toBeCloseTo(0.45);
  const fresh = valley(grid, 'premium', 'Vollbetrieb', state);
  expect(content(model)).toEqual(content(fresh));
  model.update(grid, 'Vollbetrieb', { reservoir: 70 });
  model.animate(14);
  expect([dam.z, dam.w]).toEqual([0.7, 0]);
  model.dispose();
  fresh.dispose();
});
