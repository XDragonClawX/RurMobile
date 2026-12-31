import * as T from 'three';
import { center, RIVER } from './rurtal';
import { damX, damZ } from './reservoir';
import { level } from './landscape';
import type { TileData } from './types';

type Disposable = { dispose(): void };

function makeTracker() {
  const list: Disposable[] = [];
  const track = <R extends Disposable>(r: R): R => {
    list.push(r);
    return r;
  };
  return {
    track,
    dispose() {
      for (const item of list) item.dispose();
    },
  };
}

/**
 * Multi-part procedural Burg Nideggen landmark perched on the iconic red
 * Buntsandstein cliff overlooking the Rur valley near tile (16, 26).
 */
export function nideggenCastle(grid: TileData[][], winter: boolean) {
  const { track, dispose } = makeTracker();
  const group = new T.Group();
  group.name = 'burg-nideggen';
  const tile = grid[26]?.[16];
  if (!tile || tile.terrain === 'Water') return { group, dispose };
  const [cx, cz] = center(16, 26);
  const baseY = level(tile);
  // Sit slightly west/up-edge of Nideggen facing down over the valley bend.
  group.position.set(cx - 0.35, baseY, cz - 0.18);
  group.rotation.y = 0.28;

  const cliffMat = track(new T.MeshStandardMaterial({ color: '#9e5c42', roughness: 0.94 }));
  const cliffDarkMat = track(new T.MeshStandardMaterial({ color: '#784432', roughness: 0.96 }));
  const stoneMat = track(new T.MeshStandardMaterial({ color: '#b56c4c', roughness: 0.88 }));
  const quoinMat = track(new T.MeshStandardMaterial({ color: '#d8b48e', roughness: 0.82 }));
  const roofMat = track(new T.MeshStandardMaterial({ color: winter ? '#dce7f0' : '#3d4c56', roughness: 0.72 }));
  const woodMat = track(new T.MeshStandardMaterial({ color: '#5b3f2d', roughness: 0.86 }));
  const pineMat = track(new T.MeshStandardMaterial({ color: winter ? '#dfe9ee' : '#2f5d47', roughness: 0.9 }));

  // 1. Stratified Buntsandstein crag (primary base silhouette).
  const cragA = new T.Mesh(track(new T.CylinderGeometry(0.58, 0.78, 0.56, 8)), cliffMat);
  cragA.position.set(0, 0.22, 0);
  cragA.scale.set(1.18, 1, 0.88);
  cragA.castShadow = true;
  cragA.receiveShadow = true;
  const cragB = new T.Mesh(track(new T.CylinderGeometry(0.36, 0.54, 0.42, 7)), cliffDarkMat);
  cragB.position.set(-0.34, 0.14, 0.2);
  cragB.castShadow = true;
  cragB.receiveShadow = true;
  group.add(cragA, cragB);

  // 2. Outer curtain wall & small bastion overlooking the river.
  const wallGeo = track(new T.BoxGeometry(0.92, 0.24, 0.58));
  const wall = new T.Mesh(wallGeo, stoneMat);
  wall.position.set(0.02, 0.58, 0);
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);
  const parapetGeo = track(new T.BoxGeometry(0.96, 0.045, 0.62));
  const parapet = new T.Mesh(parapetGeo, quoinMat);
  parapet.position.set(0.02, 0.71, 0);
  group.add(parapet);

  const bastion = new T.Mesh(track(new T.CylinderGeometry(0.14, 0.16, 0.34, 8)), stoneMat);
  bastion.position.set(-0.4, 0.62, -0.22);
  bastion.castShadow = true;
  const bastionCap = new T.Mesh(track(new T.ConeGeometry(0.16, 0.14, 8)), roofMat);
  bastionCap.position.set(-0.4, 0.85, -0.22);
  bastionCap.castShadow = true;
  group.add(bastion, bastionCap);

  // 3. Palas (main residential hall) with pitched slate roof.
  const palas = new T.Mesh(track(new T.BoxGeometry(0.46, 0.36, 0.28)), stoneMat);
  palas.position.set(0.14, 0.84, -0.05);
  palas.castShadow = true;
  palas.receiveShadow = true;
  const pRoof = new T.Mesh(track(new T.CylinderGeometry(0.01, 0.27, 0.5, 4)), roofMat);
  pRoof.position.set(0.14, 1.07, -0.05);
  pRoof.rotation.z = Math.PI / 2;
  pRoof.rotation.y = Math.PI / 4;
  pRoof.scale.set(0.75, 1, 0.92);
  pRoof.castShadow = true;
  group.add(palas, pRoof);

  // 4. Iconic square Bergfried keep with sandstone cap & corner merlons.
  const keep = new T.Mesh(track(new T.BoxGeometry(0.24, 0.68, 0.24)), stoneMat);
  keep.position.set(-0.2, 0.92, 0.04);
  keep.castShadow = true;
  keep.receiveShadow = true;
  const keepCrown = new T.Mesh(track(new T.BoxGeometry(0.27, 0.06, 0.27)), quoinMat);
  keepCrown.position.set(-0.2, 1.27, 0.04);
  const keepRoof = new T.Mesh(track(new T.ConeGeometry(0.175, 0.22, 4)), roofMat);
  keepRoof.position.set(-0.2, 1.4, 0.04);
  keepRoof.rotation.y = Math.PI / 4;
  keepRoof.castShadow = true;
  group.add(keep, keepCrown, keepRoof);

  // Crenellations / merlons on keep rim.
  const merlonGeo = track(new T.BoxGeometry(0.055, 0.055, 0.055));
  for (const dx of [-0.1, 0.1]) {
    for (const dz of [-0.1, 0.1]) {
      const m = new T.Mesh(merlonGeo, quoinMat);
      m.position.set(-0.2 + dx, 1.32, 0.04 + dz);
      group.add(m);
    }
  }

  // Timber gate door facing the eastern approach.
  const gate = new T.Mesh(track(new T.BoxGeometry(0.11, 0.14, 0.04)), woodMat);
  gate.position.set(0.32, 0.56, 0.29);
  group.add(gate);

  // Tiny cliffside pines flanking the sandstone outcrop.
  const pineGeo = track(new T.ConeGeometry(0.09, 0.24, 6));
  for (const [px, py, pz, s] of [
    [-0.56, 0.34, 0.24, 1],
    [0.54, 0.36, 0.18, 0.9],
    [-0.48, 0.26, -0.34, 0.8],
    [0.44, 0.42, -0.28, 0.72],
  ]) {
    const p = new T.Mesh(pineGeo, pineMat);
    p.position.set(px, py, pz);
    p.scale.setScalar(s);
    p.castShadow = true;
    group.add(p);
  }

  return { group, dispose };
}

