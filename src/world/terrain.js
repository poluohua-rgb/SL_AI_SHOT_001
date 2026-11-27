import * as THREE from 'three';
import layout from '../data/layout.json';
import { chaikin, pointInPoly, hash, hash2, smooth, lerp } from '../core/util.js';
import { path } from '../sim/sim.js';
import { Builder, lambert, hazed } from './build.js';

export const COL = {
  sand: '#cea170',
  sandDark: '#c59665',
  dirt: '#a8765a',
  wall: '#aa6862',
  wallTop: '#c99a70',
  cliff: '#b0726f',
  cliffLow: '#9e6263',
  cliffTop: '#b67d76',
  rockTop: '#d0a986',
  rockSide: '#c09583',
};

const WALL = chaikin(layout.wall.map(([x, z]) => [x, 0, z]), 2).map((p) => [p[0], p[2]]);
const P_UP = [...WALL, [4.15, -3.9], [3.8, -4.6], [3.8, -14.5], [-10, -14.5], [-10, -1.4], [-2.3, -1.4]];
const RIM = chaikin(layout.rim.map(([x, z]) => [x, 0, z]), 2).map((p) => [p[0], p[2]]);
export const ISLAND = [
  ...RIM,
  [9.0, -0.55], [10.3, -1.6], [11.6, -3.2], [12.4, -6], [11.6, -9.6], [9.6, -12.2], [6, -13.2], [2, -13.0], [-2, -12.4], [-5, -10.6], [-6.9, -7.6], [-7.3, -4.6], [-6.7, -2.7],
];

const tmp = {};
export function groundHeight(x, z) {
  if (pointInPoly(x, z, P_UP)) return 0;
  const s = path.project(x, z);
  return path.at(Math.min(Math.max(s, 0), path.length), tmp).y;
}

function nearestOnPoly(x, z, poly) {
  let best = Infinity;
  let bx = 0;
  let bz = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0];
    const az = poly[j][1];
    const dx = poly[i][0] - ax;
    const dz = poly[i][1] - az;
    const u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = ax + dx * u;
    const pz = az + dz * u;
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < best) {
      best = d;
      bx = px;
      bz = pz;
    }
  }
  return [bx, bz, Math.sqrt(best)];
}

function noise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), u), lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}

const _cs = new THREE.Color();
export function sandColor(x, z) {
  return _cs.set(COL.sand).lerp(new THREE.Color(COL.sandDark), noise(x * 0.7 + 3, z * 0.7) * 0.9).clone();
}

function buildGround() {
  const X0 = -10;
  const X1 = 13.5;
  const Z0 = -14.5;
  const Z1 = 4.6;
  const step = 0.1;
  const nx = Math.round((X1 - X0) / step) + 1;
  const nz = Math.round((Z1 - Z0) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const ok = new Uint8Array(nx * nz);
  const cSand = new THREE.Color(COL.sand);
  const cSand2 = new THREE.Color(COL.sandDark);
  const cDirt = new THREE.Color(COL.dirt);
  const c = new THREE.Color();
  const [hx, hz] = layout.house;
  const [ex, ez] = layout.enemyMain;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let x = X0 + i * step;
      let z = Z0 + j * step;
      const k = j * nx + i;
      let inside = pointInPoly(x, z, ISLAND);
      if (!inside) {
        const [px, pz, d] = nearestOnPoly(x, z, ISLAND);
        if (d < step * 1.05) {
          x = px;
          z = pz;
          inside = true;
        }
      }
      ok[k] = inside ? 1 : 0;
      // soften the ramp / level transitions a little by averaging the analytic height
      let y = 0;
      let w = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        y += groundHeight(x + a * 0.03, z + b * 0.03);
        w++;
      }
      y /= w;
      pos.set([x, y, z], k * 3);
      const s = path.project(x, z);
      path.at(s, tmp);
      const dPath = Math.hypot(tmp.x - x, tmp.z - z);
      let m = 1 - smooth(0.4, 0.7, dPath + (noise(x * 3, z * 3) - 0.5) * 0.12);
      m = Math.max(m, 1 - smooth(0.75, 1.05, Math.hypot(x - hx, z - hz - 0.15)));
      m = Math.max(m, 1 - smooth(1.0, 1.35, Math.hypot(x - ex, z - ez - 0.1)));
      c.copy(cSand).lerp(cSand2, noise(x * 0.7 + 3, z * 0.7) * 0.9);
      c.lerp(cDirt, m * 0.92);
      col.set([c.r, c.g, c.b], k * 3);
    }
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const d = a + nx;
      const e = d + 1;
      if (ok[a] && ok[b] && ok[d] && ok[e]) idx.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, lambert());
  mesh.receiveShadow = true;
  return mesh;
}

