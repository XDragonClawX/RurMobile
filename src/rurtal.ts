import type { TerrainType } from './types';

/**
 * The Rur valley from the Rursee (bottom, south) to Linnich (top, north).
 *
 * Course of the river, towns, factories, woods and built-up areas were taken from
 * OpenStreetMap in December 2026 (© OpenStreetMap contributors, ODbL) and put on a hex grid.
 * Towns and works sit on the tile next to their real position that leaves the river free.
 * One tile is about 1.2 km wide and 1.3 km high. East-west distances are stretched by a third,
 * so that the bends of the river remain playable. The river is drawn much wider than it is: at
 * least two tiles from bank to bank, so that there is room to build in it. River meadows and alder rows, which are
 * narrower than a tile, are filled in by hand.
 *
 * ~ water  A forest  . meadow  = farmland  S town  G industry
 */
const LAND = [
  '..~~S.==..===.==S===S',
  '..~~A.=====.==.=.=.=S',
  '.S~~~.=====.==.======',
  '.A~~~~S=.=..==S..==..',
  '.=AA~~~.A.====.=..=.=',
  '....S~~~.===AAAA===SS',
  '==..=S~~~S.=AAAA=.===',
  '..===..~~S=.AAA======',
  '.=....S~~~GGA=A.=====',
  '=.SS.=AA~~~~A===....=',
  '====..==S~~~~.=SA==.A',
  '=..======.~~~.=S==A==',
  '=.==......A~~~S.=..A=',
  '.===.=.S=..S~~A==..=.',
  '==S=GG=...==A~~G=.S..',
  '=SS.===S.=.=S~~SG=S==',
  'ASSS.=AAA=..A~~~SS===',
  'SA==A=AAAS=SSS~~GS=.=',
  'S=..==AAAAA.==S~~G...',
  'S===SAAAAAAA=A~~~..==',
  'AA..AAAAAAAA=.S~~....',
  'AA.AAAAAAAA.=A~~SAA..',
  '.AAAAAAAAA=A.A~~~GAA.',
  'AAAAAAAA..AA.~~~G=AA.',
  'AAAAAAAA.=AS~~~~...AA',
  'AAAAAAA..A.~~~~S.....',
  'AAAAA=A.S.A=G~~~S=...',
  'AAAA.A..AA=AA~~~A...=',
  'AAAAAAAAAAS~~~~~~A...',
  'AAAAAAAAAAA~~~~~~A.=.',
  'AA=AA=..AA~~~~~~~A...',
  '.AS...S.A~~~G~~~SA=.=',
  'AA.....AA~~~~AAAAAA..',
  'A..S....A~~AAAAAAAAA.',
];
export const COLS = LAND[0].length;
export const ROWS = LAND.length;

const legend: Record<string, TerrainType> = {
  '~': 'Water',
  A: 'Auwald',
  '.': 'Wiese',
  '=': 'Acker',
  S: 'Siedlung',
  G: 'Gewerbe',
};
export const terrainAt = (x: number, y: number): TerrainType => legend[LAND[y][x]];

export interface Place {
  x: number;
  y: number;
  name: string;
  /** Named even when the whole valley is in view. */
  major?: boolean;
  /** Industrial landmarks. The Zerkall mill never reopened after the flood of 2021. */
  works?: 'mill' | 'closed' | 'power' | 'hydro' | 'science';
}
export const DAM = { x: 13, y: 23, name: 'Staumauer Obermaubach' };
export const LAKE = { x: 13, y: 24, name: 'Stausee Obermaubach' };
export const isDam = (x: number, y: number) => x === DAM.x && y === DAM.y;
export const isLake = (x: number, y: number) =>
  (y === 24 || y === 25) && terrainAt(x, y) === 'Water';
export const PLACES: Place[] = [
  { x: 1, y: 2, name: 'Linnich', major: true },
  { x: 6, y: 3, name: 'Tetz' },
  { x: 4, y: 5, name: 'Barmen' },
  { x: 5, y: 6, name: 'Koslar' },
  { x: 9, y: 7, name: 'Jülich', major: true },
  { x: 10, y: 8, name: 'Zuckerfabrik Jülich', works: 'mill' },
  { x: 11, y: 8, name: 'Forschungszentrum Jülich', works: 'science' },
  { x: 6, y: 8, name: 'Kirchberg' },
  { x: 2, y: 9, name: 'Aldenhoven' },
  { x: 8, y: 10, name: 'Schophoven' },
  { x: 15, y: 10, name: 'Niederzier' },
  { x: 11, y: 13, name: 'Merken' },
  { x: 4, y: 14, name: 'Kraftwerk Weisweiler', works: 'power' },
  { x: 18, y: 14, name: 'Merzenich' },
  { x: 12, y: 15, name: 'Birkesdorf' },
  { x: 7, y: 15, name: 'Langerwehe' },
  { x: 16, y: 16, name: 'Düren', major: true },
  { x: 16, y: 17, name: 'Papierfabrik Düren', works: 'mill' },
  { x: 17, y: 18, name: 'Schoellershammer', major: true },
  { x: 14, y: 20, name: 'Lendersdorf' },
  { x: 16, y: 21, name: 'Kreuzau', major: true },
  { x: 17, y: 22, name: 'Niederauer Mühle', works: 'mill' },
  { x: 16, y: 23, name: 'Papierfabrik Kreuzau', works: 'mill' },
  { x: 11, y: 24, name: 'Obermaubach', major: true },
  { ...DAM, major: true },
  LAKE,
  { x: 12, y: 26, name: 'Papierfabrik Zerkall', works: 'closed' },
  { x: 16, y: 26, name: 'Nideggen', major: true },
  { x: 8, y: 26, name: 'Vossenack' },
  { x: 10, y: 28, name: 'Schmidt' },
  { x: 16, y: 31, name: 'Heimbach', major: true },
  { x: 12, y: 31, name: 'Kraftwerk Heimbach', works: 'hydro' },
  { x: 3, y: 33, name: 'Simmerath' },
  { x: 9, y: 32, name: 'Rursee', major: true },
];
export const placeAt = (x: number, y: number) => PLACES.find((p) => p.x === x && p.y === y);
/** The paper mill the player decides about. It stands on the right bank just south of Düren. */
export const FACTORY = { x: 17, y: 18 };
/** Selected when a game starts. */
export const START = { x: 16, y: 16 };

