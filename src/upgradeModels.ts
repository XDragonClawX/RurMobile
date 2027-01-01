import type { Part } from './buildings';

export type VisualState = { level?: number; paused?: boolean; wear?: number };

export function visualLevel(state: VisualState): number {
  return state.level ?? 1;
}

export function wearBand(state: VisualState): number {
  const wear = Number.isFinite(state.wear) ? state.wear! : 0;
  return wear >= 70 ? 2 : wear >= 35 ? 1 : 0;
}

// Accessories sit on the existing model, in tile-local coordinates. The same parts feed
// the map's instance batches and the baked preview geometry.
export function drawUpgrade(id: string, add: Part, state: VisualState) {
  const level = visualLevel(state);
  const steel = '#657d83',
    light = '#c9d6d1',
    dark = '#344b53';
  const teal = '#239f9c',
    glass = '#56b7c1',
    gold = '#e9b64d';
  const box = (c: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) =>
    add('box', c, x, y, z, w, h, d, yaw);
  const disk = (c: string, x: number, y: number, z: number, r: number, h: number) =>
    add('disk', c, x, y, z, r, h, r);
  if (level >= 2)
    switch (id) {
      case 'klaerwerk_upgrade':
        // Aeration manifold and diffuser arrays on the front clarifier.
        box(dark, 0, 0.34, 0.32, 0.43, 0.026, 0.032);
        for (let i = -2; i <= 2; i++) {
          disk(teal, i * 0.078, 0.345, 0.32, 0.026, 0.022);
          box(light, i * 0.078, 0.357, 0.32, 0.008, 0.008, 0.034);
        }
        if (level >= 3) {
          // Enclosed membrane racks and blue backwash pipes.
          box(dark, 0, 0.13, -0.02, 0.23, 0.24, 0.24);
          for (let i = -2; i <= 2; i++) {
            box(glass, i * 0.042, 0.26, -0.02, 0.029, 0.05, 0.19);
            box(light, i * 0.042, 0.29, -0.02, 0.012, 0.015, 0.2);
          }
          box(teal, 0.2, 0.16, 0, 0.035, 0.035, 0.39);
        }
        break;
      case 'intensiv_farm':
        // GPS weather mast and transverse irrigation headers.
        box(steel, -0.51, 0.32, -0.36, 0.023, 0.58, 0.023);
        disk(light, -0.51, 0.6, -0.36, 0.066, 0.035);
        box(gold, -0.51, 0.5, -0.36, 0.19, 0.02, 0.025);
        for (let i = -3; i <= 3; i++) {
          box(dark, i * 0.155, 0.112, 0, 0.012, 0.014, 1.24 - Math.abs(i) * 0.12);
          if (level >= 3) for (let j = -2; j <= 2; j++) disk(teal, i * 0.155, 0.125, j * 0.21, 0.017, 0.014);
        }
        if (level >= 3) box(teal, 0, 0.13, 0.54, 0.98, 0.025, 0.028);
        break;
      case 'polder':
        // Motorized sluice frames; network telemetry on the upper bank.
        for (const x of [-0.37, 0.37]) {
          for (const dx of [-0.075, 0.075]) box(steel, x + dx, 0.26, 0.05, 0.035, 0.5, 0.045);
          box(light, x, 0.5, 0.05, 0.21, 0.045, 0.065);
          box(gold, x, 0.53, 0.05, 0.064, 0.055, 0.07);
          box(dark, x, 0.27, 0.05, 0.018, 0.39, 0.018);
        }
        if (level >= 3) {
          box(steel, 0, 0.35, -0.42, 0.025, 0.65, 0.025);
          box(teal, 0, 0.65, -0.42, 0.14, 0.09, 0.09);
          box(light, 0.065, 0.73, -0.42, 0.013, 0.17, 0.013);
          for (const x of [-0.55, 0.55]) disk(gold, x, 0.15, -0.36, 0.044, 0.08);
        }
        break;
      case 'wasserkraft':
        // Generator housing beside the existing wheel.
        box(dark, 0.38, 0.18, -0.32, 0.25, 0.29, 0.26);
        for (let i = -2; i <= 2; i++) box(teal, 0.38 + i * 0.045, 0.2, -0.32, 0.019, 0.26, 0.28);
        if (level >= 3) {
          // Stepped fish ladder on the opposite side of the wheel.
          for (let i = 0; i < 4; i++) {
            box(light, -0.55, 0.08 + i * 0.035, 0.12 - i * 0.14, 0.23, 0.055, 0.045);
            box(glass, -0.55, 0.105 + i * 0.035, 0.05 - i * 0.14, 0.15, 0.018, 0.09);
          }
          for (const x of [-0.68, -0.42]) box(steel, x, 0.17, -0.12, 0.025, 0.12, 0.62);
        }
        break;
      case 'besucherzentrum':
        // Planted teaching beds and an outdoor interpretation panel.
        for (const x of [-0.42, 0.02]) {
          box(steel, x, 0.08, 0.52, 0.26, 0.1, 0.16);
          for (let i = -1; i <= 1; i++)
            add('round', i ? '#6d9d43' : '#b4c85a', x + i * 0.07, 0.17, 0.52, 0.055, 0.075, 0.056);
        }
        if (level >= 3) {
          box(steel, 0.48, 0.32, 0.05, 0.025, 0.6, 0.025);
          box(dark, 0.48, 0.55, 0.05, 0.23, 0.14, 0.11);
          box(glass, 0.48, 0.56, 0.11, 0.18, 0.09, 0.012);
          box(teal, 0.48, 0.64, 0.05, 0.25, 0.026, 0.14);
        }
        break;
      case 'dam':
        // Deck equipment only: never place geometry in the spillway or gate travel.
        for (const x of [-2.8, 2.8]) {
          box(dark, x, 0.58, 0.61, 0.28, 0.4, 0.32);
          box(steel, x, 0.79, 0.7, 0.46, 0.08, 0.4);
          box(light, x, 0.9, 0.72, 0.34, 0.16, 0.26);
          box(teal, x, 0.97, 0.72, 0.37, 0.04, 0.28);
          if (level >= 3) {
            box(dark, x, 1.17, 0.72, 0.26, 0.36, 0.22);
            box(glass, x, 1.2, 0.84, 0.21, 0.18, 0.018);
            box(teal, x, 1.37, 0.72, 0.33, 0.045, 0.29);
            box(steel, x, 1.51, 0.72, 0.025, 0.27, 0.025);
            disk(gold, x, 1.65, 0.72, 0.045, 0.06);
          }
        }
        break;
    }
  const supported = [
    'klaerwerk_upgrade',
    'intensiv_farm',
    'polder',
    'wasserkraft',
    'besucherzentrum',
    'dam',
  ].includes(id);
  if (supported && wearBand(state)) {
    const dam = id === 'dam';
    box(dark, dam ? -2.8 : -0.57, dam ? 0.88 : 0.07, dam ? 0.88 : 0.4, 0.13, 0.07, 0.09);
    box(
      wearBand(state) === 2 ? '#cf5939' : gold,
      dam ? -2.8 : -0.57,
      dam ? 0.93 : 0.115,
      dam ? 0.88 : 0.4,
      0.085,
      0.025,
      0.065,
    );
  }
  if (supported && wearBand(state)) drawAgeing(id, add, wearBand(state));
  if (state.paused && supported) {
    const dam = id === 'dam',
      x = dam ? 2.8 : 0.61,
      y = dam ? 1.16 : 0.26,
      z = dam ? 0.46 : 0.36;
    box(dark, x, y - 0.05, z, 0.035, 0.16, 0.035);
    box(gold, x, y + 0.04, z, 0.075, 0.065, 0.075);
  }
}

