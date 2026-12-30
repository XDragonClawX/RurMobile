import * as T from 'three';
import { center, level, W } from './landscape';
import { riverCenter } from './rules';
import type { GameStats, TileData } from './types';

/**
 * "Eifelmorgen": the valley as a cosy low-poly diorama in early morning light.
 * Everything is procedural. One instanced batch per shape, a single water sheet whose
 * banks, gravel bars and foam come from a small field texture, and a few animated props.
 */

export const MIST = '#dfe2d2';
const BOUNDS = { x0: -0.9, x1: 27.7, z0: -1, z1: 23.5 };

/* ---------- River ---------- */

/** Measures that turn a walled bank back into a natural one. */
const NATURAL = new Set(['ufer_entfesselung', 'auenwald', 'altarm', 'kiesbett', 'deichrueck', 'totholz']);
const riverX = (row: number) => (riverCenter(row) + 0.25) * W;
const riverRow = (x: number, y: number) => {
  const d = Math.abs(x - riverCenter(y));
  return d < 0.95 || (y >= 13 && d < 1.5);
};
const isWater = (grid: TileData[][], x: number, y: number) => {
  const t = grid[y]?.[x];
  return t ? t.terrain === 'Water' : riverRow(x, y);
};
const DIRECTIONS = [0, 1, 2, 3, 4, 5].map((i) => (i * Math.PI) / 3);
/** The offset coordinates of the neighbour in direction i, counted clockwise from the east. */
function neighbour(x: number, y: number, i: number): [number, number] {
  const a = DIRECTIONS[i];
  const row = y + Math.round(Math.sin(a));
  const cx = center(x, Math.abs(y))[0];
  return [Math.round((cx + Math.cos(a) * W) / W - Math.abs(row % 2) / 2), row];
}

/** Straight concrete revetment on the right bank of the middle course, until a measure removes it. */
export function walls(grid: TileData[][]) {
  const found: { x: number; y: number; side: number }[] = [];
  for (const t of grid.flat()) {
    if (t.terrain === 'Water' || t.y < 5 || t.y > 11 || t.x < riverCenter(t.y)) continue;
    if (NATURAL.has(t.buildingId ?? '')) continue;
    for (let side = 0; side < 6; side++) {
      const [nx, ny] = neighbour(t.x, t.y, side);
      const other = grid[ny]?.[nx];
      if (other?.terrain === 'Water' && !NATURAL.has(other.buildingId ?? ''))
        found.push({ x: t.x, y: t.y, side });
    }
  }
  return found;
}

/** Meadows on the right bank that serve as the building site while nothing has been built there. */
function buildingSite(grid: TileData[][]) {
  return grid
    .flat()
    .filter((t) => {
      const d = t.x - riverCenter(t.y);
      return t.terrain === 'Wiese' && !t.buildingId && !t.cityName && t.y >= 6 && t.y <= 11 && d > 1.7 && d < 3;
    })
    .sort((a, b) => Math.abs(a.y - 8.6) - Math.abs(b.y - 8.6))
    .slice(0, 3);
}

const SIZE = 512;
const FIELD = { x: -9, z: -9, w: 46, h: 42 };
type Course = { tile: Int16Array; along: Float32Array; across: Float32Array };
let course: Course | undefined;
/** The river itself never moves, so its curve coordinates are computed once. */
function riverCourse(): Course {
  if (course) return course;
  const line: [number, number, number][] = [];
  for (let row = -7; row <= 23; row += 0.4) {
    const x = riverX(row),
      z = row * 1.5,
      p = line.at(-1);
    line.push([x, z, p ? p[2] + Math.hypot(x - p[0], z - p[1]) : -22]);
  }
  const tile = new Int16Array(SIZE * SIZE * 2);
  const along = new Float32Array(SIZE * SIZE),
    across = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++) {
    const z = FIELD.z + ((j + 0.5) / SIZE) * FIELD.h;
    const near = T.MathUtils.clamp(Math.round((z / 1.5 + 7) / 0.4), 0, line.length - 1);
    for (let i = 0; i < SIZE; i++) {
      const x = FIELD.x + ((i + 0.5) / SIZE) * FIELD.w,
        at = j * SIZE + i;
      let best = Infinity;
      for (let row = Math.floor(z / 1.5); row <= Math.floor(z / 1.5) + 1; row++) {
        const shift = Math.abs(row % 2) / 2,
          col = Math.round(x / W - shift);
        const d = (x - (col + shift) * W) ** 2 + (z - row * 1.5) ** 2;
        if (d >= best) continue;
        best = d;
        tile[at * 2] = col;
        tile[at * 2 + 1] = row;
      }
      best = Infinity;
      for (let k = Math.max(1, near - 6); k <= Math.min(line.length - 1, near + 6); k++) {
        const [ax, az, as] = line[k - 1],
          [bx, bz, bs] = line[k];
        const ex = bx - ax,
          ez = bz - az;
        const t = T.MathUtils.clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
        const dx = x - ax - ex * t,
          dz = z - az - ez * t,
          d = Math.hypot(dx, dz);
        if (d >= best) continue;
        best = d;
        along[at] = as + (bs - as) * t;
        across[at] = d * Math.sign(ex * dz - ez * dx);
      }
    }
  }
  return (course = { tile, along, across });
}

type Bar = { x: number; z: number; rx: number; rz: number; yaw: number };
type Obstacle = { x: number; z: number; r: number };
/** R: water depth, G: foam around obstacles, BA: position along and across the current. */
function riverField(grid: TileData[][], bars: Bar[], obstacles: Obstacle[]) {
  const { tile, along, across } = riverCourse();
  const walled = new Set(walls(grid).map((w) => w.x + ',' + w.y));
  let mask = new Float32Array(SIZE * SIZE),
    swap = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < mask.length; i++) {
    const x = tile[i * 2],
      y = tile[i * 2 + 1];
    // Water reaches right up to a wall, elsewhere a gravel shore remains.
    mask[i] = isWater(grid, x, y) || walled.has(x + ',' + y) ? 1 : 0;
  }
  const radius = 4;
  for (let pass = 0; pass < 6; pass++) {
    const step = pass % 2 ? SIZE : 1,
      line = pass % 2 ? 1 : SIZE;
    for (let l = 0; l < SIZE; l++) {
      let sum = 0;
      const at = (k: number) => l * line + T.MathUtils.clamp(k, 0, SIZE - 1) * step;
      for (let k = -radius; k <= radius; k++) sum += mask[at(k)];
      for (let k = 0; k < SIZE; k++) {
        swap[at(k)] = sum / (radius * 2 + 1);
        sum += mask[at(k + radius + 1)] - mask[at(k - radius)];
      }
    }
    [mask, swap] = [swap, mask];
  }
  const foam = swap.fill(0);
  const around = (x: number, z: number, r: number, visit: (i: number, x: number, z: number) => void) => {
    const cell = (v: number, o: number, s: number) => Math.round(((v - o) / s) * SIZE);
    for (let j = Math.max(0, cell(z - r, FIELD.z, FIELD.h)); j < Math.min(SIZE, cell(z + r, FIELD.z, FIELD.h)); j++)
      for (let i = Math.max(0, cell(x - r, FIELD.x, FIELD.w)); i < Math.min(SIZE, cell(x + r, FIELD.x, FIELD.w)); i++)
        visit(
          j * SIZE + i,
          FIELD.x + ((i + 0.5) / SIZE) * FIELD.w - x,
          FIELD.z + ((j + 0.5) / SIZE) * FIELD.h - z,
        );
  };
  for (const b of bars)
    around(b.x, b.z, Math.max(b.rx, b.rz) * 1.7, (i, dx, dz) => {
      const u = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw),
        v = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
      const e = Math.hypot(u / b.rx, v / b.rz) + Math.sin(Math.atan2(v, u) * 3 + b.x) * 0.08;
      mask[i] = Math.min(mask[i], Math.max(0, 0.58 + (e - 1) * 0.75));
    });
  for (const o of obstacles)
    around(o.x, o.z, o.r + 0.42, (i, dx, dz) => {
      foam[i] = Math.max(foam[i], T.MathUtils.clamp(1 - (Math.hypot(dx, dz) - o.r) / 0.42, 0, 1));
    });
  const data = new Uint16Array(SIZE * SIZE * 4),
    half = T.DataUtils.toHalfFloat;
  for (let i = 0; i < mask.length; i++) {
    data[i * 4] = half(mask[i]);
    data[i * 4 + 1] = half(foam[i]);
    data[i * 4 + 2] = half(along[i]);
    data[i * 4 + 3] = half(across[i]);
  }
  const field = new T.DataTexture(data, SIZE, SIZE, T.RGBAFormat, T.HalfFloatType);
  field.minFilter = field.magFilter = T.LinearFilter;
  field.needsUpdate = true;
  return field;
}

/* ---------- Materials ---------- */

const PATCH_VERTEX = `
  vec4 patchPos = vec4(transformed, 1.);
  vec3 patchNormal = normal;
  #ifdef USE_INSTANCING
    patchPos = instanceMatrix * patchPos;
    patchNormal = mat3(instanceMatrix) * patchNormal;
  #endif
  vWorld = (modelMatrix * patchPos).xyz;
  vUp = normalize(mat3(modelMatrix) * patchNormal);`;
// Outside the playable area everything dissolves into the morning mist.
const MIST_FRAGMENT = `
  vec2 beyond = max(max(uBounds.xy - vWorld.xz, vWorld.xz - uBounds.zw), 0.);
  float veil = smoothstep(.2, 6.2, length(beyond));
  veil = max(veil, .42 * smoothstep(4.5, -2.5, vWorld.z));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, veil);`;

