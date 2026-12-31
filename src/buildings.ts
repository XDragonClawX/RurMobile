import * as T from 'three';
import type { measureShapes } from './measures';

/** Places one primitive in tile coordinates. Shared by the map, the catalogue and the placement preview. */
export type Part = (
  shape: keyof ReturnType<typeof measureShapes>,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw?: number,
  roll?: number,
  pitch?: number,
  surface?: number,
) => void;
/** Surface patterns drawn by textureModels() in premium.ts. */
export const SURFACE = { shingles: 2, brick: 3, metal: 4 };

const glass = '#355063';
const timber = '#77513f';
const cream = '#fff5d8';
const stone = '#b8b4a1';
const steel = '#596b73';
const brick = '#c0764b';
const lintel = '#a64f37';
const skylight = '#b4dfeb';

const dimmed = new Map<string, string>();
/** The same colour, darker: trims and joints stay within the palette. */
function dim(paint: string, k: number) {
  const key = paint + k;
  if (!dimmed.has(key)) dimmed.set(key, '#' + new T.Color(paint).multiplyScalar(k).getHexString());
  return dimmed.get(key)!;
}

type House = {
  x: number;
  z: number;
  s: number;
  yaw: number;
  wall: string;
  roof: string;
  /** Half-timbered gable, as in the villages of the northern Eifel. */
  framed?: boolean;
  dormer?: boolean;
  /** Small trims. Left out on phones, where they would be thinner than a pixel. */
  fine?: boolean;
};

/** Part placement in the turned and scaled frame of one building. */
function local(add: Part, x: number, z: number, s: number, yaw: number) {
  const c = Math.cos(yaw),
    n = Math.sin(yaw);
  return (
    shape: Parameters<Part>[0],
    paint: string,
    dx: number,
    y: number,
    dz: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    pitch = 0,
    surface = 0,
  ) =>
    add(
      shape,
      paint,
      x + s * (dx * c + dz * n),
      s * y,
      z + s * (dz * c - dx * n),
      w * s,
      h * s,
      d * s,
      yaw,
      roll,
      pitch,
      surface,
    );
}

/** Walls, gables and a tiled roof with ridge and bargeboards. The ridge runs along z. */
function shell(put: ReturnType<typeof local>, o: House, length: number, dz = 0) {
  const end = length / 2;
  put('box', o.wall, 0, 0.14, dz, 0.34, 0.28, length);
  put('box', o.wall, 0, 0.28, dz, 0.23, 0.23, length - 0.001, Math.PI / 4);
  put('box', stone, 0, 0.016, dz, 0.356, 0.036, length + 0.016);
  for (const side of [-1, 1]) {
    const tilt = (-side * Math.PI) / 4;
    put('box', o.roof, 0.1 * side, 0.36, dz, 0.295, 0.042, length + 0.08, tilt, 0, SURFACE.shingles);
    if (!o.fine) continue;
    for (const front of [-1, 1])
      put('box', cream, 0.099 * side, 0.343, dz + front * (end + 0.041), 0.29, 0.03, 0.008, tilt);
    // Gutter along the eaves.
    put('box', dim(o.roof, 0.55), 0.211 * side, 0.25, dz, 0.018, 0.016, length + 0.08);
  }
  put('box', dim(o.roof, 0.78), 0, 0.467, dz, 0.046, 0.046, length + 0.086, Math.PI / 4);
}