/** Where rust shows on each model: [x, y, z, width, height, depth], the most visible spot first. */
const rusty: Record<string, number[][]> = {
  klaerwerk_upgrade: [
    [-0.31, 0.281, 0.032, 0.14, 0.012, 0.062],
    [0.49, 0.281, -0.05, 0.12, 0.012, 0.07],
    [0.12, 0.281, 0.552, 0.13, 0.012, 0.062],
  ],
  intensiv_farm: [
    [0.56, 0.23, -0.12, 0.192, 0.06, 0.192],
    [0.56, 0.4, -0.12, 0.188, 0.03, 0.188],
  ],
  polder: [
    [-0.37, 0.505, 0.05, 0.13, 0.05, 0.075],
    [0.445, 0.16, 0.05, 0.045, 0.16, 0.055],
    [0.37, 0.505, 0.05, 0.09, 0.05, 0.075],
  ],
  wasserkraft: [
    [0.38, 0.33, -0.32, 0.22, 0.026, 0.17],
    [0.54, 0.2, 0.1, 0.05, 0.13, 0.115],
    [-0.47, 0.103, 0.27, 0.13, 0.008, 0.11],
  ],
  besucherzentrum: [
    [-0.24, 0.056, 0.48, 0.18, 0.008, 0.17],
    [0.46, 0.2, 0.36, 0.035, 0.18, 0.035],
    [0.12, 0.056, 0.45, 0.14, 0.008, 0.13],
  ],
};

/** Neglect that shows before the facility fails: a trace from 35 % wear, plain to see from 70 %. */
function drawAgeing(id: string, add: Part, band: number) {
  const rust = '#a4532c',
    grey = '#7f827a',
    weed = '#8f8f3c',
    wood = '#75624d';
  if (id === 'dam') {
    // Streaks down the gate houses. The spillway stays clear.
    for (const x of band === 2 ? [-2.8, 2.8] : [-2.8]) {
      add('box', rust, x - 0.07, 0.88, 0.854, 0.06, 0.15, 0.008);
      if (band === 2) {
        add('box', grey, x + 0.08, 0.86, 0.855, 0.1, 0.1, 0.008);
        add('box', rust, x + 0.06, 1.0, 0.72, 0.16, 0.012, 0.29);
      }
    }
    return;
  }
  rusty[id].slice(0, band === 2 ? 3 : 1).forEach(([x, y, z, w, h, d]) => add('box', rust, x, y, z, w, h, d));
  const tufts = [
    [0.3, 0.72],
    [-0.62, 0.24],
    [0.62, -0.28],
  ];
  for (const [x, z] of tufts.slice(0, band === 2 ? 3 : 1))
    for (const side of [-1, 1])
      add('fir', side < 0 ? weed : '#b0a458', x + side * 0.035, 0.085, z, 0.04, 0.17, 0.04, 0, side * 0.3);
  if (band < 2) return;
  // A grey stain and a fence that nobody has set upright again.
  add('disk', grey, -0.5, 0.058, -0.12, 0.13, 0.006, 0.1);
  for (let i = 0; i < 3; i++)
    add('box', wood, -0.36 + i * 0.15, 0.1, 0.72, 0.028, 0.2, 0.028, 0, [0.04, 0.22, 0.4][i]);
  add('box', wood, -0.24, 0.13, 0.72, 0.36, 0.022, 0.016, 0, -0.14);
}
