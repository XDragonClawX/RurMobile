/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState, MouseEvent, TouchEvent } from 'react';
import { TileData, TerrainType, BuildingType } from '../types';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { COLS, PLACES, ROWS, START } from '../rurtal';
import { SEASONS } from '../seasons';

interface IsometricMapProps {
  grid: TileData[][];
  selectedTile: { gx: number; gy: number } | null;
  onSelectTile: (gx: number, gy: number) => void;
  activeOverlay: 'none' | 'wrrl' | 'ffh' | 'flood';
  selectedBuilding?: BuildingType | null;
  season: number;
}

// Fixed dimensions for modern symmetric pointy-top hex grid (Tactical 2D bird's-eye view!)
const HEX_W = 90;
const HEX_H = 104;

// AAA Terrain palette — rich, layered, saturated
const T_STYLE: Record<TerrainType, { fill: string; fillDark: string; fillLight: string; stroke: string; accent: string }> = {
  Water:    { fill: '#2D7FC4', fillDark: '#1A5A9A', fillLight: '#6AB8E8', stroke: '#1A5080', accent: '#A8D8F0' },
  Wiese:    { fill: '#5AB830', fillDark: '#337518', fillLight: '#8EE055', stroke: '#2A6010', accent: '#B8EE88' },
  Auwald:   { fill: '#2A6820', fillDark: '#183D10', fillLight: '#458038', stroke: '#102810', accent: '#70A860' },
  Acker:    { fill: '#C8A020', fillDark: '#8A6808', fillLight: '#EDD040', stroke: '#786010', accent: '#F0DC80' },
  Gewerbe:  { fill: '#6A7880', fillDark: '#404E58', fillLight: '#9AAAB5', stroke: '#303C44', accent: '#C0CED6' },
  Siedlung: { fill: '#C85E20', fillDark: '#883808', fillLight: '#E88040', stroke: '#703010', accent: '#F8C098' },
};

/** Meadow, forest and field in the colours of the season. */
const seasonStyle = (terrain: TerrainType, season: number) => {
  const style = T_STYLE[terrain] || T_STYLE.Wiese,
    { grass, forest, field } = SEASONS[season].map;
  const fill = terrain === 'Wiese' ? grass : terrain === 'Auwald' ? forest : terrain === 'Acker' ? field : null;
  if (!fill) return style;
  const mix = (target: number, amount: number) =>
    '#' + [1, 3, 5].map((i) => Math.round(parseInt(fill.slice(i, i + 2), 16) * (1 - amount) + target * amount).toString(16).padStart(2, '0')).join('');
  return { ...style, fill, fillDark: mix(0, 0.3), fillLight: mix(255, 0.35) };
};

/** The offset at which the starting town lies in the middle of the view. */
const homeOffset = (container: HTMLElement, zoom: number) => ({
  x: container.clientWidth / 2 - (START.x + 0.5) * HEX_W * zoom,
  y: container.clientHeight / 2 - (START.y * 0.75 + 0.5) * HEX_H * zoom,
});

const getTileSeed = (gx: number, gy: number) => Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;

// ── AAA Terrain Art Functions ────────────────────────────────────────────

// Shared shadow helper
const dropShadow = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, zoom: number) => {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 4 * zoom;
  ctx.shadowOffsetX = 1.5 * zoom;
  ctx.shadowOffsetY = 2 * zoom;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

// AAA grass tuft — layered blades with tip highlights
const drawGrassTuft = (ctx: CanvasRenderingContext2D, tx: number, ty: number, zoom: number, seed: number) => {
  const blades = 4;
  for (let i = 0; i < blades; i++) {
    const bx = tx + Math.sin(seed * 3.1 + i * 2.4) * 5 * zoom;
    const by = ty + Math.cos(seed * 2.7 + i * 1.9) * 4 * zoom;
    const h = (3 + Math.abs(seed * 7 + i) % 3) * zoom;
    const angle = Math.sin(seed * 5 + i) * 0.4;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(angle);
    // Blade shadow
    ctx.strokeStyle = 'rgba(30,80,10,0.4)';
    ctx.lineWidth = 1.2 * zoom;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0.5 * zoom, -h); ctx.stroke();
    // Blade main
    ctx.strokeStyle = '#5DB530';
    ctx.lineWidth = 1.0 * zoom;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -h); ctx.stroke();
    // Tip highlight
    ctx.strokeStyle = '#90E050';
    ctx.lineWidth = 0.6 * zoom;
    ctx.beginPath(); ctx.moveTo(0, -h * 0.5); ctx.lineTo(-0.3 * zoom, -h); ctx.stroke();
    ctx.restore();
  }
};

