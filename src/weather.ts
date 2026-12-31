import * as T from 'three';
import { SEASONS } from './seasons';

/** Petals, pollen, leaves or snow in the air over the visible part of the map, in a single draw call. */
export function createWeather() {
  const uniforms = {
    uTime: { value: 0 },
    uCentre: { value: new T.Vector2() },
    uBox: { value: new T.Vector3(1, 4.2, 1) },
    uPixels: { value: 1 },
    uFall: { value: 0 },
    uDrift: { value: 0 },
    uSway: { value: 0 },
    uShape: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 tint;
      attribute float phase;
      uniform vec3 uBox;
      uniform vec2 uCentre;
      uniform float uTime, uPixels, uFall, uDrift, uSway;
      varying vec3 vTint;
      varying float vPhase, vFade;
      void main() {
        vec3 p = position * uBox;
        p.x += uDrift * uTime + sin(uTime * 1.1 + phase) * uSway;
        p.z += uDrift * .35 * uTime + cos(uTime * .8 + phase * 1.7) * uSway * .6;
        // Bound to the ground, not to the screen: panning the map moves past the flakes.
        p.xz = mod(p.xz - uCentre + .5 * uBox.xz, uBox.xz) - .5 * uBox.xz + uCentre;
        p.y = mod(p.y - uFall * (.75 + .5 * fract(phase * 3.7)) * uTime, uBox.y);
        vFade = smoothstep(0., .5, p.y) * (1. - smoothstep(uBox.y - .7, uBox.y, p.y));
        vTint = tint;
        vPhase = phase;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        gl_PointSize = clamp(uPixels * (.7 + .6 * fract(phase * 5.3)), 2., 40.);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform int uShape;
      varying vec3 vTint;
      varying float vPhase, vFade;
      void main() {
        vec2 q = gl_PointCoord * 2. - 1.;
        float a = uShape == 4 ? -0.22 : vPhase + uTime * (uShape == 3 ? .2 : .9);
        q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
        float alpha;
        vec3 colour = vTint;
        if (uShape == 4) {
          float streak = 1. - smoothstep(.05, .17, abs(q.x));
          float len = 1. - smoothstep(.55, 1., abs(q.y));
          alpha = streak * len * .62;
        } else if (uShape == 1) alpha = exp(-dot(q, q) * 4.5) * (.55 + .45 * sin(uTime * 1.7 + vPhase));
        else if (uShape == 3) alpha = 1. - smoothstep(.45, .95, length(q));
        else {
          // Petals and leaves tumble, so they are seen edge-on now and then.
          q.y /= .35 + .65 * abs(cos(uTime * 1.6 + vPhase * 2.));
          float leaf = abs(q.y) - (uShape == 2 ? .52 : .62) * (1. - q.x * q.x);
          alpha = 1. - smoothstep(-.08, .06, leaf);
          if (uShape == 2) colour *= .72 + .28 * smoothstep(.0, .1, abs(q.y));
        }
        gl_FragColor = vec4(colour, alpha * vFade * .95);
        if (gl_FragColor.a < .01) discard;
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(new T.BufferGeometry(), material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.name = 'weather';
  let size = 0;
  return {
    points,
    uniforms,
    season(index: number, compact: boolean, storm = false) {
      const w = storm
        ? {
            shape: 4,
            count: 320,
            size: 0.16,
            fall: 4.8,
            drift: 1.15,
            sway: 0.04,
            colors: ['#c6e2f5', '#9ec5e3', '#e2f1fa'],
          }
        : SEASONS[index].weather;
      const count = Math.round(w.count * (compact ? 0.5 : 1));
      const position = new Float32Array(count * 3).map(() => Math.random()),
        phase = new Float32Array(count).map(() => Math.random() * 6.283);
      const tint = new Float32Array(count * 3),
        color = new T.Color();
      for (let i = 0; i < count; i++) color.set(w.colors[i % w.colors.length]).toArray(tint, i * 3);
      points.geometry.dispose();
      points.geometry = new T.BufferGeometry();
      points.geometry.setAttribute('position', new T.BufferAttribute(position, 3));
      points.geometry.setAttribute('tint', new T.BufferAttribute(tint, 3));
      points.geometry.setAttribute('phase', new T.BufferAttribute(phase, 1));
      size = w.size;
      uniforms.uFall.value = w.fall;
      uniforms.uDrift.value = w.drift;
      uniforms.uSway.value = w.sway;
      uniforms.uShape.value = w.shape;
    },
    /** Follows the visible rectangle: centre and size in world units, pixels per unit. */
    follow(x: number, z: number, width: number, depth: number, pixels: number) {
      uniforms.uCentre.value.set(x, z);
      uniforms.uBox.value.set(width + 3, 4.2, depth + 5);
      uniforms.uPixels.value = size * 2 * pixels;
    },
    dispose() {
      points.geometry.dispose();
      material.dispose();
    },
  };
}
