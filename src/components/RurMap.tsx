/// <reference types="vite/client" />
import React, { useEffect, useRef, useState } from 'react';
import { Map as MapIcon, MapPin } from 'lucide-react';
import { Tilt } from './Icons';
import * as T from 'three';
import { landscape, level, makeGrain } from '../landscape';
import { atlasSeasons, createVignettePass } from '../premium';
import { measureMesh } from '../measures';
import { visualLevel, wearBand, type VisualState } from '../upgradeModels';
import { developmentStage } from '../development';
import { eifelLandscape } from '../eifel';
import { SEASONS } from '../seasons';
import { createWeather } from '../weather';
import { placementProblem, tileForecast, tileName } from '../rules';
import { center, COLS, DAM, FACTORY, isDam, placeAt, PLACES, reach, ROWS, START, W } from '../rurtal';
const labelFont = '600 13px Vollkorn, Georgia, serif';
const IsometricMap = React.lazy(() => import('./IsometricMap').then((m) => ({ default: m.IsometricMap })));
import type { GameStats, ResearchNode, TileData } from '../types';
import { BUILDINGS_CATALOG } from '../gameData';
import { designs, type Design } from '../design';
import type { River } from '../river';

export type MapImpact = {
  gx: number;
  gy: number;
  at: number;
  label: string;
  deltas: { text: string; tone: 'pos' | 'neg' | 'neutral' }[];
  links?: { gx: number; gy: number }[];
};
/** Where the camera flies to: a tile and how close. */
export type Flight = { x: number; y: number; zoom: number };
type Props = React.ComponentProps<typeof IsometricMap> & {
  /** While it is set, the camera belongs to the story. Afterwards it returns to where it was. */
  flight: Flight | null;
  confirming: boolean;
  infoOpen: boolean;
  inspecting: boolean;
  focusSite: TileData | null;
  onNavigate: (x: number, y: number) => void;
  design: Design;
  season: number;
  mode: GameStats['paperFactoryMode'];
  salmonHome?: boolean;
  wildlife?: number;
  waterLevel?: number;
  drought?: boolean;
  lastBuilt?: { gx: number; gy: number; at: number } | null;
  lastImpact?: MapImpact | null;
  stats?: GameStats;
  river?: River;
  alerts?: Map<TileData, string>;
  nodes?: ResearchNode[];
  buildStrength?: number;
};
// The morning valley is seen from higher up, so that river, village and building site read at a glance.
const homeAngle = (design: Design) => (design === 'morgen' ? 65 : 53);
const minAngle = 30;
const maxAngle = 80;
const tiltKey = 'rurnova-tilt';
// No preference means that the camera follows the current design.
function savedTilt() {
  try {
    const value = Number(localStorage.getItem(tiltKey));
    if (Number.isInteger(value) && value >= minAngle && value <= maxAngle) return value;
  } catch {
    // Storage is optional.
  }
  return null;
}

function saveTilt(angle: number | null) {
  try {
    if (angle === null) localStorage.removeItem(tiltKey);
    else localStorage.setItem(tiltKey, String(angle));
  } catch {
    // The preference still applies for this visit.
  }
}
const clamp = T.MathUtils.clamp;
const colors = ['#2dcca0', '#ffd166', '#fb6b56'];
/** Outline of the board in world units. */
const board = { left: -0.8, right: (COLS - 0.5) * W + 0.85, top: -0.9, bottom: (ROWS - 1) * 1.5 + 0.9 };
const middle = [(board.left + board.right) / 2, (board.top + board.bottom) / 2];
/** The game opens between Düren and the paper mill. */
const home = [15 * W, 17.1 * 1.5];
/** Below this size a tile is too small to aim at. A tap then brings the place closer instead. */
const overviewScale = 30;
const mapWidth = 220,
  mapHeight = 320;

