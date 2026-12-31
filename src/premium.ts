import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { center, COLS, ROWS, W } from './rurtal';
import type { TileData } from './types';

// A cool river and rich shadows keep the warmer towns and harvest legible.
export const atlasSeasons = [
  {
    map: { grass: '#9fba80', forest: '#477955', field: '#d9b952' },
    crops: [
      ['#d9b952', '#c7a64e'],
      ['#8fa954', '#7c974e'],
      ['#a7815c', '#916d4b'],
      ['#98af62', '#829955'],
    ],
    canopy: '#356549',
  },
  {
    map: { grass: '#79975a', forest: '#325a46', field: '#d3a454' },
    crops: [
      ['#dbad58', '#c59244'],
      ['#c4974b', '#b5843b'],
      ['#708b46', '#607944'],
      ['#dfb869', '#cfa757'],
    ],
    canopy: '#234c3f',
  },
  {
    map: { grass: '#b39b5e', forest: '#a4522b', field: '#93704a' },
    crops: [
      ['#995f37', '#814c32'],
      ['#aa734f', '#926040'],
      ['#888042', '#826634'],
      ['#a1643d', '#885436'],
    ],
    canopy: '#87522c',
  },
  {
    map: { grass: '#dde7ed', forest: '#7c979b', field: '#bdc8ce' },
    crops: [
      ['#c6d5e0', '#acbdcb'],
      ['#dce4ec', '#afa995'],
      ['#dde7ee', '#bdccd8'],
    ],
    canopy: '#889eaa',
  },
];

/** What a tile adds to the field. Every shade is x, z and radius, a canopy also mirrors in the river. */
export type Patch = { tile: TileData; shades: { x: number; z: number; r: number; canopy: boolean }[] };
/** Left, top, right and bottom in world units. */
export type Area = [number, number, number, number];
/** How far the terrain of a tile reaches into its surroundings. */
const REACH = 2.1;
export function areaOf(patches: Patch[]): Area {
  const area: Area = [Infinity, Infinity, -Infinity, -Infinity];
  const include = (x: number, z: number, r: number) => {
    area[0] = Math.min(area[0], x - r);
    area[1] = Math.min(area[1], z - r);
    area[2] = Math.max(area[2], x + r);
    area[3] = Math.max(area[3], z + r);
  };
  for (const { tile, shades } of patches) {
    const [x, z] = center(tile.x, tile.y);
    include(x, z, REACH);
    for (const { x, z, r } of shades) include(x, z, r);
  }
  return area;
}

// A low-resolution field in world space. Land and water contribute smoothly
// across hex boundaries. B and A hold canopy cover and baked contact occlusion.
export function riverField() {
  const scale = 10;
  const width = Math.ceil((COLS + 1) * W * scale);
  const height = Math.ceil((ROWS + 1) * 1.5 * scale);
  const data = new Uint8Array(width * height * 4);
  const texture = new T.DataTexture(data, width, height);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  const uv = new T.Vector4(scale / width, scale / height, (2 * scale) / width, (2 * scale) / height);
  const coverage = new Float32Array(width * height);
  const clarity = new Float32Array(width * height);
  const sum = new Float32Array(width * height);

  /** Paints the whole field, or only the texels of an area. The patches of all tiles are needed for both. */
  function paint(patches: Patch[], area: Area = [-Infinity, -Infinity, Infinity, Infinity]) {
    const texel = (at: number) => (at + 2) * scale - 0.5;
    const left = Math.max(0, Math.ceil(texel(area[0]))),
      top = Math.max(0, Math.ceil(texel(area[1]))),
      right = Math.min(width - 1, Math.floor(texel(area[2]))),
      bottom = Math.min(height - 1, Math.floor(texel(area[3])));
    // These loops visit about a million texels. Products are much faster here than the power operator.
    const stamp = (x: number, z: number, r: number, write: (i: number, near: number) => void) => {
      const cx = texel(x),
        cz = texel(z),
        radius = r * scale;
      const last = Math.min(right, cx + radius);
      for (let j = Math.max(top, Math.ceil(cz - radius)); j <= Math.min(bottom, cz + radius); j++)
        for (let k = Math.max(left, Math.ceil(cx - radius)); k <= last; k++) {
          const d = ((k - cx) * (k - cx) + (j - cz) * (j - cz)) / (radius * radius);
          if (d < 1) write(j * width + k, 1 - d);
        }
    };
    for (let j = top; j <= bottom; j++) {
      const from = j * width + left,
        to = j * width + right + 1;
      for (const values of [coverage, clarity, sum]) values.fill(0, from, to);
      data.fill(0, 4 * from, 4 * to);
    }
    for (const { tile } of patches) {
      const [x, z] = center(tile.x, tile.y);
      const wet = tile.terrain === 'Water';
      const clear = T.MathUtils.clamp((5 - tile.wrrl_quality) / 4, 0, 1);
      stamp(x, z, REACH, (i, near) => {
        const w = near * near * near;
        sum[i] += w;
        if (wet) {
          coverage[i] += w;
          clarity[i] += w * clear;
        }
      });
    }
    for (let j = top; j <= bottom; j++)
      for (let i = j * width + left; i <= j * width + right; i++) {
        data[4 * i] = Math.round((255 * coverage[i]) / (sum[i] || 1));
        data[4 * i + 1] = Math.round((255 * clarity[i]) / (coverage[i] || 1));
      }
    for (const { shades } of patches)
      for (const { x, z, r, canopy } of shades)
        stamp(x, z, r, (i, near) => {
          const k = 4 * i + (canopy ? 2 : 3);
          data[k] = Math.max(data[k], Math.round(255 * (near * near)));
        });
    texture.needsUpdate = true;
  }
  return { texture, uv, paint };
}

