import * as T from 'three';
import { textureModels } from './premium';
import { center, DAM } from './rurtal';

const [x, z] = center(DAM.x, DAM.y);
export const damX = x + 0.83;
export const damZ = z + 0.62;

// Displace the river's shared vertices, not a second lake surface over the hexes.
export const reservoirVertex = `
  uniform vec4 uDam;
  float lakeLift(vec2 p) {
    vec2 d = p-uDam.xy;
    float basin = smoothstep(-.65,.42,d.y)*(1.-smoothstep(2.4,4.,d.y));
    return basin*(.013+.13*uDam.z);
  }
`;

// Both atlas shaders use the same waterline. The shingle stays still as waves wash over it.
export const reservoirFragment = `
  uniform vec4 uDam;
  vec3 reservoir(vec3 river, float bank, float noise, float ripple) {
    vec2 d = p-uDam.xy;
    if (d.y < -.35 || d.y > 4. || abs(d.x) > 5.) return river;
    float basin = smoothstep(-.24,.12,d.y)*(1.-smoothstep(2.45,3.8,d.y));
    float stone = texture2D(uFlow,p*2.9).r;
    float shelf = texture2D(uFlow,p*.49).r-.5;
    float channel = abs(d.x+.36*sin(1.7*d.y)+.26*d.y+.49);
    float strand = max(1.-bank,smoothstep(.86,3.58,channel));
    strand *= max(smoothstep(.87,1.56,abs(d.x)),smoothstep(.53,1.23,d.y));
    float waterline = .99-.76*(1.-uDam.z);
    float dist = waterline-strand + .4*shelf + .18*(stone-.5);
    float wet = smoothstep(-.14,.02,dist);
    vec3 gravel = mix(vec3(.21,.14,.075),vec3(.69,.58,.40),stone);
    gravel *= (1.+.38*shelf)*(1.-.49*wet);
    vec3 body = river*vec3(.54,.91,.94) + vec3(.001,.024,.036)*uDam.z;
    body = mix(body,vec3(.04,.37,.36)*(.65+.63*stone),.58*(1.-smoothstep(0.,.39,dist)));
    float lap = dist+.095*(ripple-.5);
    float width = max(.018,fwidth(lap));
    vec3 col = mix(gravel,body,smoothstep(-width,width,lap));
    col += vec3(.61,.79,.72)*(1.-smoothstep(.0,width+.046,abs(lap-.03)))*(.17+.52*noise);
    float shade = 1.-smoothstep(.18,.84,d.y-.042*d.x*d.x);
    col *= 1.-.48*shade;
    if (uDam.w > .0 && abs(d.x)<1.55 && d.y<1.6) {
      // Upstream streaks accelerate into the three intakes, not away from the wall.
      float slot = abs(mod(d.x+.37,.74)-.37);
      float draw = (1.-smoothstep(.36,1.56,d.y)) * (1.-smoothstep(.98,1.28,abs(d.x)));
      float pull = texture2D(uFlow,vec2(d.x*2.7+.05*ripple,d.y*(.53+d.y*.28)+time*.89)).r;
      float current = draw*(1.-smoothstep(.19,.305+.06*d.y,slot))*uDam.w;
      col = mix(col,vec3(.055,.41,.45),.70*current);
      col += vec3(.83,.94,1.)*current*smoothstep(.51,.71,pull);
    }
    return mix(river,col,basin);
  }
`;

