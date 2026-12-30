/// <reference types="vite/client" />
import React, { useEffect, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus, Axis3D } from 'lucide-react';
import * as T from 'three';
import { center, landscape, level, makeGrain, W } from '../landscape';
import { eifelLandscape, MIST } from '../eifel';
import { placementProblem } from '../rules';
const IsometricMap = React.lazy(() => import('./IsometricMap').then((m) => ({ default: m.IsometricMap })));
import type { GameStats, TileData } from '../types';
import { BUILDINGS_CATALOG } from '../gameData';
import { designs, type Design } from '../design';

type Props = React.ComponentProps<typeof IsometricMap> & {
  design: Design;
  season: number;
  mode: GameStats['paperFactoryMode'];
};
// The morning valley is seen from higher up, so that river, village and building site read at a glance.
const homeAngle = (design: Design) => (design === 'morgen' ? 65 : 53);
const minAngle = 38;
const maxAngle = 75;
const clamp = T.MathUtils.clamp;
const colors = ['#2dcca0', '#ffd166', '#fb6b56'];

function createView(
  canvas: HTMLCanvasElement,
  hud: HTMLCanvasElement,
  mini: HTMLCanvasElement,
  props: Props,
) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) return null;
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
  const scene = new T.Scene();
  const grain = makeGrain();
  scene.background = new T.Color('#244b49');
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 95);
  let sin = Math.sin(T.MathUtils.degToRad(homeAngle(props.design)));
  let cos = Math.cos(T.MathUtils.degToRad(homeAngle(props.design)));
  const sun = new T.DirectionalLight('#fff1d2', 3.05);
  sun.target.position.set(13, 0, 11);
  sun.position.set(0, 15, 17);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 0.1, far: 48 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.setScalar(canvas.clientWidth < 600 ? 1024 : 2048);
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.00022;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  const sky = new T.HemisphereLight('#e5f5ff', '#fee1b6', 1.4);
  scene.add(sun, sun.target, sky);
  const debug = import.meta.env.DEV && new URLSearchParams(location.search).get('view');
  if (debug === 'clay')
    scene.overrideMaterial = new T.MeshStandardMaterial({ color: '#ddd', flatShading: true });
  const ctx = hud.getContext('2d')!,
    mc = mini.getContext('2d')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const opts = { signal: events.signal };
  let model: ReturnType<typeof landscape> | ReturnType<typeof eifelLandscape>,
    key = '',
    frame = 0,
    last = -Infinity;
  let width = 0,
    height = 0,
    scale = 1,
    zoom = 1,
    x = 6.9 * W,
    z = 11.2;
  let hover: TileData | undefined;
  const pointers = new Map<number, [number, number]>();
  let moved = false,
    startX = 0,
    startY = 0;
  let projected: { tile: TileData; px: number; py: number; path: Path2D }[] = [];
  const project = (tile: TileData) => {
    const [tx, tz] = center(tile.x, tile.y);
    const px = width / 2 + (tx - x) * scale,
      py = height / 2 + ((tz - z) * sin - level(tile) * cos) * scale;
    const path = new Path2D();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      path.lineTo(px + Math.sin(a) * scale * 0.97, py + Math.cos(a) * scale * 0.97 * sin);
    }
    path.closePath();
    return { tile, px, py, path };
  };
  function drawHUD() {
    const theme = designs[props.design];
    ctx.clearRect(0, 0, width, height);
    const { activeOverlay: ov, selectedTile: sel, selectedBuilding: b } = props;
    const labels: typeof projected = [];
    for (const entry of projected) {
      const { tile: t, path } = entry;
      if (b) {
        const valid = !placementProblem(t, b);
        ctx.fillStyle = valid ? '#49ffb127' : '#0a1a2bab';
        ctx.fill(path);
        if (valid) {
          ctx.strokeStyle = '#c1ffb1';
          ctx.lineWidth = 2;
          ctx.stroke(path);
        }
      } else if (ov !== 'none') {
        const i =
          ov === 'wrrl'
            ? t.wrrl_quality < 2.5
              ? 0
              : t.wrrl_quality < 3.5
                ? 1
                : 2
            : ov === 'ffh'
              ? t.ffh_value >= 65
                ? 0
                : t.ffh_value >= 40
                  ? 1
                  : 2
              : ['Niedrig', 'Mittel', 'Hoch'].indexOf(t.flood_risk);
        ctx.fillStyle = colors[i] + '99';
        ctx.fill(path);
      }
      const selected = sel?.gx === t.x && sel.gy === t.y;
      if (!('mark' in model) && (selected || hover === t)) {
        ctx.lineWidth = selected ? 6 : 3;
        ctx.strokeStyle = '#17322a83';
        ctx.stroke(path);
        ctx.lineWidth = selected ? 3.5 : 1.8;
        ctx.strokeStyle = selected ? theme.rim : '#fff';
        ctx.stroke(path);
      }
      if (t.cityName || t.buildingId) labels.push(entry);
    }
    if ('mark' in model) model.mark(sel ? props.grid[sel.gy]?.[sel.gx] : undefined, hover);
    ctx.font = props.design === 'chronik' ? 'bold 13px Georgia' : 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const used: { px: number; py: number; w: number }[] = [];
    const slider = hud.parentElement?.querySelector('.rur-tilt')?.getBoundingClientRect();
    const bounds = slider && hud.getBoundingClientRect();
    for (const { tile: t, px, py: base } of labels.sort(
      (a, b) => Number(!!b.tile.cityName) - Number(!!a.tile.cityName),
    )) {
      const name =
        t.cityName?.replace(' Zentrum', '') ??
        BUILDINGS_CATALOG.find((b) => b.id === t.buildingId)?.name.split(' /')[0] ??
        '';
      const py = base + (t.cityName ? 0.49 : 0.36) * scale * sin;
      const w = ctx.measureText(name).width + 18;
      const left = px - w / 2,
        right = px + w / 2;
      if (
        slider &&
        bounds &&
        right > slider.left - bounds.left &&
        py > slider.top - bounds.top - 13 &&
        py < slider.bottom - bounds.top + 13
      )
        continue;
      if (left < 3 || right > width - 3 || py < 14 || py > height - 14) continue;
      if ((left < 76 || right > width - 76) && py > height - 220) continue;
      if ((right > width - 150 && py < 135) || (left < 260 && py < 155 && width > 890)) continue;
      if (
        (!t.cityName && scale < 68) ||
        w > scale * 2.7 ||
        used.some((l) => Math.abs(l.py - py) < 27 && Math.abs(l.px - px) < (l.w + w) / 2 + 5)
      ) {
        ctx.fillStyle = '#ffce5a';
        ctx.beginPath();
        ctx.arc(px, base, 4, 0, 7);
        ctx.fill();
        continue;
      }
      used.push({ px, py, w });
      ctx.fillStyle = theme.panel;
      ctx.beginPath();
      ctx.roundRect(px - w / 2, py - 11, w, 22, props.design === 'bluete' || props.design === 'morgen' ? 11 : 3);
      ctx.fill();
      ctx.strokeStyle = t.buildingId === 'factory' ? '#ed9444' : theme.icon;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = theme.ink;
      ctx.fillText(name, px, py);
    }
    mc.fillStyle = theme.panel;
    mc.fillRect(0, 0, 160, 136);
    for (const t of props.grid.flat()) {
      mc.fillStyle = t.cityName
        ? '#fff4bf'
        : t.terrain === 'Water'
          ? theme.deep
          : t.terrain === 'Auwald'
            ? theme.forest
            : t.terrain === 'Acker'
              ? '#e7c068'
              : theme.grass[0];
      mc.fillRect(t.x * 9.65 + (t.y % 2) * 4.825, t.y * 8.5, 10, 9);
    }
    const a = 9.65 / W,
      c = 8.5 / 1.5;
    mc.lineWidth = 3;
    mc.strokeStyle = 'white';
    mc.strokeRect(
      5 + (x - width / scale / 2) * a,
      4 + (z - height / scale / sin / 2) * c,
      (width / scale) * a,
      (height / scale / sin) * c,
    );
  }
  function render(now = performance.now()) {
    const seconds = motion.matches ? 0 : now / 1000;
    model.water.uniforms.time.value = seconds;
    if ('animate' in model) model.animate(seconds);
    renderer.render(scene, camera);
    last = now;
  }
  function tick(now: number) {
    if (!motion.matches && !document.hidden && now - last >= 1000 / 25) render(now);
    frame = requestAnimationFrame(tick);
  }
  function move() {
    scale = Math.max(width / 18, height / 12, 46) * zoom;
    const padX = Math.min(13, (width / scale) * 0.4),
      padZ = Math.min(11, (height / scale / sin) * 0.4);
    x = clamp(x, padX - 0.8, 27.7 - padX);
    // The morning valley ends in misty hills, so the view may reach a little beyond its northern edge.
    z = clamp(z, padZ - (props.design === 'morgen' ? 4.4 : 0.9), 23.4 - padZ);
    camera.position.set(x, 40 * sin, z + 40 * cos);
    camera.lookAt(x, 0, z);
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    projected = props.grid
      .flat()
      .map(project)
      .filter((e) => e.px > -scale && e.px < width + scale && e.py > -scale && e.py < height + scale);
    drawHUD();
    render();
  }
  function resize() {
    width = hud.clientWidth;
    height = hud.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(3000000 / (width * height)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    hud.width = width * dpr;
    hud.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    move();
  }
  function update(next: Props) {
    props = next;
    const signature = JSON.stringify([
      next.design,
      next.season,
      next.mode,
      next.grid.flat().map((t) => [t.terrain, t.buildingId, t.cityName]),
    ]);
    if (signature !== key) {
      if (model) {
        scene.remove(model.group);
        model.dispose();
      }
      const theme = designs[next.design];
      sun.color.set(theme.sun);
      sky.color.set(theme.sky);
      const morning = next.design === 'morgen',
        compact = canvas.clientWidth < 650;
      if (morning) sun.position.set(-3, 19, 2);
      else if (next.design === 'chronik') sun.position.set(-4, 12, 20);
      else sun.position.set(0, 15, 17);
      sun.intensity = morning ? 4.2 : 3.05;
      sky.intensity = morning ? 2.2 : 1.4;
      sky.groundColor.set(morning ? '#c9b98c' : '#fee1b6');
      renderer.toneMapping = morning ? T.ACESFilmicToneMapping : T.NoToneMapping;
      renderer.toneMappingExposure = 1;
      renderer.shadowMap.type = morning ? T.PCFSoftShadowMap : T.PCFShadowMap;
      scene.background = new T.Color(morning ? MIST : theme.deep);
      model = morning
        ? eifelLandscape(next.grid, next.season, next.mode, grain, compact)
        : landscape(next.grid, next.season, next.mode, grain, next.design, compact);
      key = signature;
      scene.add(model.group);
      renderer.shadowMap.needsUpdate = true;
    }
    if (width && height) move();
  }
  function magnify(factor: number, dx = 0, dy = 0) {
    const before = zoom;
    zoom = clamp(zoom * factor, 0.65, 2.7);
    x += (dx / scale) * (1 - before / zoom);
    z += (dy / scale / sin) * (1 - before / zoom);
    move();
  }
  function hit(px: number, py: number) {
    // Front rows hide the tops and vertical faces of the rows behind them.
    for (let i = projected.length - 1; i >= 0; i--) {
      const entry = projected[i];
      const dx = Math.abs(px - entry.px) / scale;
      if (dx > W / 2) continue;
      const dy = (py - entry.py) / scale;
      const halfHeight = (1 - dx / W) * sin;
      if (dy >= -halfHeight && dy <= halfHeight + level(entry.tile) * cos) return entry.tile;
    }
  }
  function point(tile: TileData | undefined) {
    hover = tile;
    drawHUD();
    // Without the running animation nothing else would show the moved ring.
    if (motion.matches) render();
  }
  function gesture() {
    const [a, b] = [...pointers.values()];
    return !b
      ? [a[0], a[1], 0]
      : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])];
  }
  hud.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      hud.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      moved = pointers.size > 1;
      startX = e.offsetX;
      startY = e.offsetY;
    },
    opts,
  );
  hud.addEventListener(
    'pointermove',
    (e) => {
      if (!pointers.has(e.pointerId)) {
        const t = hit(e.offsetX, e.offsetY);
        if (hover !== t) point(t);
        return;
      }
      if (!moved && Math.hypot(startX - e.offsetX, startY - e.offsetY) < 5) return;
      moved = true;
      hover = undefined;
      const [a, b, d] = gesture();
      pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      const [u, v, f] = gesture();
      x -= (u - a) / scale;
      z -= (v - b) / scale / sin;
      magnify(d ? f / d : 1, u - width / 2, v - height / 2);
    },
    opts,
  );
  hud.addEventListener(
    'pointerup',
    (e) => {
      if (!pointers.delete(e.pointerId) || moved) return;
      const t = hit(e.offsetX, e.offsetY);
      if (t) props.onSelectTile(t.x, t.y);
    },
    opts,
  );
  hud.addEventListener('lostpointercapture', (e) => pointers.delete(e.pointerId), opts);
  hud.addEventListener(
    'pointerleave',
    () => point(undefined),
    opts,
  );
  hud.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      magnify(Math.exp(-e.deltaY * 0.0015), e.offsetX - width / 2, e.offsetY - height / 2);
    },
    { ...opts, passive: false },
  );
  mini.addEventListener(
    'pointerdown',
    (e) => {
      x = (e.offsetX / mini.clientWidth) * 16.5 * W;
      z = (e.offsetY / mini.clientHeight) * 24;
      move();
    },
    opts,
  );
  hud.addEventListener(
    'keydown',
    (e) => {
      const t = props.selectedTile ?? { gx: 7, gy: 8 };
      if (e.key === 'Enter') {
        // Otherwise the same key press also activates the first button of the dialog it opens.
        e.preventDefault();
        props.onSelectTile(t.gx, t.gy);
        return;
      }
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      const tx = clamp(t.gx + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'), 0, 15);
      const ty = clamp(t.gy + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'), 0, 15);
      [x, z] = center(tx, ty);
      move();
      props.onSelectTile(tx, ty);
    },
    opts,
  );
  update(props);
  const observer = new ResizeObserver(resize);
  observer.observe(hud);
  resize();
  frame = requestAnimationFrame(tick);
  return {
    update,
    magnify,
    drawHUD,
    tilt(degrees: number) {
      const pitch = T.MathUtils.degToRad(clamp(degrees, minAngle, maxAngle));
      sin = Math.sin(pitch);
      cos = Math.cos(pitch);
      hover = undefined;
      move();
    },
    reset() {
      zoom = 1;
      x = 6.9 * W;
      z = 11.2;
      move();
    },
    dispose() {
      cancelAnimationFrame(frame);
      events.abort();
      observer.disconnect();
      model.dispose();
      grain.dispose();
      sun.shadow.dispose();
      if (scene.overrideMaterial instanceof T.Material) scene.overrideMaterial.dispose();
      renderer.dispose();
    },
  };
}

export function RurMap(props: Props) {
  const [fallback, setFallback] = useState(false);
  const [tiltOpen, setTiltOpen] = useState(false);
  const [angle, setAngle] = useState(homeAngle(props.design));
  const styled = useRef(props.design);
  const tiltTools = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null),
    hud = useRef<HTMLCanvasElement>(null),
    mini = useRef<HTMLCanvasElement>(null);
  const view = useRef<ReturnType<typeof createView>>(null);
  useEffect(() => {
    if (fallback) return;
    const surface = canvas.current!;
    const lost = () => setFallback(true);
    surface.addEventListener('webglcontextlost', lost);
    view.current = createView(surface, hud.current!, mini.current!, props);
    if (view.current) view.current.tilt(angle);
    else setFallback(true);
    return () => {
      surface.removeEventListener('webglcontextlost', lost);
      view.current?.dispose();
      view.current = null;
    };
  }, [fallback]);
  useEffect(() => view.current?.update(props), [props]);
  useEffect(() => {
    view.current?.drawHUD();
    if (!tiltOpen) return;
    const close = (e: PointerEvent) => {
      if (!tiltTools.current?.contains(e.target as Node)) setTiltOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [tiltOpen]);
  const changeAngle = (value: number) => {
    setAngle(value);
    view.current?.tilt(value);
  };
  useEffect(() => {
    // An angle the player chose stays, only the untouched default follows the design.
    if (angle === homeAngle(styled.current)) changeAngle(homeAngle(props.design));
    styled.current = props.design;
  }, [props.design]);
  if (fallback)
    return (
      <React.Suspense fallback={null}>
        <IsometricMap {...props} />
      </React.Suspense>
    );
  return (
    <>
      <canvas ref={canvas} className="rur-layer" id="rur-3d" aria-hidden />
      <canvas
        ref={hud}
        className="rur-layer touch-none cursor-grab active:cursor-grabbing"
        tabIndex={0}
        aria-label="Rurtal, interaktive Hexkarte"
      />
      <canvas ref={mini} width="160" height="136" className="rur-mini" aria-label="Minikarte" />
      <div className="rur-tools zoom">
        <div
          ref={tiltTools}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setTiltOpen(false);
          }}
        >
          <button title="Karte neigen" aria-expanded={tiltOpen} onClick={() => setTiltOpen(!tiltOpen)}>
            <Axis3D />
          </button>
          {tiltOpen && (
            <label className="rur-tilt">
              Neigung <b>{angle}°</b>
              <input
                type="range"
                min={minAngle}
                max={maxAngle}
                value={angle}
                aria-label="Kartenneigung"
                aria-valuetext={angle + ' Grad'}
                onChange={(e) => changeAngle(e.currentTarget.valueAsNumber)}
              />
            </label>
          )}
        </div>
        <button title="Vergrößern" onClick={() => view.current?.magnify(1.22)}>
          <Plus />
        </button>
        <button
          title="Karte zentrieren"
          onClick={() => {
            changeAngle(homeAngle(props.design));
            view.current?.reset();
          }}
        >
          <LocateFixed />
        </button>
        <button title="Verkleinern" onClick={() => view.current?.magnify(1 / 1.22)}>
          <Minus />
        </button>
      </div>
    </>
  );
}