// Normal-only ripples keep the waterline aligned with banks and structures.
// The river field estimates depth, not a second render of the scene.
export const premiumWater = (reservoirFragment: string) => `
  varying vec2 p;
  varying vec3 vRiver;
  varying vec3 dA, dB, sight;
  uniform sampler2D uFlow, uField;
  uniform vec4 uFieldUV;
  uniform float time;
  uniform vec3 deep, shallow, canopy;
  #include <fog_pars_fragment>
  ${reservoirFragment}

  vec2 slope(vec2 point, vec2 k, float speed, float amplitude) {
    float phase = dot(k,point) + speed*time;
    float filterWidth = 1. - smoothstep(.75, 2.8, fwidth(phase));
    return k * (amplitude * cos(phase) * filterWidth);
  }

  void main(){
    vec2 uv=p*uFieldUV.xy+uFieldUV.zw;
    vec4 field=texture2D(uField,uv);
    vec3 pair=min(dA,dB);
    float edge=min(pair.x,min(pair.y,pair.z));
    // Blend currents, not clocks: varying speed times absolute time would stretch the texture.
    float speed = smoothstep(.35,1.65,vRiver.y);
    vec2 flow=p+vec2(.021,.119)*time;
    float eddy=texture2D(uFlow,flow*.38).r;
    float lace=mix(texture2D(uFlow,(p+vec2(.01,.06)*time)*1.1).r,
                   texture2D(uFlow,(p+vec2(.035,.31)*time)*1.1).r, speed);
    vec2 bend=p+vec2(.13,.25)*(eddy-.5);
    vec2 wave=slope(bend,vec2(3.2,12.),1.52,.005)
             +slope(bend,vec2(-6.,21.),2.43,.0028)
             +slope(bend,vec2(8.,39.),3.14,.0012);
    wave*=(.56+eddy*.8)*(.7+.6*speed);
    vec3 n=normalize(vec3(-wave.x,1.,-wave.y));
    float ndv=clamp(dot(n,sight),0.,1.);
    float fresnel=.026+.974*pow(1.-ndv,5.);
    float clearWater=smoothstep(.04,.93,field.g);
    float depth=smoothstep(.49,1.04,field.r+.085*(eddy-.5)+.028*wave.y);
    vec3 body=mix(shallow,deep,depth);
    body=mix(body,vec3(.114,.155,.112),.47*(1.-clearWater));
    body*=.79+.39*eddy+.13*lace;
    body+=vec3(.004,.027,.036)*(.45+clearWater);

    // Stationary shingle under a small refraction offset; unresolved grains
    // fade at overview zoom instead of flashing as the camera moves.
    vec2 bed=p+.12*wave;
    vec2 cell=bed*vec2(11.,15.);
    float stone=texture2D(uFlow,(floor(cell)+.5)/32.).r;
    vec2 local=fract(cell)-.5+vec2(.13,-.09)*(stone-.5)*3.;
    float gravel=1.-smoothstep(.24,.48,length(local)+.24*(stone-.5));
    float resolved=1.-smoothstep(.19,.62,length(fwidth(cell)));
    vec3 sand=mix(vec3(.24,.19,.12),vec3(.62,.54,.35),stone);
    float path=(.12+depth*1.7)/max(ndv,.32);
    float transmission=exp(-path*mix(6.,2.8,clearWater));
    vec3 col=mix(body,sand*(.73+.42*gravel*resolved),.59*transmission);
    float caustic=1.-smoothstep(.01,.075,abs(.64*lace+.36*eddy-.52));
    col+=vec3(.13,.16,.12)*transmission*caustic;

    // Mirror the actual canopy footprints toward the observer across the bank.
    vec2 mirror=uv+(vec2(0.,-.66*sight.z)+wave*.59)*uFieldUV.xy;
    float foliage=texture2D(uField,mirror).b;
    vec3 sky=mix(vec3(.35,.52,.62),vec3(.9,.91,.85),eddy);
    col=mix(col,sky,fresnel+.026*lace);
    col=mix(col,canopy,foliage*(.31+.46*sight.z));
    col*=1.-.28*field.a;
    float sediment = clamp(vRiver.z*2.7 + max(0.,vRiver.x)*3.,0.,.78);
    col=mix(col,vec3(.235,.17,.064)*(.5+lace),sediment);
    float foam=(1.-smoothstep(.02,.07,abs(edge-.074-.12*(lace-.5))))*smoothstep(.41,.69,eddy);
    float glint=smoothstep(.094,.169,wave.y)*smoothstep(.43,.66,lace);
    col+=vec3(.92,.92,.78)*(.21*foam+.31*glint);
    gl_FragColor=vec4(reservoir(col,edge,eddy,lace),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

// Blend over the resolved, tone-mapped scene. A vignette needs no colour copy
// or intermediate render target, and the map HUD lives on a separate canvas.
export function createVignettePass() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: { strength: { value: 0.112 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform float strength;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2. - 1.;
        float falloff = smoothstep(.18, 2., dot(p,p));
        gl_FragColor = vec4(.016,.038,.045,strength * falloff);
      }`,
  });
  const quad = new FullScreenQuad(material);
  return {
    render(renderer: T.WebGLRenderer) {
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        quad.render(renderer);
      } finally {
        // Leave the next frame's depth/shadow pass in opaque mode.
        renderer.state.setBlending(T.NoBlending);
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      quad.dispose();
      material.dispose();
    },
  };
}

