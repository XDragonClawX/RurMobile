import type { TerrainType } from './types';

/**
 * The Rur valley from the Rursee (bottom, south) to Linnich (top, north).
 *
 * Course of the river, towns, factories, woods and built-up areas were taken from
 * OpenStreetMap in December 2026 (© OpenStreetMap contributors, ODbL) and put on a hex grid.
 * Towns and works sit on the tile next to their real position that leaves the river free.
 * One tile is about 1.2 km wide and 1.3 km high. East-west distances are stretched by a third,
 * so that the bends of the river remain playable. River meadows and alder rows, which are
 * narrower than a tile, are filled in by hand.
 *
 * ~ water  A forest  . meadow  = farmland  S town  G industry
 */
const LAND = [
  '..~S.==..===.==S===S',
  '..~A.=====.==.=.=.=S',
  '.S~~.=====.==.======',
  '.A~~.S=.=..==S..==..',
  '.=AA~~.A.====.=..=.=',
  '....S~~.===AAAA===SS',
  '==..=SA~S.=AAAA=.===',
  '..===..~S=.AAA======',
  '.=....S~~GGA=A.=====',
  '=.SS.=AA~~.A===....=',
  '====..==.S~~.=SA==.A',
  '=..======.~~.=S==A==',
  '=.==......A.~S.=..A=',
  '.===.=.S=..S~A==..=.',
  '==S=GG=...==A~G=.S..',
  '=SS.===S.=.=S~SG=S==',
  'ASSS.=AAA=..A~~SS===',
  'SA==A=AAAS=SSS~GS=.=',
  'S=..==AAAAA.==S~G...',
  'S===SAAAAAAA=A~~..==',
  'AA..AAAAAAAA=.S~....',
  'AA.AAAAAAAA.=A~SAA..',
  '.AAAAAAAAA=A.AA~GAA.',
  'AAAAAAAA..AA.~~G=AA.',
  'AAAAAAAA.=AS~~....AA',
  'AAAAAAA..A.A~~S.....',
  'AAAAA=A.S.A=G~~S=...',
  'AAAA.A..AA=AA~~A...=',
  'AAAAAAAAAASAAA~~A...',
  'AAAAAAAAAAA~AA~~A.=.',
  'AA=AA=..AA~~~~~~A...',
  '.AS...S.A~~AG~~SA=.=',
  'AA.....AA~~AAAAAAA..',
  'A..S....A~AAAAAAAAA.',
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
export const PLACES: Place[] = [
  { x: 1, y: 2, name: 'Linnich', major: true },
  { x: 5, y: 3, name: 'Tetz' },
  { x: 4, y: 5, name: 'Barmen' },
  { x: 5, y: 6, name: 'Koslar' },
  { x: 8, y: 7, name: 'Jülich', major: true },
  { x: 9, y: 8, name: 'Zuckerfabrik Jülich', works: 'mill' },
  { x: 10, y: 8, name: 'Forschungszentrum Jülich', works: 'science' },
  { x: 6, y: 8, name: 'Kirchberg' },
  { x: 2, y: 9, name: 'Aldenhoven' },
  { x: 9, y: 10, name: 'Schophoven' },
  { x: 14, y: 10, name: 'Niederzier' },
  { x: 11, y: 13, name: 'Merken' },
  { x: 4, y: 14, name: 'Kraftwerk Weisweiler', works: 'power' },
  { x: 17, y: 14, name: 'Merzenich' },
  { x: 12, y: 15, name: 'Birkesdorf' },
  { x: 7, y: 15, name: 'Langerwehe' },
  { x: 15, y: 16, name: 'Düren', major: true },
  { x: 15, y: 17, name: 'Papierfabrik Düren', works: 'mill' },
  { x: 16, y: 18, name: 'Schoellershammer', major: true },
  { x: 14, y: 20, name: 'Lendersdorf' },
  { x: 15, y: 21, name: 'Kreuzau', major: true },
  { x: 16, y: 22, name: 'Niederauer Mühle', works: 'mill' },
  { x: 15, y: 23, name: 'Papierfabrik Kreuzau', works: 'mill' },
  { x: 11, y: 24, name: 'Obermaubach', major: true },
  { x: 12, y: 26, name: 'Papierfabrik Zerkall', works: 'closed' },
  { x: 15, y: 26, name: 'Nideggen', major: true },
  { x: 8, y: 26, name: 'Vossenack' },
  { x: 10, y: 28, name: 'Schmidt' },
  { x: 15, y: 31, name: 'Heimbach', major: true },
  { x: 12, y: 31, name: 'Kraftwerk Heimbach', works: 'hydro' },
  { x: 3, y: 33, name: 'Simmerath' },
  { x: 9, y: 32, name: 'Rursee', major: true },
];
export const placeAt = (x: number, y: number) => PLACES.find((p) => p.x === x && p.y === y);
/** The paper mill the player decides about. It stands on the right bank just south of Düren. */
export const FACTORY = { x: 16, y: 18 };
/** Selected when a game starts. */
export const START = { x: 15, y: 16 };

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
  [0.9, 55.74], [1.7, 55.75], [2.5, 55.74], [3.3, 55.71], [4.09, 55.61], [4.81, 55.27], [5.45, 54.81], [6.25, 54.81],
  [7.05, 54.72], [7.83, 54.85], [8.55, 54.62], [9.15, 55.06], [9.87, 54.72], [10.51, 54.49], [10.8, 53.89], [11.3, 53.35],
  [11.45, 52.58], [12.14, 52.18], [12.61, 51.56], [13.06, 51.93], [13.21, 52.62], [13.55, 53.07], [14.32, 52.85], [14.84, 52.33],
  [15.2, 51.62], [15.28, 50.85], [15.77, 50.26], [16.43, 49.81], [16.02, 49.3], [16.21, 48.68], [16.62, 48.04], [16.06, 47.58],
  [15.36, 47.41], [16.02, 47.1], [16.69, 46.79], [16.63, 46.03], [17.33, 46.32], [18.03, 46.32], [18.03, 45.54], [18.25, 44.97],
  [18.87, 45.45], [19.56, 45.34], [19.25, 44.63], [19.39, 44.01], [20.15, 44.22], [20.84, 44.63], [21.43, 45.17], [22.16, 45.49],
  [22.6, 46.13], [23.23, 46.48], [24.03, 46.47], [24.82, 46.59], [25.33, 46.18], [24.73, 45.65], [24.12, 45.16], [24.82, 44.82],
  [25.16, 44.25], [25.39, 43.65], [26.18, 43.56], [26.92, 43.28], [26.54, 42.76], [25.75, 42.61], [24.97, 42.44], [24.2, 42.27],
  [24.56, 41.74], [25.11, 41.2], [24.57, 40.72], [24.05, 40.24], [24.59, 39.66], [24.39, 38.94], [23.63, 38.72], [22.85, 38.58],
  [22.89, 37.97], [23.68, 37.95], [23.26, 37.51], [22.47, 37.54], [21.68, 37.47], [21.15, 36.91], [21.39, 36.19], [21.99, 35.67],
  [22.66, 35.23], [23.06, 34.54], [23.69, 34.12], [24.45, 34.35], [25.21, 34.23], [25.84, 33.74], [26.33, 33.15], [26, 32.45],
  [25.7, 31.74], [25.74, 30.94], [25.82, 30.15], [25.99, 29.37], [25.93, 28.58], [25.73, 27.81], [25.54, 27.03], [25.4, 26.25],
  [24.91, 25.62], [24.33, 25.07], [23.85, 24.43], [23.47, 23.73], [23.09, 23.03], [22.86, 22.27], [22.4, 21.62], [21.98, 20.94],
  [21.52, 20.28], [21.28, 19.53], [21.03, 18.77], [20.66, 18.07], [20.47, 17.3], [19.86, 16.8], [19.15, 16.42], [18.57, 15.88],
  [18.03, 15.29], [17.42, 14.78], [16.7, 14.44], [15.99, 14.06], [15.29, 13.67], [14.7, 13.14], [14.02, 12.71], [13.27, 12.45],
  [12.72, 11.91], [12.44, 11.16], [12.23, 10.39], [12, 9.63], [11.65, 8.91], [11.42, 8.14], [10.9, 7.56], [10.26, 7.08],
  [9.55, 6.72], [8.89, 6.31], [8.1, 6.19], [7.35, 5.96], [6.65, 5.71], [5.94, 5.37], [5.39, 4.79], [4.82, 4.23],
  [4.56, 3.49], [4.32, 2.73], [3.96, 2.02], [3.8, 1.24], [3.84, 0.44], [3.67, -0.33], [3.09, -0.84], [2.37, -1.17],
  [1.86, -1.78], [1.95, -2.56], [1.4, -3.09], [0.65, -3.37], [0.01, -3.85], [-0.51, -4.45], [-1.02, -5.06], [-1.72, -5.29],
  [-2.46, -5.46], [-3, -6.05], [-3.77, -6.18],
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
