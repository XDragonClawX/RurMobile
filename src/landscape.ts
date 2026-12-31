import { areaOf, atlasSeasons, premiumWater, riverField, textureModels, type Patch } from './premium';
import { church, cottage, hall, mill, tank } from './buildings';
import { drawMeasure, measureShapes } from './measures';
import { GROUND, reliefDisplace, reliefFragment, reliefMap, reliefVertex, type Ground } from './relief';
import * as T from 'three';
import { designs, type Design } from './design';
import { center, placeAt, W } from './rurtal';
import { neighbors } from './rules';
import { SEASONS } from './seasons';
import type { GameStats, TileData } from './types';

export function level(t: TileData) {
  if (t.terrain === 'Water') return 0;
  const [x, z] = center(t.x, t.y);
  const hills = Math.sin(x * 0.95 + z * 0.53) + Math.cos(x * 0.48 - z * 1.15);
  const relief = Math.round((hills + 2) * 1.45) * 0.048;
  // South of Kreuzau the land rises into the Eifel, while the river stays in its valley.
  const uplands = Math.max(0, t.y - 20) * 0.05;
  return t.hasRiverConnection ? 0.15 + relief * 0.32 : 0.23 + relief + uplands;
}

function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export type Item = { matrix: T.Matrix4; color: T.Color };
const region = (x: number, z: number, width = 12, depth = 10) =>
  Math.floor(x / width) + ',' + Math.floor(z / depth);
/** Splits instances by map region, so that only the part of the long valley in view gets drawn. */
export function regions<I extends { matrix: T.Matrix4 }>(items: I[]) {
  const found = new Map<string, I[]>();
  for (const item of items) {
    const key = region(item.matrix.elements[12], item.matrix.elements[14]);
    if (!found.has(key)) found.set(key, []);
    found.get(key)!.push(item);
  }
  return [...found.values()];
}

// A single tileable noise atlas is reused by every instance and every season.
export function makeGrain() {
  const size = 256;
  const data = new Uint8Array(size * size);
  const rand = randomStream(8427);
  const layers = [4, 8, 16, 32, 64, 128].map((n) => {
    const values = Float32Array.from({ length: n * n }, rand);
    const at = (x: number, y: number) => values[(y % n) * n + (x % n)];
    return (u: number, v: number) => {
      const x = Math.floor(u * n),
        y = Math.floor(v * n);
      const a = T.MathUtils.smoothstep(u * n - x, 0, 1);
      const b = T.MathUtils.smoothstep(v * n - y, 0, 1);
      return T.MathUtils.lerp(
        T.MathUtils.lerp(at(x, y), at(x + 1, y), a),
        T.MathUtils.lerp(at(x, y + 1), at(x + 1, y + 1), a),
        b,
      );
    };
  });
  for (let i = 0; i < data.length; i++) {
    const u = (i % size) / size,
      v = Math.floor(i / size) / size;
    let value = 0;
    for (let j = 0; j < layers.length; j++) value += layers[j](u, v) * (7 - j);
    data[i] = Math.round((255 * value) / 27);
  }
  const grain = new T.DataTexture(data, size, size, T.RedFormat);
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.generateMipmaps = true;
  grain.minFilter = T.LinearMipmapLinearFilter;
  grain.magFilter = T.LinearFilter;
  grain.needsUpdate = true;
  return grain;
}