export function cottage(add: Part, o: House) {
  const put = local(add, o.x, o.z, o.s, o.yaw);
  shell(put, o, 0.43);
  const front = 0.217;
  for (const side of [-1, 1]) {
    const x = 0.103 * side;
    if (o.fine) {
      put('box', cream, x, 0.155, front, 0.064, 0.09, 0.008);
      put('box', stone, x, 0.108, front + 0.004, 0.07, 0.01, 0.018);
      if (!o.framed)
        for (const wing of [-1, 1])
          put('box', dim(o.roof, 0.8), x + wing * 0.041, 0.155, front + 0.002, 0.017, 0.086, 0.01);
    }
    put('box', glass, x, 0.155, front + 0.004, 0.048, 0.074, 0.008);
    if (o.fine) {
      put('box', cream, x, 0.155, front + 0.007, 0.006, 0.074, 0.006);
      put('box', '#567c46', x, 0.102, front + 0.015, 0.062, 0.016, 0.018);
      put('box', side < 0 ? '#e36e61' : '#f2c75c', x, 0.114, front + 0.017, 0.048, 0.011, 0.012);
    }
    for (const z of [-0.11, 0.1]) {
      if (o.fine) put('box', cream, 0.171 * side, 0.16, z, 0.008, 0.101, 0.091);
      put('box', glass, 0.173 * side, 0.16, z, 0.01, 0.083, 0.073);
    }
  }
  // Attic window in the gable.
  if (o.fine) put('box', cream, 0, 0.325, front, 0.054, 0.066, 0.008);
  put('box', glass, 0, 0.325, front + 0.004, 0.038, 0.05, 0.008);
  // Door with frame, step and a small canopy.
  if (o.fine) put('box', cream, 0, 0.09, front, 0.094, 0.18, 0.008);
  put('box', timber, 0, 0.085, front + 0.004, 0.072, 0.165, 0.012);
  put('box', stone, 0, 0.012, front + 0.03, 0.115, 0.024, 0.05);
  if (o.fine) put('box', o.roof, 0, 0.194, front + 0.024, 0.12, 0.012, 0.06, 0, 0.35);
  if (o.framed) {
    const beam = (dx: number, y: number, w: number, h: number, roll = 0) =>
      put('box', timber, dx, y, front, w, h, 0.007, roll);
    beam(0, 0.256, 0.34, 0.017);
    beam(0, 0.378, 0.15, 0.014);
    for (const side of [-1, 1]) {
      beam(0.161 * side, 0.145, 0.018, 0.24);
      beam(0.052 * side, 0.31, 0.013, 0.11);
      if (!o.fine) continue;
      beam(0.105 * side, 0.297, 0.013, 0.1, side * 0.8);
      put('box', timber, 0.171 * side, 0.256, 0, 0.007, 0.016, 0.43);
      for (const z of [-0.206, -0.005, 0.206]) put('box', timber, 0.171 * side, 0.145, z, 0.007, 0.24, 0.015);
    }
  }
  const stack = o.dormer ? -0.09 : 0.09;
  put('box', '#ad6849', stack, 0.42, -0.111, 0.055, 0.17, 0.065);
  put('box', dim('#ad6849', 0.62), stack, 0.505, -0.111, 0.07, 0.016, 0.08);
  if (o.fine)
    for (const z of [-0.128, -0.094]) put('stem', dim('#ad6849', 0.8), stack, 0.527, z, 0.011, 0.034, 0.011);
  if (o.dormer) {
    put('box', o.wall, 0.128, 0.352, 0.03, 0.11, 0.1, 0.11);
    put('box', glass, 0.185, 0.362, 0.03, 0.006, 0.055, 0.062);
    put('box', o.roof, 0.125, 0.409, 0.03, 0.15, 0.018, 0.145, -0.2, 0, SURFACE.shingles);
  }
}

/** Village church: nave with tall windows, a tower with clock and belfry, and a slate spire. */
export function church(add: Part, o: House) {
  const put = local(add, o.x, o.z, o.s, o.yaw);
  shell(put, o, 0.48, -0.07);
  for (const side of [-1, 1])
    for (const z of [-0.24, -0.1, 0.04]) {
      put('box', cream, 0.171 * side, 0.155, z, 0.008, 0.162, 0.064);
      put('box', glass, 0.174 * side, 0.15, z, 0.008, 0.138, 0.043);
      if (o.fine) {
        put('box', glass, 0.174 * side, 0.22, z, 0.008, 0.03, 0.03, 0, Math.PI / 4);
        put('box', stone, 0.182 * side, 0.1, z + 0.07, 0.03, 0.2, 0.022);
      }
    }
  const z = 0.17;
  put('box', cream, 0, 0.36, z, 0.22, 0.72, 0.22);
  put('box', stone, 0, 0.02, z, 0.245, 0.04, 0.245);
  for (const y of [0.3, 0.545, 0.715]) put('box', stone, 0, y, z, 0.24, 0.016, 0.24);
  put('box', stone, 0, 0.085, z + 0.111, 0.1, 0.17, 0.008);
  put('box', timber, 0, 0.08, z + 0.114, 0.07, 0.15, 0.01);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      dx = Math.round(Math.sin(a)),
      dz = Math.round(Math.cos(a));
    const face = (paint: string, y: number, w: number, h: number, out: number) =>
      put('box', paint, dx * out, y, z + dz * out, dx ? 0.008 : w, h, dx ? w : 0.008);
    face('#30424d', 0.63, 0.075, 0.1, 0.111);
    if (o.fine) for (const y of [0.605, 0.63, 0.655]) face(stone, y, 0.075, 0.007, 0.114);
    if (i === 3) continue;
    face('#30424d', 0.45, 0.092, 0.092, 0.111);
    face(cream, 0.45, 0.074, 0.074, 0.113);
    if (!o.fine) continue;
    face('#30424d', 0.462, 0.008, 0.034, 0.116);
    put(
      'box',
      '#30424d',
      dx * 0.116 + dz * 0.011,
      0.45,
      z + dz * 0.116 - dx * 0.011,
      dx ? 0.008 : 0.028,
      0.008,
      dx ? 0.028 : 0.008,
    );
  }
  const [c, n] = [Math.cos(o.yaw), Math.sin(o.yaw)];
  return { x: o.x + o.s * z * n, z: o.z + o.s * z * c };
}