// Each strip runs from under a gate, over its sloping sill and into a spreading tailwater.
export function spillway(grain: T.Texture, time: T.IUniform<number>, dam: T.Vector4) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1, 6, 36),
    new T.ShaderMaterial({
      uniforms: { uFlow: { value: grain }, time, uDam: { value: dam }, drop: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
        uniform float time, drop;
        varying vec3 stream;
        void main() {
          float s = uv.y;
          float fan = smoothstep(.3,1.,s);
          float lateral = uv.x-.5;
          float phase = modelMatrix[3].x*9.;
          float y = .45*(1.-smoothstep(.01,.46,s))+.032-drop*smoothstep(.04,.43,s);
          y += .012*sin(47.*s-12.*time+phase+7.*lateral);
          y += .055*exp(-300.*(s-.47)*(s-.47));
          stream = vec3(uv.x, s, phase);
          vec3 q = vec3(lateral*(.55+.47*fan)+.57*fan, y, -.52-s*2.14);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(q,1.);
        }`,
      fragmentShader: `
        varying vec3 stream;
        uniform sampler2D uFlow;
        uniform vec4 uDam;
        uniform float time;
        void main() {
          float s = stream.y;
          float x = stream.x-.5;
          float tail = smoothstep(.38,1.,s);
          float swirl = texture2D(uFlow,vec2(x*.49+stream.z,s*1.72-time*.81)).r;
          float jet = texture2D(uFlow,vec2(x*1.42+stream.z+.035*swirl,s*.85-time*.68)).r;
          float spray = texture2D(uFlow,vec2(x+stream.z,s*3.-time*1.14)+swirl*.25).r;
          float edge = smoothstep(.29,.50,abs(x));
          float impact = 1.-smoothstep(.0,.21,abs(s-.47));
          float foam = smoothstep(.46,.79,mix(jet,spray,.45+.37*tail)+.09*edge+.095*impact+.35*(swirl-.5)-tail*.11);
          vec3 col = mix(vec3(.026,.32,.41),vec3(.18,.64,.73),smoothstep(.38,.62,swirl));
          col = mix(col,vec3(1.16,1.58,1.65),foam);
          float alpha = (1.-smoothstep(.38,.51,abs(x)+(.4+tail)*(swirl-.46)*.49))
                       *(1.-smoothstep(.51,1.01,s+.48*(spray-.52)));
          gl_FragColor = vec4(col,alpha*smoothstep(s*.57,.4+s*.57,uDam.w));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0, -1.3), 1.85);
  mesh.material.forceSinglePass = true;
  mesh.renderOrder = 2;
  return mesh;
}

/** Keep the masonry, deck, hoists and railings in a single draw call. */
export function damStructure(grain: T.Texture) {
  const group = new T.Group();
  group.position.set(damX, 0, damZ);
  const parts: { matrix: T.Matrix4; color: T.Color; kind: number }[] = [];
  const obj = new T.Object3D();
  const stone = '#b6b2a1',
    cap = '#e5dcc3',
    base = '#586262',
    steel = '#26444a',
    copper = '#975538';
  function block(
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    pitch = 0,
    kind = 0,
  ) {
    obj.position.set(x, y, z);
    obj.rotation.set(pitch, yaw, 0, 'YXZ');
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    parts.push({ matrix: obj.matrix.clone(), color: new T.Color(color), kind });
  }

  for (let i = -4; i <= 3; i++) {
    const z = i * i * 0.036,
      yaw = -i * 0.072;
    const at = (color: string, y: number, dz: number, w: number, h: number, depth: number, kind = 0) =>
      block(color, i + dz * Math.sin(yaw), y, z + dz * Math.cos(yaw), w, h, depth, yaw, 0, kind);
    if (Math.abs(i) > 1) {
      at(base, 0.05, 0, 1.04, 0.43, 0.7);
      at(stone, 0.4, 0, 1.04, 0.55, 0.49, 3);
      at(cap, 0.59, 0.25, 1.02, 0.06, 0.05);
      at(base, 0.34, 0.27, 0.12, 0.58, 0.13);
      at(stone, 0.35, 0.32, 0.095, 0.56, 0.11);
      at(cap, 0.65, 0.31, 0.16, 0.07, 0.17);
    }
    at('#636864', 0.69, 0, 1.02, 0.12, 0.55);
    at('#393f43', 0.762, 0, 1.02, 0.036, 0.46);
    for (const sign of [-1, 1]) {
      at(cap, 0.78, sign * 0.25, 1.02, 0.08, 0.063);
      at(steel, 0.91, sign * 0.25, 1.02, 0.028, 0.027);
      for (const t of [-0.42, 0, 0.42])
        block(
          steel,
          i + t * Math.cos(yaw) + sign * 0.25 * Math.sin(yaw),
          0.86,
          z - t * Math.sin(yaw) + sign * 0.25 * Math.cos(yaw),
          0.025,
          0.13,
          0.025,
          yaw,
        );
    }
    for (const t of [-0.25, 0.25]) block(cap, i + t, 0.783, z - t * Math.sin(yaw), 0.23, 0.008, 0.021, yaw);
    if (Math.abs(i) === 2) {
      at(steel, 1, -0.21, 0.035, 0.43, 0.035);
      at('#ffe8a0', 1.22, -0.21, 0.084, 0.085, 0.084);
      at(steel, 1.275, -0.21, 0.105, 0.032, 0.105);
    }
  }

  // Stone piers divide the three open bays. The sliding shutters sit below the road.
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    const x = i * 0.74;
    block(base, x, 0.1, -0.28, 0.22, 0.52, 1.52);
    block(stone, x, 0.42, -0.19, 0.17, 0.6, 1.23, 0, 0, 3);
    block(cap, x, 0.73, -0.19, 0.2, 0.08, 1.26);
    block(steel, x, 0.87, -0.57, 0.14, 0.23, 0.24);
    block(copper, x, 1, -0.57, 0.19, 0.075, 0.29);
    block(cap, x, 0.53, 0.433, 0.12, 0.09, 0.063);
  }
  for (const i of [-1, 1]) {
    block(stone, i * 1.35, 0.27, 0, 0.45, 0.8, 0.56, 0, 0, 3);
    block(base, i * 1.35, 0.13, 0.31, 0.45, 0.31, 0.12);
    block('#f1e4c9', i * 1.35, 0.36, 0.38, 0.095, 0.6, 0.028);
    for (let k = 0; k < 6; k++)
      block(k % 2 ? '#ad4028' : steel, i * 1.35, 0.12 + k * 0.09, 0.398, 0.065, 0.044, 0.014);
  }
  for (const i of [-1, 0, 1]) {
    const x = 0.74 * i;
    block('#1e353a', x, 0.26, 0.055, 0.61, 0.8, 0.19);
    block(base, x, 0.14, -0.94, 0.595, 0.1, 1.12, 0, -0.415);
    block(steel, x, 0.845, -0.6, 0.53, 0.095, 0.1);
    block(copper, x, 0.86, -0.6, 0.19, 0.11, 0.14);
  }
  // Gatehouse with copper-coloured eaves and a slate roof.
  const west = -3.9;
  block(base, west, 0.19, 0.32, 1.02, 1.04, 0.95, 0.2, 0, 3);
  block(cap, west, 0.73, 0.32, 1.04, 0.09, 0.98, 0.2);
  block('#dfcaaa', west, 1.03, 0.32, 0.82, 0.59, 0.68, 0.2, 0, 3);
  for (const u of [-0.25, 0, 0.25]) {
    block(steel, west + u + 0.066, 1.03, 0.66 - u * 0.2, 0.14, 0.27, 0.04, 0.2);
    block(cap, west + u + 0.066, 0.88, 0.66 - u * 0.2, 0.19, 0.035, 0.065, 0.2);
  }
  block(copper, west, 1.33, 0.32, 1, 0.07, 0.89, 0.2);
  block(base, 3.13, 0.22, 0.42, 0.9, 1.02, 0.92, -0.22, 0, 3);
  block(cap, 3.13, 0.75, 0.42, 0.97, 0.095, 1, -0.22);

  const material = new T.MeshStandardMaterial({ roughness: 0.78 });
  textureModels(material, grain);
  function batch() {
    const geometry = new T.BoxGeometry();
    geometry.setAttribute(
      'surfaceKind',
      new T.InstancedBufferAttribute(
        Uint8Array.from(parts, (p) => p.kind),
        1,
      ),
    );
    const mesh = new T.InstancedMesh(geometry, material, parts.length);
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    parts.length = 0;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const wall = batch();
  wall.castShadow = true;
  const roof = new T.Mesh(
    new T.ConeGeometry(0.69, 0.39, 4),
    new T.MeshStandardMaterial({ color: '#394a50' }),
  );
  roof.position.set(west, 1.55, 0.32);
  roof.rotation.y = Math.PI / 4 + 0.2;
  roof.scale.z = 0.9;
  roof.castShadow = true;
  group.add(roof);
  for (const i of [-1, 0, 1]) {
    const x = 0.74 * i;
    block('#32676a', x, 0.2, 0.29, 0.574, 0.54, 0.083, 0, 0, 4);
    for (const k of [0, 1, 2, 3]) block(steel, x, 0.06 + k * 0.121, 0.345, 0.57, 0.036, 0.059);
    block(copper, x, 0.465, 0.35, 0.44, 0.066, 0.049);
    block('#417276', x, 0.2, -0.48, 0.57, 0.54, 0.085);
  }
  const gates = batch();
  return {
    group,
    gates,
    dispose() {
      for (const mesh of [wall, gates]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
      roof.geometry.dispose();
      roof.material.dispose();
    },
  };
}
