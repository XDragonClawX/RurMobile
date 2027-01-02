import { areaOf, atlasSeasons, premiumWater, riverField, textureModels, type Patch } from './premium';
import { damStructure, damX, damZ, reservoirFragment, reservoirVertex, spillway } from './reservoir';
import { nideggenCastle, reservoirProps, rurPaths } from './landmarks';
import { church, cottage, hall, mill, stoneBridge, tank } from './buildings';
import { drawMeasure, measureShapes, measureMesh } from './measures';
import { drawUpgrade, visualLevel, wearBand, type VisualState } from './upgradeModels';
import { developmentKind, developmentStage } from './development';
import { needsMoreWater, operatingLevel } from './facilities';
import { GROUND, reliefDisplace, reliefFragment, reliefMap, reliefVertex, type Ground } from './relief';
import * as T from 'three';
import { designs, type Design } from './design';
import { center, DAM, FACTORY, placeAt, reach, RIVER, ROWS, W } from './rurtal';
import type { River } from './river';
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
    shader.uniforms.uCloudTime = { value: 0 };
    shader.uniforms.uCloudAmt = { value: 0.1 };
    shader.uniforms.uValleyMist = { value: 0.12 };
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
      'uniform sampler2D uGrain, uField; uniform vec4 uFieldUV; uniform int uStyle; uniform float uEdge, uCloudTime, uCloudAmt, uValleyMist;\n' +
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
       #endif
       float cloud = smoothstep(.32, .72, texture2D(uGrain, p * .042 + vec2(uCloudTime * .014, uCloudTime * .005)).r);
       diffuseColor.rgb *= 1. - uCloudAmt * cloud;
       float eifelFog = smoothstep(30., 51., p.y) * smoothstep(.1, .75, uValleyMist);
       diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.84, .89, .86), eifelFog * .26);`,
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
/** Radius and water height of a polder pond for each quarter of fill. */
const POND = [
  [0, 0],
  [0.46, 0.06],
  [0.64, 0.063],
  [0.82, 0.07],
  [0.99, 0.079],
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

/** What animals, plants and the water level react to besides the tiles. */
export type Life = {
  salmonHome?: boolean;
  wildlife?: number;
  waterLevel?: number;
  reservoir?: number;
  damAction?: GameStats['damAction'];
  drought?: boolean;
  storm?: boolean;
  river?: River;
  plume?: number[];
};

export function landscape(
  grid: TileData[][],
  season: number,
  mode: GameStats['paperFactoryMode'],
  grain: T.Texture,
  design: Design,
  compact: boolean,
  livingOpts?: Life,
) {
  const theme = designs[design];
  const climate = SEASONS[season];
  const premium = design === 'premium';
  /** How far a drought has lowered the river. */
  const dropOf = () =>
    premium ? T.MathUtils.clamp((100 - (livingOpts?.waterLevel ?? 100)) / 100, 0, 0.5) * 0.16 : 0;
  let waterDrop = dropOf();
  const storage = () => (livingOpts?.reservoir ?? 70) / 100;
  const dam = new T.Vector4(damX, damZ, storage(), livingOpts?.damAction ? 1 : 0);
  const riverHeight = (y: number) => {
    const flow = livingOpts?.river?.[reach(y)];
    return flow ? (flow.volume - 100) * .0016 : -waterDrop;
  };
  const lakeHeight = () => 0.013 + dam.z * 0.13 + riverHeight(24);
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
  const windTime = { value: 0 };
  const cloudAmt = { value: livingOpts?.storm ? 0.24 : livingOpts?.drought ? 0.04 : 0.1 };
  const valleyMist = { value: livingOpts?.storm ? 0.72 : season === 2 || season === 3 ? 0.65 : 0.28 };
  const applyGroundAtmosphere = ground.onBeforeCompile;
  ground.onBeforeCompile = function (shader, renderer) {
    applyGroundAtmosphere.call(this, shader, renderer);
    shader.uniforms.uCloudTime = windTime;
    shader.uniforms.uCloudAmt = cloudAmt;
    shader.uniforms.uValleyMist = valleyMist;
  };
  const matteBaseCompile = matte.onBeforeCompile;
  matte.onBeforeCompile = function (shader, renderer) {
    matteBaseCompile.call(this, shader, renderer);
    shader.uniforms.uWindTime = windTime;
    shader.vertexShader =
      'attribute float sway;\nuniform float uWindTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         if (sway > 0.5) {
           vec2 wp = instanceMatrix[3].xz;
           float gust = sin(uWindTime * 1.45 + wp.x * 0.7 + wp.y * 0.5) + 0.45 * sin(uWindTime * 2.6 + wp.x * 1.3);
           transformed.x += gust * 0.022 * sway;
           transformed.z += cos(uWindTime * 1.1 + wp.y * 0.8) * 0.014 * sway;
         }`,
      );
  };
  if (premium) {
    textureModels(matte, grain);
    // Re-wrap textureModels so foliage breeze works cleanly alongside surface shading.
    const texturedCompile = matte.onBeforeCompile;
    matte.onBeforeCompile = function (shader, renderer) {
      texturedCompile.call(this, shader, renderer);
      shader.uniforms.uWindTime = windTime;
      shader.vertexShader =
        'attribute float sway;\nuniform float uWindTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           if (sway > 0.5) {
             vec2 wp = instanceMatrix[3].xz;
             float gust = sin(uWindTime * 1.45 + wp.x * 0.7 + wp.y * 0.5) + 0.45 * sin(uWindTime * 2.6 + wp.x * 1.3);
             transformed.x += gust * 0.022 * sway;
             transformed.z += cos(uWindTime * 1.1 + wp.y * 0.8) * 0.014 * sway;
           }`,
        );
    };
    // Grade only the lit terrain and structures, never map labels or HUD colours.
    for (const material of [matte, ground]) {
      const compile = material.onBeforeCompile;
      material.customProgramCacheKey = () =>
        // The ground shader contains figures measured on the relief map, which has two sizes.
        material === ground ? 'premium-ground' + compact : 'premium-model-wind';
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
  } else {
    matte.customProgramCacheKey = () => 'matte-wind';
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
  // Sample the same profile at shared vertices, avoiding steps between sections.
  const profile = Array.from({ length: ROWS }, () => new T.Vector3());
  function updateProfile() {
    profile.forEach((v, y) => {
      const flow = livingOpts?.river?.[reach(y)];
      const lift = riverHeight(y) + waterDrop;
      v.set(lift, (flow?.speed ?? 100) / 100, livingOpts?.plume?.[y] ?? 0);
    });
  }
  updateProfile();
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
      uDam: { value: dam },
      uRiver: { value: profile },
      uFlow: { value: grain },
      deep: { value: new T.Color(theme.deep).lerp(new T.Color('#5d93b4'), season === 3 ? 0.4 : 0) },
      shallow: { value: new T.Color(theme.shallows).lerp(new T.Color('#e3f2fa'), season === 3 ? 0.7 : 0) },
      sparkle: { value: design === 'bluete' ? 1.3 : design === 'chronik' ? 0.64 : 0.92 },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      ${reservoirVertex}
      uniform vec3 uRiver[${ROWS}];
      varying vec3 vRiver;
      varying vec2 p;
      attribute vec3 shoreA;
      attribute vec3 shoreB;
      varying vec3 dA;
      varying vec3 dB;
      varying vec3 sight;
      void main(){
        vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.);
        p = wp.xz;
        float row = clamp(p.y/1.5, 0., ${ROWS - 1}.);
        int i = int(row);
        vRiver = mix(uRiver[i],uRiver[min(i+1,${ROWS - 1})],fract(row));
        wp.y += lakeLift(p)+vRiver.x;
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
      ? premiumWater(reservoirFragment)
      : `
      varying vec2 p;
      varying vec3 dA;
      varying vec3 dB;
      varying vec3 sight;
      uniform float time, sparkle;
      uniform vec3 deep, shallow;
      uniform sampler2D uFlow;
      ${reservoirFragment}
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
        gl_FragColor=vec4(reservoir(col,bank,detail,lace)+vec3(.46,.51,.51)*glint*sparkle,1.);
        #include <colorspace_fragment>
      }`,
  });

  const floodWater = new T.ShaderMaterial({
    uniforms: { time: water.uniforms.time, grain: water.uniforms.uFlow },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 world, local;
      void main(){
        vec4 wp = instanceMatrix * vec4(position,1.);
        world = wp.xz;
        local = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * wp;
      }`,
    fragmentShader: `
      uniform sampler2D grain;
      uniform float time;
      varying vec2 world, local;
      void main(){
        float stream = texture2D(grain, world*.64+vec2(.02,time*.20)).r;
        float ripples = sin(world.y*26.+time*4.+stream*10.);
        float edge = max(abs(local.x)*1.1547, abs(local.y)+abs(local.x)*.57735);
        float foam = smoothstep(.7,.95,edge+.28*(stream-.5));
        vec3 col = mix(vec3(.026,.174,.205),vec3(.21,.56,.63),stream);
        col += .31*foam + .13*smoothstep(.86,1.,ripples);
        gl_FragColor = vec4(col,.64+.16*foam);
        #include <tonemapping_fragment>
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
    // Lit window panes. Unshaded, so they read as light without a real lamp.
    lamp: new T.BoxGeometry(),
    flood: new T.CircleGeometry(1, 6, Math.PI / 2).rotateX(-Math.PI / 2),
  };
  type Shape = keyof typeof shapes;
  /** An instance, the mesh it belongs to and the values that only the shaders of water and ground read. */
  type Piece = Item & { shape: Shape; batch: string; surface: number; extra?: number[] };
  type Plot = Patch & { pieces: Piece[]; look: string };
  const obj = new T.Object3D();
  const winter = season === 3;
  const dryGrass = new T.Color('#bda469');
  const wetGrass = new T.Color('#588260');
  const straw = new T.Color('#c9ad5c');
  const fresh = new T.Color('#4f9a3c');
  const lampMat = new T.MeshBasicMaterial();

  // Operating states, shown in Flussatlas Premium only.
  /** Switched on, dry and supplied: only then does anything turn or spray. */
  const working = (t: TileData) =>
    !t.paused &&
    !t.flooded &&
    !needsMoreWater(t, livingOpts?.river?.[reach(t.y)].volume ?? livingOpts?.waterLevel ?? 100);
  /** How full the retention of the reach is, in quarters. A polder off the river stays dry. */
  function storeStep(t: TileData) {
    if (!t.hasRiverConnection) return 0;
    const f = livingOpts?.river?.[reach(t.y)];
    if (!f) return 2;
    // A flood wave is counted at once, not only in the quarter after it.
    return f.capacity ? Math.min(4, Math.ceil(((f.stored + f.captured) / f.capacity) * 4)) : 0;
  }
  /** -1 parched, 0 as usual, 1 lush. Under snow it makes no difference. */
  const vigorOf = (t: TileData) => {
    if (season === 3) return 0;
    if (livingOpts?.drought) return t.moisture > 70 ? 0 : -1;
    return t.moisture < 30 ? -1 : t.moisture > 70 ? 1 : 0;
  };
  /** Windows glow in winter and under storm clouds. */
  const lit = () => season === 3 || !!livingOpts?.storm;
  const hasWindows = (t: TileData) =>
    t.buildingId === 'besucherzentrum' ||
    t.buildingId === 'factory' ||
    (!t.buildingId && (t.terrain === 'Siedlung' || !!placeAt(t.x, t.y)?.works));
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
    const glowing = premium && !t.flooded && lit();
    /** A warm pane in the turned and scaled frame of one house, just in front of its glass. */
    function pane(x: number, z: number, s: number, yaw: number, dx: number, y: number, dz: number, w: number, h: number, d: number) {
      const c = Math.cos(yaw),
        n = Math.sin(yaw);
      add('lamp', '#ffd47d', x + s * (dx * c + dz * n), s * y, z + s * (dz * c - dx * n), w * s, h * s, d * s, yaw);
    }
    function lamps(x: number, z: number, s: number, yaw: number) {
      if (!glowing) return;
      for (const dx of [-0.103, 0.103]) pane(x, z, s, yaw, dx, 0.155, 0.2265, 0.04, 0.064, 0.004);
      pane(x, z, s, yaw, 0.1795, 0.16, (t.x + t.y) % 2 ? -0.11 : 0.1, 0.004, 0.07, 0.06);
    }
    /** Houses on this tile, for the solar roofs of a grown town. */
    const homes: { x: number; z: number; s: number; yaw: number }[] = [];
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
      } else {
        cottage(add, { ...look, framed: detail() < 0.45, dormer: s > 0.8 && detail() < 0.5 });
        homes.push({ x, z, s, yaw });
        lamps(x, z, s, yaw);
      }
    }
    function factory() {
      shade(0, 0, 0.49);
      mill(add, !compact, premium);
      // Behind the window bars of the two outer halls.
      if (glowing) for (const x of [-0.29, 0.29]) add('lamp', '#ffd47d', x, 0.215, 0.3595, 0.17, 0.095, 0.002);
    }
    const id = t.buildingId;
    const wet = t.terrain === 'Water';
    const restored = id === 'factory' && mode === 'Renaturierung';
    const forest = t.terrain === 'Auwald' || restored;
    const field = t.terrain === 'Acker' || id === 'intensiv_farm';
    const town = t.terrain === 'Siedlung';
    const industry = t.terrain === 'Gewerbe';
    const crops = premium ? palette.crops : climate.crops;
    // Meadows and fields turn straw-coloured when parched and deeper green when well supplied.
    const vigor = premium && !wet && !town && !industry && !forest ? vigorOf(t) : 0;
    const tone = (paint: string) =>
      vigor ? '#' + mix(paint).lerp(vigor < 0 ? straw : fresh, vigor < 0 ? 0.45 : 0.3).getHexString() : paint;
    const crop = crops[(t.x * 7 + t.y * 3) % crops.length].map(tone) as [string, string];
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
      add('river', '#fff', 0, -waterDrop, 0, 1, 1, 1).extra = shores;
      add('hex', '#1d7994', 0, -0.38, 0, 1, 0.5, 1);
      // Place a historic stone arch bridge beside key towns on empty river hexes (Flussatlas Premium only).
      if (premium && !id) {
        const bridges = [
          [15, 16, 0.08],
          [8, 7, 0.14],
          [2, 2, -0.18],
          [15, 21, 0.12],
          [15, 31, -0.12],
        ] as const;
        const match = bridges.find(([bx, by]) => bx === t.x && by === t.y);
        if (match) stoneBridge(add, match[2], !compact);
      }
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
              : tone(pick(ownSpring ? theme.grass : greens[season]));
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
    let mirror = 1;
    /** Bays of the works halls, for their solar roofs. */
    const bayRoofs: { x: number; height: number }[] = [];
    if (id && id !== 'factory' && id !== 'dam') {
      const state: VisualState = t;
      // The crop rows of the farm model ripen or wither with the field around them.
      const draw: typeof add =
        vigor && id === 'intensiv_farm'
          ? (shape, paint, ...at) => add(shape, paint === '#cd8c30' || paint === '#f8cb53' ? tone(paint) : paint, ...at)
          : add;
      // A premium polder has a dry bed even when paused: its water follows the storage.
      drawMeasure(id, draw, wet, winter, premium && (!state.paused || id === 'polder'));
      if (premium) {
        drawUpgrade(id, add, state);
        if (id === 'polder') polderBed(state.paused === true);
        if (id === 'besucherzentrum' && !state.paused) {
          lamps(-0.13, 0.06, 1.28, 0.42);
          lamps(0.4, -0.22, 1, -0.3);
        }
      }
    }
    else if (forest && (!town || restored) && (!id || restored)) {
      const count = 8 + Math.floor(detail() * 4);
      for (let i = 0; i < count; i++) {
        const a = i * 2.4 + rand() * 0.17,
          r = Math.sqrt(i) * 0.218;
        tree(r * Math.cos(a), r * Math.sin(a), 0.73 + rand() * 0.72, rand() < 0.46);
      }
    } else if (id === 'factory' || (!id && placeAt(t.x, t.y)?.works)) factory();
    else if (town && !id) {
      mirror = premium && variation() < 0.5 ? -1 : 1;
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
      // A developed yard is planted up rather than bare.
      add('box', premium && developmentStage(t) ? '#a9b47f' : '#c4b897', 0, 0.015, 0, 1.08, 0.03, 0.87);
      const side = detail() < 0.5 ? -1 : 1;
      const roof = pick(['#70838c', '#546c78', '#806c64']);
      const wall = pick(['#b98058', '#d4c6a9', '#dddac8']);
      const bays = detail() < 0.32 ? 3 : 2;
      for (let i = 0; i < bays; i++) {
        const x = (-0.32 + i * 0.32) * side;
        shade(x, -0.02, 0.26, 0.03);
        const height = 0.23 + detail() * 0.19;
        hall(add, x, height, wall, roof, !compact);
        bayRoofs.push({ x, height });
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
            winter ? '#a0a997' : tone(blade ? '#739a39' : '#57883d'),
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
    if (premium && developmentStage(t)) develop(developmentStage(t));
    if (t.flooded && !wet) add('flood', '#fff', 0, .083, 0, 1, 1, 1);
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

    /** The pond of a premium polder: cracked ground when empty; a paused one keeps still water. */
    function polderBed(still: boolean) {
      const step = storeStep(t);
      if (!step) {
        add('disk', '#d6c498', 0, 0.056, 0, 0.56, 0.006, 0.49);
        // A connected web of cracks: single strokes would read as sticks lying about.
        const web = [
          [-0.46, -0.02, -0.22, 0.05],
          [-0.22, 0.05, -0.08, -0.13],
          [-0.08, -0.13, 0.17, -0.1],
          [0.17, -0.1, 0.27, -0.31],
          [0.17, -0.1, 0.24, 0.12],
          [0.24, 0.12, 0.48, 0.14],
          [0.24, 0.12, 0.06, 0.24],
          [0.06, 0.24, -0.19, 0.22],
          [-0.22, 0.05, -0.19, 0.22],
          [-0.19, 0.22, -0.3, 0.38],
          [-0.08, -0.13, -0.18, -0.34],
          [0.06, 0.24, 0.12, 0.4],
        ];
        for (const [ax, az, bx, bz] of web)
          add('box', '#937c52', (ax + bx) / 2, 0.061, (az + bz) / 2, Math.hypot(bx - ax, bz - az), 0.004, 0.013, Math.atan2(az - bz, bx - ax));
      } else if (still) {
        const [r, y] = POND[step];
        add('disk', '#37a7bc', 0, y - 0.008, 0, 0.62 * r, 0.016, 0.54 * r);
      }
    }

    /**
     * What a field grows into. Each stage adds to the one before and stays at a dozen or so
     * small pieces. It draws no random numbers, so an undeveloped tile looks as it always did.
     */
    function develop(stage: number) {
      const kind = developmentKind(t);
      const green = winter ? '#dfe9ea' : season === 2 ? '#8f8a3a' : '#5f9a3e';
      const blossom = winter ? '#eef4f4' : season === 2 ? '#e8a838' : '#ffe27a';
      function shrub(x: number, y: number, z: number, r: number, paint = green) {
        add('round', paint, x, y + r * 0.8, z, r, r, r);
      }
      function smallTree(x: number, y: number, z: number, s: number) {
        add('stem', '#815134', x, y + 0.15 * s, z, 0.035 * s, 0.3 * s, 0.035 * s);
        add('round', leaves[season][1], x, y + 0.37 * s, z, 0.17 * s, 0.2 * s, 0.17 * s);
      }
      function solar(x: number, y: number, z: number, w: number, d: number, yaw = 0, roll = 0) {
        add('box', '#234e7e', x, y, z, w, 0.014, d, yaw, roll);
      }
      if (kind === 'town') {
        /** A small new house of five parts, against sixty for the old cottages. */
        const hut = (x: number, z: number, s: number, yaw: number) => {
          const c = Math.cos(yaw),
            n = Math.sin(yaw),
            roof = winter ? '#e4f0f3' : theme.roofs[(t.x + t.y) % theme.roofs.length];
          add('box', '#f3eddb', x, 0.14 * s, z, 0.34 * s, 0.28 * s, 0.36 * s, yaw);
          add('box', '#f3eddb', x, 0.28 * s, z, 0.23 * s, 0.23 * s, 0.358 * s, yaw, Math.PI / 4);
          for (const side of [-1, 1])
            add('box', roof, x + 0.1 * side * s * c, 0.36 * s, z - 0.1 * side * s * n, 0.295 * s, 0.042 * s, 0.43 * s, yaw, (-side * Math.PI) / 4);
          homes.push({ x, z, s, yaw });
          if (glowing) pane(x, z, s, yaw, 0, 0.14, 0.182, 0.09, 0.09, 0.004);
        };
        hut(-0.54 * mirror, -0.27, 0.7, 0.5 * mirror);
        // A fenced kitchen garden at the southern edge.
        add('box', winter ? '#e6eef0' : '#8a6a45', 0.25 * mirror, 0.025, 0.63, 0.25, 0.03, 0.16);
        for (const dx of [-0.065, 0.065]) shrub(0.25 * mirror + dx, 0.035, 0.63, 0.05, dx < 0 ? green : blossom);
        if (stage >= 2) hut(-0.4 * mirror, 0.52, 0.62, -0.3 * mirror);
        if (stage >= 3)
          for (const home of homes.slice(-3)) {
            // On the roof slope that faces the viewer.
            const side = home.yaw > 0 ? -1 : 1,
              out = 0.122 * side * home.s;
            solar(
              home.x + out * Math.cos(home.yaw),
              0.383 * home.s,
              home.z - out * Math.sin(home.yaw),
              0.2 * home.s,
              0.3 * home.s,
              home.yaw,
              (-side * Math.PI) / 4,
            );
          }
      } else if (kind === 'industry') {
        for (const x of [-0.65, 0.65]) for (const z of [-0.2, 0.17]) shrub(x, 0, z, 0.095);
        if (placeAt(t.x, t.y)?.works) return;
        if (stage >= 2)
          for (const { x, height } of bayRoofs.slice(0, 2))
            for (const z of [-0.19, 0.06]) solar(x + 0.02, height + 0.094, z, 0.22, 0.17, 0, -0.12);
        if (stage >= 3) {
          add('box', '#eef0e6', 0, 0.095, 0.57, 0.52, 0.17, 0.2);
          add('box', winter ? '#edf6f2' : '#6f9e47', 0, 0.197, 0.57, 0.56, 0.035, 0.23);
          add('box', '#7fc3d1', 0, 0.095, 0.672, 0.46, 0.075, 0.008);
          if (glowing) add('lamp', '#ffd47d', 0.1, 0.095, 0.678, 0.14, 0.055, 0.002);
        }
      } else if (kind === 'nature') {
        // On open water only reed beds along the edges; on land the grove grows denser too.
        function reeds(x: number, z: number) {
          for (let i = -1; i <= 1; i++)
            add('fir', winter ? '#b8ab86' : i ? '#86a343' : '#5a8a45', x + i * 0.05, 0.11, z + Math.abs(i) * 0.03, 0.035, 0.24 - Math.abs(i) * 0.05, 0.035, 0, -i * 0.18);
        }
        function flowers(x: number, z: number) {
          add('fir', winter ? '#a0a997' : '#739a39', x, 0.05, z, 0.07, 0.1, 0.07);
          shrub(x + 0.035, 0.06, z + 0.03, 0.04, winter ? '#eef4f4' : '#fff6dc');
          shrub(x - 0.05, 0.035, z - 0.01, 0.034, blossom);
        }
        reeds(0.58, 0.38);
        if (wet) {
          if (stage >= 2) reeds(-0.62, 0.3);
          if (stage >= 3) reeds(0.1, -0.74);
          return;
        }
        flowers(-0.62, 0.32);
        flowers(0.02, 0.74);
        if (stage >= 2) {
          smallTree(-0.38, 0, -0.66, 1.25);
          reeds(-0.66, -0.22);
        }
        if (stage >= 3) {
          smallTree(0.4, 0, -0.64, 1.5);
          smallTree(0.66, 0, -0.2, 1.05);
        }
      } else if (kind === 'leisure') {
        // Everything leads towards the water.
        let a = Math.PI / 2;
        for (let i = 0; i < 6; i++) {
          const angle = (i * Math.PI) / 3;
          const row = t.y + Math.round(Math.sin(angle));
          if (grid[row]?.[Math.round((cx + Math.cos(angle) * W) / W - (row % 2) / 2)]?.terrain !== 'Water') continue;
          a = angle;
          break;
        }
        const at = (r: number, side: number) => {
          const x = Math.cos(a) * r - Math.sin(a) * side,
            z = Math.sin(a) * r + Math.cos(a) * side;
          return [x, z, lift(x, z)] as const;
        };
        const path = winter ? '#d9dcd2' : '#d2bd8c';
        for (const r of [0.2, 0.4, 0.6]) {
          const [x, z, y] = at(r, 0);
          add('box', path, x, y + 0.018, z, 0.22, 0.03, 0.11, -a);
        }
        {
          const [x, z, y] = at(0.36, 0.15);
          add('box', '#865337', x, y + 0.06, z, 0.17, 0.025, 0.06, -a);
          const [bx, bz] = at(0.36, 0.185);
          add('box', '#6b412b', bx, y + 0.1, bz, 0.17, 0.06, 0.018, -a);
        }
        if (stage >= 2)
          for (const [r, side, paint] of [
            [0.33, -0.25, '#de5d2f'],
            [0.57, -0.23, '#2c8fa8'],
          ] as const) {
            const [x, z, y] = at(r, side);
            add('stem', '#f3eddb', x, y + 0.11, z, 0.012, 0.22, 0.012);
            // Folded away in winter.
            add('fir', paint, x, y + (winter ? 0.17 : 0.23), z, winter ? 0.035 : 0.12, winter ? 0.12 : 0.065, winter ? 0.035 : 0.12);
          }
        if (stage >= 3) {
          const [x, z, y] = at(0.46, 0.3);
          add('box', '#f3eddb', x, y + 0.075, z, 0.17, 0.15, 0.14, -a);
          add('box', winter ? '#e4f0f3' : '#c35138', x, y + 0.17, z, 0.22, 0.04, 0.19, -a);
          // The jetty reaches from the level rim out over the edge.
          const [jx, jz] = at(0.86, 0);
          add('box', '#a8774d', jx, 0.035, jz, 0.34, 0.03, 0.13, -a);
          for (const side of [-0.055, 0.055]) {
            const [px, pz] = at(1.0, side);
            add('box', '#6b412b', px, (0.06 - h) / 2, pz, 0.028, h + 0.06, 0.028);
          }
        }
      } else if (kind === 'farm') {
        // Margin, hedge and orchard keep to three edges, turned per field so that no pattern runs across the valley.
        const turn = (((t.x * 3 + t.y * 5) % 6) * Math.PI) / 3;
        const edge = (a: number, side: number, r = 0.76) =>
          [Math.cos(a) * r - Math.sin(a) * side, Math.sin(a) * r + Math.cos(a) * side] as const;
        const south = (2 * Math.PI) / 3 + turn;
        const [mx, mz] = edge(south, 0);
        add('box', green, mx, 0.045, mz, 0.72, 0.05, 0.1, -south - Math.PI / 2);
        for (let i = 0; i < 4; i++) {
          const [x, z] = edge(south, (i - 1.5) * 0.17);
          shrub(x, 0.06, z, 0.036, winter ? '#eef4f4' : i % 2 ? '#f4785c' : '#fff6dc');
        }
        if (stage >= 2)
          for (let i = 0; i < 4; i++) {
            const [x, z] = edge(turn - Math.PI / 3, (i - 1.5) * 0.17, 0.78);
            shrub(x, 0.02, z, 0.095, winter ? '#c9d6d1' : '#3f7a39');
          }
        if (stage >= 3)
          for (const side of [-0.22, 0.2]) {
            const [x, z] = edge(turn + Math.PI, side, 0.72);
            smallTree(x, 0.02, z, 0.95);
          }
      }
    }
  }
  function assemble(shape: Shape, part: Piece[]) {
    const geometry: T.BufferGeometry = shapes[shape];
    const material =
      shape === 'flood' ? floodWater : shape === 'lamp' ? lampMat : shape === 'river'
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
    if (material === matte) {
      if (premium) {
        const kinds = Uint8Array.from(part, (item) => item.surface);
        own.setAttribute('surfaceKind', new T.InstancedBufferAttribute(kinds, 1));
      }
      const swayAmt = shape === 'round' || shape === 'fir' ? 1 : 0;
      const sway = new Float32Array(part.length).fill(swayAmt);
      own.setAttribute('sway', new T.InstancedBufferAttribute(sway, 1));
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
    batch.castShadow = batch.receiveShadow =
      shape !== 'river' && shape !== 'flood' && shape !== 'shadow' && shape !== 'lamp';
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
      premium && visualLevel(t),
      premium && !!(t as VisualState).paused,
      premium && wearBand(t),
      t.hasRiverConnection,
      !!t.flooded,
      t.buildingId === 'factory' && mode,
      premium && (t.terrain === 'Water' ? t.wrrl_quality : t.moisture),
      t.terrain === 'Water' && waterDrop,
      premium && developmentStage(t),
      premium && t.terrain !== 'Water' && vigorOf(t),
      premium && hasWindows(t) && lit(),
      // The living layer is renewed with the tile, so its operating state belongs here too.
      premium && !!t.buildingId && working(t),
      premium && !!t.buildingId && operatingLevel(t),
      premium && t.buildingId === 'polder' && storeStep(t),
    ].join();
  const plots = grid.flat().map((t) => describe(t, lookOf(t)));
  fill();
  fieldMap?.paint(plots);
  /**
   * Living ambient layer for Flussatlas Premium: factory steam/smoke, valley birds, fish ripples and
   * everything that turns on the buildings. It follows the whole valley and is small enough to be renewed at once.
   */
  function enliven() {
    const living = new T.Group();
    const livingDisposables: (T.BufferGeometry | T.Material)[] = [];
    const plumes: { mesh: T.Mesh; baseX: number; baseZ: number; phase: number; speed: number }[] = [];
    const birds: {
      group: T.Group;
      left: T.Mesh;
      right: T.Mesh;
      cx: number;
      cz: number;
      rx: number;
      rz: number;
      y: number;
      speed: number;
      phase: number;
    }[] = [];
    const ripples: { mesh: T.Mesh; mat: T.MeshBasicMaterial; phase: number; speed: number; maxScale: number }[] = [];
    const pools: {
      mesh: T.Mesh;
      core: T.Mesh;
      ring: T.Mesh;
      ringMat: T.MeshBasicMaterial;
      baseY: number;
      baseScale: number;
      phase: number;
      amplitude: number;
    }[] = [];
    const backwaterWaves: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      baseY: number;
      minScale: number;
      maxScale: number;
      phase: number;
      speed: number;
      peakOpacity: number;
    }[] = [];
    const backwaterFlows: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      ax: number;
      ay: number;
      az: number;
      bx: number;
      by: number;
      bz: number;
      phase: number;
      speed: number;
    }[] = [];
    const beaverSwimmers: {
      group: T.Group;
      tail: T.Mesh;
      wakeL: T.Mesh;
      wakeR: T.Mesh;
      wakeMat: T.MeshBasicMaterial;
      cx: number;
      cy: number;
      cz: number;
      rx: number;
      rz: number;
      phase: number;
      speed: number;
    }[] = [];
    const fishShadows: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      cx: number;
      cz: number;
      y: number;
      rx: number;
      rz: number;
      speed: number;
      phase: number;
      baseOpacity: number;
    }[] = [];
    const herons: {
      group: T.Group;
      left: T.Mesh;
      right: T.Mesh;
      cx: number;
      cz: number;
      rx: number;
      rz: number;
      y: number;
      speed: number;
      phase: number;
    }[] = [];
    const lilyPads: { mesh: T.Mesh; baseY: number; phase: number }[] = [];
    const salmonRun: {
      group: T.Group;
      tail: T.Mesh;
      splash: T.Mesh;
      splashMat: T.MeshBasicMaterial;
      offset: number;
      lane: number;
      speed: number;
      jumpFreq: number;
      jumpPhase: number;
    }[] = [];
    const passageJumpers: {
      group: T.Group;
      tail: T.Mesh;
      splash: T.Mesh;
      splashMat: T.MeshBasicMaterial;
      x: number;
      z: number;
      baseY: number;
      yaw: number;
      phase: number;
      speed: number;
    }[] = [];
    const turbines: { rotor: T.Group; speed: number; phase: number }[] = [];
    const wheels: { group: T.Group; speed: number; phase: number }[] = [];
    const wheelSprays: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      bx: number;
      by: number;
      bz: number;
      phase: number;
      speed: number;
    }[] = [];
    const scrapers: { group: T.Group; speed: number; phase: number }[] = [];
    const flags: {
      mesh: T.Mesh;
      base: Float32Array;
      phase: number;
      speed: number;
    }[] = [];
    const flames: {
      outer: T.Mesh;
      inner: T.Mesh;
      phase: number;
    }[] = [];
    const smokePuffs: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      bx: number;
      by: number;
      bz: number;
      phase: number;
      speed: number;
      rise: number;
      spread: number;
      driftX: number;
      baseScale: number;
      maxOpacity: number;
    }[] = [];
    const railLights: {
      mat: T.MeshBasicMaterial;
      phase: number;
      lanternMat: T.MeshBasicMaterial;
    }[] = [];
    const solarGlints: {
      mat: T.MeshBasicMaterial;
      group: T.Group;
      phase: number;
      baseZ: number;
    }[] = [];
    const pollinators: {
      group: T.Group;
      left: T.Mesh;
      right: T.Mesh;
      cx: number;
      cy: number;
      cz: number;
      phase: number;
      speed: number;
    }[] = [];
    const kingfishers: {
      group: T.Group;
      left: T.Mesh;
      right: T.Mesh;
      px: number;
      py: number;
      pz: number;
      phase: number;
    }[] = [];
    const bobCanoes: { group: T.Group; baseY: number; phase: number }[] = [];
    const grazingCows: { head: T.Group; body: T.Group; phase: number; speed: number }[] = [];
    const sprinklers: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      bx: number;
      by: number;
      bz: number;
      angle: number;
      phase: number;
    }[] = [];
    const runoffDrops: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      ax: number;
      ay: number;
      az: number;
      bx: number;
      by: number;
      bz: number;
      phase: number;
    }[] = [];
    const seasonMotes: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      bx: number;
      by: number;
      bz: number;
      phase: number;
      speed: number;
      fall: number;
      drift: number;
      maxOpacity: number;
      baseScale: number;
    }[] = [];
    const hatcheryBubbles: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      baseY: number;
      phase: number;
    }[] = [];
    const hatcherySmolts: {
      mesh: T.Mesh;
      cx: number;
      cy: number;
      cz: number;
      r: number;
      phase: number;
      speed: number;
    }[] = [];
    const basinWaters: { mesh: T.Mesh; baseY: number; baseScale: number; squash: number; phase: number }[] = [];
    const riverEddies: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      phase: number;
      speed: number;
      maxScale: number;
      peakOpacity: number;
    }[] = [];
    const dragonflies: {
      group: T.Group;
      left: T.Mesh;
      right: T.Mesh;
      cx: number;
      cy: number;
      cz: number;
      phase: number;
    }[] = [];
    const swayingReeds: { mesh: T.Mesh; phase: number; baseTilt: number }[] = [];
    const railcars: {
      group: T.Group;
      bx: number;
      by: number;
      bz: number;
      phase: number;
      headMat: T.MeshBasicMaterial;
      coneMat: T.MeshBasicMaterial;
    }[] = [];
    const tourCanoes: {
      group: T.Group;
      startIdx: number;
      span: number;
      phase: number;
      speed: number;
    }[] = [];
    const visitors: {
      mesh: T.Mesh;
      bx: number;
      by: number;
      bz: number;
      span: number;
      phase: number;
      speed: number;
    }[] = [];
    const corridorGlints: {
      mesh: T.Mesh;
      mat: T.MeshBasicMaterial;
      offset: number;
      speed: number;
    }[] = [];
    const cleanWashes: { mesh: T.Mesh; mat: T.MeshBasicMaterial; phase: number }[] = [];
    const damBuoys: T.Mesh[] = [];
    const riverMists: { mesh: T.Mesh; mat: T.MeshBasicMaterial; cx: number; cz: number; y: number; phase: number; speed: number; baseOpacity: number }[] = [];
    const rainRipples: { mesh: T.Mesh; mat: T.MeshBasicMaterial; phase: number; speed: number }[] = [];
    const rainStreaks: { mesh: T.Mesh; bx: number; bz: number; phase: number; speed: number }[] = [];
    const droughtHaze: { mesh: T.Mesh; mat: T.MeshBasicMaterial; cx: number; cz: number; y: number; phase: number; speed: number; baseOpacity: number }[] = [];
    const solarSeasonPeak = season === 1 ? 0.28 : season === 0 ? 0.22 : season === 2 ? 0.14 : 0.09;
    const drought = !!livingOpts?.drought;
    const stormy = !!livingOpts?.storm;
    const wetSeason = stormy || season === 2 || season === 3;
    let routePoints: [number, number][] = [];

    // 1. Schoellershammer chimney smoke/steam plumes matching the active factory mode.
    if (mode === 'Vollbetrieb' || mode === 'Umrüstung') {
      const [fx, fz] = center(FACTORY.x, FACTORY.y);
      const fh = level(grid[FACTORY.y][FACTORY.x]);
      const puffGeo = new T.IcosahedronGeometry(0.08, 1);
      const puffMat = new T.MeshStandardMaterial({
        color: mode === 'Vollbetrieb' ? '#b8b2a6' : '#f4f8fa',
        transparent: true,
        opacity: mode === 'Vollbetrieb' ? 0.56 : 0.42,
        roughness: 1,
        depthWrite: false,
      });
      livingDisposables.push(puffGeo, puffMat);
      for (const chimneyX of [-0.32, 0.08]) {
        for (let k = 0; k < 3; k++) {
          const mesh = new T.Mesh(puffGeo, puffMat);
          mesh.position.set(fx + chimneyX, fh + 1.15, fz - 0.33);
          living.add(mesh);
          plumes.push({
            mesh,
            baseX: fx + chimneyX,
            baseZ: fz - 0.33,
            phase: k / 3 + (chimneyX > 0 ? 0.4 : 0),
            speed: mode === 'Vollbetrieb' ? 0.24 : 0.16,
          });
        }
      }
    }

    // 2. Soaring valley birds (swallows + blue kingfisher highlights scaling with biodiversity).
    const waterTiles = grid.flat().filter((t) => t.terrain === 'Water');
    const wildlifeScore = livingOpts?.wildlife ?? 55;
    const birdCount = compact
      ? Math.max(3, Math.round(wildlifeScore / 22))
      : Math.max(5, Math.round(wildlifeScore / 13));
    const wingGeo = new T.BoxGeometry(0.16, 0.015, 0.055);
    const bodyGeo = new T.BoxGeometry(0.04, 0.028, 0.11);
    const swallowMat = new T.MeshBasicMaterial({ color: '#273a3f' });
    const fisherMat = new T.MeshBasicMaterial({ color: '#1b88a8' });
    livingDisposables.push(wingGeo, bodyGeo, swallowMat, fisherMat);
    for (let i = 0; i < birdCount && waterTiles.length; i++) {
      const anchor = waterTiles[(i * 7 + 3) % waterTiles.length];
      const [bx, bz] = center(anchor.x, anchor.y);
      const isKingfisher = i % 3 === 0 && wildlifeScore >= 50;
      const mat = isKingfisher ? fisherMat : swallowMat;
      const bird = new T.Group();
      const body = new T.Mesh(bodyGeo, mat);
      const left = new T.Mesh(wingGeo, mat);
      left.position.set(-0.08, 0, 0);
      const right = new T.Mesh(wingGeo, mat);
      right.position.set(0.08, 0, 0);
      bird.add(body, left, right);
      bird.scale.setScalar(isKingfisher ? 0.85 : 1.0);
      living.add(bird);
      birds.push({
        group: bird,
        left,
        right,
        cx: bx,
        cz: bz,
        rx: 1.4 + (i % 4) * 0.55,
        rz: 1.1 + ((i + 1) % 3) * 0.5,
        y: isKingfisher ? 0.62 + (i % 2) * 0.18 : 1.35 + (i % 3) * 0.28,
        speed: (isKingfisher ? 0.58 : 0.36) * (i % 2 === 0 ? 1 : -1),
        phase: i * 1.47,
      });
    }

    // Birds settle over fully grown nature sites, a handful in the whole valley.
    const grown = grid.flat().filter((t) => developmentKind(t) === 'nature' && developmentStage(t) === 3);
    grown.slice(0, compact ? 3 : 6).forEach((t, i) => {
      const [x, z] = center(t.x, t.y);
      for (let k = 0; k < (compact ? 1 : 2); k++) {
        const bird = new T.Group();
        const left = new T.Mesh(wingGeo, swallowMat);
        left.position.set(-0.08, 0, 0);
        const right = new T.Mesh(wingGeo, swallowMat);
        right.position.set(0.08, 0, 0);
        bird.add(new T.Mesh(bodyGeo, swallowMat), left, right);
        bird.scale.setScalar(0.8);
        living.add(bird);
        const speed = 0.7 + k * 0.15;
        birds.push({ group: bird, left, right, cx: x, cz: z, rx: 0.55, rz: 0.42, y: level(t) + 0.85 + k * 0.16, speed, phase: i + k * 2.6 });
      }
    });

    // 3. Expanding fish / salmon ripple rings on healthy river tiles and fish measures.
    const rippleTiles = waterTiles
      .filter(
        (t) =>
          t.wrrl_quality < 2.8 ||
          t.buildingId === 'fischpass' ||
          t.buildingId === 'kiesbett' ||
          t.buildingId === 'lachs_zucht' ||
          livingOpts?.salmonHome,
      )
      .slice(0, compact ? 8 : 16);
    if (rippleTiles.length) {
      const ringGeo = new T.RingGeometry(0.11, 0.15, 20).rotateX(-Math.PI / 2);
      livingDisposables.push(ringGeo);
      rippleTiles.forEach((t, i) => {
        const [rx, rz] = center(t.x, t.y);
        const mat = new T.MeshBasicMaterial({
          color: livingOpts?.salmonHome ? '#fff5cf' : '#dff7f5',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        livingDisposables.push(mat);
        const mesh = new T.Mesh(ringGeo, mat);
        mesh.position.set(
          rx + ((i * 19) % 10 - 5) * 0.055,
          0.025,
          rz + ((i * 13) % 10 - 5) * 0.055,
        );
        living.add(mesh);
        ripples.push({
          mesh,
          mat,
          phase: (i * 0.37) % 1,
          speed: livingOpts?.salmonHome ? 0.42 : 0.27,
          maxScale: livingOpts?.salmonHome ? 2.1 : 1.6,
        });
      });
    }

    // 3a. Subtle river-valley atmosphere: drifting mist ribbons, rain streaks/ripples, and drought haze.
    if (wetSeason && !drought && waterTiles.length) {
      const mistGeo = new T.CircleGeometry(1.15, 14).rotateX(-Math.PI / 2);
      mistGeo.scale(1.35, 1, 0.72);
      livingDisposables.push(mistGeo);
      const mistCount = stormy ? (compact ? 7 : 12) : compact ? 4 : 7;
      for (let i = 0; i < mistCount; i++) {
        const anchor = waterTiles[(i * 9 + 2) % waterTiles.length];
        const [mx, mz] = center(anchor.x, anchor.y);
        const baseOpacity = stormy ? 0.14 : season === 2 ? 0.11 : 0.09;
        const mMat = new T.MeshBasicMaterial({
          color: stormy ? '#c9d7da' : season === 3 ? '#e4edf4' : '#e2eadf',
          transparent: true,
          opacity: baseOpacity,
          depthWrite: false,
        });
        livingDisposables.push(mMat);
        const mesh = new T.Mesh(mistGeo, mMat);
        mesh.scale.setScalar(0.85 + (i % 3) * 0.28);
        mesh.rotation.y = (i * 0.7) % Math.PI;
        living.add(mesh);
        riverMists.push({
          mesh,
          mat: mMat,
          cx: mx,
          cz: mz,
          y: 0.24 + (i % 3) * 0.14,
          phase: i * 1.37,
          speed: stormy ? 0.22 : 0.11,
          baseOpacity,
        });
      }

      if (stormy) {
        const rainRingGeo = new T.RingGeometry(0.055, 0.08, 12).rotateX(-Math.PI / 2);
        const rainStreakGeo = new T.BoxGeometry(0.012, 0.42, 0.012);
        const rainStreakMat = new T.MeshBasicMaterial({
          color: '#d4e6f0',
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        });
        livingDisposables.push(rainRingGeo, rainStreakGeo, rainStreakMat);
        const dropCount = compact ? 10 : 20;
        for (let i = 0; i < dropCount; i++) {
          const anchor = waterTiles[(i * 5 + 1) % waterTiles.length];
          const [rx, rz] = center(anchor.x, anchor.y);
          const ox = ((i * 17) % 10 - 5) * 0.075;
          const oz = ((i * 11) % 10 - 5) * 0.075;
          const rMat = new T.MeshBasicMaterial({
            color: '#e1f2fa',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(rMat);
          const ring = new T.Mesh(rainRingGeo, rMat);
          ring.position.set(rx + ox, 0.032, rz + oz);
          living.add(ring);
          rainRipples.push({ mesh: ring, mat: rMat, phase: (i * 0.29) % 1, speed: 0.95 + (i % 3) * 0.18 });

          if (i < (compact ? 8 : 16)) {
            const streak = new T.Mesh(rainStreakGeo, rainStreakMat);
            streak.rotation.z = 0.18;
            living.add(streak);
            rainStreaks.push({
              mesh: streak,
              bx: rx + ox * 2.2,
              bz: rz + oz * 2.2,
              phase: (i * 0.31) % 1,
              speed: 1.55 + (i % 4) * 0.15,
            });
          }
        }
      }
    }

    if ((drought || (livingOpts?.waterLevel ?? 100) < 90) && waterTiles.length) {
      const hazeGeo = new T.CircleGeometry(0.92, 12).rotateX(-Math.PI / 2);
      hazeGeo.scale(1.2, 1, 0.78);
      livingDisposables.push(hazeGeo);
      const hazeCount = drought ? (compact ? 6 : 11) : compact ? 3 : 6;
      for (let i = 0; i < hazeCount; i++) {
        const anchor = waterTiles[(i * 7 + 4) % waterTiles.length];
        const [hx, hz] = center(anchor.x, anchor.y);
        const baseOpacity = drought ? 0.14 : 0.08;
        const hMat = new T.MeshBasicMaterial({
          color: i % 2 === 0 ? '#e3c78d' : '#c9a66b',
          transparent: true,
          opacity: baseOpacity,
          depthWrite: false,
        });
        livingDisposables.push(hMat);
        const mesh = new T.Mesh(hazeGeo, hMat);
        mesh.scale.setScalar(0.75 + (i % 3) * 0.2);
        living.add(mesh);
        droughtHaze.push({
          mesh,
          mat: hMat,
          cx: hx + ((i % 2 === 0 ? 1 : -1) * 0.24),
          cz: hz,
          y: drought ? 0.042 : 0.026,
          phase: i * 1.13,
          speed: drought ? 0.32 : 0.18,
          baseOpacity,
        });
      }
    }

    // 3b. Subtle underwater fish shadows gliding beneath healthy river reaches (fading out on polluted water).
    const healthyWater = waterTiles
      .filter((t) => t.wrrl_quality < 3.0)
      .sort((a, b) => a.wrrl_quality - b.wrrl_quality)
      .slice(0, compact ? 6 : 14);
    if (healthyWater.length) {
      const fishShadowGeo = new T.CircleGeometry(0.11, 10).rotateX(-Math.PI / 2);
      fishShadowGeo.scale(0.42, 1, 1.45);
      livingDisposables.push(fishShadowGeo);
      healthyWater.forEach((t, i) => {
        const [fx, fz] = center(t.x, t.y);
        const clarity = T.MathUtils.clamp((3.0 - t.wrrl_quality) / 1.6, 0.25, 1);
        const baseOpacity = (livingOpts?.salmonHome ? 0.26 : 0.21) * clarity + 0.06;
        const mat = new T.MeshBasicMaterial({
          color: t.wrrl_quality < 2.1 ? '#123e4a' : '#264642',
          transparent: true,
          opacity: baseOpacity,
          depthWrite: false,
        });
        livingDisposables.push(mat);
        const mesh = new T.Mesh(fishShadowGeo, mat);
        const scale = 0.78 + (i % 3) * 0.22 + (livingOpts?.salmonHome ? 0.14 : 0);
        mesh.scale.setScalar(scale);
        living.add(mesh);
        fishShadows.push({
          mesh,
          mat,
          cx: fx,
          cz: fz,
          y: 0.012,
          rx: 0.16 + (i % 3) * 0.055,
          rz: 0.24 + (i % 2) * 0.075,
          speed: (0.42 + (i % 4) * 0.07) * (i % 2 === 0 ? 1 : -1),
          phase: i * 1.73,
          baseOpacity,
        });
      });
    }

    // 3c. Calm grey herons gliding slowly over healthy oxbows, reed banks and high-FFH reaches.
    const heronAnchors = grid
      .flat()
      .filter(
        (t) =>
          (t.terrain === 'Water' && t.wrrl_quality < 2.9 && t.ffh_value >= 55) ||
          t.buildingId === 'altarm' ||
          (t.terrain === 'Auwald' && t.ffh_value >= 62),
      );
    const heronCount = heronAnchors.length
      ? Math.min(compact ? 2 : 4, Math.max(1, Math.round(wildlifeScore / 28)))
      : 0;
    if (heronCount > 0) {
      const hBodyGeo = new T.BoxGeometry(0.045, 0.032, 0.18);
      const hWingGeo = new T.BoxGeometry(0.24, 0.014, 0.078);
      const hTipGeo = new T.BoxGeometry(0.11, 0.013, 0.055);
      const hNeckGeo = new T.BoxGeometry(0.024, 0.02, 0.1);
      const hMat = new T.MeshBasicMaterial({ color: '#7a8a92' });
      const hTipMat = new T.MeshBasicMaterial({ color: '#424f56' });
      livingDisposables.push(hBodyGeo, hWingGeo, hTipGeo, hNeckGeo, hMat, hTipMat);
      for (let i = 0; i < heronCount; i++) {
        const anchor = heronAnchors[(i * 5 + 1) % heronAnchors.length];
        const [hx, hz] = center(anchor.x, anchor.y);
        const heron = new T.Group();
        const body = new T.Mesh(hBodyGeo, hMat);
        const neck = new T.Mesh(hNeckGeo, hMat);
        neck.position.set(0, 0.004, 0.12);
        const left = new T.Mesh(hWingGeo, hMat);
        left.position.set(-0.12, 0, 0);
        const leftTip = new T.Mesh(hTipGeo, hTipMat);
        leftTip.position.set(-0.17, -0.001, -0.01);
        left.add(leftTip);
        const right = new T.Mesh(hWingGeo, hMat);
        right.position.set(0.12, 0, 0);
        const rightTip = new T.Mesh(hTipGeo, hTipMat);
        rightTip.position.set(0.17, -0.001, -0.01);
        right.add(rightTip);
        heron.add(body, neck, left, right);
        heron.scale.setScalar(1.05);
        living.add(heron);
        herons.push({
          group: heron,
          left,
          right,
          cx: hx,
          cz: hz,
          rx: 1.55 + (i % 2) * 0.65,
          rz: 1.25 + ((i + 1) % 2) * 0.55,
          y: level(anchor) + 1.05 + (i % 2) * 0.25,
          speed: 0.21 * (i % 2 === 0 ? 1 : -1),
          phase: i * 2.1,
        });
      }
    }

    // 4. Dynamic animated beaver backwater pools & flood-dampening waves around beaver stations.
    const impoundedTiles = grid
      .flat()
      .filter((t) => t.buildingId === 'biber_station' || (t.impound ?? 0) >= 20);
    if (impoundedTiles.length) {
      const poolGeo = new T.CircleGeometry(0.78, 18).rotateX(-Math.PI / 2);
      const coreGeo = new T.CircleGeometry(0.52, 16).rotateX(-Math.PI / 2);
      const rimGeo = new T.RingGeometry(0.72, 0.81, 18).rotateX(-Math.PI / 2);
      const waveGeo = new T.RingGeometry(0.42, 0.49, 24).rotateX(-Math.PI / 2);
      const flowGeo = new T.PlaneGeometry(0.11, 0.24).rotateX(-Math.PI / 2);
      const padGeo = new T.CircleGeometry(0.085, 9).rotateX(-Math.PI / 2);
      const beaverBodyGeo = new T.CapsuleGeometry(0.036, 0.085, 4, 8);
      beaverBodyGeo.rotateX(Math.PI / 2);
      const beaverTailGeo = new T.BoxGeometry(0.052, 0.012, 0.09);
      const wakeBladeGeo = new T.PlaneGeometry(0.032, 0.22).rotateX(-Math.PI / 2);
      const logGeo = new T.CylinderGeometry(0.026, 0.032, 0.22, 6).rotateZ(Math.PI / 2);
      const cutEndGeo = new T.CircleGeometry(0.026, 6).rotateY(Math.PI / 2);

      const poolMat = new T.MeshBasicMaterial({
        color: '#2d9fb4',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      const coreMat = new T.MeshBasicMaterial({
        color: '#1b7a94',
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      const padMat = new T.MeshStandardMaterial({
        color: '#5a9440',
        roughness: 0.8,
      });
      const beaverMat = new T.MeshStandardMaterial({ color: '#6b4227', roughness: 0.85 });
      const beaverTailMat = new T.MeshStandardMaterial({ color: '#3b2b22', roughness: 0.9 });
      const barkMat = new T.MeshStandardMaterial({ color: '#6c4f37', roughness: 0.92 });
      const cutMat = new T.MeshStandardMaterial({ color: '#cbb183', roughness: 0.85 });
      livingDisposables.push(
        poolGeo,
        coreGeo,
        rimGeo,
        waveGeo,
        flowGeo,
        padGeo,
        beaverBodyGeo,
        beaverTailGeo,
        wakeBladeGeo,
        logGeo,
        cutEndGeo,
        poolMat,
        coreMat,
        padMat,
        beaverMat,
        beaverTailMat,
        barkMat,
        cutMat,
      );

      impoundedTiles.forEach((t, i) => {
        const [px, pz] = center(t.x, t.y);
        const isStation = t.buildingId === 'biber_station';
        const rawImpound = Math.max(isStation ? 30 : 0, t.impound ?? 0);
        const strength = T.MathUtils.clamp(rawImpound / 100, 0.28, 1);
        const protectedZone = rawImpound >= 35;
        const baseY = level(t) + (t.terrain === 'Water' ? 0.028 : 0.034 + strength * 0.048);
        const baseScale = t.terrain === 'Water' ? 0.82 + strength * 0.32 : 0.56 + strength * 0.44;

        const mesh = new T.Mesh(poolGeo, poolMat);
        mesh.position.set(px, baseY, pz);
        mesh.scale.setScalar(baseScale);

        const core = new T.Mesh(coreGeo, coreMat);
        core.position.set(px, baseY + 0.002, pz);
        core.scale.setScalar(baseScale);

        const ringMat = new T.MeshBasicMaterial({
          color: protectedZone ? '#9ef7ee' : '#8edce8',
          transparent: true,
          opacity: protectedZone ? 0.62 : 0.42,
          depthWrite: false,
        });
        livingDisposables.push(ringMat);
        const ring = new T.Mesh(rimGeo, ringMat);
        ring.position.set(px, baseY + 0.005, pz);
        ring.scale.setScalar(baseScale);

        living.add(mesh, core, ring);
        pools.push({
          mesh,
          core,
          ring,
          ringMat,
          baseY,
          baseScale,
          phase: i * 1.13,
          amplitude: isStation ? 0.014 : 0.009,
        });

        // Expanding flood-dampening wave rings radiating outward from dams and protected pools.
        if (isStation || protectedZone) {
          const waveCount = isStation ? 2 : 1;
          for (let w = 0; w < waveCount; w++) {
            const wMat = new T.MeshBasicMaterial({
              color: protectedZone ? '#c2fff8' : '#b2f0fa',
              transparent: true,
              opacity: 0,
              depthWrite: false,
            });
            livingDisposables.push(wMat);
            const wMesh = new T.Mesh(waveGeo, wMat);
            wMesh.position.set(px, baseY + 0.008, pz);
            living.add(wMesh);
            backwaterWaves.push({
              mesh: wMesh,
              mat: wMat,
              baseY: baseY + 0.008,
              minScale: isStation ? 0.42 : 0.52,
              maxScale: baseScale * (isStation ? 2.15 : 1.72),
              phase: (i * 0.31 + w / waveCount) % 1,
              speed: isStation ? 0.28 : 0.21,
              peakOpacity: isStation ? 0.58 : 0.38,
            });
          }
        }

        // Bobbing lily pads on mature retention basins.
        if (rawImpound >= 50) {
          for (let p = 0; p < (compact ? 1 : 2); p++) {
            const ang = i * 2.1 + p * 2.6;
            const r = 0.26 + p * 0.16;
            const pad = new T.Mesh(padGeo, padMat);
            pad.position.set(px + Math.cos(ang) * r, baseY + 0.009, pz + Math.sin(ang) * r);
            pad.rotation.y = ang;
            pad.scale.setScalar(0.8 + p * 0.28);
            living.add(pad);
            lilyPads.push({ mesh: pad, baseY: baseY + 0.009, phase: i * 1.4 + p });
          }
        }

        // Calming backwater outflow droplets gliding from each beaver station to impounded neighbors.
        if (isStation) {
          const linked = neighbors(grid, t.x, t.y).filter((nb) => (nb.impound ?? 0) >= 20);
          linked.forEach((nb, k) => {
            const [nx, nz] = center(nb.x, nb.y);
            const ny = level(nb) + (nb.terrain === 'Water' ? 0.036 : 0.055);
            const yaw = Math.atan2(nx - px, nz - pz);
            for (let d = 0; d < 2; d++) {
              const fMat = new T.MeshBasicMaterial({
                color: '#a8f4fa',
                transparent: true,
                opacity: 0,
                depthWrite: false,
              });
              livingDisposables.push(fMat);
              const fMesh = new T.Mesh(flowGeo, fMat);
              fMesh.rotation.y = yaw;
              living.add(fMesh);
              backwaterFlows.push({
                mesh: fMesh,
                mat: fMat,
                ax: px,
                ay: baseY + 0.012,
                az: pz,
                bx: nx,
                by: ny,
                bz: nz,
                phase: (k * 0.37 + d * 0.5) % 1,
                speed: 0.34,
              });
            }
          });

          // Tiny swimming beaver circling calmly inside the dam retention pond with trailing V-wake.
          const bg = new T.Group();
          const body = new T.Mesh(beaverBodyGeo, beaverMat);
          const tail = new T.Mesh(beaverTailGeo, beaverTailMat);
          tail.position.set(0, -0.008, -0.095);
          const wakeMat = new T.MeshBasicMaterial({
            color: '#d8f6f7',
            transparent: true,
            opacity: 0.36,
            depthWrite: false,
          });
          livingDisposables.push(wakeMat);
          const wakeL = new T.Mesh(wakeBladeGeo, wakeMat);
          wakeL.position.set(-0.075, -0.011, -0.17);
          wakeL.rotation.y = 0.42;
          const wakeR = new T.Mesh(wakeBladeGeo, wakeMat);
          wakeR.position.set(0.075, -0.011, -0.17);
          wakeR.rotation.y = -0.42;
          bg.add(body, tail, wakeL, wakeR);
          living.add(bg);
          beaverSwimmers.push({
            group: bg,
            tail,
            wakeL,
            wakeR,
            wakeMat,
            cx: px - 0.12,
            cy: baseY + 0.022,
            cz: pz - 0.12,
            rx: 0.28,
            rz: 0.22,
            phase: i * 1.9,
            speed: 0.62,
          });
        }

        // Subtle gnawed bank log signs along active beaver stations and mature impounded banks.
        if (isStation || rawImpound >= 45) {
          const logCount = isStation ? 2 : 1;
          for (let l = 0; l < logCount; l++) {
            const ang = i * 1.7 + l * 1.35 + 0.6;
            const dist = isStation ? 0.56 + l * 0.12 : 0.48;
            const lg = new T.Group();
            const logMesh = new T.Mesh(logGeo, barkMat);
            const cutEnd = new T.Mesh(cutEndGeo, cutMat);
            cutEnd.position.set(0.111, 0, 0);
            lg.add(logMesh, cutEnd);
            lg.position.set(px + Math.cos(ang) * dist, baseY + 0.018, pz + Math.sin(ang) * dist);
            lg.rotation.y = ang + 0.8 + l * 0.5;
            lg.rotation.z = l === 0 ? 0.08 : -0.1;
            living.add(lg);
          }
        }
      });
    }

    // 5. Atlantic salmon upstream migration & leaping passage animations at fishways.
    const passageTiles = grid
      .flat()
      .filter((t) =>
        ['fischpass', 'sohlgleite', 'altarm', 'lachs_zucht'].includes(t.buildingId ?? ''),
      );
    routePoints = RIVER.filter(([rx, rz]) => rz >= -0.5 && rz <= 50.5 && rx >= 0 && rx <= 37);
    const hasPassages = passageTiles.length > 0;
    const isSalmonHome = !!livingOpts?.salmonHome;

    if (isSalmonHome || hasPassages) {
      const bodyGeo = new T.CapsuleGeometry(0.036, 0.145, 4, 8);
      bodyGeo.rotateX(Math.PI / 2);
      const tailGeo = new T.ConeGeometry(0.044, 0.095, 3);
      tailGeo.rotateX(-Math.PI / 2);
      const finGeo = new T.BoxGeometry(0.012, 0.042, 0.055);
      const splashGeo = new T.RingGeometry(0.06, 0.115, 18).rotateX(-Math.PI / 2);
      const salmonBodyMat = new T.MeshStandardMaterial({
        color: isSalmonHome ? '#e88b6d' : '#8fb7bd',
        roughness: 0.28,
        metalness: 0.22,
      });
      const salmonFinMat = new T.MeshStandardMaterial({
        color: isSalmonHome ? '#f4cfc0' : '#dcecf0',
        roughness: 0.4,
      });
      livingDisposables.push(bodyGeo, tailGeo, finGeo, splashGeo, salmonBodyMat, salmonFinMat);

      const makeFish = (scale = 1) => {
        const g = new T.Group();
        const body = new T.Mesh(bodyGeo, salmonBodyMat);
        const tail = new T.Mesh(tailGeo, salmonFinMat);
        tail.position.set(0, 0, -0.13);
        const dorsal = new T.Mesh(finGeo, salmonFinMat);
        dorsal.position.set(0, 0.042, -0.01);
        g.add(body, tail, dorsal);
        g.scale.setScalar(scale);
        const splashMat = new T.MeshBasicMaterial({
          color: isSalmonHome ? '#fff7dc' : '#e6fbff',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const splash = new T.Mesh(splashGeo, splashMat);
        livingDisposables.push(splashMat);
        living.add(g, splash);
        return { g, tail, splash, splashMat };
      };

      // School migrating upstream along the Rur spline (full valley once salmonHome, lower reach earlier).
      if (routePoints.length > 4) {
        const runners = isSalmonHome ? (compact ? 7 : 12) : Math.min(4, passageTiles.length + 1);
        for (let i = 0; i < runners; i++) {
          const { g, tail, splash, splashMat } = makeFish(isSalmonHome ? 1.05 + (i % 3) * 0.14 : 0.92);
          salmonRun.push({
            group: g,
            tail,
            splash,
            splashMat,
            offset: (i / runners + (i % 2) * 0.03) % 1,
            lane: ((i % 3) - 1) * 0.18,
            speed: isSalmonHome ? 0.018 + (i % 3) * 0.004 : 0.014,
            jumpFreq: isSalmonHome ? 0.42 + (i % 4) * 0.07 : 0.34,
            jumpPhase: i * 1.63,
          });
        }
      }

      // Dedicated leaping fish right over every built fishway, ramp, oxbow, or salmon hatchery.
      passageTiles.slice(0, compact ? 10 : 18).forEach((t, i) => {
        const [px, pz] = center(t.x, t.y);
        const count = t.buildingId === 'lachs_zucht' || isSalmonHome ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const { g, tail, splash, splashMat } = makeFish(
            t.buildingId === 'lachs_zucht' ? 1.15 : 0.98,
          );
          passageJumpers.push({
            group: g,
            tail,
            splash,
            splashMat,
            x: px + (k ? 0.16 : -0.08),
            z: pz + (k ? -0.1 : 0.06),
            baseY: level(t),
            yaw: (i * 0.9 + k * 0.4) % (Math.PI * 2) - Math.PI,
            phase: (i * 0.41 + k * 0.5) % 1,
            speed: isSalmonHome ? 0.46 : 0.36,
          });
        }
      });
    }
    // 6. Live animated building assemblies (Flussatlas Premium only).
    const allTiles = grid.flat();
    const builtTiles = allTiles.filter((t) => t.buildingId);
    const boxGeo = new T.BoxGeometry();
    const stemGeo = new T.CylinderGeometry(0.65, 1, 1, 8);
    const diskGeo = new T.CylinderGeometry(1, 1, 1, 16);
    const roundGeo = new T.DodecahedronGeometry(1);
    const puffTinyGeo = new T.IcosahedronGeometry(0.055, 1);
    livingDisposables.push(boxGeo, stemGeo, diskGeo, roundGeo, puffTinyGeo);

    const whiteMat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
    const redTipMat = new T.MeshStandardMaterial({ color: '#d74e27', roughness: 0.5 });
    const woodMat = new T.MeshStandardMaterial({ color: '#865337', roughness: 0.85 });
    const barkMat = new T.MeshStandardMaterial({ color: '#b57c42', roughness: 0.85 });
    const darkTimberMat = new T.MeshStandardMaterial({ color: '#563928', roughness: 0.9 });
    const steelDarkMat = new T.MeshStandardMaterial({ color: '#605e58', roughness: 0.5, metalness: 0.35 });
    const steelLightMat = new T.MeshStandardMaterial({ color: '#b1b8bb', roughness: 0.4, metalness: 0.4 });
    const canoeMat = new T.MeshStandardMaterial({ color: '#175c99', roughness: 0.45 });
    const cockpitMat = new T.MeshStandardMaterial({ color: '#43372f', roughness: 0.85 });
    const creamMat = new T.MeshStandardMaterial({ color: '#fff2ca', roughness: 0.7 });
    livingDisposables.push(
      whiteMat,
      redTipMat,
      woodMat,
      barkMat,
      darkTimberMat,
      steelDarkMat,
      steelLightMat,
      canoeMat,
      cockpitMat,
      creamMat,
    );

    // 6a. Historic Schoellershammer mill side waterwheel (stops when renatured).
    if (!compact) {
      const ft = grid[FACTORY.y]?.[FACTORY.x];
      if (ft && !(ft.buildingId === 'factory' && mode === 'Renaturierung')) {
        const [fx, fz] = center(FACTORY.x, FACTORY.y);
        const fh = level(ft);
        const millWheel = new T.Group();
        const drum = new T.Mesh(diskGeo, woodMat);
        drum.rotation.z = Math.PI / 2;
        drum.scale.set(0.14, 0.055, 0.14);
        millWheel.add(drum);
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const paddle = new T.Mesh(boxGeo, darkTimberMat);
          paddle.position.set(0, Math.sin(a) * 0.11, Math.cos(a) * 0.11);
          paddle.rotation.x = -a;
          paddle.scale.set(0.064, 0.018, 0.048);
          millWheel.add(paddle);
        }
        millWheel.position.set(fx - 0.56, fh + 0.1, fz + 0.02);
        living.add(millWheel);
        const speed = ft.flooded ? 0 : mode === 'Vollbetrieb' ? 1.55 : mode === 'Umrüstung' ? 0.75 : 0;
        wheels.push({ group: millWheel, speed, phase: 0.2 });
        if (speed > 0) {
          for (let k = 0; k < 2; k++) {
            const smat = new T.MeshBasicMaterial({
              color: '#ebf9ff',
              transparent: true,
              opacity: 0,
              depthWrite: false,
            });
            livingDisposables.push(smat);
            const smesh = new T.Mesh(puffTinyGeo, smat);
            living.add(smesh);
            wheelSprays.push({
              mesh: smesh,
              mat: smat,
              bx: fx - 0.56,
              by: fh + 0.025,
              bz: fz + 0.08,
              phase: k * 0.5,
              speed: speed * 0.55,
            });
          }
        }
      }
    }

    // 6b. Per-measure live mechanical, fire, light, flag, and wildlife animations.
    const flameGeo = new T.ConeGeometry(0.058, 0.145, 7);
    const wingTinyGeo = new T.BoxGeometry(0.058, 0.008, 0.036);
    const outerFlameMat = new T.MeshBasicMaterial({ color: '#ff7b24' });
    const innerFlameMat = new T.MeshBasicMaterial({ color: '#ffe375' });
    const flagGeoBase = new T.PlaneGeometry(0.19, 0.12, 4, 1);
    flagGeoBase.translate(0.095, 0, 0);
    const sheenGeo = new T.PlaneGeometry(1.18, 0.34);
    const headLightGeo = new T.SphereGeometry(0.024, 6, 6);
    const fisherBodyGeo = new T.BoxGeometry(0.04, 0.034, 0.125);
    const fisherWingGeo = new T.BoxGeometry(0.12, 0.012, 0.046);
    const fisherBlueMat = new T.MeshStandardMaterial({ color: '#008bd1', roughness: 0.35 });
    const fisherOrangeMat = new T.MeshStandardMaterial({ color: '#ec7c32', roughness: 0.45 });
    const butterflyMats = [
      new T.MeshBasicMaterial({ color: '#ffe57a', side: T.DoubleSide }),
      new T.MeshBasicMaterial({ color: '#ff9666', side: T.DoubleSide }),
      new T.MeshBasicMaterial({ color: '#fff8eb', side: T.DoubleSide }),
    ];
    livingDisposables.push(
      flameGeo,
      wingTinyGeo,
      outerFlameMat,
      innerFlameMat,
      flagGeoBase,
      sheenGeo,
      headLightGeo,
      fisherBodyGeo,
      fisherWingGeo,
      fisherBlueMat,
      fisherOrangeMat,
      ...butterflyMats,
    );

    const flagMats = new Map<string, T.MeshStandardMaterial>();
    const getFlagMat = (hex: string) => {
      let mat = flagMats.get(hex);
      if (!mat) {
        mat = new T.MeshStandardMaterial({ color: hex, side: T.DoubleSide, roughness: 0.72 });
        flagMats.set(hex, mat);
        livingDisposables.push(mat);
      }
      return mat;
    };

    const windSeasonMul = season === 2 ? 1.55 : season === 3 ? 1.25 : season === 0 ? 1.1 : 0.68;
    const cowBodyGeo = new T.BoxGeometry(0.28, 0.17, 0.15);
    const cowHeadGeo = new T.BoxGeometry(0.11, 0.11, 0.11);
    const smoltGeo = new T.CapsuleGeometry(0.013, 0.048, 3, 6);
    smoltGeo.rotateX(Math.PI / 2);
    const dropGeo = new T.SphereGeometry(0.022, 5, 5);
    const leafGeo = new T.PlaneGeometry(0.068, 0.048);
    const eddyGeo = new T.RingGeometry(0.06, 0.11, 14).rotateX(-Math.PI / 2);
    const basinGeo = new T.CircleGeometry(0.62, 18).rotateX(-Math.PI / 2);
    const reedGeo = new T.CylinderGeometry(0.008, 0.022, 0.34, 5);
    reedGeo.translate(0, 0.17, 0);
    const visitorGeo = new T.CapsuleGeometry(0.022, 0.045, 3, 6);
    const railConeGeo = new T.ConeGeometry(0.13, 0.36, 8, 1, true);
    railConeGeo.rotateZ(Math.PI / 2);
    const dragonBodyGeo = new T.BoxGeometry(0.016, 0.016, 0.095);
    const dragonWingGeo = new T.BoxGeometry(0.095, 0.006, 0.022);
    const cowCreamMat = new T.MeshStandardMaterial({ color: '#f3e7c2', roughness: 0.85 });
    const cowBrownMat = new T.MeshStandardMaterial({ color: '#845236', roughness: 0.85 });
    const cowSpotMat = new T.MeshStandardMaterial({ color: '#43372f', roughness: 0.9 });
    const smoltMat = new T.MeshStandardMaterial({ color: '#ff8a5c', roughness: 0.35 });
    const railRedMat = new T.MeshStandardMaterial({ color: '#ce4030', roughness: 0.45 });
    const railGlassMat = new T.MeshStandardMaterial({ color: '#314e5b', roughness: 0.25, metalness: 0.3 });
    const reedGreenMat = new T.MeshStandardMaterial({ color: '#5b8a42', roughness: 0.85 });
    const reedGoldMat = new T.MeshStandardMaterial({ color: '#a5b74a', roughness: 0.85 });
    const dragonMat = new T.MeshBasicMaterial({ color: '#2bd4e0' });
    const basinMat = new T.MeshBasicMaterial({
      color: '#349db3',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const leafColors = ['#d97b29', '#e8a838', '#bf5126'];
    const visitorColors = ['#e05a3a', '#2c7ea1', '#f0b842', '#3a8c5f'];
    const leafMats = leafColors.map(
      (c) => new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    const visitorMats = visitorColors.map((c) => new T.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    livingDisposables.push(
      cowBodyGeo,
      cowHeadGeo,
      smoltGeo,
      dropGeo,
      leafGeo,
      eddyGeo,
      basinGeo,
      reedGeo,
      visitorGeo,
      railConeGeo,
      dragonBodyGeo,
      dragonWingGeo,
      cowCreamMat,
      cowBrownMat,
      cowSpotMat,
      smoltMat,
      railRedMat,
      railGlassMat,
      reedGreenMat,
      reedGoldMat,
      dragonMat,
      basinMat,
      ...leafMats,
      ...visitorMats,
    );

    const poolPadGeo = new T.CircleGeometry(0.075, 9).rotateX(-Math.PI / 2);
    const poolPadMat = new T.MeshStandardMaterial({ color: '#589643', roughness: 0.8 });
    livingDisposables.push(poolPadGeo, poolPadMat);

    builtTiles.forEach((t, idx) => {
      if ((t as VisualState).paused) return;
      const [bx, bz] = center(t.x, t.y);
      const bh = level(t);
      const bid = t.buildingId!;
      const seed = (t.x * 13 + t.y * 29 + idx * 7) * 0.41;

      if (bid === 'windkraft') {
        const rotor = new T.Group();
        rotor.position.set(bx, bh + 1, bz + 0.12);
        for (let i = 0; i < 3; i++) {
          const a = i * 2.094 + 0.3;
          const blade = new T.Mesh(stemGeo, whiteMat);
          blade.position.set(-0.28 * Math.sin(a), 0.28 * Math.cos(a), 0);
          blade.rotation.z = a;
          blade.scale.set(0.042, 0.54, 0.014);
          const tip = new T.Mesh(boxGeo, redTipMat);
          tip.position.set(-0.5 * Math.sin(a), 0.5 * Math.cos(a), 0);
          tip.rotation.z = a;
          tip.scale.set(0.064, 0.05, 0.026);
          rotor.add(blade, tip);
        }
        const hub = new T.Mesh(roundGeo, redTipMat);
        hub.scale.setScalar(0.086);
        rotor.add(hub);
        living.add(rotor);
        const speed = t.flooded ? 0 : (1.3 + (idx % 3) * 0.2) * windSeasonMul;
        turbines.push({ rotor, speed, phase: seed });
      } else if (bid === 'wasserkraft') {
        const [wx, wy, wz] = [0.4, 0.3, 0.1];
        const wheel = new T.Group();
        wheel.position.set(bx + wx, bh + wy, bz + wz);
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          for (const side of [-0.085, 0.085]) {
            if (i < 6) {
              const spoke = new T.Mesh(boxGeo, woodMat);
              spoke.position.set(side, 0, 0);
              spoke.rotation.x = a;
              spoke.scale.set(0.02, 0.56, 0.026);
              wheel.add(spoke);
            }
            const rim = new T.Mesh(boxGeo, barkMat);
            rim.position.set(side, 0.27 * Math.cos(a), 0.27 * Math.sin(a));
            rim.rotation.x = a;
            rim.scale.set(0.022, 0.03, 0.146);
            wheel.add(rim);
          }
          const paddle = new T.Mesh(boxGeo, woodMat);
          paddle.position.set(0, 0.285 * Math.cos(a), 0.285 * Math.sin(a));
          paddle.rotation.x = a;
          paddle.scale.set(0.19, 0.085, 0.014);
          wheel.add(paddle);
        }
        living.add(wheel);
        // A dry or flooded plant stands; a better turbine runs a little faster.
        const runs = working(t);
        const speed = runs ? (1.25 + (idx % 2) * 0.25) * (1 + 0.15 * (operatingLevel(t) - 1)) : 0;
        wheels.push({ group: wheel, speed, phase: seed });
        for (let k = 0; runs && k < (compact ? 2 : 3); k++) {
          const smat = new T.MeshBasicMaterial({
            color: '#eafaff',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(smat);
          const smesh = new T.Mesh(puffTinyGeo, smat);
          living.add(smesh);
          wheelSprays.push({
            mesh: smesh,
            mat: smat,
            bx: bx + wx + (k - 1) * 0.055,
            by: bh + 0.04,
            bz: bz + wz + 0.18,
            phase: (seed + k / 3) % 1,
            speed: 0.9,
          });
        }
      } else if (bid === 'klaerwerk_upgrade') {
        [
          [-0.31, -0.23],
          [0.31, -0.23],
          [0, 0.32],
        ].forEach(([ox, oz], k) => {
          const arm = new T.Group();
          arm.position.set(bx + ox, bh + 0.285, bz + oz);
          const bridge = new T.Mesh(boxGeo, steelDarkMat);
          bridge.scale.set(0.56, 0.022, 0.07);
          arm.add(bridge);
          for (const side of [-1, 1]) {
            const rail = new T.Mesh(boxGeo, steelLightMat);
            rail.position.set(0, 0.04, side * 0.03);
            rail.scale.set(0.56, 0.01, 0.008);
            arm.add(rail);
          }
          const drive = new T.Mesh(boxGeo, steelLightMat);
          drive.position.set(0, 0.03, 0);
          drive.scale.set(0.07, 0.06, 0.06);
          arm.add(drive);
          living.add(arm);
          scrapers.push({
            group: arm,
            speed: t.flooded ? 0 : (0.28 + k * 0.06) * (k === 1 ? -1 : 1),
            phase: seed + ox * 3,
          });
          // A slow ring spreading from the inlet shows the water moving. Phones get one basin.
          if (t.flooded || (compact && k !== 2)) return;
          const mat = new T.MeshBasicMaterial({ color: '#e4fbff', transparent: true, opacity: 0, depthWrite: false });
          livingDisposables.push(mat);
          const ring = new T.Mesh(eddyGeo, mat);
          ring.position.set(bx + ox, bh + 0.271, bz + oz);
          living.add(ring);
          riverEddies.push({ mesh: ring, mat, phase: 0.4 + k * 0.23, speed: 0.3, maxScale: 1.6, peakOpacity: 0.65 });
        });
        // Downstream purification ribbon clearing nearby river tiles.
        const downstream = allTiles
          .filter(
            (n) =>
              n.terrain === 'Water' &&
              n.y <= t.y &&
              t.y - n.y <= 3 &&
              Math.hypot(n.x - t.x, n.y - t.y) <= 3.5,
          )
          .slice(0, compact ? 2 : 4);
        downstream.forEach((dt, k) => {
          const [dx, dz] = center(dt.x, dt.y);
          const wMat = new T.MeshBasicMaterial({
            color: '#63e3ea',
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
          });
          livingDisposables.push(wMat);
          const wMesh = new T.Mesh(basinGeo, wMat);
          wMesh.position.set(dx, level(dt) + 0.026, dz);
          wMesh.scale.setScalar(0.92 - k * 0.08);
          living.add(wMesh);
          cleanWashes.push({ mesh: wMesh, mat: wMat, phase: seed + k * 0.7 });
        });
      } else if (bid === 'natura_zentrum' || bid === 'oeko_tourismus' || bid === 'besucherzentrum') {
        const hex = bid === 'oeko_tourismus' ? '#dc8b24' : bid === 'natura_zentrum' ? '#267853' : '#175c99';
        const geo = flagGeoBase.clone();
        livingDisposables.push(geo);
        const mesh = new T.Mesh(geo, getFlagMat(hex));
        mesh.position.set(bx + 0.46, bh + 0.66, bz + 0.36);
        const base = new Float32Array(geo.attributes.position.array as Float32Array);
        living.add(mesh);
        flags.push({ mesh, base, phase: seed, speed: 3.1 + (idx % 3) * 0.35 });
        // Strolling visitors on the terrace in sunny seasons, chimney smoke in winter.
        if (season < 3) {
          const count = compact ? 1 : 2;
          for (let k = 0; k < count; k++) {
            const vMat = visitorMats[(idx + k) % visitorMats.length];
            const vm = new T.Mesh(visitorGeo, vMat);
            vm.position.set(bx - 0.06, bh + 0.095, bz + 0.45 + k * 0.06);
            living.add(vm);
            visitors.push({
              mesh: vm,
              bx: bx - 0.06,
              by: bh + 0.095,
              bz: bz + 0.45 + k * 0.055,
              span: 0.22 - k * 0.04,
              phase: seed + k * 1.9,
              speed: 0.55 + k * 0.14,
            });
          }
        } else {
          const smat = new T.MeshBasicMaterial({
            color: '#f5f9fc',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(smat);
          const smesh = new T.Mesh(puffTinyGeo, smat);
          living.add(smesh);
          smokePuffs.push({
            mesh: smesh,
            mat: smat,
            bx: bx - 0.2,
            by: bh + 0.68,
            bz: bz - 0.06,
            phase: seed % 1,
            speed: 0.22,
            rise: 0.62,
            spread: 1.5,
            driftX: 0.25,
            baseScale: 0.55,
            maxOpacity: 0.42,
          });
        }
      } else if (bid === 'campingplatz') {
        const outer = new T.Mesh(flameGeo, outerFlameMat);
        outer.position.set(bx + 0.02, bh + 0.1, bz + 0.02);
        const inner = new T.Mesh(flameGeo, innerFlameMat);
        inner.position.set(bx + 0.02, bh + 0.085, bz + 0.02);
        inner.scale.set(0.56, 0.72, 0.56);
        living.add(outer, inner);
        flames.push({ outer, inner, phase: seed });
        for (let k = 0; k < 2; k++) {
          const smat = new T.MeshBasicMaterial({
            color: '#ebe7de',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(smat);
          const smesh = new T.Mesh(puffTinyGeo, smat);
          living.add(smesh);
          smokePuffs.push({
            mesh: smesh,
            mat: smat,
            bx: bx + 0.02,
            by: bh + 0.16,
            bz: bz + 0.02,
            phase: (seed + k * 0.5) % 1,
            speed: 0.28,
            rise: 0.58,
            spread: 1.45,
            driftX: 0.22,
            baseScale: 0.55,
            maxOpacity: 0.42,
          });
        }
      } else if (bid === 'rurtalbahn_halt') {
        const headMat = new T.MeshBasicMaterial({
          color: '#ffe985',
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        });
        const coneMat = new T.MeshBasicMaterial({
          color: '#fff4ba',
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          side: T.DoubleSide,
        });
        const lanternMat = new T.MeshBasicMaterial({
          color: '#ffefc2',
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        livingDisposables.push(headMat, coneMat, lanternMat);
        // Platform shelter lantern stays fixed at the station.
        const lantern = new T.Mesh(headLightGeo, lanternMat);
        lantern.position.set(bx, bh + 0.43, bz - 0.25);
        lantern.scale.setScalar(1.2);
        living.add(lantern);
        railLights.push({ mat: headMat, lanternMat, phase: seed });

        // Complete red-and-cream railcar gliding in, stopping at platform, and departing.
        const rc = new T.Group();
        const chassis = new T.Mesh(boxGeo, cockpitMat);
        chassis.position.set(0, 0.1, 0);
        chassis.scale.set(0.9, 0.04, 0.26);
        const skirt = new T.Mesh(boxGeo, railRedMat);
        skirt.position.set(0, 0.165, 0);
        skirt.scale.set(1.01, 0.1, 0.33);
        const upper = new T.Mesh(boxGeo, creamMat);
        upper.position.set(0, 0.275, 0);
        upper.scale.set(0.99, 0.13, 0.32);
        const winBand = new T.Mesh(boxGeo, railGlassMat);
        winBand.position.set(0, 0.28, 0);
        winBand.scale.set(0.96, 0.085, 0.332);
        const roof = new T.Mesh(boxGeo, steelLightMat);
        roof.position.set(0, 0.35, 0);
        roof.scale.set(0.97, 0.028, 0.29);
        const roofUnit = new T.Mesh(boxGeo, steelDarkMat);
        roofUnit.position.set(0, 0.38, 0);
        roofUnit.scale.set(0.34, 0.036, 0.16);
        rc.add(chassis, skirt, upper, winBand, roof, roofUnit);
        for (const dx of [-0.22, 0.22]) {
          const door = new T.Mesh(boxGeo, railRedMat);
          door.position.set(dx, 0.215, 0);
          door.scale.set(0.12, 0.2, 0.34);
          rc.add(door);
        }
        for (const side of [-1, 1]) {
          for (const dz of [-0.1, 0.1]) {
            const bulb = new T.Mesh(headLightGeo, headMat);
            bulb.position.set(side * 0.51, 0.18, dz);
            rc.add(bulb);
          }
          const cone = new T.Mesh(railConeGeo, coneMat);
          cone.position.set(side * 0.69, 0.17, 0);
          if (side < 0) cone.rotation.y = Math.PI;
          rc.add(cone);
        }
        rc.position.set(bx + 0.05, bh, bz + 0.23);
        living.add(rc);
        railcars.push({ group: rc, bx: bx + 0.05, by: bh, bz: bz + 0.23, phase: seed, headMat, coneMat });
      } else if (bid === 'solarpark') {
        const g = new T.Group();
        const mat = new T.MeshBasicMaterial({
          color: '#eaf7ff',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: T.DoubleSide,
        });
        livingDisposables.push(mat);
        for (let row = -1; row <= 1; row++) {
          const strip = new T.Mesh(sheenGeo, mat);
          strip.position.set(bx, bh + 0.242, bz + row * 0.39 + 0.029);
          strip.rotation.x = -Math.PI / 2 + 0.56;
          g.add(strip);
        }
        living.add(g);
        solarGlints.push({ mat, group: g, phase: seed, baseZ: 0 });
      } else if (bid === 'insektenhotel') {
        const count = compact ? 2 : 3;
        for (let k = 0; k < count; k++) {
          const bmat = butterflyMats[(idx + k) % butterflyMats.length];
          const bf = new T.Group();
          const left = new T.Mesh(wingTinyGeo, bmat);
          left.position.set(-0.029, 0, 0);
          const right = new T.Mesh(wingTinyGeo, bmat);
          right.position.set(0.029, 0, 0);
          bf.add(left, right);
          bf.scale.setScalar(0.95);
          living.add(bf);
          pollinators.push({
            group: bf,
            left,
            right,
            cx: bx + (k - 1) * 0.22,
            cy: bh + 0.28 + (k % 2) * 0.08,
            cz: bz + 0.34,
            phase: seed + k * 2.1,
            speed: 1.45 + k * 0.28,
          });
        }
      } else if (bid === 'eisvogel_nist') {
        const kf = new T.Group();
        const body = new T.Mesh(fisherBodyGeo, fisherBlueMat);
        const breast = new T.Mesh(fisherBodyGeo, fisherOrangeMat);
        breast.position.set(0, -0.012, 0.015);
        breast.scale.set(0.84, 0.65, 0.72);
        const left = new T.Mesh(fisherWingGeo, fisherBlueMat);
        left.position.set(-0.06, 0.01, 0);
        const right = new T.Mesh(fisherWingGeo, fisherBlueMat);
        right.position.set(0.06, 0.01, 0);
        kf.add(body, breast, left, right);
        living.add(kf);
        kingfishers.push({ group: kf, left, right, px: bx + 0.14, py: bh + 0.72, pz: bz, phase: seed });
      } else if (bid === 'kanuverleih') {
        const c = new T.Group();
        const hull = new T.Mesh(roundGeo, canoeMat);
        hull.scale.set(0.4, 0.075, 0.085);
        hull.rotation.y = 0.25;
        const inner = new T.Mesh(roundGeo, cockpitMat);
        inner.position.set(0, 0.043, 0);
        inner.scale.set(0.25, 0.036, 0.052);
        inner.rotation.y = 0.25;
        c.add(hull, inner);
        for (const k of [-0.1, 0.1]) {
          const seat = new T.Mesh(boxGeo, creamMat);
          seat.position.set(k, 0.057, -k * 0.25);
          seat.rotation.y = 0.25;
          seat.scale.set(0.02, 0.012, 0.13);
          c.add(seat);
        }
        c.position.set(bx + 0.33, bh + 0.085, bz + 0.47);
        living.add(c);
        bobCanoes.push({ group: c, baseY: bh + 0.085, phase: seed });

        // Launch a paddling tour canoe drifting calmly along nearby river tiles.
        if (routePoints.length > 8) {
          let bestIdx = 0;
          let bestDist = Infinity;
          routePoints.forEach(([rx, rz], ri) => {
            const d = Math.hypot(rx - bx, rz - bz);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = ri;
            }
          });
          if (bestDist < 5) {
            const tc = c.clone();
            tc.scale.setScalar(0.88);
            living.add(tc);
            tourCanoes.push({
              group: tc,
              startIdx: bestIdx,
              span: Math.min(8, routePoints.length - 2),
              phase: seed * 0.37,
              speed: 0.045,
            });
          }
        }
      } else if (bid === 'extensive_weide') {
        const offsets: [number, number, boolean][] = [
          [-0.35, -0.27, true],
          [0, 0.14, false],
          [0.35, 0.14, false],
        ];
        offsets.forEach(([ox, oz, brown], k) => {
          const body = new T.Group();
          body.position.set(bx + ox, bh + 0.17, bz + oz);
          const torso = new T.Mesh(cowBodyGeo, brown ? cowBrownMat : cowCreamMat);
          body.add(torso);
          if (!brown) {
            const spot = new T.Mesh(boxGeo, cowSpotMat);
            spot.position.set(-0.04, 0.03, 0.01);
            spot.scale.set(0.11, 0.12, 0.156);
            body.add(spot);
          }
          const headPivot = new T.Group();
          headPivot.position.set(0.15, 0.05, 0.03);
          const headMesh = new T.Mesh(cowHeadGeo, cowSpotMat);
          headMesh.position.set(0.02, -0.01, 0);
          headPivot.add(headMesh);
          body.add(headPivot);
          body.rotation.y = k * 0.8 - 0.5;
          living.add(body);
          grazingCows.push({ head: headPivot, body, phase: seed + k * 2.3, speed: 0.72 + k * 0.18 });
        });
      } else if (bid === 'intensiv_farm') {
        if (season === 1 || drought) {
          // Irrigation jets curving out over the crops, far fewer once the farm drips.
          const drip = operatingLevel(t) >= 3;
          const jets = working(t) ? (drip ? (compact ? 1 : 3) : compact ? 3 : 6) : 0;
          for (let k = 0; k < jets; k++) {
            const smat = new T.MeshBasicMaterial({
              color: '#c4ecff',
              transparent: true,
              opacity: 0,
              depthWrite: false,
            });
            livingDisposables.push(smat);
            const drop = new T.Mesh(dropGeo, smat);
            // Large enough to read against ripe, pale crops.
            drop.scale.setScalar(1.4);
            living.add(drop);
            sprinklers.push({
              mesh: drop,
              mat: smat,
              bx: bx - 0.25,
              by: bh + 0.14,
              bz: bz + 0.1,
              angle: (k * Math.PI * 2) / jets,
              phase: (seed + k * 0.19) % 1,
            });
          }
        } else if (season === 0 || season === 2) {
          // Subtle brownish nutrient runoff streak drifting toward nearest water neighbor in wet seasons.
          const wetNb = neighbors(grid, t.x, t.y).find((nb) => nb.terrain === 'Water');
          if (wetNb) {
            const [nx, nz] = center(wetNb.x, wetNb.y);
            for (let k = 0; k < 2; k++) {
              const rmat = new T.MeshBasicMaterial({
                color: '#9c7d4d',
                transparent: true,
                opacity: 0,
                depthWrite: false,
              });
              livingDisposables.push(rmat);
              const dm = new T.Mesh(dropGeo, rmat);
              dm.scale.set(1.8, 0.5, 1.8);
              living.add(dm);
              runoffDrops.push({
                mesh: dm,
                mat: rmat,
                ax: bx,
                ay: bh + 0.06,
                az: bz,
                bx: nx,
                by: level(wetNb) + 0.04,
                bz: nz,
                phase: (seed + k * 0.5) % 1,
              });
            }
          }
        }
      } else if (bid === 'auenwald') {
        const count = compact ? 2 : 4;
        for (let k = 0; k < count; k++) {
          const isLeaf = season === 2;
          const mat = isLeaf
            ? leafMats[(idx + k) % leafMats.length]
            : new T.MeshBasicMaterial({
                color: season === 3 ? '#f5fbff' : '#e6f5ee',
                transparent: true,
                opacity: 0,
                depthWrite: false,
              });
          if (!isLeaf) livingDisposables.push(mat);
          const mesh = new T.Mesh(isLeaf ? leafGeo : puffTinyGeo, mat);
          living.add(mesh);
          seasonMotes.push({
            mesh,
            mat,
            bx: bx + Math.sin(seed + k * 2.1) * 0.42,
            by: bh + (season === 0 ? 0.25 : 0.72 + (k % 2) * 0.16),
            bz: bz + Math.cos(seed + k * 2.1) * 0.36,
            phase: (seed + k / count) % 1,
            speed: isLeaf ? 0.26 : season === 3 ? 0.22 : 0.14,
            fall: season === 0 ? -0.32 : 0.62,
            drift: 0.26,
            maxOpacity: isLeaf ? 0.9 : season === 3 ? 0.7 : 0.3,
            baseScale: isLeaf ? 1.0 : season === 3 ? 0.42 : 1.4,
          });
        }
      } else if (bid === 'lachs_zucht') {
        [
          [-0.31, -0.23],
          [0.31, -0.23],
          [0, 0.32],
        ].forEach(([ox, oz], k) => {
          const bMat = new T.MeshBasicMaterial({
            color: '#e8fcff',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(bMat);
          const ring = new T.Mesh(eddyGeo, bMat);
          ring.position.set(bx + ox, bh + 0.275, bz + oz);
          living.add(ring);
          hatcheryBubbles.push({ mesh: ring, mat: bMat, baseY: bh + 0.275, phase: seed + k * 0.33 });
          for (let f = 0; f < 2; f++) {
            const sm = new T.Mesh(smoltGeo, smoltMat);
            living.add(sm);
            hatcherySmolts.push({
              mesh: sm,
              cx: bx + ox,
              cy: bh + 0.276,
              cz: bz + oz,
              r: 0.12 + f * 0.045,
              phase: seed + k * 1.3 + f * Math.PI,
              speed: (1.5 + f * 0.4) * (k === 1 ? -1 : 1),
            });
          }
        });
      } else if (bid === 'polder' || bid === 'regenbecken') {
        // Never below the bed, whose top lies at 0.055: a low pond is narrower instead.
        const wetLevel = drought ? 0.06 : season === 0 || season === 2 ? 0.072 : season === 3 ? 0.066 : 0.062;
        const wScale = Math.max(
          0.56,
          (season === 0 || season === 2 ? 0.99 : season === 3 ? 0.92 : 0.78) - (drought ? 0.18 : 0),
        );
        // A polder is as full as the storage of its reach; the drought only matters to the rain basin.
        const step = bid === 'polder' ? storeStep(t) : -1;
        if (!step) return;
        const [scale, y] = step > 0 ? POND[step] : [wScale, wetLevel];
        const waterDisk = new T.Mesh(basinGeo, basinMat);
        waterDisk.position.set(bx, bh + y, bz);
        const squash = step > 0 ? 0.88 : 1;
        waterDisk.scale.set(scale, scale, scale * squash);
        living.add(waterDisk);
        basinWaters.push({ mesh: waterDisk, baseY: bh + y, baseScale: scale, squash, phase: seed });
        // Flood attenuation wave rings inside retention basins.
        const wMat = new T.MeshBasicMaterial({
          color: '#b8f8ff',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        livingDisposables.push(wMat);
        const wMesh = new T.Mesh(eddyGeo, wMat);
        wMesh.position.set(bx, bh + y + 0.008, bz);
        living.add(wMesh);
        riverEddies.push({
          mesh: wMesh,
          mat: wMat,
          phase: seed % 1,
          speed: 0.34,
          maxScale: step > 0 ? 5.2 * scale : 5.2,
          peakOpacity: 0.48,
        });
        // Overflow foam plume on regenbecken in wet seasons.
        if (bid === 'regenbecken' && (season === 0 || season === 2)) {
          const smat = new T.MeshBasicMaterial({
            color: '#e8fbff',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(smat);
          const smesh = new T.Mesh(puffTinyGeo, smat);
          living.add(smesh);
          wheelSprays.push({
            mesh: smesh,
            mat: smat,
            bx: bx + 0.56,
            by: bh + 0.09,
            bz: bz + 0.1,
            phase: seed % 1,
            speed: 0.65,
          });
        }
      } else if (bid === 'totholz' || bid === 'kiesbett' || bid === 'ufer_entfesselung') {
        const count = compact ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const eMat = new T.MeshBasicMaterial({
            color: bid === 'totholz' ? '#e8fbff' : '#fff7dc',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(eMat);
          const eMesh = new T.Mesh(eddyGeo, eMat);
          eMesh.position.set(bx + (k ? 0.28 : -0.22), bh + 0.095, bz + (k ? -0.18 : 0.2));
          living.add(eMesh);
          riverEddies.push({
            mesh: eMesh,
            mat: eMat,
            phase: (seed + k * 0.5) % 1,
            speed: bid === 'totholz' ? 0.48 : 0.38,
            maxScale: bid === 'totholz' ? 2.4 : 1.9,
            peakOpacity: bid === 'totholz' ? 0.62 : 0.45,
          });
        }
      } else if (bid === 'altarm') {
        for (let p = 0; p < 2; p++) {
          const pad = new T.Mesh(poolPadGeo, poolPadMat);
          pad.position.set(bx + 0.24 - p * 0.26, bh + 0.082, bz + 0.18 - p * 0.28);
          pad.scale.setScalar(0.9 + p * 0.22);
          living.add(pad);
          lilyPads.push({ mesh: pad, baseY: bh + 0.082, phase: seed + p * 1.4 });
        }
        const df = new T.Group();
        const db = new T.Mesh(dragonBodyGeo, dragonMat);
        const dl = new T.Mesh(dragonWingGeo, whiteMat);
        dl.position.set(-0.048, 0.006, 0.01);
        const dr = new T.Mesh(dragonWingGeo, whiteMat);
        dr.position.set(0.048, 0.006, 0.01);
        df.add(db, dl, dr);
        living.add(df);
        dragonflies.push({ group: df, left: dl, right: dr, cx: bx + 0.1, cy: bh + 0.36, cz: bz + 0.06, phase: seed });
      } else if (bid === 'deichrueck') {
        for (let r = -2; r <= 2; r++) {
          const reed = new T.Mesh(reedGeo, r % 2 ? reedGoldMat : reedGreenMat);
          reed.position.set(bx - 0.18 + r * 0.11, bh + 0.03, bz + 0.44 + (r % 2) * 0.06);
          reed.rotation.z = r * 0.08;
          living.add(reed);
          swayingReeds.push({ mesh: reed, phase: seed + r * 0.7, baseTilt: r * 0.08 });
        }
        const wMat = new T.MeshBasicMaterial({
          color: '#b4f0f7',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        livingDisposables.push(wMat);
        const puddle = new T.Mesh(eddyGeo, wMat);
        puddle.position.set(bx + 0.16, bh + 0.04, bz - 0.1);
        living.add(puddle);
        riverEddies.push({ mesh: puddle, mat: wMat, phase: seed % 1, speed: 0.25, maxScale: 3.4, peakOpacity: 0.38 });
      }
    });

    // 6d. Ecosystem synergies: connected alluvial/beaver mist + summer field moisture, and salmon corridor shimmer.
    const greenHubs = builtTiles.filter((t) => t.buildingId === 'auenwald' || t.buildingId === 'biber_station');
    if (greenHubs.length >= 2 && season === 1) {
      const lushMat = new T.MeshBasicMaterial({
        color: '#67be5b',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      livingDisposables.push(lushMat);
      const seenFields = new Set<string>();
      greenHubs.forEach((gh) => {
        neighbors(grid, gh.x, gh.y).forEach((nb) => {
          if (nb.terrain !== 'Acker' || nb.buildingId) return;
          const key = `${nb.x},${nb.y}`;
          if (seenFields.has(key)) return;
          seenFields.add(key);
          const [fx, fz] = center(nb.x, nb.y);
          const aura = new T.Mesh(basinGeo, lushMat);
          aura.position.set(fx, level(nb) + 0.055, fz);
          aura.scale.setScalar(1.06);
          living.add(aura);
        });
      });
    }

    if (drought) {
      // Subtle warm dust & heat-shimmer motes drifting above unbuffered farmland during Sommerdürre.
      const dryFields = allTiles
        .filter((t) => t.terrain === 'Acker' && !t.buildingId && (t.impound ?? 0) < 35)
        .slice(0, compact ? 5 : 10);
      dryFields.forEach((f, i) => {
        const [fx, fz] = center(f.x, f.y);
        const fh = level(f);
        const dmMat = new T.MeshBasicMaterial({
          color: '#e8cfa0',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        livingDisposables.push(dmMat);
        const dm = new T.Mesh(puffTinyGeo, dmMat);
        living.add(dm);
        seasonMotes.push({
          mesh: dm,
          mat: dmMat,
          bx: fx,
          by: fh + 0.18,
          bz: fz,
          phase: (i * 0.37) % 1,
          speed: 0.21,
          fall: -0.34,
          drift: 0.32,
          maxOpacity: 0.34,
          baseScale: 1.15,
        });
      });
    }

    const passageChainCount = builtTiles.filter((t) =>
      ['fischpass', 'sohlgleite', 'lachs_zucht'].includes(t.buildingId ?? ''),
    ).length;
    if (passageChainCount >= 2 && routePoints.length > 6) {
      const glintCount = compact ? 6 : 12;
      for (let i = 0; i < glintCount; i++) {
        const gMat = new T.MeshBasicMaterial({
          color: livingOpts?.salmonHome ? '#d4fff5' : '#9be8f2',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        livingDisposables.push(gMat);
        const gm = new T.Mesh(eddyGeo, gMat);
        gm.scale.setScalar(1.6);
        living.add(gm);
        corridorGlints.push({
          mesh: gm,
          mat: gMat,
          offset: i / glintCount,
          speed: livingOpts?.salmonHome ? 0.036 : 0.025,
        });
      }
    }

    // 6c. Cozy hearth smoke rising from town chimneys in autumn and winter.
    if (season >= 2) {
      const towns = allTiles
        .filter((t) => t.terrain === 'Siedlung' && !t.buildingId)
        .sort((a, b) => Number(!!placeAt(b.x, b.y)?.major) - Number(!!placeAt(a.x, a.y)?.major))
        .slice(0, compact ? 5 : 9);
      towns.forEach((t, i) => {
        const [tx, tz] = center(t.x, t.y);
        const th = level(t);
        for (let k = 0; k < 2; k++) {
          const smat = new T.MeshBasicMaterial({
            color: winter ? '#f8fbff' : '#ece7de',
            transparent: true,
            opacity: 0,
            depthWrite: false,
          });
          livingDisposables.push(smat);
          const smesh = new T.Mesh(puffTinyGeo, smat);
          living.add(smesh);
          smokePuffs.push({
            mesh: smesh,
            mat: smat,
            bx: tx + 0.36,
            by: th + 0.56,
            bz: tz + 0.16,
            phase: (i * 0.27 + k * 0.5) % 1,
            speed: 0.19,
            rise: 0.68,
            spread: 1.8,
            driftX: 0.3,
            baseScale: 0.62,
            maxOpacity: winter ? 0.46 : 0.32,
          });
        }
      });
    }

    // Floating markers and the rowboat follow the reservoir level.
    const buoyGeo = new T.SphereGeometry(0.055, 8, 8);
    const buoyMat = new T.MeshStandardMaterial({ color: '#f2b824', roughness: 0.45 });
    const boatHullGeo = new T.BoxGeometry(0.16, 0.06, 0.34);
    const boatTrimGeo = new T.BoxGeometry(0.12, 0.03, 0.06);
    const boatHullMat = new T.MeshStandardMaterial({ color: '#8f4d2e', roughness: 0.72 });
    const boatTrimMat = new T.MeshStandardMaterial({ color: '#efe6d0', roughness: 0.65 });
    livingDisposables.push(buoyGeo, buoyMat, boatHullGeo, boatTrimGeo, boatHullMat, boatTrimMat);
    for (let i = 0; i < 7; i++) {
      const u = (i - 3) / 3;
      const bm = new T.Mesh(buoyGeo, buoyMat);
      bm.position.z = damZ + 0.96 + Math.abs(u) * 0.19;
      living.add(bm);
      damBuoys.push(bm);
    }
    const rowboat = new T.Group();
    const hull = new T.Mesh(boatHullGeo, boatHullMat);
    const bench = new T.Mesh(boatTrimGeo, boatTrimMat);
    bench.position.set(0, 0.032, 0.01);
    rowboat.add(hull, bench);
    rowboat.position.set(damX - 0.25, lakeHeight() + 0.042, damZ + 1.55);
    rowboat.rotation.y = 0.55;
    living.add(rowboat);


    // V-shaped foam wakes trailing north downstream behind historic stone arch bridges.
    const bridgeWakes: { mesh: T.Mesh; mat: T.MeshBasicMaterial; row: number; bz: number; phase: number }[] = [];
    const wakeGeo = new T.PlaneGeometry(0.14, 0.72).rotateX(-Math.PI / 2);
    livingDisposables.push(wakeGeo);
    for (const [bxTile, byTile] of [
      [15, 16],
      [8, 7],
      [2, 2],
      [15, 21],
      [15, 31],
    ]) {
      const bt = grid[byTile]?.[bxTile];
      if (!bt || bt.terrain !== 'Water' || bt.buildingId) continue;
      const [bx, bz] = center(bxTile, byTile);
      for (const side of [-1, 1]) {
        const wMat = new T.MeshBasicMaterial({
          color: '#e5f6fa',
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        });
        livingDisposables.push(wMat);
        const wm = new T.Mesh(wakeGeo, wMat);
        wm.position.set(bx + side * 0.28, 0.032 + riverHeight(byTile), bz - 0.56);
        wm.rotation.y = side * -0.28;
        wm.renderOrder = 2;
        living.add(wm);
        bridgeWakes.push({ mesh: wm, mat: wMat, row: byTile, bz: bz - 0.56, phase: bxTile * 0.3 + side });
      }
    }

    function animate(seconds: number) {
      for (const bw of bridgeWakes) {
        const pulse = 0.5 + 0.5 * Math.sin(seconds * 2.1 + bw.phase);
        bw.mesh.position.y = 0.032 + riverHeight(bw.row);
        bw.mesh.position.z = bw.bz - pulse * 0.14;
        bw.mesh.scale.set(0.85 + pulse * 0.25, 1, 0.9 + pulse * 0.28);
        bw.mat.opacity = 0.16 + pulse * 0.22;
      }
      for (const p of plumes) {
        const t = (seconds * p.speed + p.phase) % 1;
        const drift = t * (mode === 'Vollbetrieb' ? 0.58 : 0.32);
        const baseY = level(grid[FACTORY.y][FACTORY.x]) + 1.1;
        p.mesh.position.set(
          p.baseX + drift + Math.sin(seconds * 1.4 + p.phase * 6) * 0.04,
          baseY + t * 0.92,
          p.baseZ - drift * 0.35,
        );
        p.mesh.scale.setScalar(0.55 + t * 1.65);
      }
      for (const b of birds) {
        const a = seconds * b.speed + b.phase;
        const nx = b.cx + Math.cos(a) * b.rx;
        const nz = b.cz + Math.sin(a) * b.rz;
        const dx = -Math.sin(a) * b.rx * b.speed;
        const dz = Math.cos(a) * b.rz * b.speed;
        b.group.position.set(nx, b.y + Math.sin(seconds * 1.2 + b.phase) * 0.09, nz);
        b.group.rotation.y = Math.atan2(dx, dz);
        const flap = Math.sin(seconds * 7.5 + b.phase * 3) * 0.42;
        b.left.rotation.z = flap;
        b.right.rotation.z = -flap;
      }
      for (const r of ripples) {
        const t = (seconds * r.speed + r.phase) % 1;
        r.mesh.scale.setScalar(0.35 + t * r.maxScale);
        r.mat.opacity = Math.sin(t * Math.PI) * 0.48 * (1 - t * 0.5);
      }
      for (const p of pools) {
        const breath = Math.sin(seconds * 1.25 + p.phase);
        const yOff = breath * p.amplitude;
        p.mesh.position.y = p.baseY + yOff;
        p.core.position.y = p.baseY + 0.002 + yOff;
        p.ring.position.y = p.baseY + 0.005 + yOff;
        const s = p.baseScale * (1 + breath * 0.045);
        p.mesh.scale.setScalar(s);
        p.core.scale.setScalar(s * (0.98 + breath * 0.03));
        p.ring.scale.setScalar(s * (1.01 + (breath + 1) * 0.04));
        p.ringMat.opacity = 0.4 + (breath + 1) * 0.16;
      }
      for (const w of backwaterWaves) {
        const t = (seconds * w.speed + w.phase) % 1;
        const ease = 1 - (1 - t) * (1 - t);
        w.mesh.position.y = w.baseY + Math.sin(t * Math.PI) * 0.008;
        w.mesh.scale.setScalar(w.minScale + (w.maxScale - w.minScale) * ease);
        w.mat.opacity = Math.sin(t * Math.PI) * (1 - t * 0.45) * w.peakOpacity;
      }
      for (const fl of backwaterFlows) {
        const t = (seconds * fl.speed + fl.phase) % 1;
        const ease = t;
        fl.mesh.position.set(
          fl.ax + (fl.bx - fl.ax) * ease,
          fl.ay + (fl.by - fl.ay) * ease + Math.sin(ease * Math.PI) * 0.014,
          fl.az + (fl.bz - fl.az) * ease,
        );
        fl.mesh.scale.set(0.85 + Math.sin(ease * Math.PI) * 0.35, 1, 0.7 + ease * 0.55);
        fl.mat.opacity = Math.sin(ease * Math.PI) * 0.62;
      }
      for (const pad of lilyPads) {
        pad.mesh.position.y = pad.baseY + Math.sin(seconds * 1.55 + pad.phase) * 0.009;
        pad.mesh.rotation.z = Math.sin(seconds * 1.1 + pad.phase) * 0.06;
      }
      for (const bv of beaverSwimmers) {
        const a = seconds * bv.speed + bv.phase;
        const nx = bv.cx + Math.cos(a) * bv.rx;
        const nz = bv.cz + Math.sin(a) * bv.rz;
        const dx = -Math.sin(a) * bv.rx;
        const dz = Math.cos(a) * bv.rz;
        bv.group.position.set(nx, bv.cy + Math.sin(seconds * 2.2 + bv.phase) * 0.008, nz);
        bv.group.rotation.y = Math.atan2(dx, dz);
        bv.tail.rotation.x = Math.sin(seconds * 6 + bv.phase) * 0.14;
        const wp = 0.5 + 0.5 * Math.sin(seconds * 3.1 + bv.phase);
        bv.wakeL.scale.set(0.9 + wp * 0.2, 1, 0.8 + wp * 0.35);
        bv.wakeR.scale.set(0.9 + wp * 0.2, 1, 0.8 + wp * 0.35);
        bv.wakeMat.opacity = 0.2 + wp * 0.22;
      }
      for (const fs of fishShadows) {
        const a = seconds * fs.speed + fs.phase;
        const nx = fs.cx + Math.sin(a) * fs.rx;
        const nz = fs.cz + Math.cos(a * 0.85) * fs.rz;
        const dx = Math.cos(a) * fs.rx * fs.speed;
        const dz = -Math.sin(a * 0.85) * fs.rz * fs.speed * 0.85;
        fs.mesh.position.set(nx, fs.y, nz);
        fs.mesh.rotation.y = Math.atan2(dx, dz);
        fs.mat.opacity = fs.baseOpacity * (0.72 + 0.28 * Math.sin(seconds * 1.4 + fs.phase));
      }
      for (const h of herons) {
        const a = seconds * h.speed + h.phase;
        const nx = h.cx + Math.cos(a) * h.rx;
        const nz = h.cz + Math.sin(a) * h.rz;
        const dx = -Math.sin(a) * h.rx * h.speed;
        const dz = Math.cos(a) * h.rz * h.speed;
        h.group.position.set(nx, h.y + Math.sin(seconds * 0.75 + h.phase) * 0.12, nz);
        h.group.rotation.y = Math.atan2(dx, dz);
        const flap = Math.sin(seconds * 2.4 + h.phase * 2) * 0.34;
        h.left.rotation.z = flap;
        h.right.rotation.z = -flap;
      }
      // Upstream Atlantic salmon migration along the Rur spline (north -> south).
      if (salmonRun.length && routePoints.length > 4) {
        const span = livingOpts?.salmonHome ? 1 : 0.45;
        const maxIdx = routePoints.length - 1;
        const startIdx = maxIdx;
        const endIdx = Math.floor(maxIdx * (1 - span));
        for (const f of salmonRun) {
          const progress = (seconds * f.speed + f.offset) % 1;
          const idxF = startIdx + (endIdx - startIdx) * progress;
          const i0 = Math.max(0, Math.min(maxIdx - 1, Math.floor(idxF)));
          const frac = idxF - i0;
          const [ax, az] = routePoints[i0 + 1];
          const [bx, bz] = routePoints[i0];
          const dirX = bx - ax;
          const dirZ = bz - az;
          const len = Math.hypot(dirX, dirZ) || 1;
          const nx = -dirZ / len;
          const nz = dirX / len;
          const px = ax + dirX * (1 - frac) + nx * f.lane;
          const pz = az + dirZ * (1 - frac) + nz * f.lane;

          // Periodic breach arc above the waterline with splash ring on entry/exit.
          const jumpCycle = (seconds * f.jumpFreq + f.jumpPhase) % 1;
          const airborne = jumpCycle < 0.34 ? jumpCycle / 0.34 : -1;
          const y = airborne >= 0 ? -0.02 + Math.sin(airborne * Math.PI) * 0.24 : -0.022;
          const pitch = airborne >= 0 ? -Math.cos(airborne * Math.PI) * 0.72 : 0;

          f.group.position.set(px, y, pz);
          f.group.rotation.set(pitch, Math.atan2(dirX, dirZ), 0, 'YXZ');
          f.group.visible = airborne >= 0 || Math.sin(seconds * 2.5 + f.jumpPhase) > -0.15;
          f.tail.rotation.y = Math.sin(seconds * 13 + f.jumpPhase * 4) * 0.45;

          const splashT =
            jumpCycle >= 0.3 && jumpCycle < 0.62 ? (jumpCycle - 0.3) / 0.32 : -1;
          if (splashT >= 0) {
            f.splash.visible = true;
            f.splash.position.set(px, 0.028, pz);
            f.splash.scale.setScalar(0.55 + splashT * 1.9);
            f.splashMat.opacity = (1 - splashT) * 0.78;
          } else {
            f.splash.visible = false;
          }
        }
      }
      // Leaping salmon/trout right over built fishways, ramps, oxbows, and hatcheries.
      for (const j of passageJumpers) {
        const cycle = (seconds * j.speed + j.phase) % 1;
        const leap = cycle < 0.42 ? cycle / 0.42 : -1;
        if (leap >= 0) {
          const arc = Math.sin(leap * Math.PI);
          const travel = (leap - 0.5) * 0.34;
          const fx = j.x + Math.sin(j.yaw) * travel;
          const fz = j.z + Math.cos(j.yaw) * travel;
          j.group.visible = true;
          j.group.position.set(fx, j.baseY + 0.035 + arc * 0.3, fz);
          j.group.rotation.set(-Math.cos(leap * Math.PI) * 0.85, j.yaw, 0, 'YXZ');
          j.tail.rotation.y = Math.sin(seconds * 16 + j.phase * 9) * 0.5;
        } else {
          j.group.visible = false;
        }
        const splashT = cycle >= 0.38 && cycle < 0.82 ? (cycle - 0.38) / 0.44 : -1;
        if (splashT >= 0) {
          const sx = j.x + Math.sin(j.yaw) * 0.17;
          const sz = j.z + Math.cos(j.yaw) * 0.17;
          j.splash.visible = true;
          j.splash.position.set(sx, j.baseY + 0.045, sz);
          j.splash.scale.setScalar(0.55 + splashT * 2.15);
          j.splashMat.opacity = (1 - splashT) * 0.82;
        } else {
          j.splash.visible = false;
        }
      }
      // Building animations (wind turbines, waterwheels, clarifiers, flags, fire, lights, pollinators).
      for (const w of turbines) {
        w.rotor.rotation.z = -(seconds * w.speed + w.phase);
      }
      for (const wh of wheels) {
        if (wh.speed !== 0) wh.group.rotation.x = seconds * wh.speed + wh.phase;
      }
      for (const sp of wheelSprays) {
        const t = (seconds * sp.speed + sp.phase) % 1;
        sp.mesh.position.set(sp.bx + Math.sin(t * Math.PI) * 0.03, sp.by + t * 0.11, sp.bz + t * 0.22);
        sp.mesh.scale.setScalar(0.55 + t * 1.15);
        sp.mat.opacity = Math.sin(t * Math.PI) * 0.56;
      }
      for (const sc of scrapers) {
        sc.group.rotation.y = seconds * sc.speed + sc.phase;
      }
      for (const fl of flags) {
        fl.mesh.rotation.y = 0.2 + Math.sin(seconds * 1.45 + fl.phase) * 0.22;
        const pos = fl.mesh.geometry.attributes.position as T.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const bx = fl.base[i * 3];
          const by = fl.base[i * 3 + 1];
          const factor = bx / 0.19;
          pos.setZ(i, Math.sin(seconds * fl.speed * 1.7 + fl.phase - factor * 4.5 + by * 6) * 0.028 * factor);
        }
        pos.needsUpdate = true;
      }
      for (const fm of flames) {
        const flicker = Math.sin(seconds * 14 + fm.phase * 5) * 0.14 + Math.cos(seconds * 23 + fm.phase * 3) * 0.09;
        fm.outer.scale.set(1 - flicker * 0.35, 0.94 + flicker, 1 - flicker * 0.35);
        fm.outer.rotation.z = Math.sin(seconds * 9 + fm.phase) * 0.16;
        fm.inner.scale.set(0.56, 0.72 + flicker * 0.85, 0.56);
        fm.inner.rotation.z = -Math.sin(seconds * 11 + fm.phase) * 0.12;
      }
      for (const sm of smokePuffs) {
        const t = (seconds * sm.speed + sm.phase) % 1;
        sm.mesh.position.set(
          sm.bx + t * sm.driftX + Math.sin(seconds * 1.6 + sm.phase * 8) * 0.035,
          sm.by + t * sm.rise,
          sm.bz - t * sm.driftX * 0.4,
        );
        sm.mesh.scale.setScalar(sm.baseScale + t * sm.spread);
        sm.mat.opacity = Math.sin(t * Math.PI) * sm.maxOpacity;
      }
      for (const rl of railLights) {
        const pulse = 0.72 + Math.sin(seconds * 2.8 + rl.phase) * 0.24;
        rl.mat.opacity = pulse;
        rl.lanternMat.opacity = 0.58 + Math.sin(seconds * 1.9 + rl.phase * 1.7) * 0.22;
      }
      for (const sg of solarGlints) {
        const sweep = (seconds * 0.22 + sg.phase * 0.31) % 1;
        sg.mat.opacity = Math.max(0, Math.sin(sweep * Math.PI * 2 - 1.1)) * solarSeasonPeak;
      }
      for (const po of pollinators) {
        const a = seconds * po.speed + po.phase;
        po.group.position.set(
          po.cx + Math.sin(a) * 0.19,
          po.cy + Math.sin(a * 2.3) * 0.055,
          po.cz + Math.sin(a * 2) * 0.09,
        );
        po.group.rotation.y = Math.atan2(Math.cos(a) * 0.19, Math.cos(a * 2) * 0.18);
        const flap = Math.sin(seconds * 22 + po.phase * 5) * 0.85;
        po.left.rotation.z = flap;
        po.right.rotation.z = -flap;
      }
      for (const kf of kingfishers) {
        const cycle = (seconds * 0.24 + kf.phase) % 1;
        if (cycle < 0.48) {
          kf.group.position.set(kf.px, kf.py, kf.pz);
          kf.group.rotation.set(0, Math.sin(seconds * 1.1 + kf.phase) * 0.35, 0);
          kf.left.rotation.z = -0.5;
          kf.right.rotation.z = 0.5;
        } else {
          const u = (cycle - 0.48) / 0.52;
          const a = u * Math.PI * 2;
          const r = Math.sin(u * Math.PI) * 0.55;
          const nx = kf.px + Math.sin(a) * r;
          const nz = kf.pz + (1 - Math.cos(a)) * 0.42 * r;
          const ny = kf.py + Math.sin(u * Math.PI) * 0.22;
          kf.group.position.set(nx, ny, nz);
          kf.group.rotation.set(0, a + Math.PI / 2, 0);
          const flap = Math.sin(seconds * 26 + kf.phase * 4) * 0.72;
          kf.left.rotation.z = flap;
          kf.right.rotation.z = -flap;
        }
      }
      for (const bc of bobCanoes) {
        bc.group.position.y = bc.baseY + Math.sin(seconds * 1.9 + bc.phase) * 0.014;
        bc.group.rotation.z = Math.sin(seconds * 1.45 + bc.phase * 1.3) * 0.045;
        bc.group.rotation.x = Math.cos(seconds * 1.15 + bc.phase) * 0.025;
      }
      for (const cw of grazingCows) {
        cw.head.rotation.z = -0.42 + Math.sin(seconds * cw.speed + cw.phase) * 0.26;
      }
      for (const sp of sprinklers) {
        const t = (seconds * 0.85 + sp.phase) % 1;
        const dist = t * 0.48;
        sp.mesh.position.set(
          sp.bx + Math.cos(sp.angle + seconds * 0.5) * dist,
          sp.by + Math.sin(t * Math.PI) * 0.26,
          sp.bz + Math.sin(sp.angle + seconds * 0.5) * dist,
        );
        sp.mat.opacity = Math.sin(t * Math.PI) * 0.78;
      }
      for (const rd of runoffDrops) {
        const t = (seconds * 0.25 + rd.phase) % 1;
        rd.mesh.position.set(
          rd.ax + (rd.bx - rd.ax) * t,
          rd.ay + (rd.by - rd.ay) * t,
          rd.az + (rd.bz - rd.az) * t,
        );
        rd.mat.opacity = Math.sin(t * Math.PI) * 0.42;
      }
      for (const mt of seasonMotes) {
        const t = (seconds * mt.speed + mt.phase) % 1;
        mt.mesh.position.set(
          mt.bx + Math.sin(seconds * 1.8 + mt.phase * 7) * mt.drift * t,
          mt.by - t * mt.fall,
          mt.bz + Math.cos(seconds * 1.4 + mt.phase * 5) * mt.drift * 0.6 * t,
        );
        mt.mesh.scale.setScalar(mt.baseScale * (season === 0 ? 0.8 + t * 0.7 : 1));
        mt.mesh.rotation.z = seconds * 2 + mt.phase * 4;
        mt.mat.opacity = Math.sin(t * Math.PI) * mt.maxOpacity;
      }
      for (const hb of hatcheryBubbles) {
        const t = (seconds * 0.85 + hb.phase) % 1;
        hb.mesh.position.y = hb.baseY + t * 0.015;
        hb.mesh.scale.setScalar(0.35 + t * 1.8);
        hb.mat.opacity = Math.sin(t * Math.PI) * 0.62;
      }
      for (const hs of hatcherySmolts) {
        const a = seconds * hs.speed + hs.phase;
        hs.mesh.position.set(hs.cx + Math.cos(a) * hs.r, hs.cy, hs.cz + Math.sin(a) * hs.r);
        hs.mesh.rotation.y = Math.atan2(-Math.sin(a) * hs.speed, Math.cos(a) * hs.speed);
      }
      for (const bw of basinWaters) {
        const wave = Math.sin(seconds * 1.4 + bw.phase);
        bw.mesh.position.y = bw.baseY + wave * 0.003;
        bw.mesh.scale.setScalar(bw.baseScale * (1 + wave * 0.025));
        bw.mesh.scale.z *= bw.squash;
      }
      for (const ed of riverEddies) {
        const t = (seconds * ed.speed + ed.phase) % 1;
        ed.mesh.scale.setScalar(0.4 + t * ed.maxScale);
        ed.mat.opacity = Math.sin(t * Math.PI) * ed.peakOpacity;
      }
      for (const df of dragonflies) {
        const a = seconds * 2.2 + df.phase;
        df.group.position.set(
          df.cx + Math.sin(a) * 0.28,
          df.cy + Math.sin(a * 3.1) * 0.06,
          df.cz + Math.sin(a * 2) * 0.16,
        );
        df.group.rotation.y = Math.atan2(Math.cos(a) * 0.28, Math.cos(a * 2) * 0.32);
        const flap = Math.sin(seconds * 34 + df.phase) * 0.55;
        df.left.rotation.z = flap;
        df.right.rotation.z = -flap;
      }
      for (const sr of swayingReeds) {
        sr.mesh.rotation.z = sr.baseTilt + Math.sin(seconds * 1.9 + sr.phase) * 0.13;
      }
      for (const rc of railcars) {
        // Keep railcar centered at platform when seconds === 0 (reduced-motion / initial frame).
        const cycle = seconds === 0 ? 0 : (seconds * 0.095 + rc.phase * 0.03) % 1;
        let offset = 0;
        let moving = false;
        if (cycle < 0.36) {
          offset = 0; // Stopped at platform.
        } else if (cycle < 0.66) {
          const u = (cycle - 0.36) / 0.3;
          offset = u * u * 1.95; // Accelerating departure.
          moving = true;
        } else {
          const u = (cycle - 0.66) / 0.34;
          const ease = 1 - (1 - u) * (1 - u);
          offset = -1.95 + ease * 1.95; // Smooth arrival.
          moving = true;
        }
        rc.group.position.set(rc.bx + offset, rc.by, rc.bz);
        rc.group.visible = Math.abs(offset) < 1.55;
        rc.coneMat.opacity = rc.group.visible ? (moving ? 0.26 : 0.16) : 0;
      }
      if (tourCanoes.length && routePoints.length > 4) {
        for (const tc of tourCanoes) {
          const progress = (seconds * tc.speed + tc.phase) % 1;
          const back = Math.sin(progress * Math.PI);
          const idxF = Math.max(0, Math.min(routePoints.length - 2, tc.startIdx - back * tc.span));
          const i0 = Math.floor(idxF);
          const frac = idxF - i0;
          const [ax, az] = routePoints[i0];
          const [bx, bz] = routePoints[i0 + 1];
          tc.group.position.set(
            ax + (bx - ax) * frac,
            0.038 + Math.sin(seconds * 2.4 + tc.phase) * 0.009,
            az + (bz - az) * frac,
          );
          tc.group.rotation.y = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
          tc.group.rotation.z = Math.sin(seconds * 2.1 + tc.phase) * 0.04;
        }
      }
      for (const vs of visitors) {
        const stroll = Math.sin(seconds * vs.speed + vs.phase) * vs.span;
        vs.mesh.position.set(
          vs.bx + stroll,
          vs.by + Math.abs(Math.sin(seconds * 6 + vs.phase)) * 0.012,
          vs.bz,
        );
      }
      for (const cw of cleanWashes) {
        cw.mat.opacity = 0.18 + Math.sin(seconds * 1.4 + cw.phase) * 0.08;
      }
      if (corridorGlints.length && routePoints.length > 4) {
        const maxIdx = routePoints.length - 1;
        for (const cg of corridorGlints) {
          const t = (seconds * cg.speed + cg.offset) % 1;
          const idxF = maxIdx * (1 - t);
          const i0 = Math.max(0, Math.min(maxIdx - 1, Math.floor(idxF)));
          const frac = idxF - i0;
          const [ax, az] = routePoints[i0 + 1];
          const [bx, bz] = routePoints[i0];
          cg.mesh.position.set(ax + (bx - ax) * frac, 0.032, az + (bz - az) * frac);
          cg.mat.opacity = Math.sin(t * Math.PI) * (livingOpts?.salmonHome ? 0.42 : 0.28);
        }
      }
      for (const m of riverMists) {
        const drift = Math.sin(seconds * m.speed + m.phase) * 0.45;
        m.mesh.position.set(m.cx + drift, m.y + Math.sin(seconds * 0.4 + m.phase) * 0.03, m.cz + drift * 0.35);
        m.mat.opacity = m.baseOpacity * (0.72 + 0.28 * Math.sin(seconds * 0.55 + m.phase));
      }
      for (const rr of rainRipples) {
        const t = (seconds * rr.speed + rr.phase) % 1;
        rr.mesh.scale.setScalar(0.35 + t * 1.9);
        rr.mat.opacity = Math.sin(t * Math.PI) * 0.42 * (1 - t * 0.4);
      }
      for (const rs of rainStreaks) {
        const t = (seconds * rs.speed + rs.phase) % 1;
        const y = 3.2 - t * 3.1;
        rs.mesh.position.set(rs.bx - t * 0.55, y, rs.bz);
      }
      for (const dh of droughtHaze) {
        const shimmer = Math.sin(seconds * dh.speed + dh.phase);
        dh.mesh.position.set(dh.cx + shimmer * 0.06, dh.y, dh.cz + Math.cos(seconds * dh.speed * 0.8 + dh.phase) * 0.04);
        dh.mat.opacity = dh.baseOpacity * (0.78 + 0.22 * shimmer);
      }
      rowboat.position.y = lakeHeight() + .04 + Math.sin(seconds * 1.9 + 2.1) * .013;
      rowboat.rotation.z = Math.sin(seconds * 1.45) * .045;
      for (let i = 0; i < damBuoys.length; i++) {
        const buoy = damBuoys[i];
        buoy.position.x = damX - .49 + (i - 3) / 3 * (1.07 + dam.z * .91);
        buoy.position.y = lakeHeight() + .028 + Math.sin(seconds * 1.9 + i * .75) * .015;
      }
    }
    return {
      group: living,
      animate,
      dispose() {
        for (const item of livingDisposables) item.dispose();
      },
    };
  }
  /** What the living layer depends on, apart from the look of the tiles. */
  const moodOf = () =>
    [
      mode,
      livingOpts?.salmonHome,
      livingOpts?.wildlife,
      livingOpts?.drought,
      livingOpts?.storm,
      Math.floor((livingOpts?.waterLevel ?? 100) / 10),
      grid.flat().filter((t) => t.terrain === 'Water' && t.wrrl_quality < 3.0).length,
      ...grid.flat().map((t) => t.impound ?? 0),
    ].join();
  let mood = moodOf();
  const structure = damStructure(grain);
  const damGroup = structure.group;
  group.add(damGroup);
  const damState = (): VisualState => grid[DAM.y][DAM.x];
  const damKey = () => `${visualLevel(damState())}:${!!damState().paused}:${wearBand(damState())}`;
  let damUpgradeKey = damKey();
  function makeDamUpgrade() {
    const mesh = measureMesh('dam', false, false, damState(), true);
    mesh.position.set(damX, 0, damZ);
    group.add(mesh);
    return mesh;
  }
  let damUpgrade = premium ? makeDamUpgrade() : undefined;
  const castle = nideggenCastle(grid, winter);
  const paths = rurPaths(grid, winter);
  const lakeProps = reservoirProps(winter);
  group.add(castle.group, paths.group, lakeProps.group);
  const channel = spillway(grain, water.uniforms.time, dam);
  const jets = [-1, 0, 1].map((i) => {
    const jet = i ? channel.clone() : channel;
    jet.position.set(damX + i * .74, 0, damZ);
    group.add(jet);
    return jet;
  });
  let openingAt: number | undefined;
  let previousFill = dam.z;
  let starting = false;
  function showDischarge(seconds: number) {
    // A resumed game or reduced motion shows the fully open, steady state.
    if (starting) {
      openingAt = seconds;
      starting = false;
    }
    const elapsed = seconds === 0 || openingAt === undefined ? Infinity : seconds - openingAt;
    dam.w = livingOpts?.damAction ? T.MathUtils.smoothstep(elapsed, 0, .88) : 0;
    dam.z = T.MathUtils.lerp(previousFill, storage(), T.MathUtils.smoothstep(elapsed, .23, 2.45));
    if (elapsed >= 2.45) openingAt = undefined;
    structure.gates.scale.y = 1 - .63 * dam.w;
    structure.gates.position.y = .39 * dam.w;
    channel.material.uniforms.drop.value = -riverHeight(23);
    for (const jet of jets) jet.visible = dam.w > 0;
  }
  showDischarge(0);

  let alive = premium ? enliven() : undefined;
  if (alive) group.add(alive.group);

  const frustum = new T.Frustum();
  const projection = new T.Matrix4();
  return {
    group,
    water,
    damGroup,
    /**
     * Shows another state of the same valley. Only tiles that look different and their neighbours are rebuilt.
     * Returns the replaced living layer: dispose of it after the next picture, or its shaders get compiled again.
     */
    update(next: TileData[][], nextMode: GameStats['paperFactoryMode'], nextLife = livingOpts) {
      grid = next;
      mode = nextMode;
      if (damUpgrade && damKey() !== damUpgradeKey) {
        group.remove(damUpgrade);
        damUpgrade.geometry.dispose();
        damUpgrade.material.dispose();
        damUpgradeKey = damKey();
        damUpgrade = makeDamUpgrade();
      }
      if (nextLife?.damAction !== livingOpts?.damAction) {
        previousFill = dam.z;
        openingAt = undefined;
        starting = !!nextLife?.damAction;
      }
      livingOpts = nextLife;
      waterDrop = dropOf();
      updateProfile();
      cloudAmt.value = livingOpts?.storm ? 0.24 : livingOpts?.drought ? 0.04 : 0.1;
      valleyMist.value = livingOpts?.storm ? 0.72 : season === 2 || season === 3 ? 0.65 : 0.28;
      if (!starting && openingAt === undefined) dam.z = storage();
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
      if (changed.size) {
        fill(stale);
        fieldMap?.paint(plots, areaOf(patches));
      }
      const past = alive;
      if (!past || (!changed.size && mood === moodOf())) return;
      mood = moodOf();
      alive = enliven();
      group.remove(past.group);
      group.add(alive.group);
      return past;
    },
    animate(seconds: number) {
      windTime.value = seconds;
      showDischarge(seconds);
      lakeProps.animate(seconds, lakeHeight(), dam.w);
      alive?.animate(seconds);
    },
    cull(camera: T.Camera, shadows: boolean) {
      // Off-screen trees can cast visible shadows. Keep them for shadow refreshes.
      if (!shadows) {
        camera.updateMatrixWorld();
        projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projection);
      }
      for (const batch of group.children) {
        if (!(batch instanceof T.InstancedMesh)) continue;
        batch.visible = shadows || frustum.intersectsBox(batch.boundingBox!);
      }
    },
    dispose() {
      for (const child of group.children) {
        if (child instanceof T.InstancedMesh) {
          child.geometry.dispose();
          child.dispose();
        }
      }
      alive?.dispose();
      structure.dispose();
      damUpgrade?.geometry.dispose();
      damUpgrade?.material.dispose();
      castle.dispose();
      paths.dispose();
      lakeProps.dispose();
      channel.geometry.dispose();
      channel.material.dispose();
      matte.dispose();
      ground.dispose();
      groundDepth.dispose();
      contact.dispose();
      fieldMap?.texture.dispose();
      floodWater.dispose();
      lampMat.dispose();
      water.dispose();
    },
  };
}