// Six triangular lattices meet at the centre, with a separate bevel around the perimeter.
function hexSurface(edge: number, divisions: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      b = ((i + 1) * Math.PI) / 3;
    for (let row = 0; row <= divisions + 1; row++) {
      const bevel = row > divisions;
      const segments = Math.min(row, divisions);
      const radius = bevel ? 0.999 : (edge * row) / divisions;
      const start = positions.length / 3;
      const prev = start - segments - Number(bevel);
      for (let j = 0; j <= segments; j++) {
        const u = j / Math.max(1, segments);
        positions.push(
          radius * T.MathUtils.lerp(Math.sin(a), Math.sin(b), u),
          bevel ? -0.053 : 0,
          radius * T.MathUtils.lerp(Math.cos(a), Math.cos(b), u),
        );
        if (!j) continue;
        const v = start + j;
        indices.push(prev + j - 1, v - 1, v);
        if (j < segments || bevel) indices.push(prev + j - 1, v, prev + j);
      }
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

type Premium = { field: ReturnType<typeof riverField>; map: ReturnType<typeof reliefMap>; snow: number };

function groundMaterial(grain: T.Texture, design: Design, premium?: Premium) {
  const theme = designs[design];
  const ground = new T.MeshStandardMaterial({
    roughness: design === 'bluete' ? 0.58 : 0.93,
    flatShading: true,
  });
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  const lift = premium
    ? reliefVertex
    : `
    uniform sampler2D uGrain;
    attribute float relief;
    float terrainHeight(vec2 p, vec2 local) {
      float limit = max(abs(local.x)*1.1547, abs(local.y)+abs(local.x)*.57735);
      float envelope = 1.-smoothstep(.64,.925,limit);
      float h = texture2D(uGrain, p*.39).r*.76+texture2D(uGrain,p*.86).r*.24;
      return (.46-h)*relief*envelope;
    }
  `;
  const displace = premium
    ? reliefDisplace
    : `#include <begin_vertex>
    vec2 samplePoint=(instanceMatrix*vec4(position,1.)).xz;
    transformed.y += terrainHeight(samplePoint, position.xz);`;
  const detail = premium && reliefFragment(premium.map);
  const reliefUniforms = premium && {
    uRelief: { value: premium.map.texture },
    uSnow: { value: premium.snow },
  };
  depth.customProgramCacheKey = () => (premium ? 'premium-depth' : 'ground-depth');
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = { value: grain };
    Object.assign(shader.uniforms, reliefUniforms);
    shader.vertexShader = lift + shader.vertexShader.replace('#include <begin_vertex>', displace);
  };
  // The same displacement drives the sun's depth pass, shading normals and relief contours.
  ground.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = { value: grain };
    shader.uniforms.uStyle = { value: design === 'chronik' ? 0 : design === 'atlas' ? 1 : 2 };
    if (premium) {
      Object.assign(shader.uniforms, reliefUniforms);
      shader.defines = { ...shader.defines, PREMIUM_ATLAS: 1 };
      shader.uniforms.uField = { value: premium.field.texture };
      shader.uniforms.uFieldUV = { value: premium.field.uv };
    }
    shader.uniforms.uEdge = { value: theme.edge };
    const varyings = 'varying vec3 vGround; varying vec3 vHex;\n';
    shader.vertexShader =
      varyings +
      (detail ? 'attribute vec3 crop; varying vec4 vPlot; varying vec2 vRelief; varying vec3 vCrop;\n' : '') +
      lift +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        displace +
          `
       vGround = (instanceMatrix * vec4(transformed, 1.)).xyz;
       vHex = position;
       ${detail ? 'vPlot = plot; vRelief = reliefUV; vCrop = crop;' : ''}`,
      );
    shader.fragmentShader =
      varyings +
      'uniform sampler2D uGrain, uField; uniform vec4 uFieldUV; uniform int uStyle; uniform float uEdge;\n' +
      (detail ? detail.head : '') +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
${detail ? detail.roughness : ''}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
${detail ? detail.normal : ''}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
       vec2 p = vGround.xz;
       vec2 q = abs(vHex.xz);
       float edge = max(q.x * 1.1547, q.y + q.x * .57735);
       float patchiness = texture2D(uGrain, p * .44).r;
       float fleck = texture2D(uGrain, mat2(.8,.6,-.6,.8) * p * 1.96).r;
       float grain = texture2D(uGrain, p * 4.5).r;
       float m = smoothstep(.34,.66,patchiness * .68 + fleck * .32);
       vec3 tint = mix(vec3(.64,.79,.78), vec3(1.17,1.08,.93), m);
       tint *= .90 + grain * .22;
       tint *= 1. - .15 * smoothstep(.82,.98,edge);
       float dist = uEdge-edge;
       float aa = max(fwidth(edge),.001);
       float lip = 1.-smoothstep(.005,.011+aa,abs(dist-.013));
       #ifdef PREMIUM_ATLAS
         vec4 surface = texture2D(uField, p*uFieldUV.xy+uFieldUV.zw);
         float bank = smoothstep(.08,.57,surface.r);
         float shade = 1.-.24*surface.a-.10*surface.b;
         vec2 drift = vec2(patchiness, fleck) - .5;
         float meadow = texture2D(uGrain, p*.148 + drift*.065).r;
         float tuft = smoothstep(.39,.66,grain*.54+fleck*.46);
         vec3 cover = mix(vec3(.77,.86,.81), vec3(1.17,1.08,.90), smoothstep(.34,.69,meadow));
         diffuseColor.rgb *= mix(vec3(1.),tint,.69)*shade*cover*(.93+.14*tuft);
         diffuseColor.rgb *= mix(vec3(1.),vec3(.76,.89,.92),bank);
         ${detail ? detail.color : ''}
         diffuseColor.rgb += vec3(.034,.031,.019)*lip;
       #else
       if(uStyle==0){
         float fibre = sin((p.x+.25*p.y+patchiness*.27)*150.)*.045;
         tint *= 1.+fibre*(1.-smoothstep(.01,.04,aa));
         diffuseColor.rgb=mix(diffuseColor.rgb*tint,vec3(.85,.51,.126),.53*lip);
       } else if(uStyle==1){
         float elevation = (vGround.y+.035*patchiness)*43.;
         float line = abs(fract(elevation+.5)-.5);
         float interval = max(fwidth(elevation),.001);
         float contour = (1.-smoothstep(.01,.04+interval,line))*(1.-smoothstep(.2,.48,interval));
         diffuseColor.rgb*=mix(vec3(1.),tint,.6)*(1.-.18*contour);
         diffuseColor.rgb+=vec3(.19,.21,.17)*lip;
       } else {
         diffuseColor.rgb *= mix(vec3(1.),tint,.46);
         diffuseColor.rgb += vec3(.18,.22,.11)*lip;
       }
       #endif`,
        );
  };
  return { ground, depth };
}

