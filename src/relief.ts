import * as T from 'three';

// Displacement for the hex tiles. One texture layer per kind of ground holds
// R height, G/B slope along u and v, A how deep a spot lies below its surroundings.
// The vertices use the height, the light uses the slope, so fine relief stays
// visible between vertices and fades out through the mipmaps at overview zoom.
export const GROUND = { meadow: 0, forest: 1, field: 2, town: 3, yard: 4 } as const;
export type Ground = keyof typeof GROUND;

/** World units covered by one repeat, and the height that lies level with the tile. */
const layers: { span: number; base: number }[] = [
  { span: 6, base: 0.4 },
  { span: 5, base: 0.4 },
  { span: 1, base: 0.12 },
  { span: 2.4, base: 0 },
  { span: 2.6, base: 0 },
];
/** Ridges in one repeat of the field layer. Even, so that both crop colours stay in step. */
const RIDGES = 8;

function noise(n: number, seed: number) {
  const values = Float32Array.from({ length: n * n }, (_, i) => {
    let k = Math.imul(i + 1, 374761393) + Math.imul(seed, 668265263);
    k = Math.imul(k ^ (k >>> 13), 1274126177);
    return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
  });
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const at = (u: number, v: number) => {
    const x = Math.floor(u * n),
      y = Math.floor(v * n);
    const a = smooth(u * n - x),
      b = smooth(v * n - y);
    const x0 = ((x % n) + n) % n,
      x1 = (x0 + 1) % n,
      y0 = (((y % n) + n) % n) * n,
      y1 = (y0 + n) % (n * n);
    const top = values[y0 + x0] + (values[y0 + x1] - values[y0 + x0]) * a;
    const bottom = values[y1 + x0] + (values[y1 + x1] - values[y1 + x0]) * a;
    return top + (bottom - top) * b;
  };
  /** Distances to the nearest and second nearest of one jittered point per cell. */
  const cells = (u: number, v: number): [number, number] => {
    const x = Math.floor(u * n),
      y = Math.floor(v * n);
    let near = 9,
      next = 9;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const k = ((y + j + n) % n) * n + ((x + i + n) % n);
        const px = x + i + 0.15 + 0.7 * values[k],
          py = y + j + 0.15 + 0.7 * values[(k * 7 + 3) % (n * n)];
        const d = Math.hypot(u * n - px, v * n - py);
        if (d < near) {
          next = near;
          near = d;
        } else if (d < next) next = d;
      }
    return [near, next];
  };
  return { at, cells };
}

function heights(kind: Ground): (u: number, v: number) => number {
  const step = T.MathUtils.smoothstep;
  if (kind === 'meadow') {
    // Rolling hummocks with tussocks that gather in the drier patches.
    const wide = noise(9, 11),
      mid = noise(21, 12),
      tufts = noise(46, 13),
      fine = noise(120, 14);
    return (u, v) => {
      const roll = wide.at(u, v) * 0.6 + mid.at(u, v) * 0.27;
      const tuft = 1 - step(tufts.cells(u, v)[0], 0.08, 0.62);
      return roll + tuft * 0.17 * step(mid.at(v, u), 0.3, 0.7) + fine.at(u, v) * 0.045;
    };
  }
  if (kind === 'forest') {
    // Root ridges between soft mounds, covered with litter.
    const wide = noise(8, 21),
      roots = noise(15, 22),
      lumps = noise(38, 23),
      fine = noise(110, 24);
    return (u, v) => {
      const ridge = (1 - Math.abs(2 * roots.at(u, v) - 1)) ** 3;
      return wide.at(u, v) * 0.42 + ridge * 0.3 + lumps.at(u, v) * 0.17 + fine.at(u, v) * 0.1;
    };
  }
  if (kind === 'field') {
    // Ridge and furrow, broken up by clods and gaps along the row.
    const along = noise(26, 31),
      clods = noise(64, 32),
      fine = noise(150, 33);
    return (u, v) => {
      const ridge = 0.5 + 0.5 * Math.cos(2 * Math.PI * RIDGES * u);
      return ridge ** 0.8 * (0.66 + 0.24 * along.at(u, v)) + clods.at(u, v) * 0.09 + fine.at(u, v) * 0.05;
    };
  }
  if (kind === 'town') {
    // Trodden ground with worn stones showing through.
    const stones = noise(26, 41),
      worn = noise(7, 42),
      fine = noise(90, 43);
    return (u, v) => {
      const [near, next] = stones.cells(u, v);
      const stone = step(next - near, 0.04, 0.34) * step(worn.at(u, v), 0.36, 0.64);
      return stone * 0.62 + worn.at(v, u) * 0.24 + fine.at(u, v) * 0.14;
    };
  }
  // Works yard: concrete slabs, slightly settled, with open joints.
  const settle = noise(12, 51),
    fine = noise(100, 52);
  return (u, v) => {
    const x = u * 12,
      y = v * 12 + (Math.floor(x) % 2) * 0.5;
    const joint = Math.min(0.5 - Math.abs((x % 1) - 0.5), 0.5 - Math.abs((y % 1) - 0.5));
    const slab = settle.at((Math.floor(x) + 0.5) / 12, ((Math.floor(y) % 12) + 0.5) / 12);
    return step(joint, 0.01, 0.07) * (0.36 + 0.4 * slab) + fine.at(u, v) * 0.16;
  };
}