/**
 * Subtle Rurufer-Radweg / valley path ribbon hugging the western bank
 * between Linnich, Jülich, Düren, Kreuzau, Obermaubach, and Heimbach.
 */
export function rurPaths(grid: TileData[][], winter: boolean) {
  const { track, dispose } = makeTracker();
  const group = new T.Group();
  group.name = 'rurufer-radweg';

  // Sample river waypoints north-to-south and offset along the western bank.
  const pts: T.Vector3[] = [];
  for (let i = 10; i < RIVER.length - 12; i += 3) {
    const [ax, az] = RIVER[i - 1];
    const [bx, bz] = RIVER[i];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    // Left side looking south-to-north = west bank normal.
    const nx = -dz / len;
    const nz = dx / len;
    // Keep path gently curving along the bank (slightly further west near Obermaubach dam).
    const nearLake = az > 34.5 && az < 39.5;
    const bankDist = nearLake ? 2.55 : 1.72;
    const px = ax + nx * bankDist;
    const pz = az + nz * bankDist;
    // Avoid dipping outside grid or onto water tiles.
    const row = Math.round(pz / 1.5);
    const shift = Math.abs(row % 2) / 2;
    const col = Math.round(px / Math.sqrt(3) - shift);
    const tile = grid[row]?.[col];
    if (!tile || tile.terrain === 'Water') continue;
    pts.push(new T.Vector3(px, level(tile) + 0.042, pz));
  }
  if (pts.length < 4) return { group, dispose };

  const halfW = 0.075;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    const sx = (-tz / tl) * halfW;
    const sz = (tx / tl) * halfW;
    const p = pts[i];
    positions.push(p.x - sx, p.y, p.z - sz, p.x + sx, p.y, p.z + sz);
    if (i < pts.length - 1) {
      // Break ribbon cleanly if tiles jump across a wide gap (e.g. reservoir or missing tile).
      if (p.distanceTo(pts[i + 1]) > 2.2) continue;
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const geo = track(new T.BufferGeometry());
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = track(
    new T.MeshStandardMaterial({
      color: winter ? '#c9d4dd' : '#d2c29d',
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const mesh = new T.Mesh(geo, mat);
  mesh.receiveShadow = true;
  group.add(mesh);
  return { group, dispose };
}

/**
 * Hero foreground details around Staumauer & Stausee Obermaubach:
 * - Yellow intake warning buoy line floating at the dynamic reservoir height
 * - Wooden Bootssteg (jetty) on the Obermaubach western shoreline
 * - Moored wooden sailboat/rowboat bobbing calmly on the lake
 * - Rock/rip-rap abutment shoulders anchoring both ends of the dam wall
 * - Soft mist clouds billowing below the spillway chutes whenever dam.w > 0
 * - Short gravel access track connecting the crest road toward Obermaubach
 */
export function reservoirProps(winter: boolean) {
  const { track, dispose } = makeTracker();
  const group = new T.Group();
  group.name = 'obermaubach-props';

  const rockMat = track(new T.MeshStandardMaterial({ color: '#6b6d67', roughness: 0.95 }));
  const woodMat = track(new T.MeshStandardMaterial({ color: '#846142', roughness: 0.85 }));
  const deckMat = track(new T.MeshStandardMaterial({ color: '#a58460', roughness: 0.88 }));
  const hullMat = track(new T.MeshStandardMaterial({ color: '#8d432a', roughness: 0.68 }));
  const sailMat = track(
    new T.MeshStandardMaterial({ color: '#f7f1e1', roughness: 0.78, side: T.DoubleSide }),
  );
  const pathMat = track(
    new T.MeshStandardMaterial({
      color: winter ? '#c9d4dd' : '#d2c29d',
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // 1. Rip-rap abutment boulders flanking both ends of the gravity dam.
  const boulderGeo = track(new T.DodecahedronGeometry(0.22, 0));
  for (const [bx, bz, s] of [
    [damX - 4.45, damZ + 0.15, 1.3],
    [damX - 4.15, damZ + 0.7, 1.0],
    [damX - 3.9, damZ - 0.3, 0.9],
    [damX + 3.6, damZ + 0.28, 1.4],
    [damX + 3.95, damZ + 0.75, 1.1],
    [damX + 3.4, damZ - 0.28, 0.95],
  ]) {
    const m = new T.Mesh(boulderGeo, rockMat);
    m.position.set(bx, 0.18, bz);
    m.scale.set(s * 1.25, s * 0.75, s);
    m.rotation.set(bx * 1.7, bz * 2.1, 0.3);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // 2. Short gravel access road linking the western dam crest to Obermaubach.
  const lane = new T.Mesh(track(new T.BoxGeometry(2.1, 0.04, 0.26)), pathMat);
  lane.position.set(damX - 4.85, 0.26, damZ + 0.55);
  lane.rotation.y = 0.22;
  lane.receiveShadow = true;
  group.add(lane);

  // 3. Wooden jetty (Bootssteg) jutting from the western Obermaubach bank into the reservoir.
  const jetty = new T.Group();
  jetty.position.set(damX - 1.95, 0.18, damZ + 1.95);
  jetty.rotation.y = 0.26;
  const deck = new T.Mesh(track(new T.BoxGeometry(0.86, 0.045, 0.24)), deckMat);
  deck.castShadow = true;
  deck.receiveShadow = true;
  jetty.add(deck);
  const pileGeo = track(new T.CylinderGeometry(0.025, 0.028, 0.36, 6));
  for (const px of [-0.34, 0, 0.34]) {
    for (const pz of [-0.1, 0.1]) {
      const p = new T.Mesh(pileGeo, woodMat);
      p.position.set(px, -0.14, pz);
      jetty.add(p);
    }
  }
  group.add(jetty);

  // 4. Calm sailboat bobbing gently near the center-south reservoir basin.
  const boat = new T.Group();
  const hull = new T.Mesh(track(new T.BoxGeometry(0.18, 0.065, 0.38)), hullMat);
  hull.castShadow = true;
  const trim = new T.Mesh(track(new T.BoxGeometry(0.13, 0.032, 0.11)), deckMat);
  trim.position.set(0, 0.04, 0.02);
  const mast = new T.Mesh(track(new T.CylinderGeometry(0.01, 0.012, 0.42, 6)), woodMat);
  mast.position.set(0, 0.24, -0.02);
  const sailShape = new T.Shape([
    new T.Vector2(0, 0),
    new T.Vector2(0.18, 0.03),
    new T.Vector2(0, 0.32),
  ]);
  const sail = new T.Mesh(track(new T.ShapeGeometry(sailShape)), sailMat);
  sail.position.set(0, 0.08, -0.01);
  sail.rotation.y = Math.PI / 2 - 0.18;
  sail.castShadow = true;
  boat.add(hull, trim, mast, sail);
  boat.position.set(damX - 0.85, 0.14, damZ + 2.15);
  boat.rotation.y = 0.65;
  group.add(boat);

  // 5. Billowing mist veil below the spillway chutes, active when dam.w > 0.
  const mistGeo = track(new T.CircleGeometry(0.42, 16).rotateX(-Math.PI / 2));
  const mists: { mesh: T.Mesh; mat: T.MeshBasicMaterial; phase: number; bx: number; bz: number }[] = [];
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 2; k++) {
      const mMat = track(
        new T.MeshBasicMaterial({
          color: '#e6f7fa',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const m = new T.Mesh(mistGeo, mMat);
      const bx = damX + (i - 1) * 0.74;
      const bz = damZ - 1.55 - k * 0.38;
      m.position.set(bx, 0.06, bz);
      m.renderOrder = 3;
      group.add(m);
      mists.push({ mesh: m, mat: mMat, phase: i * 0.31 + k * 0.5, bx, bz });
    }
  }

  function animate(seconds: number, lakeY: number, release: number) {
    jetty.position.y = Math.max(0.11, lakeY + 0.055);
    boat.position.y = lakeY + 0.025 + Math.sin(seconds * 1.35 + 0.8) * 0.014;
    boat.rotation.z = Math.sin(seconds * 1.1) * 0.065;
    boat.rotation.x = Math.cos(seconds * 0.9 + 0.4) * 0.035;

    for (const m of mists) {
      if (release <= 0.01) {
        m.mesh.visible = false;
        continue;
      }
      m.mesh.visible = true;
      const t = (seconds * 0.55 + m.phase) % 1;
      m.mesh.position.set(m.bx + Math.sin(seconds + m.phase * 5) * 0.09, 0.05 + t * 0.32, m.bz - t * 0.65);
      m.mesh.scale.setScalar(0.55 + t * 1.45);
      m.mat.opacity = Math.sin(t * Math.PI) * 0.34 * release;
    }
  }

  return { group, animate, dispose };
}