// AAA wildflower
const drawFlower = (ctx: CanvasRenderingContext2D, tx: number, ty: number, zoom: number, color = '#FFFFFF') => {
  ctx.save();
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath(); ctx.arc(tx + zoom, ty + zoom, 3 * zoom, 0, Math.PI * 2); ctx.fill();
  // Petals
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(tx + Math.cos(a) * 3 * zoom, ty + Math.sin(a) * 3 * zoom, 1.8 * zoom, 1.2 * zoom, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // Center disc
  const cg = ctx.createRadialGradient(tx, ty, 0, tx, ty, 2 * zoom);
  cg.addColorStop(0, '#FFE040');
  cg.addColorStop(1, '#D48000');
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.arc(tx, ty, 2 * zoom, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
};

// AAA flat star for pine
const drawFlatStar = (ctx: CanvasRenderingContext2D, cx: number, cy: number, rOut: number, rIn: number, points: number) => {
  ctx.beginPath();
  const step = Math.PI / points;
  for (let i = 0; i < 2 * points; i++) {
    const a = i * step - Math.PI / 2;
    const r = i % 2 === 0 ? rOut : rIn;
    const x = cx + Math.cos(a) * r; const y = cy + Math.sin(a) * r;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
};

// AAA pine tree — multi-ring star with depth
const drawPine = (ctx: CanvasRenderingContext2D, tx: number, ty: number, size: number, zoom: number) => {
  const r = size * 1.6 * zoom;
  ctx.save();
  // Drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 4 * zoom;
  ctx.shadowOffsetX = 1.5 * zoom; ctx.shadowOffsetY = 2 * zoom;
  ctx.fillStyle = '#1A3D10';
  drawFlatStar(ctx, tx, ty, r, r * 0.45, 8);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#245A18';
  drawFlatStar(ctx, tx - 0.5 * zoom, ty - 0.5 * zoom, r * 0.72, r * 0.36, 8);
  ctx.fillStyle = '#3A7A28';
  drawFlatStar(ctx, tx - 1 * zoom, ty - 1 * zoom, r * 0.46, r * 0.22, 8);
  // Tiny highlight
  ctx.fillStyle = 'rgba(100,200,80,0.4)';
  drawFlatStar(ctx, tx - 1.5 * zoom, ty - 1.5 * zoom, r * 0.22, r * 0.1, 8);
  ctx.restore();
};

// AAA oak tree — layered organic blob
const drawOak = (ctx: CanvasRenderingContext2D, tx: number, ty: number, size: number, zoom: number) => {
  const r = size * 1.7 * zoom;
  ctx.save();
  // Drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 5 * zoom;
  ctx.shadowOffsetX = 2 * zoom; ctx.shadowOffsetY = 2.5 * zoom;
  ctx.fillStyle = '#1C3E0E';
  ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  // Mid layer
  ctx.fillStyle = '#2D5E1A';
  ctx.beginPath(); ctx.arc(tx - 0.6 * zoom, ty - 0.6 * zoom, r * 0.82, 0, Math.PI * 2); ctx.fill();
  // Highlight blob
  ctx.fillStyle = '#478830';
  ctx.beginPath(); ctx.arc(tx - 1.5 * zoom, ty - 1.8 * zoom, r * 0.60, 0, Math.PI * 2); ctx.fill();
  // Specular highlight
  const hg = ctx.createRadialGradient(tx - 2 * zoom, ty - 2.5 * zoom, 0, tx - 1 * zoom, ty - 1.5 * zoom, r * 0.4);
  hg.addColorStop(0, 'rgba(140,220,80,0.35)');
  hg.addColorStop(1, 'rgba(140,220,80,0)');
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(tx - 1 * zoom, ty - 1.5 * zoom, r * 0.55, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
};

// AAA house — top-down with roof detail, windows, shadow
const drawHouse = (ctx: CanvasRenderingContext2D, tx: number, ty: number, zoom: number, roofHue = '#C85020') => {
  const w = 8 * zoom; const h = 6 * zoom;
  ctx.save();
  // Shadow footprint
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(tx + 2 * zoom, ty + 2 * zoom, w, h * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  // Roof dark side
  ctx.fillStyle = shadeHex(roofHue, -0.35);
  ctx.beginPath(); ctx.rect(tx - w, ty, w * 2, h); ctx.fill();
  // Roof bright side
  ctx.fillStyle = roofHue;
  ctx.beginPath(); ctx.rect(tx - w, ty - h, w * 2, h); ctx.fill();
  // Ridge highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.50)';
  ctx.lineWidth = 1.2 * zoom; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(tx - w + zoom, ty); ctx.lineTo(tx + w - zoom, ty); ctx.stroke();
  // Chimney
  ctx.fillStyle = '#6E4A28';
  ctx.fillRect(tx + w * 0.35, ty - h * 0.85, 2.2 * zoom, 2.2 * zoom);
  ctx.fillStyle = '#3A2410';
  ctx.fillRect(tx + w * 0.35, ty - h * 0.85, 2.2 * zoom, 0.8 * zoom);
  // Two tiny windows
  ctx.fillStyle = 'rgba(200,230,255,0.75)';
  ctx.fillRect(tx - w * 0.55, ty - h * 0.55, 2.2 * zoom, 1.8 * zoom);
  ctx.fillRect(tx + w * 0.15, ty - h * 0.55, 2.2 * zoom, 1.8 * zoom);
  ctx.restore();
};

// Utility: shade hex colour
const shadeHex = (hex: string, factor: number) => {
  const r = parseInt(hex.slice(1,3), 16); const g = parseInt(hex.slice(3,5), 16); const b = parseInt(hex.slice(5,7), 16);
  const f = factor < 0 ? 1 + factor : 1;
  const a = factor < 0 ? 0 : factor * 255;
  const nr = Math.min(255, Math.round(factor < 0 ? r * f : r + a));
  const ng = Math.min(255, Math.round(factor < 0 ? g * f : g + a));
  const nb = Math.min(255, Math.round(factor < 0 ? b * f : b + a));
  return `#${nr.toString(16).padStart(2,'0')}${ng.toString(16).padStart(2,'0')}${nb.toString(16).padStart(2,'0')}`;
};

// AAA factory — detailed industrial top-down
const drawFactory = (ctx: CanvasRenderingContext2D, tx: number, ty: number, zoom: number) => {
  const w = 10 * zoom; const h = 8 * zoom;
  ctx.save();
  // Shadow
  ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 5 * zoom;
  ctx.shadowOffsetX = 2 * zoom; ctx.shadowOffsetY = 3 * zoom;
  ctx.fillStyle = '#3A4650';
  ctx.beginPath(); ctx.roundRect(tx - w, ty - h * 0.5, w * 2, h, 2 * zoom); ctx.fill();
  ctx.shadowBlur = 0;
  // Secondary wing
  ctx.fillStyle = '#2C3840';
  ctx.beginPath(); ctx.roundRect(tx - w * 0.7, ty - h, w * 1.4, h * 0.65, 2 * zoom); ctx.fill();
  // Roof ridges (sawtooth)
  ctx.strokeStyle = 'rgba(100,140,160,0.5)'; ctx.lineWidth = 1.5 * zoom;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(tx + i * 3 * zoom, ty - h * 0.45);
    ctx.lineTo(tx + i * 3 * zoom, ty + h * 0.45);
    ctx.stroke();
  }
  // Roof highlight
  const rg = ctx.createLinearGradient(tx, ty - h * 0.5, tx, ty + h * 0.5);
  rg.addColorStop(0, 'rgba(255,255,255,0.10)');
  rg.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.roundRect(tx - w, ty - h * 0.5, w * 2, h, 2 * zoom); ctx.fill();
  // Chimneys
  for (const [ox, oy] of [[w * 0.5, -h * 0.5],[-w * 0.3, -h * 0.8]]) {
    ctx.fillStyle = '#1E2830';
    ctx.beginPath(); ctx.arc(tx + ox, ty + oy, 3.5 * zoom, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#C83020'; ctx.lineWidth = 1.2 * zoom;
    ctx.beginPath(); ctx.arc(tx + ox, ty + oy, 3.5 * zoom, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
};

// AAA hay bale
const drawHayBale = (ctx: CanvasRenderingContext2D, tx: number, ty: number, zoom: number) => {
  const r = 4 * zoom;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 3 * zoom;
  ctx.shadowOffsetX = 1 * zoom; ctx.shadowOffsetY = 1.5 * zoom;
  const bg = ctx.createRadialGradient(tx - r * 0.3, ty - r * 0.3, 0, tx, ty, r);
  bg.addColorStop(0, '#F0C840'); bg.addColorStop(0.6, '#C89020'); bg.addColorStop(1, '#886010');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,220,60,0.6)'; ctx.lineWidth = 0.8 * zoom;
  ctx.beginPath(); ctx.arc(tx, ty, r * 0.68, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(tx, ty, r * 0.38, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
};

export const IsometricMap: React.FC<IsometricMapProps> = ({
  grid,
  selectedTile,
  onSelectTile,
  activeOverlay,
  selectedBuilding = null,
  season
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement>(null);

  // Tablet navigation state
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1.1);
  const [isDragging, setIsDragging] = useState(false);
  const [isPanningMinimap, setIsPanningMinimap] = useState(false);
  const [hoverTile, setHoverTile] = useState<{ gx: number; gy: number } | null>(null);

  const dragStart = useRef({ x: 0, y: 0 });
  const currentOffset = useRef({ x: 0, y: 0 });

  const resetView = () => {
    const container = containerRef.current;
    if (!container) return;

    const nextOffset = homeOffset(container, 1.1);

    setZoom(1.1);
    setDragOffset(nextOffset);
    currentOffset.current = nextOffset;
  };

  const panToMinimapCoords = (mx: number, my: number) => {
    const mini = minimapCanvasRef.current;
    const canvas = canvasRef.current;
    if (!mini || !canvas) return;

    const mW = mini.width;
    const mH = mini.height;

    const clmx = Math.max(0, Math.min(mW, mx));
    const clmy = Math.max(0, Math.min(mH, my));

    const gridW = (COLS + 0.5) * HEX_W;
    const gridH = (ROWS * 0.75 + 0.25) * HEX_H;
    const gridX = (clmx / mW) * gridW;
    const gridY = (clmy / mH) * gridH;

    const newOx = canvas.width / 2 - gridX * zoom;
    const newOy = canvas.height / 2 - gridY * zoom;

    setDragOffset({ x: newOx, y: newOy });
    currentOffset.current = { x: newOx, y: newOy };
  };

  const handleMinimapDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const rect = minimapCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const computedMX = (mx / rect.width) * (minimapCanvasRef.current?.width || 1);
    const computedMY = (my / rect.height) * (minimapCanvasRef.current?.height || 1);

    setIsPanningMinimap(true);
    panToMinimapCoords(computedMX, computedMY);
  };

  const handleMinimapMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isPanningMinimap) return;
    e.stopPropagation();
    const rect = minimapCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const computedMX = (mx / rect.width) * (minimapCanvasRef.current?.width || 1);
    const computedMY = (my / rect.height) * (minimapCanvasRef.current?.height || 1);

    panToMinimapCoords(computedMX, computedMY);
  };

  const handleMinimapUpOrLeave = () => {
    setIsPanningMinimap(false);
  };

  const handleMinimapTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const touch = e.touches[0];
    const rect = minimapCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = touch.clientX - rect.left;
    const my = touch.clientY - rect.top;

    const computedMX = (mx / rect.width) * (minimapCanvasRef.current?.width || 1);
    const computedMY = (my / rect.height) * (minimapCanvasRef.current?.height || 1);

    setIsPanningMinimap(true);
    panToMinimapCoords(computedMX, computedMY);
  };

  const handleMinimapTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!isPanningMinimap) return;
    e.stopPropagation();
    const touch = e.touches[0];
    const rect = minimapCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = touch.clientX - rect.left;
    const my = touch.clientY - rect.top;

    const computedMX = (mx / rect.width) * (minimapCanvasRef.current?.width || 1);
    const computedMY = (my / rect.height) * (minimapCanvasRef.current?.height || 1);

    panToMinimapCoords(computedMX, computedMY);
  };

  const handleMinimapTouchEnd = () => {
    setIsPanningMinimap(false);
  };

  // Handle resizing via ResizeObserver to handle layout and sidebar changes cleanly without stretching
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver((entries) => {
      window.requestAnimationFrame(() => {
        const canvas = canvasRef.current;
        if (!canvas || !entries || entries.length === 0) return;
        const entry = entries[0];
        const { width, height } = entry.contentRect;
        // set pixel size equal to styled/actual size
        canvas.width = Math.floor(width);
        canvas.height = Math.floor(height);
      });
    });

    resizeObserver.observe(container);

    // Center map initially, once dimensions are ready
    if (container.clientWidth > 0 && container.clientHeight > 0) {
      setDragOffset(homeOffset(container, 1.1));
      currentOffset.current = homeOffset(container, 1.1);
    } else {
      // Fallback center defaults if container not styled yet
      setDragOffset({ x: 300, y: 150 });
      currentOffset.current = { x: 300, y: 150 };
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  // Animation ticks
  const animationRef = useRef<number>(0);
  const startTime = useRef<number>(Date.now());

  const getTileCenter = (gx: number, gy: number, ox: number, oy: number, currentZoom: number) => {
    const col_offset = (gy % 2) * HEX_W * 0.5;
    return [
      ox + (gx * HEX_W + col_offset + HEX_W * 0.5) * currentZoom,
      oy + (gy * HEX_H * 0.75 + HEX_H * 0.5) * currentZoom,
    ];
  };

  const getHexPts = (cx: number, cy: number, w: number, h: number) => {
    const hw = w / 2;
    const hh = h / 2;
    const q = hh * 0.5;
    return [
      [cx,      cy - hh], // top
      [cx + hw, cy - q],  // top-right
      [cx + hw, cy + q],  // bot-right
      [cx,      cy + hh], // bottom
      [cx - hw, cy + q],  // bot-left
      [cx - hw, cy - q],  // top-left
    ];
  };

  const hitTest = (mx: number, my: number): { gx: number; gy: number } | null => {
    let best: { gx: number; gy: number } | null = null;
    let bestDist = Infinity;

    for (let gy = 0; gy < ROWS; gy++) {
      for (let gx = 0; gx < COLS; gx++) {
        const [cx, cy] = getTileCenter(gx, gy, dragOffset.x, dragOffset.y, zoom);
        const dist = Math.hypot(mx - cx, my - cy);
        if (dist < bestDist) {
          bestDist = dist;
          best = { gx, gy };
        }
      }
    }

    // Hit test boundary matching hex radius
    const threshold = HEX_W * 0.52 * zoom;
    return bestDist < threshold ? best : null;
  };

  // ── Render Frame ──
  useEffect(() => {
    let active = true;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas || !active) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const elapsed = prefersReducedMotion ? 0 : (Date.now() - startTime.current) / 1000;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Kartentisch — warme Pergament-Tischfläche
      const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      bgGrad.addColorStop(0, '#E7E2CC');
      bgGrad.addColorStop(1, '#DDD3B5');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtile Rasterlinen (Kartentisch-Stil)
      ctx.strokeStyle = 'rgba(34,40,42,.025)';
      ctx.lineWidth = 1;
      for (let lx = 0; lx < canvas.width; lx += 39) {
        ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, canvas.height); ctx.stroke();
      }

      // Sehr leichte Vignette an den Rändern
      const grad = ctx.createRadialGradient(
        canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.35,
        canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) * 0.72
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(34,40,42,0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Drawing hex grid in clean 2D top-down sequential layer order
      for (let gy = 0; gy < ROWS; gy++) {
        for (let gx = 0; gx < COLS; gx++) {
          const cell = grid[gy]?.[gx];
          if (!cell) continue;

          const [cx, cy] = getTileCenter(gx, gy, dragOffset.x, dragOffset.y, zoom);

          // Cull cells off-screen
          const buffer = HEX_W * zoom;
          if (cx < -buffer || cx > canvas.width + buffer || cy < -buffer || cy > canvas.height + buffer) {
            continue;
          }

          const style = seasonStyle(cell.terrain, season);
          const isHov = hoverTile && hoverTile.gx === gx && hoverTile.gy === gy;
          const isSel = selectedTile && selectedTile.gx === gx && selectedTile.gy === gy;

          const w = (HEX_W - 1) * zoom;
          const h = (HEX_H - 1) * zoom;
          const pts = getHexPts(cx, cy, w, h);

          // ── Helper: clip to this hex ──
          const clipHex = () => {
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
          };
          clipHex();

          // ── PASS 1: Base radial gradient (AAA lit-from-above) ──
          let baseColor = style.fill;
          if (cell.terrain === 'Water') {
            const phase = (gx * 0.35 + gy * 0.6) + elapsed * 1.2;
            const wave = Math.sin(phase) * 10;
            baseColor = `rgb(${45 + Math.round(wave * 0.3)},${127 + Math.round(wave * 0.8)},${196 + Math.round(wave * 0.3)})`;
          }
          const bg = ctx.createRadialGradient(cx - w * 0.2, cy - h * 0.28, 0, cx, cy, w * 0.72);
          bg.addColorStop(0, style.fillLight);
          bg.addColorStop(0.5, baseColor);
          bg.addColorStop(1, style.fillDark);
          ctx.fillStyle = bg; ctx.fill();

          // ── PASS 2: Directional light (top-left bright / bottom-right shadow) ──
          const lg = ctx.createLinearGradient(pts[5][0], pts[5][1], pts[2][0], pts[2][1]);
          lg.addColorStop(0, 'rgba(255,255,255,0.22)');
          lg.addColorStop(0.35, 'rgba(255,255,255,0.0)');
          lg.addColorStop(1, 'rgba(0,0,0,0.20)');
          clipHex(); ctx.fillStyle = lg; ctx.fill();

          // ── PASS 3: Hover overlay ──
          if (isHov && !isSel) {
            clipHex(); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
          }

          // ── PASS 4: Terrain art (clipped) ──
          ctx.save(); clipHex(); ctx.clip();
          const seed = getTileSeed(gx, gy);

          if (cell.terrain === 'Wiese') {
            const count = 3 + Math.floor(Math.abs(seed * 4) % 3);
            for (let i = 0; i < count; i++)
              drawGrassTuft(ctx, cx + Math.sin(seed+i*1.7)*14*zoom, cy + Math.cos(seed+i*2.3)*12*zoom, zoom, seed+i);
            if (season !== 3 && Math.abs(seed * 9) % 3 < 1.0) {
              const flowerColors = ['#FFFFFF','#FFE8F0','#E8FFEE','#FFFCE0'];
              drawFlower(ctx, cx + Math.sin(seed+6.3)*11*zoom, cy + Math.cos(seed+3.8)*10*zoom, zoom, flowerColors[Math.floor(Math.abs(seed*11))%4]);
            }
          } else if (cell.terrain === 'Auwald') {
            const tc = 2 + Math.floor(Math.abs(seed * 5) % 3);
            // shadows first
            for (let i = 0; i < tc; i++) {
              const ox = Math.sin(seed*2+i*3.1)*15*zoom, oy = Math.cos(seed*1.5+i*2.5)*13*zoom;
              const r = (3.5 + Math.abs(seed*5+i)%2.5) * 1.7 * zoom;
              ctx.fillStyle = 'rgba(0,0,0,0.20)';
              ctx.beginPath(); ctx.ellipse(cx+ox+2*zoom, cy+oy+2.5*zoom, r*0.88, r*0.58, 0, 0, Math.PI*2); ctx.fill();
            }
            for (let i = 0; i < tc; i++) {
              const ox = Math.sin(seed*2+i*3.1)*15*zoom, oy = Math.cos(seed*1.5+i*2.5)*13*zoom;
              const sz = 3.5 + Math.abs(seed*5+i)%2.5;
              Math.abs(seed*13+i*7)%2 > 0.7 ? drawPine(ctx, cx+ox, cy+oy, sz, zoom) : drawOak(ctx, cx+ox, cy+oy, sz, zoom);
            }
            if (season > 1) {
              ctx.globalAlpha = 0.45; ctx.fillStyle = season === 2 ? '#e8741f' : '#ffffff';
              clipHex(); ctx.fill(); ctx.globalAlpha = 1;
            }
          } else if (cell.terrain === 'Acker') {
            const ang = Math.sin(seed * 4) * 0.3;
            ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
            for (let i = -8; i <= 8; i++) {
              const off = i * 5.5 * zoom;
              ctx.strokeStyle = i%2===0 ? 'rgba(90,50,8,0.22)' : 'rgba(220,175,55,0.18)';
              ctx.lineWidth = (i%2===0 ? 1.8 : 1.2) * zoom;
              ctx.beginPath(); ctx.moveTo(off,-30*zoom); ctx.lineTo(off,30*zoom); ctx.stroke();
            }
            ctx.restore();
            if (season === 1 && Math.abs(seed*7)%3 < 1.0)
              drawHayBale(ctx, cx+Math.sin(seed+1.2)*10*zoom, cy+Math.cos(seed+2.1)*9*zoom, zoom);
          } else if (cell.terrain === 'Siedlung') {
            const hc = 1 + Math.floor(Math.abs(seed*3)%2);
            const roofHues = ['#C85020','#C87830','#A83820'];
            ctx.strokeStyle = 'rgba(140,90,40,0.22)'; ctx.lineWidth = 1.5*zoom;
            ctx.beginPath(); ctx.moveTo(cx-18*zoom, cy+5*zoom); ctx.lineTo(cx+18*zoom, cy+5*zoom); ctx.stroke();
            for (let i = 0; i < hc; i++)
              drawHouse(ctx, cx+Math.sin(seed*11+i*5.3)*12*zoom, cy+Math.cos(seed*7+i*8.9)*11*zoom, zoom, roofHues[Math.floor(Math.abs(seed*(i+1)*4))%3]);
          } else if (cell.terrain === 'Gewerbe') {
            drawFactory(ctx, cx, cy, zoom);
          } else if (cell.terrain === 'Water') {
            for (let i = 0; i < 3; i++) {
              const ph = (elapsed*1.8+seed*2.5+i*2.1)%(Math.PI*2);
              const rx = Math.cos(ph)*12*zoom, ry = Math.sin(ph*0.7)*8*zoom;
              ctx.strokeStyle = `rgba(255,255,255,${0.18+i*0.04})`; ctx.lineWidth = (1.2-i*0.2)*zoom; ctx.lineCap='round';
              ctx.beginPath(); ctx.moveTo(cx+rx-8*zoom, cy+ry);
              ctx.bezierCurveTo(cx+rx-2*zoom, cy+ry-3*zoom, cx+rx+4*zoom, cy+ry+3*zoom, cx+rx+8*zoom, cy+ry); ctx.stroke();
            }
            for (let s = 0; s < 4; s++) {
              const sph = (elapsed*2.4+seed*7+s*1.57)%(Math.PI*2);
              const sparkle = Math.max(0, Math.sin(sph));
              ctx.fillStyle = `rgba(255,255,255,${sparkle*0.55})`;
              ctx.beginPath(); ctx.arc(cx+Math.cos(seed*3.1+s*1.4)*14*zoom, cy+Math.sin(seed*2.7+s*1.9)*10*zoom, 1.2*zoom*sparkle, 0, Math.PI*2); ctx.fill();
            }
          }
          ctx.restore();

          // ── PASS 5: Overlay layer ──
          if (activeOverlay !== 'none') {
            ctx.save(); clipHex(); ctx.clip();
            if (activeOverlay === 'wrrl') {
              const n = Math.max(0, Math.min(1,(cell.wrrl_quality-1)/4));
              ctx.fillStyle = `rgba(${Math.round(210*n+50*(1-n))},${Math.round(50*n+170*(1-n))},${Math.round(60*n+110*(1-n))},0.50)`; ctx.fill();
            } else if (activeOverlay === 'ffh') {
              ctx.fillStyle = `rgba(74,171,130,${0.1+(cell.ffh_value/100)*0.55})`; ctx.fill();
            } else if (activeOverlay === 'flood') {
              ctx.fillStyle = cell.flood_risk==='Hoch'?'rgba(200,50,50,0.45)':cell.flood_risk==='Mittel'?'rgba(210,140,20,0.40)':'rgba(60,130,220,0.15)'; ctx.fill();
            }
            ctx.restore();
          }

          // ── PASS 6: Hex edge bevel (AAA lighting) ──
          ctx.save();
          // Bright top-left rim
          ctx.beginPath(); ctx.moveTo(pts[5][0],pts[5][1]); ctx.lineTo(pts[0][0],pts[0][1]); ctx.lineTo(pts[1][0],pts[1][1]);
          ctx.strokeStyle='rgba(255,255,255,0.32)'; ctx.lineWidth=1.8*zoom; ctx.stroke();
          // Dark bottom-right shadow
          ctx.beginPath(); ctx.moveTo(pts[2][0],pts[2][1]); ctx.lineTo(pts[3][0],pts[3][1]); ctx.lineTo(pts[4][0],pts[4][1]);
          ctx.strokeStyle='rgba(0,0,0,0.22)'; ctx.lineWidth=1.8*zoom; ctx.stroke();
          ctx.restore();

          // ── PASS 7: Outer border ──
          clipHex();
          ctx.strokeStyle = isSel ? '#2A6F7E' : isHov ? 'rgba(42,111,126,0.5)' : 'rgba(34,40,42,0.15)';
          ctx.lineWidth   = isSel ? 2.5*zoom : isHov ? 1.8*zoom : 0.9*zoom;
          ctx.stroke();

          // ── PASS 8: Selected pulse glow + sparkle corners ──
          if (isSel) {
            const pulse = 0.45 + Math.sin(elapsed * 4.0) * 0.28;
            clipHex(); ctx.strokeStyle=`rgba(42,111,126,${pulse})`; ctx.lineWidth=5*zoom; ctx.stroke();
            for (let c = 0; c < 6; c += 2) {
              const sp = Math.sin(elapsed*5+c*1.05)*0.5+0.5;
              ctx.fillStyle=`rgba(90,175,200,${sp*0.85})`;
              ctx.beginPath(); ctx.arc(pts[c][0],pts[c][1],2.5*zoom,0,Math.PI*2); ctx.fill();
            }
          }

          // Draw crucial strategic overlay indicators when overlay layers are active
          if (activeOverlay !== 'none') {
            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.08)';
            ctx.shadowBlur = 3 * zoom;
            ctx.shadowOffsetY = 1 * zoom;

            // CD: weißer Chip mit CD-Kontur
            ctx.fillStyle = '#FAF7F0';
            ctx.strokeStyle = 'rgba(34,40,42,0.35)';
            ctx.lineWidth = 1 * zoom;
            ctx.beginPath();
            ctx.arc(cx, cy, 10 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            // Render stats text
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#22282A';
            ctx.font = `500 ${Math.max(8, Math.floor(9 * zoom))}px "JetBrains Mono"`;

            let displayVal = '';
            if (activeOverlay === 'wrrl') {
              displayVal = `${cell.wrrl_quality.toFixed(1)}`;
            } else if (activeOverlay === 'ffh') {
              displayVal = `${cell.ffh_value}`;
            } else if (activeOverlay === 'flood') {
              displayVal = cell.flood_risk === 'Hoch' ? '🌋' : cell.flood_risk === 'Mittel' ? '⚠️' : '🛡️';
            }
            ctx.fillText(displayVal, cx, cy);
            ctx.restore();
          }

          // Modern strategy game placement hover target ring & ghost preview
          if (isHov && selectedBuilding) {
            ctx.beginPath();
            const placementPts = getHexPts(cx, cy, (HEX_W + 4) * zoom, (HEX_H + 4) * zoom);
            ctx.moveTo(placementPts[0][0], placementPts[0][1]);
            for (let i = 1; i < 6; i++) {
              ctx.lineTo(placementPts[i][0], placementPts[i][1]);
            }
            ctx.closePath();
            const pulse = 0.6 + Math.sin(elapsed * 6.5) * 0.25;
            ctx.strokeStyle = `rgba(16, 185, 129, ${pulse})`;
            ctx.lineWidth = 2 * zoom;
            ctx.stroke();

            // Render a floating preview bubble above the tile
            const hoverBob = Math.sin(elapsed * 4.5 + gx * 0.6 + gy * 0.4) * 1.8 * zoom;
            const previewY = cy - 25 * zoom + hoverBob;

            // Placement preview bubble — glowing
            ctx.save();
            ctx.shadowColor = 'rgba(14,201,124,0.7)';
            ctx.shadowBlur = 12 * zoom;

            ctx.fillStyle = 'rgba(10, 35, 22, 0.95)';
            ctx.strokeStyle = '#0EC97C';
            ctx.lineWidth = 1.5 * zoom;
            ctx.beginPath();
            ctx.arc(cx, previewY, 10 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            // Icon/Emoji inside the green bubble
            ctx.fillStyle = '#0EC97C';
            ctx.font = `bold ${Math.max(8, Math.floor(11 * zoom))}px "Inter"`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(selectedBuilding.icon || '🏗️', cx, previewY);

            // "Platzieren" label below bubble
            ctx.fillStyle = '#0EC97C';
            ctx.font = `bold ${Math.max(8, Math.floor(8 * zoom))}px "Space Grotesk"`;
            ctx.textAlign = 'center';
            ctx.fillText('Platzieren', cx, previewY + 14 * zoom);
          }

          // Draw Buildings or Emojis + Modern Game Floating Pin Bubbles
          if (cell.buildingId) {
            // first, draw custom flat building vectors directly on map base
            if (cell.buildingId === 'windkraft') {
              ctx.save();
              // tower white pole
              ctx.strokeStyle = '#f1f5f9';
              ctx.lineWidth = 2 * zoom;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(cx, cy - 20 * zoom);
              ctx.stroke();

              // rotor hub
              ctx.fillStyle = '#cbd5e1';
              ctx.beginPath();
              ctx.arc(cx, cy - 20 * zoom, 2.2 * zoom, 0, Math.PI * 2);
              ctx.fill();

              // rotating flat blades
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1 * zoom;
              const bladeAngle = elapsed * 3.2 + (gx * 0.5 + gy * 0.2);
              for (let b = 0; b < 3; b++) {
                ctx.beginPath();
                ctx.moveTo(cx, cy - 20 * zoom);
                const angle = bladeAngle + (b * Math.PI * 2) / 3;
                ctx.lineTo(
                  cx + Math.cos(angle) * 11 * zoom,
                  cy - 20 * zoom + Math.sin(angle) * 11 * zoom
                );
                ctx.stroke();
              }
              ctx.restore();
            } else if (cell.buildingId === 'solarpark') {
              ctx.save();
              ctx.fillStyle = '#1e3a8a';
              ctx.strokeStyle = '#3b82f6';
              ctx.lineWidth = 0.8 * zoom;

              // Flat horizontal solar grid square 1
              ctx.fillRect(cx - 7 * zoom, cy - 5 * zoom, 6 * zoom, 5 * zoom);
              ctx.strokeRect(cx - 7 * zoom, cy - 5 * zoom, 6 * zoom, 5 * zoom);

              // Flat horizontal solar grid square 2
              ctx.fillRect(cx + 1 * zoom, cy - 5 * zoom, 6 * zoom, 5 * zoom);
              ctx.strokeRect(cx + 1 * zoom, cy - 5 * zoom, 6 * zoom, 5 * zoom);

              // Flat horizontal solar grid square 3
              ctx.fillRect(cx - 3 * zoom, cy + 1 * zoom, 6 * zoom, 5 * zoom);
              ctx.strokeRect(cx - 3 * zoom, cy + 1 * zoom, 6 * zoom, 5 * zoom);
              ctx.restore();
            }

            // Calculate flat hovering bobbing animation (clean strategic pins)
            const hoverBob = Math.sin(elapsed * 2.6 + gx * 0.6 + gy * 0.4) * 1.5 * zoom;
            const bubbleY = cy - 22 * zoom + hoverBob;

            // Connector line
            ctx.strokeStyle = 'rgba(74, 53, 32, 0.2)';
            ctx.lineWidth = 0.8 * zoom;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx, bubbleY + 5 * zoom);
            ctx.stroke();

            // CD building pin — warmer weißer Chip mit Tinten-Kontur
            ctx.save();
            ctx.shadowColor = 'rgba(34,40,42,0.18)';
            ctx.shadowBlur = 4 * zoom;
            ctx.shadowOffsetY = 1 * zoom;
            ctx.fillStyle = '#FAF7F0';
            ctx.strokeStyle = 'rgba(34,40,42,0.40)';
            ctx.lineWidth = 1 * zoom;
            ctx.beginPath();
            ctx.arc(cx, bubbleY, 10 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            ctx.shadowBlur = 0;

            // Put Emoji inside the bubble
            let iconText = '🌿';
            if (cell.buildingId === 'altarm') iconText = '〰️';
            else if (cell.buildingId === 'auenwald') iconText = '🌲';
            else if (cell.buildingId === 'totholz') iconText = '🪵';
            else if (cell.buildingId === 'ufer_entfesselung') iconText = '🏞️';
            else if (cell.buildingId === 'kiesbett') iconText = '🪨';
            else if (cell.buildingId === 'fischpass') iconText = '🐟';
            else if (cell.buildingId === 'deichrueck') iconText = '🌊';
            else if (cell.buildingId === 'polder') iconText = '💧';
            else if (cell.buildingId === 'sohlgleite') iconText = '〰️';
            else if (cell.buildingId === 'biber_station') iconText = '🦫';
            else if (cell.buildingId === 'lachs_zucht') iconText = '🐟';
            else if (cell.buildingId === 'eisvogel_nist') iconText = '🐦';
            else if (cell.buildingId === 'insektenhotel') iconText = '🌸';
            else if (cell.buildingId === 'solarpark') iconText = '☀️';
            else if (cell.buildingId === 'windkraft') iconText = '🌬️';
            else if (cell.buildingId === 'intensiv_farm') iconText = '🚜';
            else if (cell.buildingId === 'extensive_weide') iconText = '🐄';
            else if (cell.buildingId === 'klaerwerk_upgrade') iconText = '⚗️';
            else if (cell.buildingId === 'rurtalbahn_halt') iconText = '🚇';
            else if (cell.buildingId === 'factory') iconText = '🏭';

            ctx.fillStyle = '#0f172a';
            ctx.font = `bold ${Math.max(8, Math.floor(10 * zoom))}px "Inter"`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(iconText, cx, bubbleY);
          }

          // Draw rising flat smoke from factories
          if (cell.buildingId === 'factory') {
            ctx.save();
            const ph = (elapsed * 1.1) % 1;
            const alpha = 0.4 - ph * 0.4;
            ctx.fillStyle = `rgba(100, 116, 139, ${alpha})`;
            ctx.beginPath();
            ctx.arc(cx + (ph * 8 * zoom), cy - (ph * 10 * zoom), 2 * zoom + ph * 5 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // ── Draw Geography City Labels on Top of Hexes ──
      ctx.textAlign = 'center';
      PLACES.forEach(({ x: gx, y: gy, name }) => {
        const [cx, cy] = getTileCenter(gx, gy, dragOffset.x, dragOffset.y, zoom);
        const textY = cy - 25 * zoom;

        // Cull city labels off screen
        if (cx < 20 || cx > canvas.width - 20 || textY < 10 || textY > canvas.height - 10) return;

        ctx.font = `bold ${Math.max(9, Math.floor(11 * zoom))}px "Space Grotesk"`;
        const tw = ctx.measureText(name).width;

        // CD city label: dark ink chip (Kartentisch-Stil)
        ctx.save();
        ctx.shadowColor = 'rgba(34,40,42,0.22)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = 'rgba(34,40,42,0.88)';
        ctx.strokeStyle = 'rgba(34,40,42,0)';
        ctx.lineWidth = 0;
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2 - 7, textY - 9, tw + 14, 16, 4);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#FAF7F0';
        ctx.fillText(name, cx, textY + 2);
      });

      // ── Draw Minimap Layout ──
      const miniCanvas = minimapCanvasRef.current;
      if (miniCanvas) {
        const mCtx = miniCanvas.getContext('2d');
        if (mCtx) {
          const mW = miniCanvas.width;
          const mH = miniCanvas.height;
          mCtx.clearRect(0, 0, mW, mH);

          // CD minimap — warme Pergamentfarbe
          mCtx.fillStyle = '#EDE5CE';
          mCtx.fillRect(0, 0, mW, mH);

          // Grid coordinates run dynamically matching HEX_W and HEX_H
          const gridW = (COLS + 0.5) * HEX_W;
          const gridH = (ROWS * 0.75 + 0.25) * HEX_H;
          const scaleX = mW / gridW;
          const scaleY = mH / gridH;

          // Draw grid tiles
          for (let gy = 0; gy < ROWS; gy++) {
            for (let gx = 0; gx < COLS; gx++) {
              const cell = grid[gy]?.[gx];
              if (!cell) continue;

              const col_offset = (gy % 2) * HEX_W * 0.5;
              const cx = gx * HEX_W + col_offset + HEX_W * 0.5;
              const cy = gy * HEX_H * 0.75 + HEX_H * 0.5;

              const mx = cx * scaleX;
              const my = cy * scaleY;

              // Terrain visual categories
              let tileColor = '#eadfcc';
              if (cell.terrain === 'Water' || cell.hasRiverConnection) {
                tileColor = '#3a82be';
              } else if (cell.terrain === 'Auwald') {
                tileColor = SEASONS[season].map.forest;
              } else if (cell.terrain === 'Wiese') {
                tileColor = SEASONS[season].map.grass;
              } else if (cell.terrain === 'Acker') {
                tileColor = SEASONS[season].map.field;
              } else if (cell.terrain === 'Siedlung') {
                tileColor = '#e07638';
              } else if (cell.terrain === 'Gewerbe') {
                tileColor = '#808c90';
              }

              mCtx.fillStyle = tileColor;
              mCtx.beginPath();
              mCtx.moveTo(mx, my - 4);
              mCtx.lineTo(mx + 3, my - 2);
              mCtx.lineTo(mx + 3, my + 2);
              mCtx.lineTo(mx, my + 4);
              mCtx.lineTo(mx - 3, my + 2);
              mCtx.lineTo(mx - 3, my - 2);
              mCtx.closePath();
              mCtx.fill();

              // Draw tiny dark dot of build structures
              if (cell.buildingId) {
                mCtx.fillStyle = '#0f172a';
                mCtx.beginPath();
                mCtx.arc(mx, my, 1.2, 0, Math.PI * 2);
                mCtx.fill();
              }

              // Flash the selected coordinate on the map
              if (selectedTile && selectedTile.gx === gx && selectedTile.gy === gy) {
                mCtx.strokeStyle = '#f43f5e';
                mCtx.lineWidth = 1.2;
                mCtx.beginPath();
                mCtx.arc(mx, my, 4.5, 0, Math.PI * 2);
                mCtx.stroke();

                const blink = Math.abs(Math.sin(elapsed * 5.5));
                mCtx.fillStyle = `rgba(244, 63, 94, ${0.4 + blink * 0.6})`;
                mCtx.beginPath();
                mCtx.arc(mx, my, 2, 0, Math.PI * 2);
                mCtx.fill();
              }
            }
          }

          // Draw viewport bounding box focus
          const tx1 = -dragOffset.x / zoom;
          const ty1 = -dragOffset.y / zoom;
          const tx2 = (canvas.width - dragOffset.x) / zoom;
          const ty2 = (canvas.height - dragOffset.y) / zoom;

          const rx1 = tx1 * scaleX;
          const ry1 = ty1 * scaleY;
          const rx2 = tx2 * scaleX;
          const ry2 = ty2 * scaleY;

          // CD viewport indicator — tinten-Kontur
          mCtx.strokeStyle = '#8C745A';
          mCtx.lineWidth = 1.5;
          mCtx.fillStyle = 'rgba(34,40,42,0.10)';
          mCtx.strokeRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
          mCtx.fillRect(rx1, ry1, rx2 - rx1, ry2 - ry1);

          // Minimap border
          mCtx.strokeStyle = 'rgba(34,40,42,0.22)';
          mCtx.lineWidth = 1;
          mCtx.strokeRect(0, 0, mW, mH);
        }
      }

      // Simple compass needle on top-right corners - shifted below the minimap container (y=180)
      ctx.save();
      const compassX = canvas.width - 45;
      const compassY = 180;
      ctx.translate(compassX, compassY);
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250,247,240,0.90)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(34,40,42,0.30)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Flat North needle pointing straight UP (aligned to 2D cardinal layout)
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(4, 0);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fillStyle = '#9C3A22'; // CD Mohn — Nord
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.lineTo(4, 0);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fillStyle = '#22282A'; // CD Ink — Süd
      ctx.fill();
      ctx.restore();

      animationRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      active = false;
      cancelAnimationFrame(animationRef.current);
    };
  }, [grid, selectedTile, hoverTile, dragOffset, zoom, activeOverlay, selectedBuilding, isPanningMinimap, season]);

  // ── Touch and Mouse Event Responders for Android Tablet ──

  const handleMouseDown = (e: MouseEvent<HTMLCanvasElement>) => {
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    currentOffset.current = { ...dragOffset };
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (isDragging) {
      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;
      setDragOffset({
        x: currentOffset.current.x + dx,
        y: currentOffset.current.y + dy,
      });
    } else {
      const hit = hitTest(mx, my);
      if (hit) {
        setHoverTile(hit);
      } else {
        setHoverTile(null);
      }
    }
  };

  const handleMouseUp = (e: MouseEvent<HTMLCanvasElement>) => {
    setIsDragging(false);
    const dx = Math.abs(e.clientX - dragStart.current.x);
    const dy = Math.abs(e.clientY - dragStart.current.y);

    // If moved less than threshold, count it as a clean click select!
    if (dx < 6 && dy < 6) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const clicked = hitTest(mx, my);
      if (clicked) {
        onSelectTile(clicked.gx, clicked.gy);
      }
    }
  };

  const handleTouchStart = (e: TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      setIsDragging(true);
      const touch = e.touches[0];
      dragStart.current = { x: touch.clientX, y: touch.clientY };
      currentOffset.current = { ...dragOffset };
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLCanvasElement>) => {
    const touch = e.touches[0];
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = touch.clientX - rect.left;
    const my = touch.clientY - rect.top;

    if (isDragging) {
      const dx = touch.clientX - dragStart.current.x;
      const dy = touch.clientY - dragStart.current.y;
      setDragOffset({
        x: currentOffset.current.x + dx,
        y: currentOffset.current.y + dy,
      });
    } else {
      const hit = hitTest(mx, my);
      if (hit) {
        setHoverTile(hit);
      }
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLCanvasElement>) => {
    setIsDragging(false);
    if (e.changedTouches.length === 1) {
      const touch = e.changedTouches[0];
      const dx = Math.abs(touch.clientX - dragStart.current.x);
      const dy = Math.abs(touch.clientY - dragStart.current.y);

      // Tap threshold
      if (dx < 12 && dy < 12) {
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;
        const mx = touch.clientX - rect.left;
        const my = touch.clientY - rect.top;
        const clicked = hitTest(mx, my);
        if (clicked) {
          onSelectTile(clicked.gx, clicked.gy);
        }
      }
    }
    setHoverTile(null);
  };

  return (
    <div ref={containerRef} className="relative w-full h-full select-none" id="hex-canvas-container">
      <canvas
        ref={canvasRef}
        className="block cursor-grab active:cursor-grabbing w-full h-full rounded-md shadow-inner touch-none"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => { setIsDragging(false); setHoverTile(null); }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        id="game-map-canvas"
        aria-label="Interaktive Karte des Rurtals. Ziehen bewegt die Karte, Tippen waehlt eine Kachel."
      />

      {/* ── MINIMAP PANEL ── */}
      <div
        className="absolute top-16 sm:top-4 right-4 z-40 rounded-lg flex flex-col p-1.5 pointer-events-auto scale-90 sm:scale-100 origin-top-right"
        style={{ background: 'rgba(250,247,240,.92)', border: '1px solid rgba(34,40,42,.18)', boxShadow: '0 2px 8px rgba(34,40,42,.12)', backdropFilter: 'blur(4px)' }}
      >
        <div className="flex items-center justify-between px-1 pb-1 gap-4">
          <span style={{ font: '600 8px/1 "Inter", sans-serif', letterSpacing: '.16em', textTransform: 'uppercase', color: '#8A8F95' }}>
            Minikarte
          </span>
          <span style={{ font: '500 8px/1 "JetBrains Mono", monospace', color: '#B2B7BC' }}>
            Navigation
          </span>
        </div>
        <div className="relative border border-parch-4/50 bg-parch-1 rounded overflow-hidden">
          <canvas
            ref={minimapCanvasRef}
            width={110}
            height={150}
            onMouseDown={handleMinimapDown}
            onMouseMove={handleMinimapMove}
            onMouseUp={handleMinimapUpOrLeave}
            onMouseLeave={handleMinimapUpOrLeave}
            onTouchStart={handleMinimapTouchStart}
            onTouchMove={handleMinimapTouchMove}
            onTouchEnd={handleMinimapTouchEnd}
            className="block cursor-crosshair h-[150px] w-[110px] touch-none"
            aria-label="Minikarte zur schnellen Navigation"
          />
        </div>
      </div>

      {/* On-screen Zoom Control for Tablet touch ease */}
      <div
        className="absolute bottom-4 left-4 z-40 rounded-lg flex items-center gap-2 p-1.5 scale-90 sm:scale-100"
        style={{ background: 'rgba(250,247,240,.92)', border: '1px solid rgba(34,40,42,.18)', boxShadow: '0 2px 8px rgba(34,40,42,.10)', backdropFilter: 'blur(4px)' }}
      >
        <button
          onClick={() => setZoom(prev => Math.max(0.65, prev - 0.15))}
          style={{ width: 32, height: 32, borderRadius: 6, background: '#F2EDE0', border: '1px solid #E2DBC8', color: '#22282A', fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          −
        </button>
        <span style={{ font: '500 10px/1 "JetBrains Mono", monospace', color: '#8A8F95', width: 40, textAlign: 'center' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom(prev => Math.min(1.8, prev + 0.15))}
          style={{ width: 32, height: 32, borderRadius: 6, background: '#F2EDE0', border: '1px solid #E2DBC8', color: '#22282A', fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          +
        </button>
        <button
          onClick={() => {
            const container = containerRef.current;
            if (container) {
              setZoom(1.1);
              setDragOffset(homeOffset(container, 1.1));
            }
          }}
          style={{ width: 32, height: 32, borderRadius: 6, background: '#F2EDE0', border: '1px solid #E2DBC8', color: '#4E545A', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          ⌂
        </button>
      </div>
    </div>
  );
};