/** Paper mill: three brick halls under north-light roofs, two banded chimneys and rolls of paper in the yard. */
export function mill(add: Part, fine = true, animated = false) {
  add('box', stone, 0, 0.02, 0, 1.08, 0.04, 0.86);
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.29;
    add('box', brick, x, 0.175, 0.02, 0.28, 0.33, 0.66, 0, 0, 0, SURFACE.brick);
    add('box', brick, x, 0.338, 0.02, 0.266, 0.09, 0.655, 0, 0.3, 0, SURFACE.brick);
    add('box', steel, x - 0.003, 0.392, 0.02, 0.297, 0.03, 0.7, 0, 0.3, 0, SURFACE.metal);
    // North light: glazing on the steep side of each roof.
    add('box', skylight, x + 0.137, 0.368, 0.02, 0.012, 0.075, 0.63);
    if (fine)
      for (let k = -2; k <= 2; k++) add('box', steel, x + 0.14, 0.368, 0.02 + k * 0.14, 0.014, 0.08, 0.014);
    for (const z of [-0.15, 0.16]) {
      add('box', dim(steel, 0.8), x - 0.03, 0.405, z, 0.13, 0.03, 0.12, 0, 0.3);
      add('box', skylight, x - 0.034, 0.415, z, 0.108, 0.026, 0.098, 0, 0.3);
    }
    // Front: brick piers, stone lintel and a barred window, or the gate in the middle.
    for (const side of [-1, 1])
      add('box', lintel, x + side * 0.128, 0.18, 0.356, 0.022, 0.32, 0.016, 0, 0, 0, SURFACE.brick);
    if (i) {
      add('box', '#fff5dc', x, 0.285, 0.355, 0.21, 0.018, 0.014);
      add('box', skylight, x, 0.215, 0.354, 0.19, 0.11, 0.01);
      if (fine) {
        for (const k of [-1, 0, 1]) add('box', steel, x + k * 0.048, 0.215, 0.358, 0.008, 0.11, 0.008);
        add('box', steel, x, 0.215, 0.358, 0.19, 0.008, 0.008);
      }
      add('box', '#fff5dc', x, 0.155, 0.358, 0.21, 0.012, 0.022);
    } else {
      add('box', dim(steel, 0.85), 0, 0.145, 0.356, 0.17, 0.21, 0.012);
      if (fine)
        for (let k = 0; k < 5; k++) add('box', steel, 0, 0.065 + k * 0.04, 0.363, 0.165, 0.009, 0.006);
      add('box', steel, 0, 0.268, 0.395, 0.22, 0.014, 0.1, 0, 0, 0.18);
    }
  }
  for (const x of [-0.32, 0.08]) {
    add('box', lintel, x, 0.24, -0.33, 0.17, 0.44, 0.13, 0, 0, 0, SURFACE.brick);
    add('box', '#fff5dc', x, 0.465, -0.33, 0.185, 0.018, 0.145);
    add('stem', lintel, x, 0.75, -0.33, 0.075, 0.58, 0.075);
    for (const y of [0.8, 0.93])
      add('stem', '#fff5dc', x, y, -0.33, 0.067 - (y - 0.8) * 0.06, 0.055, 0.067 - (y - 0.8) * 0.06);
    add('disk', dim(lintel, 0.6), x, 1.045, -0.33, 0.057, 0.024, 0.057);
  }
  add('box', '#9eadae', -0.12, 0.43, -0.33, 0.24, 0.045, 0.045);
  // Rolls of paper by the gate.
  for (const [x, y] of [
    [-0.42, 0.075],
    [-0.345, 0.075],
    [-0.383, 0.139],
  ])
    add('disk', '#fff5dc', x, y, 0.4, 0.036, 0.1, 0.036, 0, 0, Math.PI / 2);
  if (fine)
    for (const [x, y] of [
      [-0.42, 0.075],
      [-0.345, 0.075],
      [-0.383, 0.139],
    ])
      add('disk', timber, x, y, 0.4, 0.01, 0.104, 0.01, 0, 0, Math.PI / 2);
  add('disk', '#9eadae', 0.46, 0.14, 0.33, 0.062, 0.2, 0.062);
  add('round', '#d7dde0', 0.46, 0.24, 0.33, 0.062, 0.035, 0.062);
  if (fine) {
    // Historic mill side waterwheel and loading hoist referencing the Rur mills.
    add('box', stone, -0.49, 0.09, 0.02, 0.12, 0.18, 0.26);
    if (!animated) {
      add('disk', timber, -0.56, 0.1, 0.02, 0.14, 0.055, 0.14, 0, 0, Math.PI / 2);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        add(
          'box',
          dim(timber, 0.72),
          -0.56,
          0.1 + Math.sin(a) * 0.11,
          0.02 + Math.cos(a) * 0.11,
          0.06,
          0.018,
          0.045,
          0,
          a,
        );
      }
    }
    add('box', steel, 0.15, 0.36, 0.4, 0.022, 0.022, 0.14);
    add('box', dim(steel, 0.72), 0.15, 0.29, 0.46, 0.008, 0.14, 0.008);
  }
}