function build(size: number) {
  const kinds = Object.keys(GROUND) as Ground[];
  const data = new Uint8Array(size * size * 4 * kinds.length);
  const slopes: number[] = [];
  const means: number[] = [];
  const wrap = (i: number) => (i + size) % size;
  kinds.forEach((kind, layer) => {
    const height = heights(kind);
    const h = new Float32Array(size * size);
    let low = Infinity,
      high = -Infinity;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const value = height((x + 0.5) / size, (y + 0.5) / size);
        h[y * size + x] = value;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    for (let i = 0; i < h.length; i++) h[i] = (h[i] - low) / (high - low);
    const slope = (x: number, y: number, dx: number, dy: number) =>
      ((h[wrap(y + dy) * size + wrap(x + dx)] - h[wrap(y - dy) * size + wrap(x - dx)]) * size) / 2;
    let steepest = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        steepest = Math.max(steepest, Math.abs(slope(x, y, 1, 0)), Math.abs(slope(x, y, 0, 1)));
    // A few extreme spots may clip, everything else gains precision.
    slopes.push((steepest *= 0.7));
    const r = Math.round(size / 40);
    let hollows = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        let around = 0;
        for (const [dx, dy] of [
          [r, 0],
          [-r, 0],
          [0, r],
          [0, -r],
          [r, r],
          [-r, r],
          [r, -r],
          [-r, -r],
        ])
          around += h[wrap(y + dy) * size + wrap(x + dx)] / 8;
        const hollow = T.MathUtils.clamp(0.5 + (around - h[i]) * 1.4, 0, 1);
        hollows += hollow;
        const at = (layer * size * size + i) * 4;
        data[at] = Math.round(255 * h[i]);
        data[at + 1] = Math.round(127.5 + 127 * T.MathUtils.clamp(slope(x, y, 1, 0) / steepest, -1, 1));
        data[at + 2] = Math.round(127.5 + 127 * T.MathUtils.clamp(slope(x, y, 0, 1) / steepest, -1, 1));
        data[at + 3] = Math.round(255 * hollow);
      }
    means.push(hollows / h.length);
  });
  const texture = new T.DataArrayTexture(data, size, size, kinds.length);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  /** Height above the tile, for things that stand on uneven ground. Matches the vertex shader. */
  function lift(kind: Ground, amplitude: number, x: number, z: number, localX: number, localZ: number) {
    const { span, base } = layers[GROUND[kind]];
    const u = (x / span) * size - 0.5,
      v = (z / span) * size - 0.5;
    const i = Math.floor(u),
      j = Math.floor(v);
    const at = (dx: number, dy: number) =>
      data[
        (GROUND[kind] * size * size +
          T.MathUtils.euclideanModulo(j + dy, size) * size +
          T.MathUtils.euclideanModulo(i + dx, size)) *
          4
      ] / 255;
    const h = T.MathUtils.lerp(
      T.MathUtils.lerp(at(0, 0), at(1, 0), u - i),
      T.MathUtils.lerp(at(0, 1), at(1, 1), u - i),
      v - j,
    );
    const limit = Math.max(Math.abs(localX) * 1.1547, Math.abs(localZ) + Math.abs(localX) * 0.57735);
    return amplitude * (h - base) * (1 - T.MathUtils.smoothstep(limit, 0.66, 0.955));
  }
  return { texture, slopes, means, lift };
}