type Uniforms = Record<string, T.IUniform>;
function patch<M extends T.Material>(material: M, name: string, uniforms: Uniforms, color = '', surface = '') {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const varyings = 'varying vec3 vWorld;\nvarying vec3 vUp;\n';
    shader.vertexShader =
      varyings + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + PATCH_VERTEX);
    shader.fragmentShader =
      varyings +
      'uniform vec4 uBounds;\nuniform vec3 uMist;\nuniform sampler2D uGrain;\nuniform sampler2D uField;\nuniform float uTime;\n' +
      HELPERS +
      shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + surface)
        .replace('#include <fog_fragment>', MIST_FRAGMENT);
  };
  // The injected code is not part of three's own program key.
  material.customProgramCacheKey = () => 'eifel-' + name;
  return material;
}

const HELPERS = `
  float grainAt(vec2 p) { return texture2D(uGrain, p).r; }
  vec2 hash2(vec2 p) {
    return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
  }
  // Rounded river pebbles: distance to the rim of the nearest stone and its random shade.
  vec2 pebbles(vec2 p) {
    vec2 cell = floor(p), local = fract(p);
    float first = 9., second = 9., shade = 0.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j)), h = hash2(cell + o);
      float d = length(o + .15 + .7 * h - local);
      if (d < first) { second = first; first = d; shade = h.x; } else second = min(second, d);
    }
    return vec2(min(second - first, (.4 + .16 * shade - first) * 1.3), shade);
  }
`;

const GROUND = `
  float patchy = grainAt(vWorld.xz * .17);
  float fleck = grainAt(vWorld.zx * .9);
  diffuseColor.rgb *= mix(vec3(.86, .92, .86), vec3(1.1, 1.06, .94), smoothstep(.36, .64, patchy));
  diffuseColor.rgb *= .93 + .16 * smoothstep(.4, .62, fleck);`;
const FOLIAGE = `
  diffuseColor.rgb *= mix(vec3(.62, .76, .74), vec3(1.16, 1.1, .92), smoothstep(-.55, .85, vUp.y));
  diffuseColor.rgb *= .92 + .18 * grainAt(vWorld.xz * .8 + vWorld.y);`;
const WATER = `
  vec4 river = texture2D(uField, (vWorld.xz - vec2(${FIELD.x}., ${FIELD.z}.)) / vec2(${FIELD.w}., ${FIELD.h}.));
  float rough = grainAt(vWorld.xz * .33) - .5;
  float level = river.r + rough * .09;
  float wet = smoothstep(.55, .575, level);
  float depth = smoothstep(.57, .97, level);
  vec2 current = river.ba;
  vec2 stones = pebbles(vWorld.xz * 6.4);
  vec2 cobbles = pebbles(vWorld.xz * 2.7 + 7.);
  float stone = smoothstep(.02, .2, stones.x);
  vec3 gravel = mix(vec3(.4, .35, .265), mix(vec3(.38, .35, .285), vec3(.68, .62, .5), stones.y), stone);
  gravel = mix(gravel, mix(vec3(.34, .33, .29), vec3(.66, .63, .55), cobbles.y), smoothstep(.02, .1, cobbles.x) * step(.74, cobbles.y));
  gravel *= 1. - .38 * smoothstep(.47, .56, level);
  // The noise is stretched along the current, so the streaks follow every bend.
  float drift = grainAt(vec2(current.x * .045 - uTime * .011, current.y * .26));
  float ripple = grainAt(vec2(current.x * .13 - uTime * .035, current.y * .62 + drift * .3));
  float fine = grainAt(vec2(current.x * .34 - uTime * .075, current.y * 1.15 - drift * .4));
  vec3 shallow = gravel * vec3(.52, .86, .8) + vec3(.012, .075, .075);
  vec3 middle = vec3(.05, .225, .225);
  vec3 pool = vec3(.018, .115, .135);
  vec3 stream = mix(shallow, middle, smoothstep(.04, .5, depth + (drift - .5) * .5));
  stream = mix(stream, pool, smoothstep(.5, 1.05, depth + (drift - .5) * .75));
  stream += vec3(.10, .15, .13) * smoothstep(.55, .6, ripple) * smoothstep(.1, .5, depth) * .55;
  stream += vec3(.34, .37, .32) * smoothstep(.655, .68, fine) * smoothstep(.46, .56, ripple);
  float caustic = 1. - smoothstep(.0, .035, abs(fine * .55 + ripple * .45 - .5));
  stream += vec3(.10, .14, .11) * caustic * (1. - smoothstep(.05, .45, depth));
  // Foam: a breathing line along the banks and rings that wander off obstacles.
  float lap = .012 * sin(uTime * 1.1 + current.x * 2.3);
  float foam = smoothstep(.575, .585, level + lap) * (1. - smoothstep(.6, .625, level + lap)) * smoothstep(.4, .55, fine + .06);
  float ring = river.g;
  float waves = sin(ring * 11. + uTime * 1.7 + (ripple - .5) * 22.);
  foam = max(foam, .8 * smoothstep(.45, .9, waves) * smoothstep(.12, .6, ring) * smoothstep(.46, .56, fine + ring * .1));
  foam = max(foam, smoothstep(.78, .98, ring + (fine - .5) * 1.1));
  stream = mix(stream, vec3(.86, .9, .84), clamp(foam, 0., 1.) * .88);
  diffuseColor.rgb = mix(gravel, stream, wet);`;
const WATER_SURFACE = `
  roughnessFactor = mix(.96, .34, wet);
  normal = normalize(normal + wet * vec3(ripple - .5, fine - .5, 0.) * .42);`;

/* ---------- Shapes ---------- */