function createView(
  canvas: HTMLCanvasElement,
  hud: HTMLCanvasElement,
  mini: HTMLCanvasElement,
  spot: HTMLElement,
  forecast: HTMLElement,
  impactEl: HTMLElement,
  props: Props,
  initialAngle: number,
  onTilt: (degrees: number | null) => void,
) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) return null;
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
  const scene = new T.Scene();
  const grain = makeGrain();
  const vignette = createVignettePass();
  scene.background = new T.Color('#244b49');
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 95);
  let sin = Math.sin(T.MathUtils.degToRad(initialAngle));
  let cos = Math.cos(T.MathUtils.degToRad(initialAngle));
  const sun = new T.DirectionalLight('#fff1d2', 3.05);
  const sunlight = new T.Vector3();
  const weather = createWeather();
  scene.add(weather.points);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(canvas.clientWidth < 600 ? 1024 : 2048);
  sun.shadow.normalBias = 0.018;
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
  // The same limit as in the style sheets: a phone held sideways.
  const flat = matchMedia('(max-height: 560px)');
  const events = new AbortController();
  const opts = { signal: events.signal };
  let air = -1;
  let airStorm = false;
  let airDrought = false;
  /** Design, season and level of detail of the model. Within them it can be updated tile by tile. */
  let built = '';
  let model: ReturnType<typeof landscape> | ReturnType<typeof eifelLandscape>,
    key = '',
    frame = 0,
    last = -Infinity;
  let width = 0,
    height = 0,
    scale = 1,
    zoom = 1,
    targetZoom = 1,
    targetAngle = initialAngle,
    vx = 0,
    vz = 0,
    lastPanTime = 0,
    [x, z] = home;
  let lastBuildStamp = props.lastBuilt?.at ?? 0;
  let lastImpactStamp = props.lastImpact?.at ?? 0;
  let activeImpact: { data: MapImpact; started: number; rendered: boolean } | undefined;
  let pulse: { mesh: T.Mesh; mat: T.MeshBasicMaterial; echo: T.Mesh; echoMat: T.MeshBasicMaterial; started: number } | undefined;
  let burst:
    | {
        points: T.Points;
        geo: T.BufferGeometry;
        mat: T.PointsMaterial;
        vel: Float32Array;
        started: number;
      }
    | undefined;
  const pulseGeo = new T.RingGeometry(0.42, 0.6, 24).rotateX(-Math.PI / 2);
  function clearBurst() {
    if (!burst) return;
    scene.remove(burst.points);
    burst.geo.dispose();
    burst.mat.dispose();
    burst = undefined;
  }
  function spawnPulse(gx: number, gy: number) {
    if (motion.matches || !props.grid[gy]?.[gx]) return;
    if (pulse) {
      scene.remove(pulse.mesh);
      scene.remove(pulse.echo);
      pulse.mat.dispose();
      pulse.echoMat.dispose();
    }
    clearBurst();
    const tile = props.grid[gy][gx];
    const [tx, tz] = center(gx, gy);
    const ty = level(tile) + 0.08;
    const mat = new T.MeshBasicMaterial({
      color: designs[props.design].rim,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const echoMat = new T.MeshBasicMaterial({
      color: tile.terrain === 'Water' ? '#bceeff' : designs[props.design].rim,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const mesh = new T.Mesh(pulseGeo, mat);
    mesh.position.set(tx, ty, tz);
    const echo = new T.Mesh(pulseGeo, echoMat);
    echo.position.set(tx, ty + 0.01, tz);
    scene.add(mesh, echo);
    pulse = { mesh, mat, echo, echoMat, started: performance.now() };

    const count = 14;
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 0.75 + Math.random() * 0.85;
      pos[i * 3] = tx + Math.cos(a) * 0.14;
      pos[i * 3 + 1] = ty + 0.04;
      pos[i * 3 + 2] = tz + Math.sin(a) * 0.14;
      vel[i * 3] = Math.cos(a) * spd;
      vel[i * 3 + 1] = 1.45 + Math.random() * 1.1;
      vel[i * 3 + 2] = Math.sin(a) * spd;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pMat = new T.PointsMaterial({
      color: tile.terrain === 'Water' ? '#d8f4ff' : '#d2b484',
      size: 0.14,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const points = new T.Points(geo, pMat);
    points.renderOrder = 5;
    scene.add(points);
    burst = { points, geo, mat: pMat, vel, started: performance.now() };
  }
  /** Circle on the ground that the shadow map currently covers. */
  let lit = { x: 0, z: 0, r: 0 };
  let hover: TileData | undefined;
  let previousView: { x: number; z: number; zoom: number } | undefined;
  type Shot = [x: number, z: number, zoom: number];
  let trip: { from: Shot; to: Shot; done: number } | undefined;
  /** The player's view before the first flight. */
  let parked: Shot | undefined;
  let ghost: ReturnType<typeof measureMesh> | undefined;
  function clearGhost() {
    if (!ghost) return;
    scene.remove(ghost);
    ghost.geometry.dispose();
    ghost.material.dispose();
    ghost = undefined;
  }
  function placeGhost(tile?: TileData) {
    const b = props.selectedBuilding;
    if (!b) return clearGhost();
    if (!tile || placementProblem(tile, b)) {
      if (ghost) ghost.visible = false;
      return;
    }
    const wet = tile.terrain === 'Water';
    const name = b.id + ':' + wet;
    if (ghost?.name !== name) {
      clearGhost();
      ghost = measureMesh(b.id, wet);
      ghost.name = name;
      // Keep even low objects readable above trees on the original tile.
      ghost.onBeforeRender = (r) => r.clearDepth();
      scene.add(ghost);
    }
    const [tx, tz] = center(tile.x, tile.y);
    ghost.visible = true;
    ghost.position.set(tx, level(tile) + 0.06, tz);
  }
  const pointers = new Map<number, [number, number]>();
  let moved = false,
    startX = 0,
    startY = 0;
  function positions(grid: Props['grid']) {
    return grid.flat().map((tile) => ({ tile, at: center(tile.x, tile.y), h: level(tile) }));
  }
  let tiles = positions(props.grid);
  type Projected = { tile: TileData; px: number; py: number; path?: Path2D };
  const projected: Projected[] = [];
  function hexPath({ px, py }: Projected) {
    const path = new Path2D();
    const radius = scale * (props.design === 'premium' && props.selectedBuilding ? 1 : 0.97);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      path.lineTo(px + Math.sin(a) * radius, py + Math.cos(a) * radius * sin);
    }
    path.closePath();
    return path;
  }
  const miniBase = document.createElement('canvas');
  miniBase.width = mapWidth;
  miniBase.height = mapHeight;
  const a = mapWidth / (COLS + 0.5),
    c = mapHeight / ROWS;
  function paintMini() {
    const base = miniBase.getContext('2d')!;
    const theme = designs[props.design];
    const shades = (props.design === 'premium' ? atlasSeasons : SEASONS)[props.season].map;
    base.fillStyle = theme.panel;
    base.fillRect(0, 0, mapWidth, mapHeight);
    for (const t of props.grid.flat()) {
      base.fillStyle =
        t.terrain === 'Water'
          ? theme.deep
          : t.terrain === 'Auwald'
            ? shades.forest
            : t.terrain === 'Acker'
              ? shades.field
              : t.terrain === 'Siedlung'
                ? '#fff4bf'
                : t.terrain === 'Gewerbe'
                  ? '#a7a49a'
                  : shades.grass;
      base.fillRect((t.x + (t.y % 2) / 2) * a, t.y * c, a + 0.4, c + 0.4);
    }
    base.fillStyle = '#ed9444';
    base.beginPath();
    base.arc((FACTORY.x + 0.5) * a, (FACTORY.y + 0.5) * c, 7, 0, 7);
    base.fill();
    base.fillStyle = '#ffcb65';
    base.fillRect((DAM.x - 0.5) * a, (DAM.y + 0.6) * c, 3 * a, 6);
  }
  let lastForecastKey = '';
  const fmtWrrl = (n: number) => n.toFixed(1).replace('.', ',');
  function appendEl<K extends keyof HTMLElementTagNameMap>(
    parent: HTMLElement,
    tag: K,
    className?: string,
    text?: string,
  ) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function updateForecast(candidate: TileData | undefined) {
    const b = props.selectedBuilding;
    const hide =
      !candidate ||
      !!props.flight ||
      (!b && (props.inspecting || props.infoOpen || props.confirming)) ||
      (!!b && !props.confirming && props.infoOpen);
    if (hide) {
      forecast.hidden = true;
      lastForecastKey = '';
      return;
    }
    const entry = projected.find((p) => p.tile === candidate);
    if (!entry || entry.px < -scale || entry.px > width + scale || entry.py < -scale || entry.py > height + scale) {
      forecast.hidden = true;
      return;
    }
    const reason = b ? placementProblem(candidate, b) : '';
    const fKey = [
      candidate.x,
      candidate.y,
      candidate.wrrl_quality.toFixed(2),
      candidate.ffh_value,
      candidate.flood_risk,
      candidate.impound ?? 0,
      candidate.buildingId ?? '',
      b?.id ?? '',
      reason,
      props.activeOverlay,
      props.confirming,
      props.buildStrength ?? 1,
      props.stats?.globalWrrl ?? '',
      props.nodes?.filter((n) => n.unlocked).map((n) => n.id).join(',') ?? '',
    ].join('|');
    if (fKey !== lastForecastKey) {
      lastForecastKey = fKey;
      forecast.replaceChildren();
      const head = appendEl(forecast, 'div', 'rur-fc-head');
      const title = candidate.cityName ? `${candidate.cityName}` : tileName(candidate);
      appendEl(head, 'strong', undefined, title);
      appendEl(head, 'small', undefined, `${candidate.x}/${candidate.y}`);
      if (b) {
        forecast.dataset.mode = reason ? 'invalid' : 'preview';
        if (reason) {
          appendEl(forecast, 'p', 'rur-fc-warn', reason);
        } else if (props.stats && props.nodes) {
          const fc = tileForecast(
            props.grid,
            props.stats,
            props.nodes,
            candidate,
            b,
            props.buildStrength ?? 1,
          );
          if (candidate.terrain === 'Water') {
            const wDiff = fc.localWrrlBefore - fc.localWrrlAfter; // lower class = better
            const row = appendEl(forecast, 'div', 'rur-fc-row');
            appendEl(row, 'span', undefined, 'WRRL vor Ort');
            const val = appendEl(row, 'b');
            val.appendChild(document.createTextNode(`${fmtWrrl(fc.localWrrlBefore)} → ${fmtWrrl(fc.localWrrlAfter)}`));
            if (Math.abs(wDiff) >= 0.05) {
              appendEl(val, 'em', wDiff > 0 ? 'pos' : 'neg', wDiff > 0 ? ' besser' : ' schlechter');
            }
          }
          const gwDiff = fc.globalWrrlAfter - fc.globalWrrlBefore;
          const gwRow = appendEl(forecast, 'div', 'rur-fc-row');
          appendEl(gwRow, 'span', undefined, 'Wasserqualität');
          const gwVal = appendEl(gwRow, 'b');
          gwVal.appendChild(document.createTextNode(`${fc.globalWrrlBefore}% → ${fc.globalWrrlAfter}%`));
          if (gwDiff !== 0) {
            appendEl(gwVal, 'em', gwDiff > 0 ? 'pos' : 'neg', ` ${gwDiff > 0 ? '+' : ''}${gwDiff}`);
          }
          const ffhDiff = fc.localFfhAfter - fc.localFfhBefore;
          const ffhRow = appendEl(forecast, 'div', 'rur-fc-row');
          appendEl(ffhRow, 'span', undefined, 'FFH vor Ort');
          const ffhVal = appendEl(ffhRow, 'b');
          ffhVal.appendChild(document.createTextNode(`${fc.localFfhBefore} → ${fc.localFfhAfter}`));
          if (ffhDiff !== 0) {
            appendEl(ffhVal, 'em', ffhDiff > 0 ? 'pos' : 'neg', ` ${ffhDiff > 0 ? '+' : ''}${ffhDiff}`);
          }
          if (fc.neighborFfhCount > 0 || fc.neighborWrrlCount > 0) {
            const notes: string[] = [];
            if (fc.neighborWrrlCount > 0) notes.push(`Güte: +${fc.neighborWrrlCount} Nachbar${fc.neighborWrrlCount > 1 ? 'n' : ''}`);
            if (fc.neighborFfhCount > 0) notes.push(`FFH: +${fc.neighborFfhCount} Nachbar${fc.neighborFfhCount > 1 ? 'n' : ''}`);
            appendEl(forecast, 'small', 'rur-fc-sub', notes.join(' · '));
          }
          if (fc.synergies.length > 0) {
            const chips = appendEl(forecast, 'div', 'rur-fc-chips');
            for (const s of fc.synergies.slice(0, 2)) appendEl(chips, 'span', undefined, `✦ ${s}`);
          }
        }
      } else {
        forecast.dataset.mode = 'inspect';
        if (candidate.terrain === 'Water') {
          const wRow = appendEl(forecast, 'div', 'rur-fc-row');
          appendEl(wRow, 'span', undefined, 'WRRL-Klasse');
          appendEl(wRow, 'b', undefined, fmtWrrl(candidate.wrrl_quality));
        }
        const fRow = appendEl(forecast, 'div', 'rur-fc-row');
        appendEl(fRow, 'span', undefined, 'FFH-Punkte');
        appendEl(fRow, 'b', undefined, `${candidate.ffh_value} / 100`);
        if (props.activeOverlay === 'flood') {
          const rRow = appendEl(forecast, 'div', 'rur-fc-row');
          appendEl(rRow, 'span', undefined, 'Flutrisiko');
          const rVal = appendEl(rRow, 'b', undefined, candidate.flood_risk);
          if ((candidate.impound ?? 0) >= 20) {
            appendEl(rVal, 'em', 'pos', ` · Rückstau ${candidate.impound}%`);
          }
        }
      }
    }
    forecast.hidden = false;
    const fw = forecast.offsetWidth || 196;
    const fh = forecast.offsetHeight || 84;
    const gap = 14;
    const margin = 8;
    const confirmDialog = props.confirming
      ? hud.parentElement?.querySelector<HTMLElement>('.rur-dialog[data-feedback="build"]')?.getBoundingClientRect()
      : undefined;
    const hudRect = confirmDialog ? hud.getBoundingClientRect() : undefined;
    const maxRight =
      confirmDialog && hudRect && width > 760
        ? Math.min(width - margin, confirmDialog.left - hudRect.left - 10)
        : width - margin;
    let fx = entry.px + gap;
    if (fx + fw > maxRight) fx = entry.px - fw - gap;
    fx = clamp(fx, margin, Math.max(margin, maxRight - fw));
    let fy = entry.py - fh - gap;
    if (fy < margin) fy = entry.py + gap;
    fy = clamp(fy, margin, Math.max(margin, height - fh - margin));
    forecast.style.transform = `translate3d(${Math.round(fx)}px, ${Math.round(fy)}px, 0)`;
  }
  let damLabel: { left: number; right: number; py: number } | undefined;
  function drawHUD() {
    damLabel = undefined;
    const theme = designs[props.design];
    const premium = props.design === 'premium';
    ctx.clearRect(0, 0, width, height);
    const { activeOverlay: ov, selectedTile: sel, selectedBuilding: b } = props;
    const candidate = props.confirming && sel ? props.grid[sel.gy][sel.gx] : hover;
    placeGhost(candidate);
    updateForecast(candidate);
    updateImpact();
    const labels: ((typeof projected)[number] & { major: boolean })[] = [];
    for (const entry of projected) {
      const t = entry.tile;
      if (!props.confirming && (t.cityName || t.buildingId))
        labels.push({ ...entry, major: !!placeAt(t.x, t.y)?.major });
      const selected = sel?.gx === t.x && sel.gy === t.y;
      const outline = !b && !('mark' in model) && (selected || hover === t) && !isDam(t.x, t.y);
      if (!b && ov === 'none' && !outline) continue;
      const path = (entry.path ??= hexPath(entry));
      if (b) {
        const valid = !placementProblem(t, b);
        if (premium) {
          ctx.save();
          ctx.fillStyle = valid ? '#77d7b712' : '#10242782';
          ctx.fill(path);
          if (candidate === t) {
            ctx.lineWidth = 6;
            ctx.strokeStyle = '#172d32aa';
            ctx.stroke(path);
            ctx.strokeStyle = valid ? theme.rim : '#ff886d';
            ctx.lineWidth = 3.5;
            if (!valid) ctx.setLineDash([8, 4]);
            ctx.stroke(path);
            if (!valid) {
              const { px, py } = entry;
              const r = Math.min(9, scale * 0.24);
              ctx.setLineDash([]);
              ctx.beginPath();
              ctx.moveTo(px - r, py - r);
              ctx.lineTo(px + r, py + r);
              ctx.moveTo(px + r, py - r);
              ctx.lineTo(px - r, py + r);
              ctx.stroke();
            }
          } else if (valid) {
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = '#aeffdb9a';
            ctx.stroke(path);
          }
          ctx.restore();
        } else {
          ctx.fillStyle =
            candidate === t ? (valid ? '#67ffbc14' : '#d83333a6') : valid ? '#49ffb127' : '#0a1a2bab';
          ctx.fill(path);
          if (valid || candidate === t) {
            ctx.strokeStyle = candidate === t ? (valid ? '#fff29f' : '#ffb199') : '#c1ffb1';
            ctx.lineWidth = candidate === t ? 4 : 2;
            ctx.stroke(path);
          }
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
        ctx.fillStyle = ov === 'flood' && t.flooded ? '#0e85d8b3' : colors[i] + '99';
        ctx.fill(path);
        if (ov === 'flood' && (t.impound ?? 0) >= 20) {
          const strength = clamp((t.impound ?? 0) / 100, 0.2, 1);
          const protectedZone = (t.impound ?? 0) >= 35;
          ctx.save();
          // Cool retention wash visually damps orange/red flood colors.
          ctx.fillStyle = `rgba(60, 198, 214, ${(0.22 + strength * 0.34).toFixed(2)})`;
          ctx.fill(path);
          ctx.strokeStyle = protectedZone ? '#b0fff5' : '#7de6f2';
          ctx.lineWidth = (t.impound ?? 0) >= 50 ? 3.2 : 2.1;
          ctx.setLineDash(protectedZone ? [] : [5, 4]);
          ctx.stroke(path);
          if (t.buildingId === 'biber_station' && scale >= 42) {
            ctx.setLineDash([]);
            const { px, py } = entry;
            ctx.beginPath();
            ctx.arc(px, py - scale * 0.04, 11, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(18, 72, 84, 0.86)';
            ctx.fill();
            ctx.strokeStyle = '#9ef7ee';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.fillStyle = '#d9fffb';
            ctx.font = '600 9px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`-${Math.round((t.impound ?? 0) * 0.5)}%`, px, py - scale * 0.04);
          }
          ctx.restore();
        }
      }
      if (outline) {
        ctx.lineWidth = selected ? 6 : 3;
        ctx.strokeStyle = '#17322a83';
        ctx.stroke(path);
        ctx.lineWidth = selected ? 3.5 : 1.8;
        ctx.strokeStyle = selected ? theme.rim : '#fff';
        ctx.stroke(path);
      }
    }
    if ('mark' in model) model.mark(sel ? props.grid[sel.gy]?.[sel.gx] : undefined, hover);
    ctx.font = labelFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const used: { px: number; py: number; w: number }[] = [];
    const slider = hud.parentElement?.querySelector('.rur-tilt')?.getBoundingClientRect();
    const controls = (b || props.infoOpen) && !props.confirming
      ? Array.from(hud.parentElement!.querySelectorAll('.rur-tools, .rur-mini, .placing, .info-sheet'))
          .map((el) => el.getBoundingClientRect())
          .filter((rect) => rect.width > 0)
      : [];
    const bounds = (slider || controls.length) && hud.getBoundingClientRect();
    const rank = (l: (typeof labels)[number]) => (l.major ? 2 : l.tile.cityName ? 1 : 0);
    for (const { tile: t, px, py: base, major } of labels.sort((a, b) => rank(b) - rank(a))) {
      const dam = isDam(t.x, t.y);
      const fill = props.stats?.reservoir ?? 70;
      const alert = !b && ov === 'none' && props.alerts?.get(t);
      const title = dam
        ? scale < overviewScale ? 'See ' + fill + ' %' : 'Staumauer · ' + fill + ' %'
        : t.cityName ?? BUILDINGS_CATALOG.find((b) => b.id === t.buildingId)?.name.split(' /')[0] ?? '';
      const name = alert ? (scale < 68 && !dam ? alert : title + ' · ' + alert) : title;
      const offset = dam ? (props.stats?.damAction ? -2.4 : -1.35) : t.cityName ? 0.49 : 0.36;
      const py = base + offset * scale * sin + (scale < overviewScale ? 7 : 0);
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
      if (bounds && controls.length) {
        const y = py + bounds.top;
        if (controls.some((r) =>
          right + bounds.left > r.left - 4 && left + bounds.left < r.right + 4 &&
          y > r.top - 15 && y < r.bottom + 15
        )) continue;
      } else {
        if ((left < 76 || right > width - 76) && py > height - 220) continue;
        if (
          (right > width - mini.clientWidth - 24 && py < mini.clientHeight + 28) ||
          (left < 260 && py < 155 && width > 890)
        )
          continue;
      }
      if (
        (!t.cityName && !alert && scale < 68) ||
        (!major && w > scale * 2.7) ||
        used.some((l) => Math.abs(l.py - py) < 27 && Math.abs(l.px - px) < (l.w + w) / 2 + 5)
      ) {
        if (used.some((l) => Math.abs(l.px - px) < l.w / 2 + 4 && Math.abs(l.py - base) < 15)) continue;
        ctx.fillStyle = alert ? '#ff795d' : '#ffce5a';
        ctx.beginPath();
        ctx.arc(px, base, scale < overviewScale ? 2.5 : 4, 0, 7);
        ctx.fill();
        continue;
      }
      used.push({ px, py, w });
      if (dam) damLabel = { left, right, py };
      ctx.fillStyle = theme.panel;
      ctx.beginPath();
      ctx.roundRect(
        px - w / 2,
        py - 11,
        w,
        22,
        props.design === 'bluete' || props.design === 'morgen' ? 11 : 3,
      );
      ctx.fill();
      ctx.strokeStyle = alert ? '#ff795d' : t.buildingId === 'factory' ? '#ed9444' : theme.icon;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = theme.ink;
      ctx.fillText(name, px, py);
      if (dam && scale >= overviewScale) {
        ctx.fillStyle = '#d1d9cc';
        ctx.fillRect(left + 4, py + 7, w - 8, 3);
        ctx.fillStyle = fill >= 50 ? '#0683a3' : '#c56122';
        ctx.fillRect(left + 4, py + 7, (w - 8) * fill / 100, 3);
      }
    }
    mc.drawImage(miniBase, 0, 0);
    mc.lineWidth = 3;
    mc.strokeStyle = 'white';
    mc.strokeRect(
      ((x - width / scale / 2) / W + 0.5) * a,
      ((z - height / scale / sin / 2) / 1.5 + 0.5) * c,
      (width / scale / W) * a,
      (height / scale / sin / 1.5) * c,
    );
    // Subtle atlas cartography details: compass rose & dynamic km scale bar beside left layers dock.
    if (width >= 600 && !flat.matches && !props.infoOpen && !props.selectedBuilding) {
      const layerDock = hud.parentElement?.querySelector('.rur-tools.layers')?.getBoundingClientRect();
      const baseLeft = layerDock ? layerDock.right - hud.getBoundingClientRect().left + 34 : 112;
      const cx = baseLeft;
      const cy = height - 42;
      ctx.save();
      ctx.globalAlpha = 0.84;
      // Compass rose circle
      ctx.fillStyle = theme.panel;
      ctx.strokeStyle = theme.icon;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Four-point needle
      ctx.fillStyle = theme.ink;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 13);
      ctx.lineTo(cx + 3.8, cy);
      ctx.lineTo(cx, cy + 13);
      ctx.lineTo(cx - 3.8, cy);
      ctx.closePath();
      ctx.fill();
      // Highlight north point in accent colour
      ctx.fillStyle = props.design === 'chronik' ? '#ffd683' : '#b24b33';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 14);
      ctx.lineTo(cx + 3.8, cy);
      ctx.lineTo(cx - 3.8, cy);
      ctx.closePath();
      ctx.fill();
      // Subtle east-west ticks
      ctx.strokeStyle = theme.icon;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx + 10, cy);
      ctx.stroke();
      // Serif N label
      ctx.font = '700 10px Vollkorn, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = theme.panel;
      ctx.fillRect(cx - 6, cy - 29, 12, 11);
      ctx.fillStyle = theme.ink;
      ctx.fillText('N', cx, cy - 19);

      // Dynamic km scale bar (1 tile width W ≈ 1.2 km)
      const pxPerKm = (scale * W) / 1.2;
      const kmChoice = [1, 2, 4, 5, 10].find((k) => k * pxPerKm >= 46 && k * pxPerKm <= 125) ?? 2;
      const barW = Math.round(kmChoice * pxPerKm);
      const bx = cx + 30;
      const by = cy + 9;
      ctx.fillStyle = theme.panel;
      ctx.strokeStyle = theme.icon;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx - 5, by - 17, barW + 14, 24, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.ink;
      ctx.fillRect(bx, by - 3, barW / 2, 3.5);
      ctx.strokeStyle = theme.ink;
      ctx.strokeRect(bx, by - 3, barW, 3.5);
      ctx.font = '600 10px Vollkorn, Georgia, serif';
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'left';
      ctx.fillText('0', bx, by - 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${kmChoice} km`, bx + barW, by - 5);
      ctx.restore();
    }
  }
  const IMPACT_DURATION = 2800;
  function updateImpact(now = performance.now()) {
    if (!activeImpact) {
      if (!impactEl.hidden) impactEl.hidden = true;
      return;
    }
    const elapsed = now - activeImpact.started;
    if (elapsed >= IMPACT_DURATION) {
      activeImpact = undefined;
      impactEl.hidden = true;
      return;
    }
    const { data } = activeImpact;
    const entry = projected.find((item) => item.tile.x === data.gx && item.tile.y === data.gy);
    if (!entry) {
      impactEl.hidden = true;
      return;
    }
    const progress = elapsed / IMPACT_DURATION;
    const fade = motion.matches
      ? 1
      : progress > 0.68
        ? Math.max(0, 1 - (progress - 0.68) / 0.32)
        : 1;
    const rise = motion.matches ? 0 : Math.min(28, progress * 34);

    // Draw neighbor synergy/influence link pulses beneath floating tag
    if (data.links?.length) {
      ctx.save();
      ctx.globalAlpha = fade * (0.85 - progress * 0.35);
      ctx.lineWidth = 2;
      ctx.strokeStyle = props.design === 'chronik' ? '#ffd683' : '#2dcca0';
      ctx.setLineDash([5, 4]);
      for (const link of data.links) {
        const target = projected.find((item) => item.tile.x === link.gx && item.tile.y === link.gy);
        if (!target) continue;
        ctx.beginPath();
        ctx.moveTo(entry.px, entry.py);
        ctx.lineTo(target.px, target.py);
        ctx.stroke();
        const path = (target.path ??= hexPath(target));
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = props.design === 'chronik' ? '#ffe2a0' : '#43e0b5';
        ctx.stroke(path);
        ctx.restore();
      }
      ctx.restore();
    }

    if (!activeImpact.rendered) {
      impactEl.textContent = '';
      appendEl(impactEl, 'strong', undefined, data.label);
      if (data.deltas.length) {
        const row = appendEl(impactEl, 'div', 'rur-impact-deltas');
        for (const d of data.deltas) {
          appendEl(row, 'span', d.tone, d.text);
        }
      }
      activeImpact.rendered = true;
    }
    impactEl.hidden = false;
    const iw = impactEl.offsetWidth || 156;
    const ih = impactEl.offsetHeight || 48;
    const margin = 10;
    const ix = clamp(entry.px - iw / 2, margin, Math.max(margin, width - iw - margin));
    const iy = clamp(entry.py - ih - 24 - rise, margin, Math.max(margin, height - ih - margin));
    impactEl.style.opacity = fade.toFixed(3);
    impactEl.style.transform = `translate3d(${Math.round(ix)}px, ${Math.round(iy)}px, 0)`;
  }
  let cullPending = true;
  function render(now = performance.now()) {
    const seconds = motion.matches ? 0 : now / 1000;
    model.water.uniforms.time.value = seconds;
    if ('animate' in model) model.animate(seconds);
    // Flakes frozen in mid-air would only look like dirt.
    weather.points.visible = !motion.matches;
    weather.uniforms.uTime.value = seconds;
    if (cullPending && props.design === 'premium' && 'cull' in model) {
      cullPending = renderer.shadowMap.needsUpdate;
      model.cull(camera, cullPending);
    }
    renderer.render(scene, camera);
    if (props.design === 'premium' && !debug) vignette.render(renderer);
    last = now;
  }
  let touchPending = false;
  let ticked = 0;
  function tick(now: number) {
    const dt = Math.min(Math.max(now - ticked, 1), 50) / 1000;
    let moving = false;
    // A slow first picture of a new valley must not swallow the flight.
    if (trip) {
      travel(Math.min(now - ticked, 50));
      moving = true;
    } else if (touchPending) {
      move();
      moving = true;
    } else if (!motion.matches) {
      let dirty = false;
      const curAngle = T.MathUtils.radToDeg(Math.asin(clamp(sin, -1, 1)));
      if (Math.abs(targetAngle - curAngle) > 0.0001) {
        const remaining = (targetAngle - curAngle) * Math.exp(-14 * dt);
        setPitch(Math.abs(remaining) < 0.08 ? targetAngle : targetAngle - remaining);
        dirty = true;
      }
      if (Math.abs(targetZoom - zoom) > 0.002) {
        zoom += (targetZoom - zoom) * (1 - Math.exp(-13 * dt));
        dirty = true;
      }
      if (Math.hypot(vx, vz) > 0.04) {
        x += vx * dt;
        z += vz * dt;
        const drag = Math.exp(-7.5 * dt);
        vx *= drag;
        vz *= drag;
        dirty = true;
      } else {
        vx = vz = 0;
      }
      if (dirty) {
        move();
        moving = true;
      }
    }
    if (pulse) {
      const p = (now - pulse.started) / 680;
      if (p >= 1) {
        scene.remove(pulse.mesh, pulse.echo);
        pulse.mat.dispose();
        pulse.echoMat.dispose();
        pulse = undefined;
      } else {
        const eased = 1 - (1 - p) * (1 - p);
        pulse.mesh.scale.setScalar(0.65 + eased * 1.45);
        pulse.mat.opacity = (1 - eased) * 0.92;
        const p2 = Math.max(0, (p - 0.16) / 0.84);
        const e2 = 1 - (1 - p2) * (1 - p2);
        pulse.echo.scale.setScalar(0.55 + e2 * 1.9);
        pulse.echoMat.opacity = (1 - e2) * 0.5;
        moving = true;
      }
    }
    if (burst) {
      const elapsed = (now - burst.started) / 1000;
      if (elapsed >= 0.65) {
        clearBurst();
      } else {
        const pos = burst.geo.attributes.position as T.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          burst.vel[i * 3 + 1] -= 6.2 * dt;
          pos.setXYZ(
            i,
            pos.getX(i) + burst.vel[i * 3] * dt,
            pos.getY(i) + burst.vel[i * 3 + 1] * dt,
            pos.getZ(i) + burst.vel[i * 3 + 2] * dt,
          );
        }
        pos.needsUpdate = true;
        burst.mat.opacity = (1 - elapsed / 0.65) * 0.92;
        moving = true;
      }
    }
    if (activeImpact) {
      if (now - activeImpact.started >= IMPACT_DURATION) {
        activeImpact = undefined;
        impactEl.hidden = true;
        drawHUD();
      } else {
        drawHUD();
        moving = true;
      }
    }
    ticked = now;
    if (!motion.matches && !document.hidden && (moving || now - last >= 1000 / 25)) render(now);
    frame = requestAnimationFrame(tick);
  }
  const nearScale = () => Math.max(width / 18, height / 12, 46);
  /** The zoom at which the whole valley fits into the window. */
  const farZoom = () =>
    Math.min(width / (board.right - board.left + 2), height / ((board.bottom - board.top + 2) * sin)) /
    nearScale();
  function setPitch(degrees: number) {
    // Keep a fully zoomed-out valley fitted to the screen as its projected height changes.
    const fit = zoom === targetZoom && zoom === farZoom();
    const pitch = T.MathUtils.degToRad(degrees);
    sin = Math.sin(pitch);
    cos = Math.cos(pitch);
    if (fit) zoom = targetZoom = farZoom();
  }
  function flyTo(to: Shot) {
    if (width && !motion.matches) trip = { from: [x, z, zoom], to, done: 0 };
    else {
      trip = undefined;
      [x, z, zoom] = to;
      targetZoom = zoom;
    }
  }
  /** The place lies above the middle, because the text covers the lower part. */
  function aim(f: Flight): Shot {
    const near = clamp(f.zoom, Math.min(0.65, farZoom()), 2.7);
    const [tx, tz] = center(f.x, f.y);
    return [tx, tz + (0.13 * height) / (nearScale() * near * sin), near];
  }
  function travel(ms: number) {
    const { from, to } = trip!;
    const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
    trip!.done = Math.min(1, trip!.done + ms / (1200 + Math.min(far, 40) * 45));
    const t = trip!.done * trip!.done * (3 - 2 * trip!.done);
    x = from[0] + (to[0] - from[0]) * t;
    z = from[1] + (to[1] - from[1]) * t;
    // Long ways lead a little higher over the valley.
    zoom = from[2] * (to[2] / from[2]) ** t * (1 - Math.sin(Math.PI * t) * Math.min(0.3, far * 0.012));
    targetZoom = zoom;
    if (trip!.done === 1) trip = undefined;
    move();
  }
  /** Keeps the shadow map around the visible part of the valley, so that shadows stay crisp up close. */
  function light() {
    const seen = Math.hypot(width / scale / 2, height / scale / sin / 2) + 2.5;
    const all = seen > 31;
    if (all ? lit.r === 36 : Math.hypot(x - lit.x, z - lit.z) + seen <= lit.r && lit.r < seen * 1.8) return;
    lit = all ? { x: middle[0], z: middle[1], r: 36 } : { x, z, r: seen + 4 };
    const k = Math.max(1, lit.r / 21);
    sun.target.position.set(lit.x, 0, lit.z);
    sun.position.copy(sunlight).multiplyScalar(k).add(sun.target.position);
    Object.assign(sun.shadow.camera, {
      left: -lit.r,
      right: lit.r,
      top: lit.r,
      bottom: -lit.r,
      near: 0.1,
      far: 48 * k,
    });
    sun.shadow.camera.updateProjectionMatrix();
    const texel = (lit.r * 2) / sun.shadow.mapSize.x;
    sun.shadow.normalBias = props.design === 'premium' ? clamp(texel * 0.72, 0.007, 0.025) : 0.018;
    sun.shadow.bias = -0.00022 / k;
    renderer.shadowMap.needsUpdate = true;
  }
  // Only nudge the camera when opening a field that the compact inspector would cover.
  function revealField() {
    if (!props.inspecting || !props.selectedTile || (width > 890 && window.innerHeight > 560)) return;
    const sheet = hud.parentElement?.querySelector('.info-sheet');
    if (!sheet || sheet.getAttribute('data-tall') === 'true') return;
    const bounds = hud.getBoundingClientRect();
    const rect = sheet.getBoundingClientRect();
    const { gx, gy } = props.selectedTile;
    const [tx, tz] = center(gx, gy);
    const px = width / 2 + (tx - x) * scale;
    const py = height / 2 + ((tz - z) * sin - level(props.grid[gy][gx]) * cos) * scale;
    const side = window.innerHeight <= 560;
    const right = side ? rect.left - bounds.left : width;
    const bottom = side ? height : rect.top - bounds.top;
    const margin = Math.min(scale + 6, right / 2, bottom / 2);
    if (isDam(gx, gy) && !side) {
      // Keep space above the crest for the outflow and below for the lake.
      z += (py - bottom * .52) / (scale * sin);
      x += (px - right / 2) / scale;
      return;
    }
    const tools = hud.parentElement!.querySelector('.rur-tools.zoom')!.getBoundingClientRect();
    const besideTools = py < tools.bottom - bounds.top + margin;
    const minX = margin + (side && besideTools ? tools.width + 10 : 0);
    const maxX = right - margin - (!side && besideTools ? tools.width + 10 : 0);
    x += (px - clamp(px, minX, Math.max(minX, maxX))) / scale;
    z += (py - clamp(py, margin, bottom - margin)) / (scale * sin);
  }
  function move(focusBuild = false, inspect = false) {
    touchPending = false;
    const minZoom = Math.min(0.65, farZoom());
    zoom = clamp(zoom, minZoom, 2.7);
    targetZoom = clamp(targetZoom, minZoom, 2.7);
    if (motion.matches || trip || touchPending) targetZoom = zoom;
    scale = nearScale() * zoom;
    // Even the last row and column must be reachable beside the construction sheet.
    const side = width > 760 || window.innerHeight <= 560;
    const shiftX = props.confirming && side ? Math.min(206, width * 0.23) / scale : 0;
    const shiftZ = props.confirming && !side ? (0.12 * height) / (scale * sin) : 0;
    const mobileField = props.inspecting && (width <= 890 || window.innerHeight <= 560);
    const inset = props.selectedBuilding || mobileField ? 0 : 0.4;
    const padX = Math.min(middle[0] - board.left, (width / scale) * inset),
      padZ = Math.min(middle[1] - board.top, (height / scale / sin) * inset);
    // Frame the site once. Never lock the camera to it while browsing other tiles.
    if (focusBuild && props.confirming && props.selectedTile) {
      const { gx, gy } = props.selectedTile;
      const [tx, tz] = center(gx, gy);
      x = tx + shiftX;
      z = tz + shiftZ - (level(props.grid[gy][gx]) * cos) / sin;
    }
    if (inspect) revealField();
    x = clamp(x, board.left + padX, board.right - padX + shiftX);
    // The morning valley ends in misty hills, so the view may reach a little beyond its northern edge.
    const top = board.top + padZ - (props.design === 'morgen' ? 3.5 : 0);
    z = clamp(z, top, board.bottom - padZ + shiftZ);
    light();
    weather.follow(x, z, width / scale, height / scale / sin, scale * renderer.getPixelRatio());
    camera.position.set(x, 40 * sin, z + 40 * cos);
    camera.lookAt(x, 0, z);
    camera.right = width / (2 * scale);
    camera.left = -camera.right;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    cullPending = true;
    projected.length = 0;
    for (const { tile, at, h } of tiles) {
      const px = width / 2 + (at[0] - x) * scale;
      if (px <= -scale || px >= width + scale) continue;
      const py = height / 2 + ((at[1] - z) * sin - h * cos) * scale;
      if (py > -scale && py < height + scale) projected.push({ tile, px, py });
    }
    if (props.focusSite) {
      const [tx, tz] = center(props.focusSite.x, props.focusSite.y);
      const px = width / 2 + (tx - x) * scale;
      const py = height / 2 + ((tz - z) * sin - level(props.focusSite) * cos) * scale;
      const across = scale * W,
        down = scale * 2 * sin;
      spot.hidden = false;
      spot.style.width = across + 'px';
      spot.style.height = down + 'px';
      spot.style.transform = `translate(${px - across / 2}px, ${py - down / 2}px)`;
    }
    drawHUD();
    render();
  }
  function resize() {
    const sameSize = width === hud.clientWidth && height === hud.clientHeight;
    width = hud.clientWidth;
    height = hud.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(3000000 / (width * height)));
    if (sameSize && dpr === renderer.getPixelRatio()) return;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    hud.width = width * dpr;
    hud.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (props.flight) {
      trip = undefined;
      [x, z, zoom] = aim(props.flight);
      targetZoom = zoom;
    }
    move(props.confirming, props.inspecting);
  }
  function update(next: Props) {
    const opening = next.confirming && !props.confirming;
    const inspect = next.inspecting && (!props.inspecting || next.selectedTile !== props.selectedTile);
    if (opening) {
      previousView = { x, z, zoom };
    } else if (!next.confirming && previousView) {
      ({ x, z, zoom } = previousView);
      previousView = undefined;
      hover = undefined;
    }
    if (props.inspecting && !next.inspecting) hover = undefined;
    const flown = props.flight;
    if (next.focusSite && next.focusSite !== props.focusSite) {
      trip = undefined;
      [x, z] = center(next.focusSite.x, next.focusSite.y);
      hover = next.selectedBuilding ? next.grid[next.focusSite.y][next.focusSite.x] : undefined;
      zoom = targetZoom = 1.35;
    }
    const rebuild =
      !model ||
      next.grid !== props.grid ||
      next.design !== props.design ||
      next.season !== props.season ||
      next.mode !== props.mode ||
      next.waterLevel !== props.waterLevel ||
      next.drought !== props.drought ||
      next.stats?.storm !== props.stats?.storm ||
      next.river !== props.river ||
      next.stats?.plume !== props.stats?.plume ||
      next.stats?.reservoir !== props.stats?.reservoir ||
      next.stats?.damAction !== props.stats?.damAction ||
      next.salmonHome !== props.salmonHome ||
      next.wildlife !== props.wildlife;
    if (next.lastBuilt && next.lastBuilt.at !== lastBuildStamp) {
      lastBuildStamp = next.lastBuilt.at;
      spawnPulse(next.lastBuilt.gx, next.lastBuilt.gy);
    }
    if (next.lastImpact && next.lastImpact.at !== lastImpactStamp) {
      lastImpactStamp = next.lastImpact.at;
      activeImpact = { data: next.lastImpact, started: performance.now(), rendered: false };
    } else if (!next.lastImpact && activeImpact) {
      activeImpact = undefined;
      impactEl.hidden = true;
    }
    if (next.grid !== props.grid) {
      hover = undefined;
      tiles = positions(next.grid);
    }
    if (
      !rebuild &&
      next.confirming === props.confirming &&
      next.infoOpen === props.infoOpen &&
      next.inspecting === props.inspecting &&
      next.flight === flown &&
      next.focusSite === props.focusSite &&
      next.selectedBuilding === props.selectedBuilding &&
      next.selectedTile === props.selectedTile &&
      next.activeOverlay === props.activeOverlay &&
      next.buildStrength === props.buildStrength &&
      next.stats?.globalWrrl === props.stats?.globalWrrl &&
      next.nodes === props.nodes
    ) {
      props = next;
      return;
    }
    props = next;
    const premium = next.design === 'premium';
    const signature = !rebuild ? key : JSON.stringify([
      next.design,
      next.season,
      next.mode,
      next.stats?.storm,
      next.river,
      next.stats?.plume,
      next.stats?.reservoir,
      next.stats?.damAction,
      // Only this design shows animals and the water level. The others need not be rebuilt for them.
      premium && [
        next.salmonHome ?? false,
        Math.round((next.wildlife ?? 55) / 10),
        Math.round((next.waterLevel ?? 100) / 5),
        next.drought ?? false,
      ],
      next.grid
        .flat()
        .map((t) =>
          premium
            ? [
                t.terrain,
                t.buildingId,
                visualLevel(t),
                !!(t as VisualState).paused,
                wearBand(t),
                t.cityName,
                t.flooded,
                t.terrain === 'Water' ? t.wrrl_quality : t.moisture,
                Math.round((t.impound ?? 0) / 20),
                developmentStage(t),
              ]
            : [t.terrain, t.buildingId, t.cityName, t.flooded],
        ),
    ]);
    const compact = canvas.clientWidth < 650;
    const style = [next.design, next.season, compact].join();
    const storm = !!next.stats?.storm;
    const drought = !!next.drought;
    const life = {
      salmonHome: next.salmonHome,
      wildlife: next.wildlife,
      waterLevel: next.waterLevel,
      reservoir: next.stats?.reservoir,
      damAction: next.stats?.damAction,
      drought,
      storm,
      river: next.river,
      plume: next.stats?.plume,
    };
    const theme = designs[next.design];
    const climate = SEASONS[next.season];
    const applyMood = () => {
      const sunCol = new T.Color(theme.sun).lerp(new T.Color(climate.sun), 0.6);
      if (storm) sunCol.lerp(new T.Color('#9fb5cc'), 0.48);
      else if (drought) sunCol.lerp(new T.Color('#ffd38c'), 0.25);
      sun.color.copy(sunCol);
      sky.color.set(storm ? '#b9cadb' : theme.sky);
      const morning = next.design === 'morgen';
      sun.intensity = (morning ? 4.2 : premium ? 3.22 : 3.05) * climate.power * (storm ? 0.72 : drought ? 1.09 : 1);
      sky.intensity = (morning ? 2.2 : premium ? 1.68 : 1.4) * (storm ? 0.88 : 1);
      sky.groundColor.set(morning ? '#c9b98c' : premium ? '#c6bda8' : '#fee1b6');
      if (premium) {
        const fogCol = new T.Color(climate.mist);
        if (storm) fogCol.lerp(new T.Color('#8ea2b3'), 0.55);
        else if (drought) fogCol.lerp(new T.Color('#ead7ab'), 0.38);
        scene.fog = new T.Fog(fogCol, storm ? 28 : 39, storm ? 64 : 76);
      } else {
        scene.fog = null;
      }
      if (next.season !== air || storm !== airStorm) {
        weather.season((air = next.season), compact, (airStorm = storm));
      }
      airDrought = drought;
    };
    let retired: { dispose(): void } | undefined;
    if (signature !== key && style === built && 'update' in model) {
      retired = model.update(next.grid, next.mode, life);
      if (storm !== airStorm || drought !== airDrought) applyMood();
    } else if (signature !== key) {
      if (model) {
        scene.remove(model.group);
        retired = model;
      }
      const morning = next.design === 'morgen';
      if (premium) sunlight.set(-14, 14, 7);
      else if (morning) sunlight.set(-16, 19, -9);
      else if (next.design === 'chronik') sunlight.set(-17, 12, 9);
      else sunlight.set(-13, 15, 6);
      sunlight.y *= climate.height;
      applyMood();
      renderer.toneMapping = morning || premium ? T.ACESFilmicToneMapping : T.NoToneMapping;
      renderer.toneMappingExposure = premium ? 1.02 : 1;
      renderer.shadowMap.type = morning || premium ? T.PCFSoftShadowMap : T.PCFShadowMap;
      scene.background = new T.Color(morning ? climate.mist : theme.deep);
      model = morning
        ? eifelLandscape(next.grid, next.season, next.mode, grain, compact)
        : landscape(next.grid, next.season, next.mode, grain, next.design, compact, life);
      built = style;
      scene.add(model.group);
    }
    if (signature !== key) {
      key = signature;
      paintMini();
      // The light centres on the view again and draws all shadows anew.
      lit.r = 0;
      renderer.shadowMap.needsUpdate = true;
    }
    if (next.flight !== flown) {
      if (!flown) parked = [x, z, zoom];
      if (next.flight) flyTo(aim(next.flight));
      else if (parked) flyTo(parked);
    }
    if (width && height) move(opening, inspect);
    // The new valley has been drawn with the compiled shaders of the old one, which would go with it.
    retired?.dispose();
  }
  function magnify(factor: number, dx = 0, dy = 0, touch = false) {
    trip = undefined;
    previousView = undefined;
    vx = vz = 0;
    const minZ = Math.min(0.65, farZoom());
    const before = zoom;
    // Pinch events arrive once per finger. Accumulate both deltas at the new
    // scale, then submit only one frame before the next screen refresh.
    if (touch) {
      zoom = clamp(zoom * factor, minZ, 2.7);
      targetZoom = zoom;
      x += (dx / scale) * (1 - before / zoom);
      z += (dy / scale / sin) * (1 - before / zoom);
      scale = nearScale() * zoom;
      touchPending = true;
    } else if (!motion.matches && Math.abs(factor - 1) > 0.01) {
      targetZoom = clamp(targetZoom * factor, minZ, 2.7);
      zoom = clamp(zoom * (1 + (factor - 1) * 0.35), minZ, 2.7);
      x += (dx / scale) * (1 - before / zoom);
      z += (dy / scale / sin) * (1 - before / zoom);
      move();
    } else {
      zoom = clamp(zoom * factor, minZ, 2.7);
      targetZoom = zoom;
      x += (dx / scale) * (1 - before / zoom);
      z += (dy / scale / sin) * (1 - before / zoom);
      move();
    }
  }
  // Raycast the actual wall, gates and valve house only, never the lake or the entire valley.
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  function hit(px: number, py: number) {
    if (!props.selectedBuilding && damLabel && px >= damLabel.left && px <= damLabel.right &&
        Math.abs(py - damLabel.py) <= 11) return props.grid[DAM.y][DAM.x];
    if ('damGroup' in model && scale >= overviewScale) {
      pointer.set((2 * px) / width - 1, 1 - (2 * py) / height);
      ray.setFromCamera(pointer, camera);
      if (ray.intersectObject(model.damGroup, true).length) return props.grid[DAM.y][DAM.x];
    }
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
  function tilt(degrees: number) {
    targetAngle = clamp(degrees, minAngle, maxAngle);
    hover = undefined;
    if (motion.matches && sin !== Math.sin(T.MathUtils.degToRad(targetAngle))) {
      setPitch(targetAngle);
      move();
    }
  }
  // Keep the middle button separate from the pan/pinch pointers: releasing it must never pick a tile.
  let tiltDrag: { id: number; x: number; y: number; angle: number; moved: boolean } | undefined;
  let lastMiddle: { x: number; y: number; time: number } | undefined;
  function finishTilt(e?: PointerEvent) {
    if (!tiltDrag) return;
    const drag = tiltDrag;
    tiltDrag = undefined;
    hud.style.cursor = '';
    if (hud.hasPointerCapture(drag.id)) hud.releasePointerCapture(drag.id);
    if (drag.angle !== targetAngle) saveTilt(targetAngle);
    // Middle clicks are auxiliary clicks, so browsers do not reliably send dblclick.
    if (!e || drag.moved) {
      lastMiddle = undefined;
    } else if (
      lastMiddle &&
      e.timeStamp - lastMiddle.time <= 400 &&
      Math.hypot(e.clientX - lastMiddle.x, e.clientY - lastMiddle.y) < 6
    ) {
      lastMiddle = undefined;
      tilt(homeAngle(props.design));
      onTilt(null);
      saveTilt(null);
    } else {
      lastMiddle = { x: e.clientX, y: e.clientY, time: e.timeStamp };
    }
  }
  hud.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && e.button === 1) {
        e.preventDefault();
        if (pointers.size || props.flight) return;
        trip = undefined;
        vx = vz = 0;
        targetZoom = zoom;
        hud.setPointerCapture(e.pointerId);
        hud.style.cursor = 'ns-resize';
        tiltDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, angle: targetAngle, moved: false };
        return;
      }
      if (tiltDrag) return;
      lastMiddle = undefined;
      if (e.button !== 0) return;
      vx = vz = 0;
      lastPanTime = performance.now();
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
      if (tiltDrag) {
        if (e.pointerId !== tiltDrag.id) return;
        if (!(e.buttons & 4)) return finishTilt();
        const dy = tiltDrag.y - e.clientY;
        if (!tiltDrag.moved && Math.hypot(e.clientX - tiltDrag.x, dy) < 4) return;
        tiltDrag.moved = true;
        const angle = clamp(Math.round(tiltDrag.angle + dy / 4), minAngle, maxAngle);
        if (angle !== targetAngle) {
          tilt(angle);
          onTilt(angle);
        }
        return;
      }
      if (!pointers.has(e.pointerId)) {
        const t = hit(e.offsetX, e.offsetY);
        if (hover !== t) point(t);
        return;
      }
      const threshold = e.pointerType === 'touch' ? 8 : 5;
      if (!moved && Math.hypot(startX - e.offsetX, startY - e.offsetY) < threshold) return;
      moved = true;
      hover = undefined;
      const now = performance.now();
      const dt = Math.max((now - lastPanTime) / 1000, 0.008);
      lastPanTime = now;
      const [a, b, d] = gesture();
      pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      const [u, v, f] = gesture();
      const dx = -(u - a) / scale;
      const dz = -(v - b) / scale / sin;
      x += dx;
      z += dz;
      if (e.pointerType === 'touch' && !d) {
        vx = clamp(dx / dt, -18, 18);
        vz = clamp(dz / dt, -18, 18);
      } else {
        vx = vz = 0;
      }
      if (d) {
        vx = vz = 0;
        magnify(f / d, u - width / 2, v - height / 2, e.pointerType === 'touch');
      } else {
        trip = undefined;
        previousView = undefined;
        if (e.pointerType === 'touch') touchPending = true;
        else move();
      }
    },
    opts,
  );
  hud.addEventListener(
    'pointerup',
    (e) => {
      if (tiltDrag?.id === e.pointerId) return finishTilt(e);
      if (!pointers.delete(e.pointerId) || moved) return;
      vx = vz = 0;
      const t = hit(e.offsetX, e.offsetY);
      if (!t) return;
      if (props.confirming) previousView = undefined;
      if (scale >= overviewScale) {
        point(t);
        return props.onSelectTile(t.x, t.y);
      }
      hover = t;
      trip = undefined;
      [x, z] = center(t.x, t.y);
      zoom = targetZoom = 1;
      move();
    },
    opts,
  );
  function cancelPointer(e: PointerEvent) {
    if (tiltDrag?.id === e.pointerId) finishTilt();
    pointers.delete(e.pointerId);
  }
  hud.addEventListener('lostpointercapture', cancelPointer, opts);
  hud.addEventListener('pointercancel', cancelPointer, opts);
  window.addEventListener('blur', () => finishTilt(), opts);
  hud.addEventListener('auxclick', (e) => {
    if (e.button === 1) e.preventDefault();
  }, opts);
  hud.addEventListener('pointerleave', () => {
    if (hover) point(undefined);
  }, opts);
  hud.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (tiltDrag) return;
      magnify(Math.exp(-e.deltaY * 0.0015), e.offsetX - width / 2, e.offsetY - height / 2);
    },
    { ...opts, passive: false },
  );
  const panMini = (e: PointerEvent) => {
    const rect = mini.getBoundingClientRect();
    const frame = parseFloat(getComputedStyle(mini).paddingLeft);
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    trip = undefined;
    previousView = undefined;
    x = (((localX - frame) / Math.max(1, mini.clientWidth - 2 * frame)) * (COLS + 0.5) - 0.5) * W;
    z = (((localY - frame) / Math.max(1, mini.clientHeight - 2 * frame)) * ROWS - 0.5) * 1.5;
    move();
  };
  let miniDragging = false;
  mini.addEventListener(
    'pointerdown',
    (e) => {
      miniDragging = true;
      mini.setPointerCapture(e.pointerId);
      panMini(e);
    },
    opts,
  );
  mini.addEventListener(
    'pointermove',
    (e) => {
      if (!miniDragging) return;
      panMini(e);
    },
    opts,
  );
  const stopMini = () => {
    miniDragging = false;
  };
  mini.addEventListener('pointerup', stopMini, opts);
  mini.addEventListener('pointercancel', stopMini, opts);
  hud.addEventListener(
    'keydown',
    (e) => {
      const t = props.selectedTile ?? { gx: START.x, gy: START.y };
      if (e.key === 'Enter') {
        // Otherwise the same key press also activates the first button of the dialog it opens.
        e.preventDefault();
        props.onSelectTile(t.gx, t.gy);
        return;
      }
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      trip = undefined;
      const tx = clamp(t.gx + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'), 0, COLS - 1);
      const ty = clamp(t.gy + Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'), 0, ROWS - 1);
      previousView = undefined;
      [x, z] = center(tx, ty);
      hover = props.grid[ty][tx];
      move();
      if (props.selectedBuilding && !props.confirming) props.onNavigate(tx, ty);
      else props.onSelectTile(tx, ty);
    },
    opts,
  );
  update(props);
  // A canvas does not redraw itself once the font has arrived.
  document.fonts.load(labelFont).then(
    () => events.signal.aborted || drawHUD(),
    () => {},
  );
  const observer = new ResizeObserver(resize);
  observer.observe(hud);
  resize();
  frame = requestAnimationFrame(tick);
  return {
    update,
    magnify,
    drawHUD,
    tilt,
    reset() {
      trip = undefined;
      vx = vz = 0;
      if (props.confirming) {
        zoom = targetZoom = Math.max(1, zoom);
        move(true);
        return;
      }
      zoom = targetZoom = 1;
      [x, z] = home;
      move();
    },
    /** Shows the whole valley, or returns to normal size if it is already in view. */
    overview() {
      trip = undefined;
      vx = vz = 0;
      if (scale < overviewScale) zoom = targetZoom = 1;
      else {
        zoom = targetZoom = farZoom();
        [x, z] = middle;
      }
      move();
    },
    /** Smoothly flies to a map tile for quick valley navigation. */
    jumpTo(gx: number, gy: number) {
      vx = vz = 0;
      previousView = undefined;
      const [tx, tz] = center(gx, gy);
      const nextZoom = Math.max(1.05, Math.min(1.6, zoom < overviewScale ? 1.15 : zoom));
      flyTo([tx, tz, nextZoom]);
      move();
    },
    dispose() {
      finishTilt();
      cancelAnimationFrame(frame);
      events.abort();
      observer.disconnect();
      if (pulse) {
        scene.remove(pulse.mesh, pulse.echo);
        pulse.mat.dispose();
        pulse.echoMat.dispose();
      }
      clearBurst();
      pulseGeo.dispose();
      model.dispose();
      clearGhost();
      vignette.dispose();
      grain.dispose();
      weather.dispose();
      sun.shadow.dispose();
      if (scene.overrideMaterial instanceof T.Material) scene.overrideMaterial.dispose();
      renderer.dispose();
    },
  };
}

export function RurMap(props: Props) {
  const [fallback, setFallback] = useState(false);
  const [tiltOpen, setTiltOpen] = useState(false);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [preferredTilt, setPreferredTilt] = useState(savedTilt);
  const angle = preferredTilt ?? homeAngle(props.design);
  const tiltTools = useRef<HTMLDivElement>(null);
  const placesTools = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null),
    hud = useRef<HTMLCanvasElement>(null),
    mini = useRef<HTMLCanvasElement>(null),
    spot = useRef<HTMLElement>(null),
    forecast = useRef<HTMLElement>(null),
    impact = useRef<HTMLElement>(null);
  const view = useRef<ReturnType<typeof createView>>(null);
  useEffect(() => {
    if (fallback) return;
    const surface = canvas.current!;
    const lost = () => setFallback(true);
    surface.addEventListener('webglcontextlost', lost);
    view.current = createView(
      surface,
      hud.current!,
      mini.current!,
      spot.current!,
      forecast.current!,
      impact.current!,
      props,
      angle,
      setPreferredTilt,
    );
    if (!view.current) setFallback(true);
    return () => {
      surface.removeEventListener('webglcontextlost', lost);
      view.current?.dispose();
      view.current = null;
    };
  }, [fallback]);
  useEffect(() => view.current?.update(props), [props]);
  useEffect(() => {
    view.current?.drawHUD();
    if (!tiltOpen && !placesOpen) return;
    const close = (e: PointerEvent) => {
      if (e.button === 1 && e.target === hud.current) return;
      if (tiltOpen && !tiltTools.current?.contains(e.target as Node)) setTiltOpen(false);
      if (placesOpen && !placesTools.current?.contains(e.target as Node)) setPlacesOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [tiltOpen, placesOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape' && placesOpen) {
        e.stopPropagation();
        setPlacesOpen(false);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || props.confirming) return;
      if (e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setTiltOpen(false);
        setPlacesOpen((v) => !v);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [placesOpen, props.confirming]);
  const changeAngle = (value: number | null) => {
    setPreferredTilt(value);
    saveTilt(value);
  };
  useEffect(() => view.current?.tilt(angle), [angle]);
  const majorGroups = React.useMemo(() => {
    const cells = props.grid.flat();
    const order = ['Unterlauf', 'Mittellauf', 'Oberlauf'] as const;
    const places = PLACES.filter((p) => p.major).sort((a, b) => a.y - b.y);
    return order.map((zone) => ({
      zone,
      items: places
        .filter((p) => reach(p.y) === zone)
        .map((place) => {
          const nearby = cells.filter(
            (t) => Math.abs(t.x - place.x) <= 2 && Math.abs(t.y - place.y) <= 2,
          );
          const flooded = nearby.some((t) => t.flooded);
          const worn = nearby.some((t) => t.buildingId && (t.wear ?? 0) >= 70);
          const meta =
            place.x === DAM.x && place.y === DAM.y
              ? `${Math.round(props.stats?.reservoir ?? 70)} %`
              : undefined;
          return { place, flooded, worn, meta };
        }),
    }));
  }, [props.grid, props.stats?.reservoir]);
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
      <i ref={spot} className="rur-spot" hidden />
      <aside ref={forecast} className="rur-forecast" hidden aria-hidden="true" />
      <aside ref={impact} className="rur-impact" hidden aria-hidden="true" />
      <canvas
        ref={mini}
        width={mapWidth}
        height={mapHeight}
        className="rur-mini"
        aria-label="Minikarte – klicken oder ziehen zum Navigieren"
        title="Klicken oder ziehen, um direkt ins Tal zu springen"
      />
      <div className="rur-tools zoom">
        {!props.confirming && (
          <button title="Ganzes Tal zeigen" onClick={() => view.current?.overview()}>
            <MapIcon />
            Tal
          </button>
        )}
        <div
          hidden={props.confirming}
          ref={placesTools}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !placesOpen) return;
            e.stopPropagation();
            setPlacesOpen(false);
          }}
        >
          <button
            title="Schnell zu Orten im Rurtal springen (O)"
            aria-expanded={placesOpen}
            onClick={() => {
              setTiltOpen(false);
              setPlacesOpen((v) => !v);
            }}
          >
            <MapPin />
            Orte
          </button>
          {placesOpen && (
            <div className="rur-places-popover" role="region" aria-label="Orte im Rurtal">
              {majorGroups.map(({ zone, items }) => (
                <section key={zone}>
                  <h4>{zone}</h4>
                  {items.map(({ place, flooded, worn, meta }) => (
                    <button
                      key={`${place.x}-${place.y}`}
                      type="button"
                      onClick={() => {
                        view.current?.jumpTo(place.x, place.y);
                        setPlacesOpen(false);
                      }}
                    >
                      <span className="place-name">{place.name}</span>
                      <span className="place-badges">
                        {meta && <small>{meta}</small>}
                        {flooded && (
                          <i
                            className="place-dot"
                            data-tone="flood"
                            title="Hochwasser in der Nähe"
                            aria-label="Hochwasser in der Nähe"
                          />
                        )}
                        {worn && (
                          <i
                            className="place-dot"
                            data-tone="wear"
                            title="Anlage wartungsbedürftig"
                            aria-label="Anlage wartungsbedürftig"
                          />
                        )}
                      </span>
                    </button>
                  ))}
                </section>
              ))}
            </div>
          )}
        </div>
        <div
          hidden={props.confirming}
          ref={tiltTools}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !tiltOpen) return;
            // Only the slider closes, not the menu behind it.
            e.stopPropagation();
            setTiltOpen(false);
          }}
        >
          <button
            title="Karte neigen"
            aria-expanded={tiltOpen}
            onClick={() => {
              setPlacesOpen(false);
              setTiltOpen(!tiltOpen);
            }}
          >
            <Tilt />
            Neigen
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
      </div>
    </>
  );
}