/** Uniform arc-length resampling of a polyline into chords of ~stepLen (mid-point, tangent, length). */
function resample(poly, stepLen, closed) {
  const pts = closed ? [...poly, poly[0]] : poly;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  const n = Math.max(1, Math.round(total / stepLen));
  const at = (d) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const u = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)];
  };
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = at((k / n) * total);
    const b = at(((k + 1) / n) * total);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    out.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, tx: (b[0] - a[0]) / len, tz: (b[1] - a[1]) / len, len });
  }
  return out;
}

function buildWall(B) {
  const segs = resample(WALL, 0.62, false);
  segs.forEach((s, i) => {
    let nx = -s.tz;
    let nz = s.tx;
    if (groundHeight(s.x + nx * 0.3, s.z + nz * 0.3) > groundHeight(s.x - nx * 0.3, s.z - nz * 0.3)) {
      nx = -nx;
      nz = -nz;
    }
    const low = groundHeight(s.x + nx * 0.4, s.z + nz * 0.4);
    const r = hash(i * 3.7 + 1);
    const top = r < 0.18 ? 0.1 : 0.004;
    const depth = 0.32 + hash(i * 1.3) * 0.05;
    const ry = Math.atan2(-s.tz, s.tx);
    if (low < -0.06) B.slab(s.len * 1.03, top - low + 0.5, depth, COL.wall, sandColor(s.x, s.z), s.x + nx * (depth / 2 - 0.09), low - 0.5, s.z + nz * (depth / 2 - 0.09), ry, 0, i);
    if (hash(i * 7.7) < 0.28 && low < -0.3) {
      const h = (0 - low) * (0.4 + hash(i) * 0.25);
      B.slab(s.len * 0.6, h + 0.4, 0.14, COL.wall, COL.wallTop, s.x + nx * (depth - 0.04), low - 0.4, s.z + nz * (depth - 0.04), ry, 0.01, i + 50);
    }
  });
}

function buildCliffs(B) {
  const segs = resample(ISLAND, 0.95, true);
  segs.forEach((s, i) => {
    let nx = -s.tz;
    let nz = s.tx;
    if (pointInPoly(s.x + nx * 0.25, s.z + nz * 0.25, ISLAND)) {
      nx = -nx;
      nz = -nz;
    }
    const top = groundHeight(s.x - nx * 0.15, s.z - nz * 0.15);
    const ry = Math.atan2(-s.tz, s.tx);
    const d0 = 0.5 + hash(i * 2.1) * 0.12;
    B.slab(s.len * 1.04, 11, d0, COL.cliff, sandColor(s.x, s.z), s.x + nx * (d0 / 2 - 0.3), top - 11 - 0.004, s.z + nz * (d0 / 2 - 0.3), ry, 0.003, i);
    const drop1 = 0.9 + hash(i * 1.9 + 4) * 1.5;
    B.slab(s.len * 1.04, 10, 0.34, COL.cliff, COL.cliffTop, s.x + nx * (d0 - 0.22), top - 10 - drop1, s.z + nz * (d0 - 0.22), ry, 0.004, i + 300);
    const drop2 = 2.8 + hash(i * 2.9 + 8) * 1.8;
    B.slab(s.len * 1.04, 9, 0.36, COL.cliffLow, COL.cliff, s.x + nx * (d0 + 0.06), top - 9 - drop2, s.z + nz * (d0 + 0.06), ry, 0.004, i + 600);
    const drop3 = 5.0 + hash(i * 5.9 + 2) * 1.6;
    B.slab(s.len * 1.04, 6, 0.4, COL.cliffLow, COL.cliffLow, s.x + nx * (d0 + 0.36), top - 6 - drop3, s.z + nz * (d0 + 0.36), ry, 0.004, i + 900);
  });
}