const randomStream = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** Six-sided solid from a profile of [radius, height] pairs; closed at the top. */
function hexSolid(profile: [number, number][]) {
  const positions: number[] = [];
  const at = (i: number, [r, y]: [number, number]) => [Math.sin(DIRECTIONS[i % 6]) * r, y, Math.cos(DIRECTIONS[i % 6]) * r];
  for (let i = 0; i < 6; i++) {
    positions.push(0, profile[0][1], 0, ...at(i, profile[0]), ...at(i + 1, profile[0]));
    for (let k = 1; k < profile.length; k++) {
      const a = at(i, profile[k - 1]),
        b = at(i + 1, profile[k - 1]),
        c = at(i, profile[k]),
        d = at(i + 1, profile[k]);
      positions.push(...a, ...c, ...d, ...a, ...d, ...b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A slightly irregular faceted ball, so no two crowns look machine-made once rotated. */
function crown(detail: number, wobble: number) {
  const geometry = new T.IcosahedronGeometry(1, detail),
    p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const r = 1 + wobble * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - y * 2.9);
    p.setXYZ(i, x * r, Math.max(y * r, -0.72), z * r);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Willow crown: a dome whose lower edge hangs down in strands. */
function willowCrown() {
  const sides = 18,
    geometry = new T.SphereGeometry(1, sides, 4, 0, Math.PI * 2, 0, Math.PI * 0.56),
    p = geometry.attributes.position;
  for (let i = sides + 1; i < p.count; i++) {
    const k = (i % (sides + 1)) % sides,
      fold = (k % 2 ? 1.1 : 0.86) + 0.07 * Math.sin(k * 2.3 + Math.floor(i / (sides + 1)));
    p.setXYZ(i, p.getX(i) * fold, p.getY(i) + (k % 2 ? 0.03 : -0.09), p.getZ(i) * fold);
  }
  for (let i = p.count - sides - 1; i < p.count; i++) {
    const k = (i - (p.count - sides - 1)) % sides;
    p.setXYZ(i, p.getX(i) * 0.95, k % 2 ? -0.98 : -0.4, p.getZ(i) * 0.95);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Upright blades around a centre; one geometry serves grass tufts, reeds and sedge. */
function blades(count: number, lean: number) {
  const positions: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = i * 2.4,
      r = 0.12 + 0.3 * ((i * 0.618) % 1),
      h = 0.65 + 0.35 * ((i * 0.382) % 1);
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const wx = Math.cos(a + 1.9) * 0.085,
      wz = Math.sin(a + 1.9) * 0.085;
    positions.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  // Lit like the ground they grow from, otherwise half of the blades turn black.
  geometry.setAttribute('normal', new T.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return geometry;
}

function gable() {
  const shape = new T.Shape([new T.Vector2(-0.5, 0), new T.Vector2(0.5, 0), new T.Vector2(0, 1)]);
  return new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
}

/** An uneven flat patch, used for mud, ponds and gravel on top of a tile. */
function puddle() {
  const shape = new T.Shape();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2,
      r = 0.86 + 0.14 * Math.sin(a * 3 + 1) * Math.cos(a * 2);
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new T.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

const makeShapes = () => ({
  body: hexSolid([
    [0.9, 0],
    [0.948, -0.022],
    [0.968, -0.07],
    [0.968, -1.3],
  ]),
  plate: hexSolid([
    [0.868, 0.03],
    [0.888, 0.018],
    [0.89, -0.02],
  ]),
  patch: puddle(),
  crown: crown(1, 0.13),
  willow: willowCrown(),
  fir: new T.ConeGeometry(1, 1, 7).translate(0, 0.5, 0),
  hill: new T.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2),
  tuft: blades(7, 0.2),
  reed: blades(9, 0.05),
  bud: new T.IcosahedronGeometry(1),
  stone: crown(0, 0.2),
  box: new T.BoxGeometry().translate(0, 0.5, 0),
  gable: gable(),
  spire: new T.ConeGeometry(Math.SQRT1_2, 1, 4, 1, false, Math.PI / 4).translate(0, 0.5, 0),
  post: new T.CylinderGeometry(0.82, 1, 1, 9).translate(0, 0.5, 0),
  shade: new T.CircleGeometry(1, 14).rotateX(-Math.PI / 2),
});
type Shape = keyof ReturnType<typeof makeShapes>;

/* ---------- Seasons ---------- */

const SEASONS = [
  {
    meadow: ['#a3bb5c', '#94b35a', '#b3c266', '#9ab36a', '#a9b95b'],
    wet: ['#84a857', '#8fb062'],
    floor: '#7f9a56',
    alder: ['#6c9b4c', '#7da653', '#5a8a48', '#88ad58'],
    willow: ['#aebf74', '#bac983', '#9fb56a'],
    fir: ['#4b7558', '#557f5c'],
    tuft: ['#86a24d', '#97b058'],
    field: ['#cdb672', '#bda562'],
    flowers: ['#fff6e0', '#f6d667', '#e9a0a8', '#b7a2dc'],
  },
  {
    meadow: ['#9cb055', '#8fa851', '#adb65c', '#96a95e', '#a3ae52'],
    wet: ['#7d9f50', '#88a759'],
    floor: '#738f4f',
    alder: ['#5b8a43', '#6a964a', '#4d7b40', '#779f4f'],
    willow: ['#9fb368', '#abbd76', '#91a85f'],
    fir: ['#446e52', '#4d7656'],
    tuft: ['#7d9947', '#8fa650'],
    field: ['#e2c069', '#d1ab54'],
    flowers: ['#fff6e0', '#f2c64f', '#e58c7a', '#a995d6'],
  },
  {
    meadow: ['#bdb167', '#b1a75f', '#c6b870', '#aca763'],
    wet: ['#a09f5a', '#a8a661'],
    floor: '#8f8650',
    alder: ['#cf8f3f', '#b9753a', '#d9a94c', '#a3853f'],
    willow: ['#cdb75c', '#d8c36c', '#bca950'],
    fir: ['#456c50', '#4f7555'],
    tuft: ['#a3954d', '#b3a259'],
    field: ['#a98a5a', '#97794d'],
    flowers: ['#e8dcb8', '#d9b05a', '#c98a5e', '#b59b6a'],
  },
  {
    meadow: ['#ccd8dc', '#c1cfd6', '#d6dfdf', '#bccad2'],
    wet: ['#b2c3c8', '#bccbcd'],
    floor: '#cfd8d0',
    alder: ['#8f8778', '#a0988a', '#847f74', '#aaa496'],
    willow: ['#b3a67e', '#c0b58e', '#a69a75'],
    fir: ['#7f9c8c', '#8ca797'],
    tuft: ['#b7b795', '#c4c3a4'],
    field: ['#dcdccf', '#cbc9b8'],
    flowers: [],
  },
];
const CONCRETE = ['#bdbab0', '#b2afa6', '#c6c3b8'];
const SLATE = ['#5b6670', '#66717a', '#525d68'];
const PEBBLE = ['#cabfa3', '#a9a594', '#dcd2b8', '#97968a'];

/* ---------- Animated props ---------- */

type Part = [shape: 'box' | 'post' | 'ball', color: string, x: number, y: number, z: number, w: number, h: number, d: number, tilt?: number];

function excavator(make: (group: T.Object3D, parts: Part[], shadow: boolean) => void) {
  const root = new T.Group(),
    turret = new T.Group(),
    boom = new T.Group(),
    arm = new T.Group(),
    bucket = new T.Group();
  const yellow = '#eeb22f',
    dark = '#3d3f3f';
  make(root, [
    ['box', dark, 0, 0, 0.25, 0.92, 0.2, 0.2],
    ['box', dark, 0, 0, -0.25, 0.92, 0.2, 0.2],
    ['box', '#5b5a55', 0, 0.09, 0, 0.5, 0.14, 0.36],
    ...[-0.32, -0.11, 0.11, 0.32].flatMap((x): Part[] => [
      ['box', '#77756d', x, 0.05, 0.355, 0.11, 0.1, 0.02],
      ['box', '#77756d', x, 0.05, -0.355, 0.11, 0.1, 0.02],
    ]),
  ], true);
  turret.position.y = 0.23;
  make(turret, [
    ['box', yellow, -0.1, 0, 0, 0.66, 0.2, 0.52],
    ['box', '#d99a22', -0.33, 0.02, 0, 0.24, 0.3, 0.54],
    ['box', yellow, 0.08, 0.18, -0.13, 0.3, 0.3, 0.25],
    ['box', '#b9d6d8', 0.1, 0.24, -0.13, 0.29, 0.19, 0.262],
    ['box', '#fbe3a2', 0.08, 0.48, -0.13, 0.34, 0.035, 0.29],
    ['post', dark, -0.3, 0.3, 0.14, 0.035, 0.16, 0.035],
  ], true);
  boom.position.set(0.12, 0.14, 0.12);
  make(boom, [['box', yellow, 0, 0, 0, 0.12, 0.78, 0.11]], false);
  arm.position.y = 0.76;
  make(arm, [
    ['box', '#e3a526', 0, 0, 0, 0.095, 0.56, 0.09],
    ['box', '#8d8c84', -0.07, 0.03, 0, 0.035, 0.32, 0.035],
  ], false);
  bucket.position.y = 0.55;
  make(bucket, [
    ['box', '#6c6a62', 0.05, 0, 0, 0.2, 0.17, 0.24],
    ['box', '#8c8a80', 0.15, 0.13, 0, 0.05, 0.07, 0.24],
  ], false);
  arm.add(bucket);
  boom.add(arm);
  turret.add(boom);
  root.add(turret);
  const animate = (t: number) => {
    const dig = Math.sin(t * 0.7);
    turret.rotation.y = 0.35 + Math.sin(t * 0.35) * 0.4;
    boom.rotation.z = -0.62 - dig * 0.13;
    arm.rotation.z = -1.72 + Math.sin(t * 0.7 + 0.9) * 0.26;
    bucket.rotation.z = -0.55 + Math.sin(t * 0.7 + 1.8) * 0.45;
  };
  return { root, animate };
}

function heron(make: (group: T.Object3D, parts: Part[], shadow: boolean) => void) {
  const root = new T.Group(),
    body = new T.Group(),
    neck = new T.Group();
  make(root, [
    ['post', '#a5803f', 0, 0, 0.03, 0.012, 0.36, 0.012],
    ['post', '#a5803f', 0.04, 0, -0.03, 0.012, 0.36, 0.012],
    ['box', '#a5803f', 0.03, 0, 0.03, 0.1, 0.012, 0.02],
    ['box', '#a5803f', 0.07, 0, -0.03, 0.1, 0.012, 0.02],
  ], true);
  body.position.y = 0.41;
  make(body, [
    ['ball', '#93a3b0', 0, 0, 0, 0.17, 0.085, 0.085, 0.35],
    ['ball', '#6f8191', -0.05, 0.005, 0.045, 0.16, 0.055, 0.045, 0.38],
    ['ball', '#6f8191', -0.05, 0.005, -0.045, 0.16, 0.055, 0.045, 0.38],
    ['ball', '#46535f', -0.17, -0.055, 0, 0.09, 0.022, 0.05, 0.4],
    ['ball', '#f2f3ec', 0.1, 0.03, 0, 0.07, 0.075, 0.055],
  ], true);
  neck.position.set(0.14, 0.06, 0);
  make(neck, [
    ['post', '#eceee8', 0, 0, 0, 0.034, 0.15, 0.034, -0.95],
    ['post', '#eceee8', 0.115, 0.075, 0, 0.029, 0.14, 0.029, 0.35],
    ['post', '#eceee8', 0.068, 0.2, 0, 0.026, 0.1, 0.026, -0.9],
    ['ball', '#f5f5ee', 0.165, 0.27, 0, 0.058, 0.042, 0.038],
    ['ball', '#27323c', 0.105, 0.295, 0, 0.09, 0.014, 0.022, 0.12],
    ['post', '#eda035', 0.2, 0.265, 0, 0.02, 0.17, 0.02, -1.66],
  ], true);
  body.add(neck);
  root.add(body);
  const animate = (t: number) => {
    body.position.y = 0.41 + Math.sin(t * 1.3) * 0.008;
    // Mostly still, now and then a slow look into the water.
    const look = Math.max(0, Math.sin(t * 0.42) - 0.55) / 0.45;
    neck.rotation.z = Math.sin(t * 1.3 + 0.6) * 0.035 - look * 0.5;
  };
  return { root, animate };
}

/* ---------- The valley ---------- */

export function eifelLandscape(
  grid: TileData[][],
  season: number,
  mode: GameStats['paperFactoryMode'],
  grain: T.Texture,
  compact: boolean,
) {
  const look = SEASONS[season],
    winter = season === 3;
  const group = new T.Group();
  const time = { value: 0 };
  const shapes = makeShapes();
  const batches = new Map<Shape, { matrix: T.Matrix4; color: T.Color }[]>();
  const obj = new T.Object3D();
  const bars: Bar[] = [],
    obstacles: Obstacle[] = [];
  let ox = 0,
    oy = 0,
    oz = 0,
    rand = randomStream(1);
  const pick = <V>(list: V[]) => list[Math.floor(rand() * list.length)];
  function origin(x: number, y: number, z: number, seed: number) {
    [ox, oy, oz] = [x, y, z];
    rand = randomStream(seed);
    rand();
  }
  function add(
    shape: Shape,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    tilt = 0,
    pitch = 0,
  ) {
    obj.position.set(ox + x, oy + y, oz + z);
    obj.rotation.set(pitch, yaw, tilt, 'YXZ');
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape)!.push({ matrix: obj.matrix.clone(), color: new T.Color(color) });
  }
  const shade = (x: number, z: number, r: number, y = 0.034) =>
    add('shade', '#fff', x + r * 0.25, y, z + r * 0.12, r * 1.25, 1, r);

  /* Plants */
  function alder(x: number, z: number, s: number) {
    const c = pick(look.alder),
      yaw = rand() * 6;
    shade(x, z, 0.27 * s);
    add('post', '#7b6250', x, 0, z, 0.04 * s, 0.36 * s, 0.04 * s);
    add('crown', c, x, 0.5 * s, z, 0.25 * s, 0.27 * s, 0.24 * s, yaw);
    add('crown', c, x + 0.1 * s * Math.cos(yaw), 0.4 * s, z + 0.1 * s * Math.sin(yaw), 0.19 * s, 0.18 * s, 0.19 * s, yaw + 1);
    add('crown', winter ? '#e6ecee' : c, x - 0.03 * s, 0.7 * s, z - 0.02 * s, (winter ? 0.2 : 0.165) * s, 0.17 * s, (winter ? 0.2 : 0.16) * s, yaw + 2);
  }
  function willow(x: number, z: number, s: number) {
    const c = pick(look.willow),
      yaw = rand() * 6;
    shade(x, z, 0.36 * s);
    add('post', '#8a7458', x, 0, z, 0.055 * s, 0.38 * s, 0.055 * s, yaw, 0.1);
    add('willow', c, x, 0.42 * s, z, 0.34 * s, 0.31 * s, 0.33 * s, yaw);
    add('willow', winter ? '#eef1ea' : c, x + 0.03 * s, 0.57 * s, z - 0.02 * s, 0.22 * s, 0.23 * s, 0.22 * s, yaw + 0.7);
  }
  function fir(x: number, z: number, s: number) {
    const c = pick(look.fir);
    shade(x, z, 0.23 * s);
    add('post', '#6d5745', x, 0, z, 0.035 * s, 0.2 * s, 0.035 * s);
    for (let i = 0; i < 3; i++) {
      const r = (0.24 - i * 0.055) * s;
      add('fir', winter && i ? '#eef3ef' : c, x, (0.13 + i * 0.19) * s, z, r, 0.34 * s, r, i * 0.5);
    }
  }
  function grass(count: number, reach = 0.72) {
    for (let i = 0; i < count; i++) {
      const a = rand() * 6.283,
        r = Math.sqrt(rand()) * reach;
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const s = 0.12 + rand() * 0.09;
      add('tuft', pick(look.tuft), x, 0.026, z, s, s * 1.05, s, rand() * 6);
      if (look.flowers.length && rand() < 0.42) {
        const c = pick(look.flowers);
        for (let k = 0; k < 3; k++) {
          const f = 0.02 + rand() * 0.014;
          add('bud', c, x + (rand() - 0.5) * 0.2, 0.075 + rand() * 0.04, z + (rand() - 0.5) * 0.2, f, f, f);
        }
      }
    }
  }
  function reeds(x: number, z: number, count: number, spread: number, base = 0) {
    for (let i = 0; i < count; i++) {
      const s = 0.13 + rand() * 0.06,
        px = x + (rand() - 0.5) * spread,
        pz = z + (rand() - 0.5) * spread;
      add('reed', winter ? '#c8b98a' : pick(['#8fa551', '#7f9a4c', '#a2b05e']), px, base, pz, s, 0.27 + rand() * 0.14, s, rand() * 6);
      if (rand() < 0.45) add('post', '#7a5637', px, base + 0.27, pz, 0.014, 0.085, 0.014);
    }
  }
  function pebbles(x: number, z: number, count: number, spread: number, base = 0) {
    for (let i = 0; i < count; i++) {
      const s = 0.022 + rand() * 0.045;
      add('stone', pick(PEBBLE), x + (rand() - 0.5) * spread, base + s * 0.3, z + (rand() - 0.5) * spread, s * 1.25, s * 0.8, s, rand() * 6);
    }
  }
  function log(x: number, z: number, length: number, yaw: number, base = 0.02) {
    const dx = Math.cos(yaw),
      dz = -Math.sin(yaw);
    add('post', '#8b6d50', x - (dx * length) / 2, base + 0.03, z - (dz * length) / 2, 0.065, length, 0.065, yaw, -Math.PI / 2 + 0.05);
    add('stone', '#c9a77c', x - (dx * length) / 2, base + 0.035, z - (dz * length) / 2, 0.03, 0.055, 0.055, yaw);
    for (const [at, side, l] of [
      [0.12, 1, 0.34],
      [0.3, -1, 0.26],
      [0.42, 1, 0.2],
    ])
      add('post', '#7d6147', x + dx * at * length, base + 0.05, z + dz * at * length, 0.022, l, 0.022, yaw + side * 1.1, -0.95);
    for (let i = -2; i <= 2; i++)
      obstacles.push({ x: ox + x + dx * length * i * 0.22, z: oz + z + dz * length * i * 0.22, r: 0.06 });
  }
  function boulder(x: number, z: number, s: number, base = 0) {
    add('stone', pick(PEBBLE), x, base + s * 0.35, z, s * 1.15, s * 0.85, s, rand() * 6);
    if (!base) obstacles.push({ x: ox + x, z: oz + z, r: s * 0.95 });
  }
  function lilies(x: number, z: number, count: number, spread: number) {
    for (let i = 0; i < count; i++) {
      const s = 0.055 + rand() * 0.045,
        px = x + (rand() - 0.5) * spread,
        pz = z + (rand() - 0.5) * spread;
      add('post', winter ? '#b7bd9f' : pick(['#7fa356', '#6f974f', '#93b364']), px, 0.006, pz, s, 0.012, s * 0.9);
      if (!winter && rand() < 0.35) add('bud', '#fbe9ec', px, 0.035, pz, 0.026, 0.024, 0.026);
    }
  }

  /* Buildings. Local coordinates of a house are rotated with it. */
  function block(x: number, z: number, yaw: number, s: number, base: number) {
    return (
      shape: Shape,
      color: string,
      dx: number,
      y: number,
      dz: number,
      w: number,
      h: number,
      d: number,
      turn = 0,
      tilt = 0,
      pitch = 0,
    ) =>
      add(
        shape,
        color,
        x + s * (dx * Math.cos(yaw) + dz * Math.sin(yaw)),
        base + s * y,
        z + s * (dz * Math.cos(yaw) - dx * Math.sin(yaw)),
        w * s,
        h * s,
        d * s,
        yaw + turn,
        tilt,
        pitch,
      );
  }
  const snow = (color: string) => (winter ? '#eef2f0' : color);
  /** Eifel half-timbered house: plaster, dark beams, slate or clay roof, gable towards the front. */
  function house(x: number, z: number, s: number, yaw: number, roof = pick([...SLATE, '#b96a47']), base = 0.03) {
    const b = block(x, z, yaw, s, base),
      wall = pick(['#f4ead2', '#efe0c0', '#f7f1e2']),
      beam = '#6f4d38';
    shade(x, z, 0.34 * s, base + 0.004);
    b('box', '#a49c8b', 0, 0, 0, 0.44, 0.05, 0.6);
    b('box', wall, 0, 0.04, 0, 0.42, 0.27, 0.58);
    b('gable', wall, 0, 0.31, 0, 0.42, 0.25, 0.58);
    b('box', snow(roof), -0.125, 0.405, 0, 0.38, 0.035, 0.68, 0, 0.87);
    b('box', snow(roof), 0.125, 0.405, 0, 0.38, 0.035, 0.68, 0, -0.87);
    b('box', '#9b6b52', 0.1, 0.42, -0.14, 0.065, 0.24, 0.075);
    for (const dx of [-0.2, 0, 0.2]) b('box', beam, dx, 0.04, 0.29, 0.024, 0.27, 0.012);
    b('box', beam, 0, 0.3, 0.29, 0.43, 0.024, 0.014);
    b('box', beam, 0, 0.16, 0.29, 0.43, 0.02, 0.012);
    b('box', beam, 0, 0.32, 0.29, 0.024, 0.2, 0.012);
    for (const dx of [-0.1, 0.1]) b('box', '#5d7480', dx, 0.19, 0.291, 0.08, 0.085, 0.012);
    b('box', '#7c5a40', 0.1, 0.04, 0.291, 0.085, 0.12, 0.014);
    for (const side of [-1, 1])
      for (const dz of [-0.17, 0.02, 0.2]) {
        b('box', '#5d7480', side * 0.21, 0.14, dz, 0.012, 0.09, 0.085);
        b('box', beam, side * 0.21, 0.04, dz + 0.09, 0.012, 0.27, 0.02);
      }
  }
  function church(x: number, z: number, s: number, yaw: number) {
    const b = block(x, z, yaw, s, 0.03),
      stone = '#e9e0cb';
    shade(x, z, 0.4 * s);
    b('box', stone, 0, 0, 0, 0.36, 0.34, 0.62);
    b('gable', stone, 0, 0.34, 0, 0.36, 0.27, 0.62);
    b('box', snow('#56616b'), -0.11, 0.435, 0, 0.36, 0.035, 0.66, 0, 0.98);
    b('box', snow('#56616b'), 0.11, 0.435, 0, 0.36, 0.035, 0.66, 0, -0.98);
    for (const dz of [-0.18, 0, 0.18])
      for (const side of [-1, 1]) b('box', '#58707c', side * 0.181, 0.1, dz, 0.012, 0.17, 0.06);
    b('box', '#ded3ba', 0, 0, 0.4, 0.27, 0.72, 0.27);
    b('box', '#cfc3a8', 0, 0.7, 0.4, 0.31, 0.04, 0.31);
    b('box', '#46525c', 0, 0.5, 0.536, 0.075, 0.13, 0.012);
    b('box', '#46525c', 0.136, 0.5, 0.4, 0.012, 0.13, 0.075);
    b('spire', '#4d5963', 0, 0.74, 0.4, 0.31, 0.72, 0.31);
    b('post', '#e3b75a', 0, 1.44, 0.4, 0.012, 0.13, 0.012);
  }
  const chimneys: T.Vector3[] = [];
  function mill() {
    const brick = '#b4614a',
      dark = '#96503f';
    add('patch', '#b9ab90', 0, 0.034, 0, 0.8, 1, 0.74);
    shade(0, 0, 0.62, 0.038);
    const b = block(0.05, 0.1, -0.12, 1, 0.03);
    b('box', brick, 0, 0, 0, 1.02, 0.46, 0.42);
    for (const y of [0.09, 0.27])
      for (let i = -4; i <= 4; i++) b('box', '#dfe3d2', i * 0.108, y, 0.211, 0.058, 0.115, 0.012);
    b('box', '#d8b494', 0, 0.225, 0.212, 1.03, 0.022, 0.012);
    b('gable', brick, 0, 0.46, 0, 0.42, 0.12, 1.02, Math.PI / 2);
    b('box', snow('#5f6972'), 0, 0.52, 0.115, 1.08, 0.035, 0.29, 0, 0, 0.52);
    b('box', snow('#5f6972'), 0, 0.52, -0.115, 1.08, 0.035, 0.29, 0, 0, -0.52);
    for (let i = 0; i < 3; i++) {
      b('box', dark, -0.3 + i * 0.24, 0, -0.38, 0.235, 0.24, 0.36);
      b('box', snow('#73808a'), -0.3 + i * 0.24, 0.25, -0.38, 0.235, 0.03, 0.38, 0, 0.42);
      b('box', '#cfe2df', -0.205 + i * 0.24, 0.24, -0.38, 0.015, 0.09, 0.34);
    }
    b('box', dark, 0.42, 0, -0.32, 0.2, 0.2, 0.2);
    b('post', '#ae5b45', 0.42, 0.14, -0.32, 0.082, 1.5, 0.082);
    b('post', '#e8dcc0', 0.42, 1.36, -0.32, 0.078, 0.09, 0.078);
    b('post', '#7b4234', 0.42, 1.6, -0.32, 0.08, 0.07, 0.08);
    chimneys.push(new T.Vector3(ox + 0.05 + 0.42 * Math.cos(-0.12) - 0.32 * Math.sin(-0.12), oy + 1.72, oz + 0.1 - 0.32 * Math.cos(-0.12) + 0.42 * Math.sin(0.12)));
  }
  function workshop() {
    add('patch', '#bfb296', 0, 0.034, 0, 0.78, 1, 0.68);
    const flip = rand() < 0.5 ? -1 : 1,
      b = block(0, 0, 0.12 * flip, 1, 0.03);
    shade(0, 0, 0.5, 0.038);
    const wall = pick(['#d9ccb0', '#c98a68', '#cfc8b4']);
    b('box', wall, -0.18 * flip, 0, 0, 0.52, 0.25, 0.7);
    b('gable', wall, -0.18 * flip, 0.25, 0, 0.52, 0.13, 0.7);
    for (const side of [-1, 1])
      b('box', snow(pick(SLATE)), -0.18 * flip + side * 0.14, 0.31, 0, 0.33, 0.03, 0.75, 0, side * -0.46);
    b('box', '#66757c', -0.18 * flip, 0, 0.351, 0.24, 0.17, 0.012);
    b('box', '#c5b79a', 0.32 * flip, 0, -0.1, 0.32, 0.18, 0.4);
    b('box', snow('#8c9291'), 0.32 * flip, 0.18, -0.1, 0.35, 0.03, 0.44);
    for (let i = 0; i < 3; i++) b('box', ['#b98a55', '#a87b4b', '#c79a62'][i], 0.26 * flip + i * 0.09 * flip, 0, 0.3, 0.075, 0.075, 0.12);
    alder(-0.56 * flip, 0.42, 0.62);
  }
  function rubble(x: number, z: number, count: number, spread: number, base = 0.03) {
    for (let i = 0; i < count; i++) {
      const s = 0.05 + rand() * 0.085,
        r = rand();
      add('box', pick(CONCRETE), x + (rand() - 0.5) * spread, base + (1 - r) * 0.05, z + (rand() - 0.5) * spread, s * 1.5, s, s * 1.1, rand() * 6, (rand() - 0.5) * 0.9, (rand() - 0.5) * 0.7);
    }
  }
  function heap(x: number, z: number, s: number) {
    add('stone', '#b9aa88', x, 0.03, z, s, s * 0.75, s * 0.9, rand() * 6);
    pebbles(x, z, 9, s * 2.5, 0.03);
  }
  function tracks(yaw: number) {
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    for (const o of [-0.17, 0.17]) {
      add('patch', '#765b45', dz * o, 0.037, -dx * o, 0.075, 1, 0.74, yaw);
      add('patch', '#69503c', dz * o, 0.04, -dx * o, 0.04, 1, 0.66, yaw);
      // Rainwater standing in the ruts
      add('patch', winter ? '#cfdcdd' : '#86a5a2', dz * o + dx * o * 1.6, 0.043, -dx * o + dz * o * 1.6, 0.045, 1, 0.13, yaw);
    }
  }

  const natural = (id: string) => id && NATURAL.has(id);
  /** One recognisable model per measure. Returns false when the tile keeps its normal cover. */
  function measure(t: TileData, wet: boolean) {
    const id = t.buildingId!;
    const plaza = (c = '#c9b98f') => add('patch', c, 0, 0.034, 0, 0.76, 1, 0.7);
    const pond = (r: number, c = '#4f9d9c') => {
      add('patch', '#cdbf9b', 0, 0.034, 0, r * 1.18, 1, r * 1.1);
      add('patch', winter ? '#a9c9cc' : c, 0, 0.04, 0, r, 1, r * 0.92);
    };
    if (id === 'ufer_entfesselung' || id === 'kiesbett') {
      if (wet) {
        bars.push({ x: ox - 0.1, z: oz, rx: id === 'kiesbett' ? 0.62 : 0.42, rz: 0.72, yaw: 0.4 });
        pebbles(-0.1, 0, 26, 0.95, 0.01);
        boulder(0.52, 0.35, 0.1);
        boulder(0.45, -0.4, 0.08);
        if (id !== 'kiesbett') reeds(-0.3, -0.1, 4, 0.4);
      } else {
        add('patch', '#cfc2a2', 0, 0.034, 0, 0.82, 1, 0.78);
        pebbles(0, 0, 34, 1.35, 0.03);
        willow(-0.4, -0.25, 0.72);
        willow(0.35, -0.42, 0.5);
        reeds(0.35, 0.3, 5, 0.5, 0.03);
        rubble(-0.35, 0.42, 3, 0.3);
      }
    } else if (id === 'totholz') {
      log(0, 0.05, 1.05, 0.55 + rand() * 0.5, wet ? 0.02 : 0.04);
      log(0.15, -0.35, 0.6, -0.4, wet ? 0.02 : 0.04);
      if (!wet) return false;
    } else if (id === 'fischpass' || id === 'sohlgleite') {
      for (let row = 0; row < 4; row++)
        for (let i = -3; i <= 3; i++)
          if (id === 'sohlgleite' || Math.abs(i - (row % 2 ? 1 : -1)) > 0.5)
            boulder(i * 0.21 + (row % 2) * 0.1, -0.5 + row * 0.32 + Math.abs(i) * 0.03, 0.075 + rand() * 0.045);
    } else if (id === 'altarm') {
      if (wet) {
        bars.push({ x: ox + 0.15, z: oz, rx: 0.3, rz: 0.75, yaw: 0.3 });
        reeds(0.15, 0, 6, 0.5);
      } else {
        pond(0.62);
        reeds(-0.5, 0.2, 6, 0.4, 0.03);
        willow(0.5, -0.42, 0.62);
      }
      lilies(wet ? -0.4 : 0, 0.05, 9, 0.6);
      if (!wet) for (const b of batches.get('post')!.slice(-9)) b.matrix.elements[13] = Math.max(b.matrix.elements[13], oy + 0.044);
    } else if (id === 'polder' || id === 'regenbecken') {
      pond(0.66, id === 'polder' ? '#5aa39a' : '#5b9fb0');
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283;
        add(id === 'polder' ? 'stone' : 'box', id === 'polder' ? pick(look.wet) : '#bdb8a8', Math.cos(a) * 0.74, 0.02, Math.sin(a) * 0.7, 0.21, 0.13, 0.13, -a + Math.PI / 2);
      }
    } else if (id === 'deichrueck') {
      for (let i = -4; i <= 4; i++) add('stone', pick(look.meadow), i * 0.17, 0.03, 0.14 * Math.cos(i * 0.6), 0.17, 0.2, 0.22);
      grass(8);
    } else if (id === 'biber_station') {
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4,
          r = 0.03 + (i / 26) * 0.27;
        add('post', pick(['#8b6d50', '#75593f', '#a08159']), Math.cos(a) * r, 0.02, Math.sin(a) * r, 0.022, 0.42 - r, 0.022, a, 0.75);
      }
      obstacles.push({ x: ox, z: oz, r: 0.3 });
      if (!wet) return false;
    } else if (id === 'eisvogel_nist') {
      add('box', '#b28a5b', 0, 0, 0, 0.62, 0.3, 0.26, 0.4);
      for (const dx of [-0.17, 0.02, 0.2]) add('box', '#4b3828', dx + 0.05, 0.13, 0.12 - dx * 0.4, 0.06, 0.06, 0.04, 0.4);
      add('bud', '#2c93bd', 0.1, 0.34, 0.02, 0.05, 0.045, 0.035);
      add('bud', '#e98843', 0.14, 0.335, 0.03, 0.028, 0.03, 0.028);
      reeds(-0.4, 0.2, 4, 0.3, wet ? 0 : 0.03);
      if (!wet) return false;
    } else if (id === 'lachs_zucht') {
      for (const dx of [-0.3, 0.3]) {
        add('post', '#b9b4a5', dx, 0, 0, 0.27, 0.12, 0.27);
        add('post', '#4b9aa0', dx, 0.09, 0, 0.22, 0.04, 0.22);
        obstacles.push({ x: ox + dx, z: oz, r: 0.27 });
      }
      for (let i = 0; i < 5; i++) add('stone', '#e7977f', -0.42 + i * 0.2, 0.135, 0.03 * (i % 2), 0.055, 0.018, 0.02, i);
    } else if (id === 'wasserkraft' || id === 'kanuverleih') {
      add('box', '#a9865c', -0.12, 0.05, 0, 0.72, 0.05, 0.62);
      house(-0.16, -0.04, 0.8, 0.3, undefined, 0.1);
      if (id === 'wasserkraft') {
        for (let i = 0; i < 8; i++) add('box', '#8a6a48', 0.42, 0.17, 0.05, 0.12, 0.27, 0.035, 0, 0, (i * Math.PI) / 4);
        obstacles.push({ x: ox + 0.42, z: oz + 0.05, r: 0.2 });
      } else
        ['#d9603f', '#e9b443', '#4f8fa3'].forEach((c, i) => {
          add('stone', c, 0.42, wet ? 0.02 : 0.06, -0.32 + i * 0.27, 0.27, 0.055, 0.065, 0.15);
          add('box', '#6e4d33', 0.42, wet ? 0.05 : 0.09, -0.32 + i * 0.27, 0.05, 0.012, 0.09, 0.15);
        });
    } else if (id === 'campingplatz') {
      plaza('#b9bf80');
      [
        ['#e2a545', -0.32, -0.2, 0.4],
        ['#cf6a4a', 0.28, -0.28, -0.5],
        ['#5f9aa0', 0.05, 0.32, 1.5],
      ].forEach(([c, x, z, yaw]) => {
        shade(x as number, z as number, 0.2, 0.038);
        add('gable', c as string, x as number, 0.034, z as number, 0.36, 0.24, 0.38, yaw as number);
      });
      alder(-0.55, 0.35, 0.7);
      fir(0.6, 0.15, 0.7);
    } else if (id === 'rurtalbahn_halt') {
      add('box', '#a89c86', 0, 0.02, 0.14, 1.5, 0.03, 0.34);
      for (let i = -6; i <= 6; i++) add('box', '#6d5441', i * 0.115, 0.045, 0.14, 0.04, 0.016, 0.28);
      for (const dz of [0.05, 0.23]) add('box', '#7d8487', 0, 0.058, dz, 1.46, 0.018, 0.016);
      add('box', '#f3efe2', 0.1, 0.08, 0.14, 0.86, 0.21, 0.23);
      add('box', '#c9493a', 0.1, 0.1, 0.14, 0.87, 0.055, 0.24);
      add('box', '#4c6470', 0.1, 0.18, 0.14, 0.8, 0.065, 0.238);
      add('box', '#d2c6a9', -0.05, 0.03, -0.26, 0.9, 0.05, 0.26);
      add('box', snow('#5b6670'), -0.05, 0.3, -0.3, 0.6, 0.03, 0.26, 0, 0, 0.15);
      for (const dx of [-0.28, 0.18]) add('post', '#8a6a48', dx, 0.07, -0.3, 0.014, 0.24, 0.014);
    } else if (id === 'klaerwerk_upgrade') {
      plaza();
      for (const [x, z] of [
        [-0.32, -0.2],
        [0.3, -0.16],
        [-0.02, 0.36],
      ]) {
        add('post', '#c4c0b2', x, 0.03, z, 0.25, 0.1, 0.25);
        add('post', '#4d97a0', x, 0.11, z, 0.205, 0.024, 0.205);
        add('box', '#8b9294', x, 0.14, z, 0.46, 0.02, 0.03, x * 3);
      }
    } else if (id === 'insektenhotel') {
      add('box', '#8a6a48', 0, 0.03, 0, 0.42, 0.42, 0.16, 0.2);
      for (let i = 0; i < 9; i++)
        add('box', ['#d8b878', '#b98a55', '#e9d5a4'][i % 3], ((i % 3) - 1) * 0.125 + 0.016, 0.07 + Math.floor(i / 3) * 0.125, 0.085, 0.1, 0.1, 0.02, 0.2);
      add('gable', snow('#a9563f'), 0, 0.45, 0, 0.24, 0.13, 0.52, 0.2 + Math.PI / 2);
      grass(14);
    } else if (id === 'extensive_weide') {
      grass(9);
      for (const [x, z, yaw] of [
        [-0.3, -0.2, 0.4],
        [0.25, 0.05, 2.2],
        [-0.05, 0.42, -0.6],
      ]) {
        const b = block(x, z, yaw, 0.85, 0.03);
        shade(x, z, 0.15);
        const coat = pick(['#a5673f', '#f3ead6', '#8d5535']);
        b('box', coat, 0, 0.09, 0, 0.27, 0.13, 0.125);
        b('box', coat, 0.17, 0.15, 0, 0.1, 0.09, 0.085);
        b('box', '#f0dcc4', 0.225, 0.155, 0, 0.03, 0.05, 0.06);
        for (const dx of [-0.1, 0.1]) for (const dz of [-0.04, 0.04]) b('box', '#6b4a35', dx, 0, dz, 0.03, 0.1, 0.03);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        add('post', '#94754f', Math.sin(a) * 0.78, 0.02, Math.cos(a) * 0.78, 0.022, 0.2, 0.022);
      }
    } else if (id === 'solarpark') {
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          if (i && j && Math.abs(i + j) === 2 && j > 0) continue;
          add('box', '#9a9c95', i * 0.42, 0.03, j * 0.4, 0.03, 0.14, 0.03);
          add('box', '#dfe5e2', i * 0.42, 0.15, j * 0.4, 0.38, 0.018, 0.27, 0, 0, 0.5);
          add('box', '#35607f', i * 0.42, 0.163, j * 0.4 + 0.005, 0.355, 0.018, 0.245, 0, 0, 0.5);
        }
      grass(6);
    } else if (id === 'windkraft') {
      shade(0, 0, 0.2);
      add('post', '#f4f1e6', 0, 0.02, 0, 0.055, 1.35, 0.055);
      add('box', '#f4f1e6', 0, 1.33, 0.02, 0.09, 0.09, 0.2);
      rotors.push(new T.Vector3(ox, oy + 1.375, oz + 0.14));
      grass(7);
    } else {
      // Visitor centres and the like: a pair of houses on a small forecourt.
      if (wet) add('box', '#a9865c', 0, 0.03, 0, 1.1, 0.06, 0.9);
      else plaza();
      house(-0.24, -0.08, 0.98, 0.35);
      house(0.34, 0.12, 0.74, -0.4, '#b96a47');
      if (!wet) alder(0.42, -0.48, 0.7);
    }
    return true;
  }

  /* Tiles */
  const rotors: T.Vector3[] = [];
  const revetment = walls(grid);
  const walled = new Set(revetment.map((w) => w.x + ',' + w.y));
  const site = buildingSite(grid);
  const margin = compact ? 3 : 5;
  // The hills stand on the northernmost rows.
  for (let y = -4; y < grid.length + margin; y++)
    for (let x = -margin; x < grid[0].length + margin; x++) {
      const t = grid[y]?.[x];
      const shift = Math.abs(y % 2) / 2,
        cx = (x + shift) * W,
        cz = y * 1.5;
      const wet = isWater(grid, x, y);
      const outer = t ? undefined : Math.max(-x, -y, x - 15, y - 15);
      const base = level(t ?? ({ x, y: Math.abs(y), terrain: 'Wiese', hasRiverConnection: false } as TileData));
      const h = wet ? 0 : outer ? base + Math.max(0, outer - 1) * (y < 0 ? 0.16 : 0.05) : base;
      origin(cx, h, cz, 170119 + (y + 20) * 37751 + (x + 20) * 977);
      if (wet) {
        if (t?.buildingId) measure(t, true);
        else if (rand() < 0.16) boulder((rand() - 0.5) * 0.9, (rand() - 0.5) * 0.9, 0.06 + rand() * 0.05);
        continue;
      }
      if (!t) {
        // Scenery beyond the board has no cream rim, so it does not look like a playable tile.
        add('body', pick(look.meadow), 0, 0, 0, 1.03, 1, 1.03);
        const trees = Math.floor(rand() * (y < 0 ? 6 : 4));
        for (let i = 0; i < trees; i++) {
          const a = i * 2.4 + rand(),
            r = 0.25 + rand() * 0.5;
          (rand() < 0.45 ? fir : alder)(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rand() * 0.5);
        }
        continue;
      }
      const id = t.buildingId ?? '';
      const restoredMill = id === 'factory' && mode === 'Renaturierung';
      const forest = t.terrain === 'Auwald' || restoredMill;
      const town = !restoredMill && (t.terrain === 'Siedlung' || (!!t.cityName && id !== 'factory'));
      const field = t.terrain === 'Acker' || id === 'intensiv_farm';
      const rightBank = x > riverCenter(y);
      add('body', winter ? '#e3dfd0' : pick(['#e3d3ab', '#dccba1', '#e8dab6']), 0, 0, 0, 1, 1, 1);
      // Fills the joints between tiles, where the river would otherwise shine through behind a wall.
      add('body', winter ? '#a7a18f' : '#8f7f5c', 0, -h - 0.02 + Math.min(h, 0.1), 0, 1.04, 1, 1.04);
      add(
        'plate',
        forest
          ? look.floor
          : field
            ? look.field[1]
            : town
              ? pick(look.wet)
              : pick(t.hasRiverConnection ? look.wet : look.meadow),
        0,
        0,
        0,
        1,
        1,
        1,
      );
      let bare = !id || restoredMill;
      if (id === 'factory' && !restoredMill) mill();
      else if (id && !restoredMill && id !== 'intensiv_farm' && id !== 'auenwald') bare = !measure(t, false);
      else if (id === 'auenwald' || id === 'intensiv_farm') bare = true;
      if (bare) {
        if (town) {
          add('patch', '#cdbf9d', 0, 0.034, 0.04, 0.72, 1, 0.62);
          if (t.cityName) church(-0.08, -0.32, 0.95, 0.5);
          else house(-0.06, -0.32, 0.95, 0.5);
          house(-0.48, 0.16, 0.74, -0.35);
          house(0.42, 0.02, 0.78, 0.2);
          house(0.02, 0.42, 0.7, 1.25);
          house(0.5, 0.48, 0.5, -0.5);
          alder(-0.6, -0.32, 0.62);
          alder(0.42, -0.5, 0.72);
        } else if (field) {
          const yaw = (Math.floor(rand() * 3) * Math.PI) / 3;
          for (let i = -6; i <= 6; i++) {
            const d = i * 0.118;
            add('box', i % 2 ? look.field[0] : look.field[1], d * Math.cos(yaw), 0.02, -d * Math.sin(yaw), 0.085, 0.05 + (i % 2 ? 0.015 : 0), 1.52 - Math.abs(d) * 1.05, yaw);
          }
          if (id === 'intensiv_farm') house(0.3, -0.3, 0.85, 0.5, '#a9563f', 0.06);
        } else if (forest || id === 'auenwald') {
          // Behind the wall only a thin row of trees survives; a free bank carries dense forest.
          const thin = walled.has(x + ',' + y);
          const count = id === 'totholz' || id === 'biber_station' ? 5 : thin ? 5 : 9;
          for (let i = 0; i < count; i++) {
            const a = i * 2.4 + rand() * 0.4 + x,
              r = Math.sqrt((i + 0.35) / count) * (thin ? 0.6 : 0.72);
            const px = Math.cos(a) * r,
              pz = Math.sin(a) * r,
              s = (thin ? 0.75 : 0.88) + rand() * 0.42;
            const kind = rand();
            if (kind < (rightBank ? 0.2 : 0.36)) willow(px, pz, s);
            else if (kind > 0.9 - Math.max(0, y - 10) * 0.05) fir(px, pz, s);
            else alder(px, pz, s);
          }
          grass(compact ? 2 : 4, 0.8);
        } else if (t.terrain === 'Gewerbe') workshop();
        else if (site.includes(t)) {
          add('patch', '#8d6f54', 0, 0.034, 0, 0.82, 1, 0.76, x);
          tracks(0.35 + y * 0.12);
          rubble(-0.5, 0.42, t === site[0] ? 6 : 10, 0.42);
          heap(0.48, -0.42, 0.2);
          if (t !== site[0]) rubble(0.35, 0.35, 7, 0.55);
          grass(3, 0.85);
        } else {
          grass(compact ? 8 : 16);
          if (rand() < 0.55) {
            const a = rand() * 6.28;
            (rand() < 0.6 ? alder : rand() < 0.5 ? fir : willow)(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.75 + rand() * 0.35);
          }
          if (rand() < 0.3) add('stone', '#b3ad9b', rand() * 0.7 - 0.35, 0.045, rand() * 0.7 - 0.35, 0.1, 0.075, 0.085, rand() * 6);
        }
      }
      // Natural banks: shingle spilling into the river, with reeds in the quiet corners.
      for (let side = 0; side < 6; side++) {
        const [nx, ny] = neighbour(x, y, side);
        if (!isWater(grid, nx, ny) || revetment.some((w) => w.x === x && w.y === y && w.side === side)) continue;
        const dx = Math.cos(DIRECTIONS[side]),
          dz = Math.sin(DIRECTIONS[side]);
        for (let k = 0; k < (compact ? 5 : 8); k++) {
          const along = rand() - 0.5,
            out = 0.9 + rand() * 0.2,
            s = 0.035 + rand() * 0.065;
          add('stone', pick(PEBBLE), dx * out - dz * along, -h + s * 0.25, dz * out + dx * along, s * 1.2, s * 0.8, s, k);
        }
        if (rand() < (rightBank ? 0.35 : 0.68)) {
          const along = (rand() - 0.5) * 0.6;
          reeds(dx * 1.02 - dz * along, dz * 1.02 + dx * along, 5, 0.36, -h);
        }
      }
    }

  /* Concrete revetment, broken open next to the building site */
  for (const { x, y, side } of revetment) {
    const t = grid[y][x],
      [cx, cz] = center(x, y),
      a = DIRECTIONS[side];
    origin(cx, 0, cz, 9173 + x * 977 + y * 7919 + side * 131);
    const dx = Math.cos(a),
      dz = Math.sin(a),
      top = level(t) + 0.11;
    const open = Math.abs(y - site[0]?.y) < 1 && side === 2;
    for (let k = 0; k < 2; k++) {
      const along = k ? 0.25 : -0.25;
      const px = dx * 0.92 - dz * along,
        pz = dz * 0.92 + dx * along;
      if (open && k) {
        rubble(px + dx * 0.12, pz + dz * 0.12, 7, 0.42, 0.02);
        obstacles.push({ x: cx + px + dx * 0.2, z: cz + pz + dz * 0.2, r: 0.14 });
        continue;
      }
      const lift = (rand() - 0.5) * 0.03;
      add('box', pick(CONCRETE), px, -0.3, pz, 0.15, 0.3 + top + lift, 0.475, -a);
      add('box', '#d2cfc4', px, top + lift, pz, 0.19, 0.03, 0.485, -a);
      add('box', '#8b9080', px + dx * 0.078, -0.1, pz + dz * 0.078, 0.01, 0.17, 0.47, -a);
    }
  }

  /* Fixed landmarks on the river, placed along its course: row and metres left (-) or right (+). */
  const onRiver = (row: number, side: number, y = 0) => {
    const x = riverX(row),
      slope = (riverX(row + 0.2) - x) / 0.3,
      n = Math.hypot(1, slope);
    origin(x + side / n, y, row * 1.5 - (side * slope) / n, Math.round(row * 100));
    return Math.atan(slope);
  };
  const free = (row: number) => !grid[Math.round(row)].some((t) => t.terrain === 'Water' && natural(t.buildingId ?? ''));
  const animations: ((t: number) => void)[] = [];
  const parts = {
    box: new T.BoxGeometry().translate(0, 0.5, 0),
    post: new T.CylinderGeometry(0.8, 1, 1, 7).translate(0, 0.5, 0),
    ball: new T.IcosahedronGeometry(1, 1),
  };
  const shared: Uniforms = {
    uTime: time,
    uGrain: { value: grain },
    uField: { value: null },
    uBounds: { value: new T.Vector4(BOUNDS.x0, BOUNDS.z0, BOUNDS.x1, BOUNDS.z1) },
    // Mixed in after tone mapping, exactly like the clear colour behind the scene.
    uMist: { value: new T.Color().setStyle(MIST, T.LinearSRGBColorSpace) },
  };
  const matte = patch(new T.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), 'matte', shared);
  const propMaterials = new Map<string, T.MeshStandardMaterial>();
  const make = (parent: T.Object3D, list: Part[], shadow: boolean) => {
    for (const [shape, color, x, y, z, w, h, d, tilt = 0] of list) {
      if (!propMaterials.has(color))
        propMaterials.set(color, patch(new T.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true }), 'prop', shared));
      const mesh = new T.Mesh(parts[shape], propMaterials.get(color));
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      mesh.rotation.z = tilt;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  };

  // Gravel bar with the heron
  let bend = onRiver(9.75, -0.62);
  bars.push({ x: ox, z: oz, rx: 0.62, rz: 1.2, yaw: bend });
  pebbles(0, 0, compact ? 26 : 46, 1.15, 0.005);
  pebbles(-0.1, 0.6, 16, 0.7, 0.005);
  reeds(-0.25, -0.75, 7, 0.45);
  boulder(0.5, 0.95, 0.09);
  const bird = heron(make);
  bird.root.position.set(ox + 0.12, 0.01, oz + 0.12);
  bird.root.rotation.y = -0.35;
  bird.root.scale.setScalar(1.2);
  group.add(bird.root);
  animations.push(bird.animate);
  // Fallen trees in the current
  bend = onRiver(7.7, 0.72);
  log(0, 0, 1.25, 0.5 + bend);
  log(-0.12, 0.3, 0.7, -0.35 + bend);
  boulder(0.42, 0.34, 0.1);
  onRiver(3.4, -0.5);
  log(0, 0, 0.95, 2.2);
  // Lower gravel island: the channel to its left is a quiet side arm with water lilies
  bend = onRiver(14, -0.35);
  if (free(14)) {
    bars.push({ x: ox, z: oz, rx: 0.52, rz: 1.75, yaw: bend });
    pebbles(0, 0, 34, 1.1, 0.005);
    reeds(-0.2, -0.6, 8, 0.6);
    reeds(0.1, 0.9, 6, 0.5);
    willow(0.05, 0.1, 0.8);
  }
  onRiver(13.9, -1.45);
  lilies(0, 0, 16, 1.2);
  onRiver(11.4, -1.12);
  lilies(0, 0, 7, 0.55);
  reeds(-0.25, 0.2, 5, 0.4);

  // Excavator on the building site
  if (site[0]) {
    const [x, z] = center(site[0].x, site[0].y),
      digger = excavator(make);
    digger.root.position.set(x + 0.08, level(site[0]) + 0.04, z + 0.02);
    digger.root.rotation.y = 2.75;
    digger.root.scale.setScalar(0.88);
    group.add(digger.root);
    animations.push(digger.animate);
  }

  // Low wooded hills behind the northern edge
  for (let i = 0; i < 16; i++) {
    const hx = -8 + i * 2.7,
      hz = -4.6 - (i % 3) * 1.5;
    origin(hx, -0.2, hz, 5150 + i);
    const w = 2.6 + rand() * 1.2;
    // The river needs its gap between the hills.
    if (Math.abs(hx - riverX(hz / 1.5)) < w + 0.9) continue;
    add('hill', pick(winter ? look.meadow : ['#9caf77', '#8fa572', '#a8b783']), 0, 0, 0, w, 1.7 + (i % 3) * 0.5, 2);
    for (let k = 0; k < (compact ? 7 : 14); k++) {
      const a = rand() * 6.28,
        r = rand() * 0.75;
      add('fir', pick(look.fir), Math.cos(a) * r * w, (1.7 + (i % 3) * 0.5) * Math.sqrt(1 - r * r) - 0.08, Math.sin(a) * r * 2, 0.24, 0.72, 0.24);
    }
  }

  /* Batches */
  const field = riverField(grid, bars, obstacles);
  shared.uField.value = field;
  const ground = patch(new T.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), 'ground', shared, GROUND);
  const foliage = patch(new T.MeshStandardMaterial({ roughness: 0.88, flatShading: true }), 'foliage', shared, FOLIAGE);
  const blade = patch(new T.MeshStandardMaterial({ roughness: 0.95, side: T.DoubleSide }), 'blade', shared);
  const contact = patch(
    new T.MeshBasicMaterial({ color: '#1d2f22', transparent: true, opacity: 0.17, depthWrite: false }),
    'contact',
    shared,
  );
  const materialOf: Partial<Record<Shape, T.Material>> = {
    body: ground,
    plate: ground,
    patch: ground,
    hill: ground,
    crown: foliage,
    willow: foliage,
    fir: foliage,
    tuft: blade,
    reed: blade,
    shade: contact,
  };
  const flat = new Set<Shape>(['shade', 'patch', 'tuft', 'bud', 'plate']);
  for (const [shape, geometry] of Object.entries(shapes) as [Shape, T.BufferGeometry][]) {
    const items = batches.get(shape);
    if (!items) {
      geometry.dispose();
      continue;
    }
    const batch = new T.InstancedMesh(geometry, materialOf[shape] ?? matte, items.length);
    items.forEach(({ matrix, color }, i) => {
      batch.setMatrixAt(i, matrix);
      if (shape !== 'shade') batch.setColorAt(i, color);
    });
    batch.castShadow = !flat.has(shape);
    batch.receiveShadow = shape !== 'shade';
    batch.frustumCulled = false;
    batch.name = shape;
    group.add(batch);
  }

  const river = new T.Mesh(
    new T.PlaneGeometry(FIELD.w - 4, FIELD.h - 4)
      .rotateX(-Math.PI / 2)
      .translate(FIELD.x + FIELD.w / 2, 0, FIELD.z + FIELD.h / 2),
    patch(new T.MeshStandardMaterial({ roughness: 0.4 }), 'water', shared, WATER, WATER_SURFACE),
  );
  river.name = 'river';
  river.receiveShadow = true;
  group.add(river);

  // Smoke: busy at full operation, thin during the conversion, none once the mill stands still
  const puffs = mode === 'Vollbetrieb' ? 9 : mode === 'Umrüstung' ? 4 : 0;
  if (puffs && chimneys.length) {
    const smoke = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 2),
      patch(new T.MeshStandardMaterial({ color: '#efe8da', transparent: true, opacity: 0.7, depthWrite: false, roughness: 1 }), 'smoke', shared),
      puffs,
    );
    smoke.frustumCulled = false;
    smoke.name = 'smoke';
    group.add(smoke);
    const matrix = new T.Matrix4();
    animations.push((t) => {
      for (let i = 0; i < puffs; i++) {
        const age = (t * 0.11 + i / puffs) % 1,
          s = 0.055 + age * 0.19;
        const size = s * Math.min(1, age * 9) * Math.min(1, (1 - age) * 3.2);
        matrix.makeScale(size, size * 0.86, size);
        matrix.setPosition(
          chimneys[0].x + age * 0.75 + Math.sin(i * 2.1 + t * 0.5) * 0.05 * age,
          chimneys[0].y + age * 1.15,
          chimneys[0].z - age * 0.3,
        );
        smoke.setMatrixAt(i, matrix);
      }
      smoke.instanceMatrix.needsUpdate = true;
    });
  }
  for (const at of rotors) {
    const rotor = new T.Group();
    make(rotor, [0, 1, 2].map((): Part => ['box', '#fbf8ee', 0, 0.03, 0, 0.055, 0.56, 0.02]), false);
    rotor.children.forEach((blade, i) => {
      const a = (i * Math.PI * 2) / 3;
      blade.rotation.z = a;
      blade.position.set(-Math.sin(a) * 0.03, Math.cos(a) * 0.03, 0);
    });
    rotor.position.copy(at);
    group.add(rotor);
    animations.push((t) => (rotor.rotation.z = -t * 0.9 + at.x));
  }

  // Layers of mist in front of the hills and a thin veil over the upper river
  const soft = new Uint8Array(64 * 64 * 4).fill(255);
  for (let i = 0; i < 64 * 64; i++) {
    const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 31.5;
    soft[i * 4 + 3] = 255 * T.MathUtils.smoothstep(1 - r, 0, 1);
  }
  const puff = new T.DataTexture(soft, 64, 64);
  puff.magFilter = T.LinearFilter;
  puff.needsUpdate = true;
  const veil = (x: number, y: number, z: number, w: number, h: number, opacity: number) => {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({ map: puff, color: '#f3efdf', transparent: true, opacity, depthWrite: false, toneMapped: false }),
    );
    sprite.position.set(x, y, z);
    sprite.scale.set(w, h, 1);
    group.add(sprite);
    animations.push((t) => (sprite.position.x = x + Math.sin(t * 0.07 + x) * 0.8));
  };
  for (let i = 0; i < 7; i++) veil(-3 + i * 5.4, 1.4 + (i % 2) * 0.5, -3 - (i % 3) * 1.2, 10, 1.9, 0.6);
  for (const row of [0.6, 2.6, 4.7]) veil(riverX(row), 0.7, row * 1.5, 4.6, 1.5, 0.2);

  /* Selection and hover: a softly glowing ring lying on the tile */
  const ringShape = new T.BufferGeometry(),
    ringAt: number[] = [],
    ringEdge: number[] = [];
  for (let i = 0; i < 6; i++) {
    const [a, b] = [DIRECTIONS[i], DIRECTIONS[(i + 1) % 6]];
    for (const [q, r, e] of [
      [a, 0.7, 0],
      [a, 1.08, 1],
      [b, 1.08, 1],
      [a, 0.7, 0],
      [b, 1.08, 1],
      [b, 0.7, 0],
    ]) {
      ringAt.push(Math.sin(q) * r, 0, Math.cos(q) * r);
      ringEdge.push(e);
    }
  }
  ringShape.setAttribute('position', new T.Float32BufferAttribute(ringAt, 3));
  ringShape.setAttribute('edge', new T.Float32BufferAttribute(ringEdge, 1));
  const ring = (color: string, strength: number) => {
    const mesh = new T.Mesh(
      ringShape,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        uniforms: { uTime: time, color: { value: new T.Color().setStyle(color, T.LinearSRGBColorSpace) }, strength: { value: strength } },
        vertexShader:
          'attribute float edge; varying float vEdge; void main(){ vEdge = edge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `
          varying float vEdge; uniform float uTime, strength; uniform vec3 color;
          void main(){
            float d = abs(vEdge - .62), aa = fwidth(vEdge);
            float line = 1. - smoothstep(.1, .1 + aa * 1.5, d);
            float glow = exp(-d * d * 26.) * (.42 + .12 * sin(uTime * 2.4));
            gl_FragColor = vec4(mix(color, vec3(1.), line * .35), max(line, glow) * strength);
          }`,
      }),
    );
    mesh.visible = false;
    mesh.renderOrder = 3;
    group.add(mesh);
    return mesh;
  };
  const selectRing = ring('#ffb52e', 1),
    hoverRing = ring('#fffbe9', 0.8);
  const lay = (mesh: T.Mesh, t: TileData | undefined) => {
    mesh.visible = !!t;
    if (!t) return;
    const [x, z] = center(t.x, t.y);
    mesh.position.set(x, level(t) + 0.055, z);
  };

  return {
    group,
    water: { uniforms: { time } },
    animate(t: number) {
      for (const step of animations) step(t);
    },
    mark(selected: TileData | undefined, hovered: TileData | undefined) {
      lay(selectRing, selected);
      lay(hoverRing, hovered === selected ? undefined : hovered);
    },
    dispose() {
      const seen = new Set<{ dispose(): void }>([field, puff, ...Object.values(parts), ...Object.values(shapes)]);
      group.traverse((node) => {
        const mesh = node as T.Mesh;
        if (mesh.material) seen.add(mesh.material as T.Material);
        // Sprites share one geometry inside three itself.
        if (mesh.isMesh) seen.add(mesh.geometry);
        if (mesh instanceof T.InstancedMesh) seen.add(mesh);
      });
      for (const item of seen) item.dispose();
    },
  };
}