const built = new Map<number, ReturnType<typeof build>>();
/** Built once per size and kept, as every season and design change reuses it. */
export function reliefMap(compact: boolean) {
  const size = compact ? 256 : 512;
  if (!built.has(size)) built.set(size, build(size));
  return built.get(size)!;
}

const glsl = (values: number[]) => `float[${values.length}](${values.map((v) => v.toFixed(4)).join(',')})`;

/**
 * plot = height of the relief, ground layer, direction of the rows, distance between rows.
 * A negative height lights the relief but leaves the surface level, for tiles with a building on them.
 */
export const reliefVertex = `
  precision highp sampler2DArray;
  uniform sampler2DArray uRelief;
  uniform float uSnow;
  attribute vec4 plot;
  vec2 reliefPoint(vec2 world, vec2 local, vec2 middle) {
    if (plot.y == ${GROUND.field}.) {
      float c = cos(plot.z), s = sin(plot.z);
      vec2 row = vec2(local.x*c - local.y*s, local.x*s + local.y*c) / (${RIDGES}. * plot.w);
      return row + vec2(0., fract(dot(middle, vec2(.37,.61))));
    }
    return world / ${glsl(layers.map((l) => l.span))}[int(plot.y)];
  }
  float reliefHeight(vec2 point, vec2 local) {
    float limit = max(abs(local.x)*1.1547, abs(local.y)+abs(local.x)*.57735);
    float rim = plot.y == ${GROUND.field}. ? .87 : .66;
    float h = textureLod(uRelief, vec3(point, plot.y), 1. + 2.2*uSnow).r;
    return max(plot.x, 0.) * (h - ${glsl(layers.map((l) => l.base))}[int(plot.y)]) * (1.-smoothstep(rim, .955, limit));
  }
`;

export const reliefDisplace = `#include <begin_vertex>
  vec2 reliefUV = reliefPoint((instanceMatrix*vec4(position,1.)).xz, position.xz, instanceMatrix[3].xz);
  transformed.y += reliefHeight(reliefUV, position.xz);
`;

export function reliefFragment(map: ReturnType<typeof reliefMap>) {
  return {
    head: `
      precision highp sampler2DArray;
      uniform sampler2DArray uRelief;
      uniform float uSnow;
      varying vec4 vPlot;
      varying vec2 vRelief;
      varying vec3 vCrop;
    `,
    // Hollows darken and crests brighten around the mean, so the palette keeps its values.
    color: `
      int layer = int(vPlot.y + .5);
      vec4 relief = texture(uRelief, vec3(vRelief, vPlot.y), 1.6*uSnow);
      float hollow = relief.a - ${glsl(map.means)}[layer];
      float top = 1.-smoothstep(uEdge-.03, uEdge, edge);
      if (layer == ${GROUND.field}) {
        // Every other ridge carries the second crop colour of the season.
        float row = vRelief.x * ${RIDGES}.;
        float width = fwidth(row);
        float ridge = smoothstep(.3-width, .7+width, relief.r);
        float other = smoothstep(.25-width, .25+width, abs(fract(row*.5+.25)-.5));
        diffuseColor.rgb *= mix(vec3(1.), vCrop, other*ridge);
      }
      diffuseColor.rgb *= clamp(1. - hollow*top*${glsl([1.3, 1.15, 0.8, 0.7, 0.42])}[layer]*(1.-.55*uSnow), .5, 1.4);
    `,
    // Damp hollows and trampled ground near the river catch a little light.
    roughness: `
      roughnessFactor = clamp(roughnessFactor - top*(.3*bank*smoothstep(-.1,.2,hollow) - .1*hollow), .55, 1.);
    `,
    normal: `
      {
        vec2 slope = (relief.gb*2.-1.) * ${glsl(map.slopes)}[layer] * abs(vPlot.x);
        if (layer == ${GROUND.field}) {
          float c = cos(vPlot.z), s = sin(vPlot.z);
          slope = vec2(slope.x*c + slope.y*s, slope.y*c - slope.x*s) / (${RIDGES}. * vPlot.w);
        } else slope /= ${glsl(layers.map((l) => l.span))}[layer];
        slope *= 1.-.35*uSnow;
        vec3 fine = normalize((viewMatrix * vec4(-slope.x, 1., -slope.y, 0.)).xyz);
        // Some of the facets remain, as everything else on the board is cut in facets.
        normal = normalize(mix(normal, fine, .78*top));
      }
    `,
  };
}