/** Low stone arch bridge spanning a river hex between opposite banks. */
export function stoneBridge(add: Part, yaw: number, fine = true) {
  const c = Math.cos(yaw),
    n = Math.sin(yaw);
  const put = (
    shape: Parameters<Part>[0],
    paint: string,
    dx: number,
    y: number,
    dz: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
    pitch = 0,
    surface = 0,
  ) =>
    add(shape, paint, dx * c + dz * n, y, dz * c - dx * n, w, h, d, yaw, roll, pitch, surface);
  // Two arched approaches and a slightly raised crown over the river.
  for (const side of [-1, 1]) {
    put('box', stone, side * 0.78, 0.06, 0, 0.36, 0.16, 0.44, 0, 0, SURFACE.brick);
    put('box', stone, side * 0.46, 0.11, 0, 0.38, 0.09, 0.42, -side * 0.14, 0, SURFACE.brick);
    // Piers dipping into the riverbed.
    put('box', dim(stone, 0.72), side * 0.36, -0.02, 0, 0.14, 0.22, 0.48, 0, 0, SURFACE.brick);
    if (fine) {
      put('box', dim(stone, 0.8), side * 0.36, 0.05, 0.26, 0.09, 0.14, 0.09, Math.PI / 4);
      put('box', dim(stone, 0.8), side * 0.36, 0.05, -0.26, 0.09, 0.14, 0.09, Math.PI / 4);
    }
  }
  put('box', stone, 0, 0.165, 0, 0.62, 0.075, 0.42, 0, 0, SURFACE.brick);
  put('box', '#9c927d', 0, 0.205, 0, 0.64, 0.018, 0.34);
  for (const side of [-1, 1]) {
    put('box', '#9c927d', side * 0.48, 0.158, 0, 0.42, 0.018, 0.34, -side * 0.14);
    put('box', '#9c927d', side * 0.78, 0.14, 0, 0.34, 0.018, 0.34);
    // Parapet walls along both edges of the road deck.
    put('box', dim(stone, 0.88), 0, 0.23, side * 0.19, 0.62, 0.065, 0.045, 0, 0, SURFACE.brick);
    for (const end of [-1, 1]) {
      put('box', dim(stone, 0.88), end * 0.48, 0.18, side * 0.19, 0.42, 0.062, 0.045, -end * 0.14, 0, SURFACE.brick);
      put('box', dim(stone, 0.88), end * 0.78, 0.165, side * 0.19, 0.34, 0.06, 0.045, 0, 0, SURFACE.brick);
      if (fine) {
        put('box', cream, end * 0.9, 0.18, side * 0.19, 0.07, 0.09, 0.07);
        put('box', '#f5dfa2', end * 0.9, 0.24, side * 0.19, 0.032, 0.032, 0.032);
      }
    }
  }
}