// Use model-space coordinates for shingles and furrows, world space for
// weathering across adjoining parts. The same mipmapped grain drives roughness.
export function textureModels(material: T.MeshStandardMaterial, grain: T.Texture) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = { value: grain };
    const varyings = `
      varying vec3 vSurface;
      varying vec2 vPattern;
      varying float vKind;
    `;
    shader.vertexShader =
      varyings +
      `
      attribute float surfaceKind;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       vSurface = (instanceMatrix * vec4(position,1.)).xyz;
       vPattern = position.xz + .5;
       vKind = surfaceKind;`,
      );
    shader.fragmentShader =
      varyings +
      'uniform sampler2D uGrain;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
      vec2 grainUV = vSurface.xz + vSurface.y * vec2(.43,.81);
      float patina = texture2D(uGrain, grainUV * 1.77).r - .5;
      float pores = texture2D(uGrain, grainUV * 4.23).r - .5;
      float relief = patina * .36 + pores * .26;
      if (vKind > 3.5) {
        // Standing seams of sheet metal.
        float sheet = vPattern.x * 9.;
        relief = relief*.5 - .2 * smoothstep(.34,.5,abs(fract(sheet)-.5)) * (1.-smoothstep(.2,.6,fwidth(sheet)));
      } else if (vKind > 2.5) {
        // Brick courses. On axis-aligned walls x+z runs along the wall.
        vec2 course = vec2((vSurface.x + vSurface.z) * 15., vSurface.y * 34.);
        vec2 footprint = fwidth(course);
        course.x += mod(floor(course.y),2.)*.5;
        vec2 joint = smoothstep(vec2(.36),vec2(.5),abs(fract(course)-.5)) * (1.-smoothstep(vec2(.2),vec2(.6),footprint));
        relief += .1 - .24 * max(joint.x, joint.y);
      } else if (vKind > 1.5) {
        vec2 tile = vPattern * vec2(5.,8.);
        vec2 footprint = fwidth(tile);
        tile.y += mod(floor(tile.x),2.)*.5;
        vec2 joint = abs(fract(tile)-.5);
        vec2 visible = 1.-smoothstep(vec2(.18),vec2(.55),footprint);
        vec2 seam = smoothstep(vec2(.34),vec2(.5),joint) * visible;
        relief += .08*visible.x - .28*seam.x - .13*seam.y;
        // Each course overlaps the one below, so its lower half catches more light.
        relief += .16 * (abs(fract(tile.x)-.5) - .25) * visible.x;
      } else if (vKind > .5) {
        relief += patina*.76 + pores*.46;
        diffuseColor.rgb *= mix(vec3(.84,.9,.95),vec3(1.09,1.05,.94),smoothstep(.22,.74,vPattern.x));
      }
      diffuseColor.rgb *= clamp(1.+relief,.58,1.38);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
       roughnessFactor = clamp(roughnessFactor - .26 * relief, .64, 1.);`,
        );
  };
}