const greens = [
  ['#a0cf5c', '#84c152', '#b0d65e', '#92c952', '#acd460'],
  ['#7fae3c', '#74a53f', '#98b944', '#88b13e', '#6c9f3c'],
  ['#bfa945', '#cfb54e', '#ab9f42', '#a59845', '#cba646'],
  ['#d6e5f0', '#e6eff6', '#cbdeec', '#d8e7f1', '#edf4f9'],
];
const leaves = [
  ['#5cb046', '#86c43c', '#a2d047', '#f7b5cb', '#fbdde6'],
  ['#2c7a3c', '#4f942d', '#1f6b48', '#74a932', '#236342'],
  ['#ee8326', '#d8481f', '#c89a28', '#fbb928', '#b8372a'],
  ['#a9c6d2', '#8badb8', '#6d8f98', '#cfe0ea', '#7f8f8c'],
];

/** The parts come from a few dozen paints, and reading a hex code 24,000 times takes a while. */
const paints = new Map<string, T.Color>();
function mix(paint: string) {
  if (!paints.has(paint)) paints.set(paint, new T.Color(paint));
  return new T.Color().copy(paints.get(paint)!);
}

export function landscape(
  grid: TileData[][],
  season: number,
  mode: GameStats['paperFactoryMode'],
  grain: T.Texture,
  design: Design,
  compact: boolean,
) {
  const theme = designs[design];
  const climate = SEASONS[season];
  const premium = design === 'premium';
  const fieldMap = premium ? riverField() : undefined;
  const palette = atlasSeasons[season];
  const ownSpring = season === 0 && design !== 'chronik';
  const group = new T.Group();
  const reliefs = premium ? reliefMap(compact) : undefined;
  const { ground, depth: groundDepth } = groundMaterial(
    grain,
    design,
    fieldMap && reliefs && { field: fieldMap, map: reliefs, snow: season === 3 ? 1 : 0 },
  );
  const matte = new T.MeshStandardMaterial({
    roughness: design === 'bluete' ? 0.56 : 0.92,
    flatShading: design !== 'bluete',
  });
  if (premium) {
    textureModels(matte, grain);
    // Grade only the lit terrain and structures, never map labels or HUD colours.
    for (const material of [matte, ground]) {
      const compile = material.onBeforeCompile;
      material.customProgramCacheKey = () =>
        // The ground shader contains figures measured on the relief map, which has two sizes.
        material === ground ? 'premium-ground' + compact : 'premium-model';
      material.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <colorspace_fragment>',
          `#include <colorspace_fragment>
           float luma = dot(gl_FragColor.rgb, vec3(.2126,.7152,.0722));
           gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(luma), .18);
           gl_FragColor.rgb += vec3(.01,.023,.04) * (1.-smoothstep(.12,.48,luma));`,
        );
      };
    }
  }
  const contact = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 offset;
      void main() {
        offset = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 offset;
      void main() {
        float weight = 1. - smoothstep(.16, 1., dot(offset, offset));
        gl_FragColor = vec4(.008, .041, .033, .41 * weight);
        #include <colorspace_fragment>
      }`,
  });
  const water = new T.ShaderMaterial({
    fog: premium,
    uniforms: {
      ...(fieldMap && {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        uField: { value: fieldMap.texture },
        uFieldUV: { value: fieldMap.uv },
        canopy: { value: new T.Color(palette.canopy) },
      }),
      time: { value: 0 },
      uFlow: { value: grain },
      deep: { value: new T.Color(theme.deep).lerp(new T.Color('#5d93b4'), season === 3 ? 0.4 : 0) },
      shallow: { value: new T.Color(theme.shallows).lerp(new T.Color('#e3f2fa'), season === 3 ? 0.7 : 0) },
      sparkle: { value: design === 'bluete' ? 1.3 : design === 'chronik' ? 0.64 : 0.92 },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 p;
      attribute vec3 shoreA;
      attribute vec3 shoreB;
      varying vec3 dA;
      varying vec3 dB;
      varying vec3 sight;
      void main(){
        vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.);
        p = wp.xz;
        // Perpendicular distances to the six edges. Internal edges have no foam.
        vec3 side = vec3(position.x, dot(position.xz,vec2(.5,.8660254)), dot(position.xz,vec2(-.5,.8660254)));
        dA = .8660254 - side + shoreA;
        dB = .8660254 + side + shoreB;
        sight = vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: premium
      ? premiumWater
      : `
      varying vec2 p;
      varying vec3 dA;
      varying vec3 dB;
      varying vec3 sight;
      uniform float time, sparkle;
      uniform vec3 deep, shallow;
      uniform sampler2D uFlow;
      void main(){
        vec3 pair=min(dA,dB);
        float bank=min(pair.x,min(pair.y,pair.z));
        float detail=texture2D(uFlow,p*.51+vec2(.01,.048)*time).r;
        vec2 warped=p+.09*vec2(detail,sin(p.x*3.+time*.8));
        float lace=texture2D(uFlow,warped*1.35+vec2(-.025,.071)*time).r;
        float shoal=1.-smoothstep(.02,.62,bank+.12*(detail-.5));
        float foam=(1.-smoothstep(.007,.036,abs(bank-.1-.08*(lace-.5))))*smoothstep(.22,.62,detail);
        float x=p.x, z=p.y+time*.12;
        float a=sin(x*3.+z*4.)*.5+sin(x*5.-z*2.)*.3;
        float ripple=sin(z*36.+sin(x*9.+time*.5)*1.5+a*3.+sin(z*8.+x*3.))*.5+.5;
        float glint=smoothstep(.93,1.,ripple)*smoothstep(.63,1.,sin(x*11.+cos(z*12.)+time));
        glint*=smoothstep(-.45,.85,cos(2.*x+5.*z)+sin(x*5.-3.*z));
        float fresnel=pow(1.-clamp(sight.y+.11*(ripple-.5),0.,1.),3.);
        float caustic=1.-smoothstep(.006,.065,abs(lace*.63+detail*.37-.52));
        vec3 col=mix(deep,shallow,clamp(.17+.22*a+.09*ripple+.64*shoal+.72*(detail-.35),0.,1.));
        col+=vec3(.16,.33,.32)*(shoal*.48*caustic+foam+fresnel*2.);
        gl_FragColor=vec4(col+vec3(.46,.51,.51)*glint*sparkle,1.);
        #include <colorspace_fragment>
      }`,
  });

  const ploughed = compact ? 14 : 22;
  // One batch per shape, not per tree, roof or tile.
  const shapes = {
    ...measureShapes(design === 'bluete'),
    bank: hexSurface(theme.edge, compact ? 9 : 15),
    // Its lattice lines run parallel to the rows, so a ridge needs only a few of them.
    field: hexSurface(theme.edge, ploughed),
    spire: new T.ConeGeometry(1, 1, 4, 1, false, Math.PI / 4),
    shadow: new T.CircleGeometry(1, 12).rotateX(-Math.PI / 2),
    river: new T.CircleGeometry(1.002, 6, Math.PI / 2).rotateX(-Math.PI / 2),
  };
  type Shape = keyof typeof shapes;
  /** An instance, the mesh it belongs to and the values that only the shaders of water and ground read. */
  type Piece = Item & { shape: Shape; batch: string; surface: number; extra?: number[] };
  type Plot = Patch & { pieces: Piece[]; look: string };
  const obj = new T.Object3D();
  const winter = season === 3;
  const dryGrass = new T.Color('#bda469');
  const wetGrass = new T.Color('#588260');
  /** Everything on a tile. It depends on nothing but the tile, its neighbours and the mode of the factory. */
  function describe(t: TileData, look: string): Plot {
    const [cx, cz] = center(t.x, t.y),
      h = level(t);
    const pieces: Piece[] = [];
    const shades: Patch['shades'] = [];
    const occlude = (x: number, z: number, r: number, canopy = false) =>
      shades.push({ x: cx + x, z: cz + z, r, canopy });
    const rand = randomStream(170119 + t.y * 37751 + t.x * 977);
    const detail = randomStream(711831 + t.y * 116987 + t.x * 61327);
    const variation = randomStream(719 + t.x * 38747 + t.y * 91771);
    const pick = (colors: string[]) => colors[Math.floor(rand() * colors.length)];
    function add(
      shape: Shape,
      paint: string,
      x: number,
      y: number,
      z: number,
      w: number,
      height: number,
      d: number,
      yaw = 0,
      tilt = 0,
      pitch = 0,
      surface = 0,
    ) {
      obj.position.set(cx + x, h + y, cz + z);
      obj.rotation.set(pitch, yaw, tilt, 'YXZ');
      obj.scale.set(w, height, d);
      obj.updateMatrix();
      const color = mix(paint);
      if (fieldMap && shape !== 'shadow' && shape !== 'river') {
        if (shape === 'bank' && !winter && !field && !town && !industry) {
          const damp = T.MathUtils.clamp(
            (t.moisture - 54) / 50 + (t.hasRiverConnection ? 0.28 : 0) - h * 0.18,
            -1,
            1,
          );
          color.lerp(damp < 0 ? dryGrass : wetGrass, Math.abs(damp) * 0.32);
        }
        if (shape === 'round' || shape === 'fir') {
          if (y > 0.2) occlude(x, z, Math.max(w, d) * 2.1, true);
          color.multiplyScalar(0.84 + 0.26 * Math.min(y, 1) + variation() * 0.09);
          surface = 1;
        }
        if (shape === 'box' && y < 0.3 && height > 0.1) occlude(x, z, Math.max(w, d) * 0.95);
      }
      const dense = premium && ['bank', 'field', 'round', 'fir'].includes(shape);
      const batch = shape + (dense ? region(cx + x, cz + z, 6, 6) : region(cx + x, cz + z));
      const piece: Piece = { shape, batch, matrix: obj.matrix.clone(), color, surface };
      pieces.push(piece);
      return piece;
    }
    function shade(x: number, z: number, r: number, base = 0) {
      if (fieldMap) occlude(x, z, r * 1.85);
      else add('shadow', '#153e2c', x + r * 0.68, base + 0.005, z - r * 0.31, r * 1.65, 1, r * 1.05, 0.42);
    }
    function tree(x: number, z: number, s: number, fir = false) {
      if (premium) s *= 0.88 + variation() * 0.24;
      shade(x, z, 0.25 * s);
      const y = lift(x, z);
      add('stem', '#815134', x, y + 0.18 * s, z, 0.045 * s, 0.36 * s, 0.045 * s);
      if (fir) {
        for (let i = 0; i < 3; i++) {
          const r = (0.225 - i * 0.045) * s;
          add(
            'fir',
            winter && i > 0 ? '#ecf6f5' : theme.pine[i],
            x,
            y + (0.27 + 0.16 * i) * s,
            z,
            r,
            0.34 * s,
            r,
            i * 0.4,
          );
        }
      } else {
        const c = pick(ownSpring ? [...theme.broadleaf, '#f7b5cb'] : leaves[season]);
        for (let i = 0; i < 3; i++) {
          const a = i * 2.094 + rand() * 0.45,
            r = (0.16 + rand() * 0.04) * s;
          add(
            'round',
            c,
            x + Math.cos(a) * s * 0.092,
            y + (0.32 + i * 0.056) * s,
            z + Math.sin(a) * s * 0.092,
            r,
            r * 1.17,
            r,
            a,
          );
        }
        add(
          design === 'bluete' ? 'round' : 'rock',
          winter ? '#edf6ff' : c,
          x,
          y + 0.54 * s,
          z,
          0.165 * s,
          0.185 * s,
          0.16 * s,
          rand(),
        );
      }
    }
    function house(x: number, z: number, s: number, yaw: number, tower = false) {
      const wall = pick(premium ? ['#efdfc3', '#e3cda9', '#f3eddb'] : ['#fff1c6', '#ffe2ac', '#f7f3dc']);
      const roof = winter ? '#e4f0f3' : pick(theme.roofs);
      shade(x, z, 0.31 * s);
      const look = { x, z, s, yaw, wall, roof, fine: !compact };
      if (tower) {
        const spire = church(add, look);
        add('spire', '#334b63', spire.x, 0.94 * s, spire.z, 0.172 * s, 0.46 * s, 0.172 * s, yaw);
        add('stem', theme.rim, spire.x, 1.19 * s, spire.z, 0.008 * s, 0.1 * s, 0.008 * s);
        add('box', theme.rim, spire.x, 1.2 * s, spire.z, 0.05 * s, 0.01 * s, 0.01 * s, yaw);
      } else cottage(add, { ...look, framed: detail() < 0.45, dormer: s > 0.8 && detail() < 0.5 });
    }
    function factory() {
      shade(0, 0, 0.49);
      mill(add, !compact);
    }
    const id = t.buildingId;
    const wet = t.terrain === 'Water';
    const restored = id === 'factory' && mode === 'Renaturierung';
    const forest = t.terrain === 'Auwald' || restored;
    const field = t.terrain === 'Acker' || id === 'intensiv_farm';
    const town = t.terrain === 'Siedlung';
    const industry = t.terrain === 'Gewerbe';
    const crops = premium ? palette.crops : climate.crops;
    const crop = crops[(t.x * 7 + t.y * 3) % crops.length];
    // Ground around buildings stays level: a negative height only shapes its light.
    const soil: Ground = forest ? 'forest' : town ? 'town' : industry ? 'yard' : 'meadow';
    const raised =
      forest && !town && (!id || restored) ? 0.17 : id ? -0.07 : town ? 0.014 : industry ? 0.009 : 0.21;
    function lift(x: number, z: number) {
      return reliefs && raised > 0.1 ? reliefs.lift(soil, raised, cx + x, cz + z, x, z) : 0;
    }
    if (wet) {
      const shores: number[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3,
          row = t.y + Math.round(Math.sin(a));
        const col = Math.round((cx + Math.cos(a) * W) / W - (row % 2) / 2);
        const other = grid[row]?.[col];
        shores.push(!other || other.terrain === 'Water' ? 2 : 0);
      }
      add('river', '#fff', 0, 0, 0, 1, 1, 1).extra = shores;
      add('hex', '#1d7994', 0, -0.256, 0, 1, 0.5, 1);
    } else {
      const color = forest
        ? season === 2
          ? '#a5762f'
          : theme.forest
        : town
          ? premium
            ? '#a4af79'
            : '#b7c774'
          : industry
            ? premium
              ? '#969e78'
              : '#aab76f'
            : field
              ? crop[1]
              : pick(ownSpring ? theme.grass : greens[season]);
      const depth = h + 0.5;
      add('hex', theme.soil[0], 0, -(depth + 0.14) / 2, 0, 1, depth - 0.14, 1);
      add('hex', theme.soil[1], 0, -0.1175, 0, 0.999, 0.045, 0.999);
      add('hex', theme.soil[2], 0, -0.074, 0, 0.999, 0.042, 0.999);
      // Height, ground layer, direction and distance of the rows, then the ratio of the two crop colours.
      if (premium && field && !id) {
        const yaw = (Math.floor(rand() * 3) * Math.PI) / 3;
        const line = (Math.cos(Math.PI / 6) * theme.edge) / ploughed;
        const rows = 4 + Math.floor(variation() * 4);
        const pitch = line * Math.max(2, Math.round(0.79 / (rows + 0.5) / line));
        // Snow keeps lying on the paler rows.
        const ratio = new T.Color(crop[winter ? 1 : 0]);
        const other = new T.Color(crop[winter ? 0 : 1]);
        add('field', winter ? crop[0] : color, 0, 0, 0, 1, 1, 1).extra = [
          winter ? 0.05 : 0.068,
          GROUND.field,
          yaw,
          pitch,
          ratio.r / other.r,
          ratio.g / other.g,
          ratio.b / other.b,
        ];
      } else {
        add('bank', winter ? pick(greens[3]) : color, 0, 0, 0, 1, 1, 1).extra = premium
          ? [raised, GROUND[soil], 0, 1, 1, 1, 1]
          : [field || town || industry || id ? 0 : theme.relief];
      }
    }
    if (id && id !== 'factory') drawMeasure(id, add, wet, winter);
    else if (forest && (!town || restored) && (!id || restored)) {
      const count = 8 + Math.floor(detail() * 4);
      for (let i = 0; i < count; i++) {
        const a = i * 2.4 + rand() * 0.17,
          r = Math.sqrt(i) * 0.218;
        tree(r * Math.cos(a), r * Math.sin(a), 0.73 + rand() * 0.72, rand() < 0.46);
      }
    } else if (id === 'factory' || (!id && placeAt(t.x, t.y)?.works)) factory();
    else if (town && !id) {
      const mirror = premium && variation() < 0.5 ? -1 : 1;
      const turn = premium ? (variation() - 0.5) * 0.63 : 0;
      const spire = !premium || placeAt(t.x, t.y)?.major || variation() > 0.55;
      house(0, -0.23, premium ? 1.01 + variation() * 0.25 : 1.22, 0.42 + turn, spire);
      house(-0.43 * mirror, 0.13, 0.86, -0.46 + turn);
      house(0.39 * mirror, 0.21, 0.83, 0.3 - turn);
      if (premium && variation() < 0.28) tree(-0.07 * mirror, 0.42, 0.78);
      else house(-0.07 * mirror, 0.42, 0.65, 0.45);
      tree(0.46 * mirror, -0.32, 0.8);
    } else if (!id && industry) {
      shade(0, 0, 0.47);
      add('box', '#c4b897', 0, 0.015, 0, 1.08, 0.03, 0.87);
      const side = detail() < 0.5 ? -1 : 1;
      const roof = pick(['#70838c', '#546c78', '#806c64']);
      const wall = pick(['#b98058', '#d4c6a9', '#dddac8']);
      const bays = detail() < 0.32 ? 3 : 2;
      for (let i = 0; i < bays; i++) {
        const x = (-0.32 + i * 0.32) * side;
        shade(x, -0.02, 0.26, 0.03);
        const height = 0.23 + detail() * 0.19;
        hall(add, x, height, wall, roof, !compact);
      }
      if (bays === 2)
        for (const z of [-0.21, 0.04]) {
          const height = 0.29 + detail() * 0.28;
          tank(add, side * 0.33, z, height, !compact);
        }
      tree(-0.54, 0.34, 0.64, true);
      tree(0.44, 0.37, 0.52);
    } else if (field && !id && !premium) {
      const yaw = (Math.floor(rand() * 3) * Math.PI) / 3;
      const rows = 6;
      const spacing = 0.117;
      for (let i = -rows; i <= rows; i++) {
        const d = i * spacing,
          l = 1.84 - Math.abs(d) * 1.16;
        add('box', crop[Math.abs(i % 2)], d * Math.cos(yaw), 0.022, -d * Math.sin(yaw), 0.092, 0.047, l, yaw);
      }
    } else if (!wet && !field) {
      const a = rand() * 6.28;
      if (rand() < 0.74) tree(Math.sin(a) * 0.47, Math.cos(a) * 0.47, 0.66 + rand() * 0.44, rand() < 0.24);
      if (rand() < 0.44) tree(Math.sin(a + 0.73) * 0.51, Math.cos(a + 0.73) * 0.51, 0.59, true);
      const blossom = pick(['#ffed91', '#fff6dc', '#fb997d', '#cebaff']);
      const clumps = winter ? 2 : 4 + Math.floor(detail() * 5);
      for (let i = 0; i < clumps; i++) {
        const angle = 2.4 * i + a + 1.4;
        const radius = 0.13 + detail() * 0.52;
        const x = Math.sin(angle) * radius,
          z = Math.cos(angle) * radius,
          y = lift(x, z);
        if (i === 0 && detail() < 0.41) {
          shade(x, z, 0.115);
          add('rock', '#939584', x, y + 0.039, z, 0.121, 0.095, 0.082, angle);
          add('rock', '#b7b699', x - 0.11, y + 0.014, z + 0.05, 0.06, 0.05, 0.067);
          continue;
        }
        for (let blade = -1; blade <= 1; blade++) {
          const height = 0.055 + detail() * 0.068;
          add(
            'fir',
            winter ? '#a0a997' : blade ? '#739a39' : '#57883d',
            x + blade * 0.029,
            y + height * 0.4,
            z,
            0.021,
            height,
            0.017,
            0,
            -blade * 0.35,
          );
        }
        if (season < 2 && detail() > 0.48) {
          add('rock', blossom, x, y + 0.088, z, 0.035, 0.027, 0.038, angle);
          add('rock', '#fff4bd', x - 0.046, y + 0.071, z + 0.02, 0.024, 0.021, 0.024);
        }
      }
    }
    // Shingle, reeds and a pale foam line follow only edges facing water.
    if (!wet)
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3,
          dx = Math.cos(a),
          dz = Math.sin(a);
        const row = t.y + Math.round(dz);
        const river = grid[row]?.[Math.round((cx + dx * W) / W - (row % 2) / 2)];
        if (river?.terrain !== 'Water') continue;
        const vitality = (5 - river.wrrl_quality) / 4;
        if (premium && !winter && !id && !town && !industry && vitality > 0.55) {
          const n = Math.round(vitality * 6);
          for (let j = 0; j < n; j++) {
            const offset = (j - n / 2) * 0.088;
            add(
              'fir',
              j % 2 ? '#829646' : '#58804e',
              dx * 0.79 - dz * offset,
              0.07,
              dz * 0.79 + dx * offset,
              0.035,
              0.14 + 0.055 * (j % 3),
              0.034,
              j,
              0.18,
            );
          }
        }
        for (let k = 0; k < 8; k++) {
          const d = rand() - 0.5,
            r = 0.04 + rand() * 0.076;
          const x = dx * 0.89 - dz * d,
            z = dz * 0.89 + dx * d;
          add('rock', pick(['#d0bf94', '#aca78c', '#ddd3b1']), x, -h + 0.043, z, r, r, r * 1.25, k);
          if (k % 3 === 0 && (!premium || k < 2 + vitality * 7))
            add('fir', '#779a35', x, -h + 0.135, z, 0.043, 0.27, 0.043, k, 0.19);
        }
      }
    return { tile: t, look, pieces, shades };
  }
  function assemble(shape: Shape, part: Piece[]) {
    const geometry: T.BufferGeometry = shapes[shape];
    const material =
      shape === 'river'
        ? water
        : shape === 'shadow'
          ? contact
          : shape === 'bank' || shape === 'field'
            ? ground
            : matte;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (premium && !geometry.boundingBox) geometry.computeBoundingBox();
    // Regions have independent instance attributes, but share the immutable vertex buffers.
    const own = new T.BufferGeometry().setIndex(geometry.index);
    for (const [name, attr] of Object.entries(geometry.attributes)) own.setAttribute(name, attr);
    own.boundingSphere = geometry.boundingSphere;
    own.boundingBox = geometry.boundingBox;
    if (premium && material === matte) {
      const kinds = Uint8Array.from(part, (item) => item.surface);
      own.setAttribute('surfaceKind', new T.InstancedBufferAttribute(kinds, 1));
    }
    const batch = new T.InstancedMesh(own, material, part.length);
    const values = () => new Float32Array(part.flatMap(({ extra }) => extra!));
    if (shape === 'river') {
      const distances = new T.InstancedInterleavedBuffer(values(), 6);
      own.setAttribute('shoreA', new T.InterleavedBufferAttribute(distances, 3, 0));
      own.setAttribute('shoreB', new T.InterleavedBufferAttribute(distances, 3, 3));
    }
    if (material === ground) {
      if (premium) {
        const plot = new T.InstancedInterleavedBuffer(values(), 7);
        own.setAttribute('plot', new T.InterleavedBufferAttribute(plot, 4, 0));
        own.setAttribute('crop', new T.InterleavedBufferAttribute(plot, 3, 4));
      } else own.setAttribute('relief', new T.InstancedBufferAttribute(values(), 1));
      batch.customDepthMaterial = groundDepth;
    }
    part.forEach(({ matrix, color }, i) => {
      batch.setMatrixAt(i, matrix);
      if (shape !== 'river') batch.setColorAt(i, color);
    });
    batch.castShadow = batch.receiveShadow = shape !== 'river' && shape !== 'shadow';
    if (premium) {
      batch.computeBoundingBox();
      // Shader relief can lift a meadow by up to 0.21 world units.
      if (material === ground) batch.boundingBox!.expandByScalar(0.22);
    }
    batch.name = shape;
    return batch;
  }

  const meshes = new Map<string, T.InstancedMesh>();
  const order = Object.keys(shapes);
  /** Assembles the meshes from the pieces of all tiles, or only the stale ones. */
  function fill(stale?: Set<string>) {
    const parts = new Map<string, Piece[]>();
    for (const { pieces } of plots)
      for (const piece of pieces) {
        if (stale && !stale.has(piece.batch)) continue;
        const part = parts.get(piece.batch);
        if (part) part.push(piece);
        else parts.set(piece.batch, [piece]);
      }
    for (const key of stale ?? []) {
      const mesh = meshes.get(key);
      if (!mesh) continue;
      // Other regions still draw the vertices of this shape. Free only what belongs to the mesh.
      mesh.geometry.setIndex(null);
      for (const name in shapes[mesh.name as Shape].attributes) mesh.geometry.deleteAttribute(name);
      mesh.geometry.dispose();
      mesh.dispose();
      group.remove(mesh);
      meshes.delete(key);
    }
    for (const [key, part] of [...parts].sort(
      ([, [a]], [, [b]]) => order.indexOf(a.shape) - order.indexOf(b.shape),
    )) {
      const mesh = assemble(part[0].shape, part);
      meshes.set(key, mesh);
      group.add(mesh);
    }
  }
  /** All values of a tile that show on the map. */
  const lookOf = (t: TileData) =>
    [
      t.terrain,
      t.buildingId,
      t.hasRiverConnection,
      t.buildingId === 'factory' && mode,
      premium && (t.terrain === 'Water' ? t.wrrl_quality : t.moisture),
    ].join();
  const plots = grid.flat().map((t) => describe(t, lookOf(t)));
  fill();
  fieldMap?.paint(plots);
  const frustum = new T.Frustum();
  const projection = new T.Matrix4();
  return {
    group,
    water,
    /** Shows another state of the same valley. Only tiles that look different and their neighbours are rebuilt. */
    update(next: TileData[][], nextMode: GameStats['paperFactoryMode']) {
      grid = next;
      mode = nextMode;
      const tiles = grid.flat();
      const looks = tiles.map(lookOf);
      const changed = new Set<number>();
      tiles.forEach((t, i) => {
        if (looks[i] === plots[i].look) return;
        changed.add(i);
        // Banks and reeds follow the river next to them.
        for (const n of neighbors(grid, t.x, t.y)) changed.add(n.y * grid[0].length + n.x);
      });
      const patches: Patch[] = [];
      const stale = new Set<string>();
      for (const i of changed) {
        const plot = describe(tiles[i], looks[i]);
        for (const version of [plots[i], plot]) {
          patches.push(version);
          for (const piece of version.pieces) stale.add(piece.batch);
        }
        plots[i] = plot;
      }
      if (!changed.size) return;
      fill(stale);
      fieldMap?.paint(plots, areaOf(patches));
    },
    cull(camera: T.Camera, shadows: boolean) {
      // Off-screen trees can cast visible shadows. Keep them for shadow refreshes.
      if (!shadows) {
        camera.updateMatrixWorld();
        projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projection);
      }
      for (const batch of group.children as T.InstancedMesh[]) {
        batch.visible = shadows || frustum.intersectsBox(batch.boundingBox!);
      }
    },
    dispose() {
      for (const child of group.children as T.InstancedMesh[]) {
        child.geometry.dispose();
        child.dispose();
      }
      matte.dispose();
      ground.dispose();
      groundDepth.dispose();
      contact.dispose();
      fieldMap?.texture.dispose();
      water.dispose();
    },
  };
}