export type Reach = 'Unterlauf' | 'Mittellauf' | 'Oberlauf';
/** Upper course: Rursee to Obermaubach. Middle course: Kreuzau, Düren, Merken. Lower course: Jülich and Linnich. */
export const reach = (y: number): Reach => (y > 23 ? 'Oberlauf' : y > 10 ? 'Mittellauf' : 'Unterlauf');

/* ---------- Geometry ---------- */

export const W = Math.sqrt(3);
/** Centre of a tile in world units. */
export const center = (x: number, y: number) => [(x + (Math.abs(y) % 2) / 2) * W, y * 1.5];

/** The river from its source to its mouth, in world units and a little beyond the board. */
// prettier-ignore
export const RIVER: [number, number][] = [
  [1.77, 55.74], [2.56, 55.63], [3.35, 55.53], [4.14, 55.41], [4.93, 55.29], [5.72, 55.17], [6.51, 55.03],
  [7.3, 54.87], [8.08, 54.7], [8.85, 54.5], [9.62, 54.26], [10.37, 54], [11.12, 53.71], [11.85, 53.38],
  [12.57, 53.04], [13.28, 52.66], [13.97, 52.27], [14.63, 51.8], [15.22, 51.27], [15.77, 50.69], [16.22, 50.03],
  [16.62, 49.33], [17, 48.63], [17.37, 47.92], [17.8, 47.25], [18.31, 46.63], [18.87, 46.06], [19.44, 45.5],
  [20.01, 44.94], [20.7, 44.52], [21.45, 44.26], [22.25, 44.3], [23.04, 44.46], [23.8, 44.7], [24.59, 44.83],
  [25.35, 44.59], [25.85, 43.96], [25.99, 43.17], [25.92, 42.37], [25.7, 41.6], [25.4, 40.86], [25.07, 40.13],
  [24.72, 39.42], [24.37, 38.69], [24.05, 37.96], [23.79, 37.2], [23.7, 36.41], [23.76, 35.61], [24.09, 34.88],
  [24.54, 34.22], [24.99, 33.56], [25.43, 32.89], [25.78, 32.17], [26.09, 31.43], [26.34, 30.67], [26.5, 29.89],
  [26.52, 29.09], [26.53, 28.29], [26.5, 27.49], [26.36, 26.7], [26.1, 25.94], [25.76, 25.22], [25.38, 24.52],
  [24.96, 23.84], [24.53, 23.16], [24.13, 22.47], [23.75, 21.76], [23.38, 21.06], [22.99, 20.36], [22.59, 19.66],
  [22.18, 18.98], [21.74, 18.31], [21.24, 17.69], [20.67, 17.12], [20.09, 16.58], [19.49, 16.04], [18.89, 15.52],
  [18.27, 15.01], [17.6, 14.57], [16.89, 14.2], [16.2, 13.8], [15.65, 13.22], [15.15, 12.59], [14.68, 11.95],
  [14.23, 11.28], [13.82, 10.6], [13.41, 9.91], [12.93, 9.27], [12.35, 8.73], [11.68, 8.28], [11.02, 7.82],
  [10.44, 7.28], [9.91, 6.68], [9.37, 6.09], [8.75, 5.58], [8.06, 5.19], [7.38, 4.76], [6.82, 4.19],
  [6.31, 3.57], [5.85, 2.92], [5.43, 2.24], [5.05, 1.53], [4.65, 0.84], [4.21, 0.18], [3.73, -0.46],
  [3.23, -1.09], [2.7, -1.69], [2.15, -2.28], [1.59, -2.84], [1, -3.39], [0.39, -3.9], [-0.24, -4.39],
  [-0.89, -4.86], [-1.55, -5.31], [-2.22, -5.75], [-2.9, -6.18],
];

/** Nearest point of the river: distance and side. Positive is the right bank, looking downstream. */
export function riverAt(x: number, z: number) {
  let best = Infinity,
    side = 1;
  for (let i = 1; i < RIVER.length; i++) {
    const [ax, az] = RIVER[i - 1],
      [bx, bz] = RIVER[i];
    const ex = bx - ax,
      ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    const dx = x - ax - ex * t,
      dz = z - az - ez * t,
      d = Math.hypot(dx, dz);
    if (d >= best) continue;
    best = d;
    side = Math.sign(ex * dz - ez * dx) || 1;
  }
  return best * side;
}