/** Stacked angular blocks: [cx, cz, rx, rz, count, hMin, hMax, seed, base?] */
const MESAS = [
  // west wall of the home plateau
  [-5.7, -3.6, 1.0, 2.4, 16, 1.4, 3.8, 11],
  [-5.6, -7.3, 1.3, 2.0, 16, 1.6, 4.0, 12],
  [-3.2, -10.5, 2.8, 1.3, 18, 1.8, 4.4, 13],
  [0.6, -11.4, 2.8, 1.3, 18, 1.8, 4.6, 14],
  // divider between home plateau and enemy base
  [3.1, -9.4, 1.4, 1.7, 14, 1.8, 4.4, 15],
  [3.35, -7.0, 0.9, 1.4, 12, 1.6, 4.0, 16],
  [3.5, -5.2, 0.7, 1.0, 10, 1.2, 3.4, 17],
  [3.8, -4.15, 0.35, 0.35, 4, 0.7, 1.7, 18],
  // behind / east of the enemy base
  [6.4, -11.3, 3.0, 1.5, 20, 2.0, 4.8, 19],
  [10.4, -9.3, 1.5, 2.2, 16, 1.8, 4.4, 20],
  [11.3, -5.2, 1.1, 2.6, 16, 1.6, 4.0, 21],
  [10.2, -2.2, 0.9, 0.9, 8, 0.8, 2.4, 22],
  [8.5, -0.95, 0.7, 0.4, 6, 0.5, 1.3, 23],
];

function buildMesas(B) {
  for (const [cx, cz, rx, rz, n, hMin, hMax, seed] of MESAS) {
    for (let i = 0; i < n; i++) {
      const a = hash(seed * 31 + i * 1.7) * Math.PI * 2;
      const r = Math.sqrt(hash(seed * 17 + i * 2.9));
      const x = cx + Math.cos(a) * rx * r;
      const z = cz + Math.sin(a) * rz * r;
      const base = Math.min(groundHeight(x, z), 0) - 0.6;
      const h = lerp(hMax, hMin, Math.pow(r, 1.2)) * (0.55 + hash(seed + i * 5.5) * 0.55);
      const w = 0.9 + hash(seed * 3 + i) * 1.0;
      const d = 0.8 + hash(seed * 5 + i * 3) * 0.9;
      B.slab(w, h + 0.6, d, COL.rockSide, COL.rockTop, x, base, z, (hash(seed + i * 9.1) - 0.5) * 1.3, 0.1, seed * 100 + i);
    }
  }
  // free-standing pillar in the dust, front-left of the island
  for (let i = 0; i < 12; i++) {
    const x = -7.3 + hash(i * 3.1) * 2.0;
    const z = -0.8 + hash(i * 4.7) * 2.3;
    B.slab(0.8 + hash(i) * 0.8, 9.3 + hash(i * 2.2) * 1.6, 0.8 + hash(i * 6) * 0.7, COL.rockSide, COL.rockTop, x, -10, z, (hash(i * 8) - 0.5) * 0.9, 0.03, 900 + i);
  }
  // small pebbles on the sand
  for (let i = 0; i < 26; i++) {
    const x = -4.5 + hash(i * 12.7) * 9;
    const z = -9 + hash(i * 3.9) * 8.5;
    if (!pointInPoly(x, z, P_UP)) continue;
    const s = 0.05 + hash(i) * 0.05;
    B.slab(s, s * 0.6, s, '#a9765c', '#bd8a68', x, -0.005, z, hash(i * 2) * 3, 0.1, i);
  }
}

function dustTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function buildTerrain() {
  const group = new THREE.Group();
  group.add(buildGround());
  const B = new Builder();
  buildWall(B);
  buildCliffs(B);
  buildMesas(B);
  const rocks = B.mesh(lambert({ flatShading: true }));
  group.add(rocks);

  // drifting dust clouds below / around the island
  const tex = dustTexture();
  const dustMat = new THREE.SpriteMaterial({ map: tex, color: '#cfa387', transparent: true, opacity: 0.5, depthWrite: false, fog: false });
  const dust = [];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + hash(i) * 0.3;
    const rr = i % 2 ? 1.0 : 1.25;
    const sp = new THREE.Sprite(dustMat);
    const x = 2.2 + Math.cos(a) * 11.5 * rr;
    const z = -5.0 + Math.sin(a) * 10.5 * rr;
    const y = -6.4 - hash(i * 3) * 2.5 + (i % 2 ? 1.0 : 0);
    const s = 7 + hash(i * 7) * 5;
    sp.scale.set(s * 1.5, s, 1);
    sp.position.set(x, y, z);
    sp.userData = { x, y, z, ph: hash(i * 5) * 6.28 };
    sp.renderOrder = 5;
    group.add(sp);
    dust.push(sp);
  }
  return {
    group,
    dustMat,
    update(t) {
      for (const sp of dust) {
        const u = sp.userData;
        sp.position.x = u.x + Math.sin(t * 0.13 + u.ph) * 0.8;
        sp.position.y = u.y + Math.sin(t * 0.21 + u.ph * 2) * 0.25;
      }
    },
  };
}

export { hazed, WALL };