/** One bay of a works hall, with a sectional door, roof lights and ventilation. */
export function hall(add: Part, x: number, height: number, wall: string, roof: string, fine = true) {
  const z = -0.04,
    front = z + 0.305;
  const top = height + 0.03;
  const surface = wall === '#b98058' ? SURFACE.brick : SURFACE.metal;
  add('box', wall, x, height / 2 + 0.03, z, 0.314, height, 0.61, 0, 0, 0, surface);
  add('box', stone, x, 0.05, z, 0.324, 0.05, 0.62);
  add('box', roof, x, top + 0.014, z, 0.335, 0.04, 0.65, 0, -0.12, 0, SURFACE.metal);
  add('box', dim(roof, 0.66), x, top + 0.008, front + 0.022, 0.337, 0.05, 0.012, 0, -0.12);
  for (let i = -1; i <= 1; i++) {
    add('box', dim(roof, 0.8), x + 0.03, top + 0.036, i * 0.16 - 0.045, 0.21, 0.022, 0.074, 0, -0.12);
    add('box', skylight, x + 0.03, top + 0.043, i * 0.16 - 0.045, 0.19, 0.024, 0.054, 0, -0.12);
  }
  // Air handling unit on the roof.
  add('box', '#d7dde0', x - 0.115, top + 0.062, -0.21, 0.07, 0.07, 0.11);
  if (fine) add('disk', steel, x - 0.115, top + 0.1, -0.21, 0.026, 0.012, 0.026);
  // Sectional door on a dock, with a light strip above where the hall is tall enough.
  add('box', '#d7dde0', x, 0.128, front + 0.003, 0.218, 0.196, 0.008);
  add('box', '#57737f', x, 0.123, front + 0.007, 0.198, 0.185, 0.008);
  if (fine)
    for (let k = 0; k < 4; k++)
      add('box', dim('#57737f', 0.72), x, 0.07 + k * 0.038, front + 0.011, 0.196, 0.006, 0.004);
  add('box', stone, x, 0.045, front + 0.045, 0.24, 0.035, 0.08);
  if (fine)
    for (const side of [-1, 1])
      add('box', '#d7dde0', x + side * 0.116, 0.085, front + 0.07, 0.014, 0.07, 0.014);
  if (height > 0.29) {
    add('box', skylight, x, height - 0.032, front + 0.004, 0.27, 0.042, 0.008);
    if (fine)
      for (let k = -2; k <= 2; k++)
        add('box', steel, x + k * 0.054, height - 0.032, front + 0.007, 0.007, 0.042, 0.006);
  }
}

/** Upright storage tank with hoops, a domed lid and a pipe to the hall. */
export function tank(add: Part, x: number, z: number, height: number, fine = true) {
  add('disk', stone, x, 0.04, z, 0.125, 0.03, 0.125);
  add('disk', '#9eadae', x, height / 2 + 0.03, z, 0.098, height, 0.098);
  add('round', '#d7dde0', x, height + 0.03, z, 0.1, 0.05, 0.1);
  add('disk', steel, x, height + 0.08, z, 0.022, 0.03, 0.022);
  if (!fine) return;
  for (let k = 1; k <= 3; k++) add('disk', '#d7dde0', x, 0.03 + (height * k) / 3.4, z, 0.102, 0.012, 0.102);
  for (const side of [-1, 1])
    add('box', steel, x + side * 0.017, height / 2 + 0.04, z + 0.103, 0.006, height, 0.006);
  for (let y = 0.07; y < height; y += 0.036) add('box', steel, x, y, z + 0.103, 0.034, 0.005, 0.005);
}
