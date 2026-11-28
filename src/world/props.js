import * as THREE from 'three';
import layout from '../data/layout.json';
import { hash, clamp, easeOutBack, lerp } from '../core/util.js';
import { path, pathPos } from '../sim/sim.js';
import { BUILT, END } from '../sim/script.js';
import { Builder, lambert, hazed } from './build.js';
import { groundHeight } from './terrain.js';

const WOOD = '#8a5238';
const WOOD_D = '#55302a';
const WOOD_L = '#a9694a';
const PALE = '#c7b0a0';
const PLASTER = '#b9a8a0';
const PLASTER_L = '#d9cbbf';
const ROOF = ['#84483a', '#753f33'];
const TINT = ['#ffffff', '#dedede'];
const STONE = '#8d8388';
const STONE_D = '#70676f';
const STONE_L = '#a59a9b';
const BLUE = '#2f62cf';
const RED = '#d8242b';
const GOLD = '#f2b632';

/** Emissive window material shared by all buildings; brightens at night. */
export const glowMat = hazed(new THREE.MeshBasicMaterial({ color: '#4a3a3c' }));
const fireMat = hazed(new THREE.MeshBasicMaterial({ color: '#ff8a26' }));
/** Roof material of the enemy base (red -> blue on capture). */
export const enemyRoofMat = lambert({ color: RED });
const blueRoofMat = lambert({ color: BLUE });

function group(...meshes) {
  const g = new THREE.Group();
  for (const m of meshes) g.add(m);
  return g;
}
const glow = (B, mat = glowMat) => new THREE.Mesh(B.build(), mat);
const roofMesh = (R, mat) => {
  const m = new THREE.Mesh(R.build(), mat);
  m.castShadow = true;
  return m;
};

/** White crossed swords with gold hilts, lying on a roof slope (local XZ plane). */
function swords(s = 1) {
  const X = new Builder();
  for (const k of [-1, 1]) {
    X.box(0.05 * s, 0.014, 0.36 * s, '#f4f1ec', 0, 0, 0, k * 0.7);
    X.box(0.13 * s, 0.018, 0.035 * s, GOLD, k * 0.085 * s, 0, 0.1 * s, k * 0.7);
    X.box(0.035 * s, 0.018, 0.08 * s, '#8a5a2c', k * 0.118 * s, 0, 0.14 * s, k * 0.7);
  }
  return X;
}

/**
 * Two-storey timber house on stilts (the player's wooden base and the red enemy base share this model).
 * Local +Z is the gable wall with the crown emblem, +X the wall with the window.
 */
function bigHouse(roofMat, flagRy) {
  const B = new Builder();
  const R = roofMat ? new Builder() : B;
  const rc = roofMat ? TINT : ROOF;
  const W = new Builder();
  for (const [x, z] of [[-0.44, -0.46], [0.44, -0.46], [-0.44, 0.46], [0.44, 0.46], [-0.86, 0.3], [-0.86, -0.3], [-0.3, 0.98], [0.3, 0.98]]) B.box(0.065, 0.36, 0.065, WOOD_D, x, 0, z);
  B.box(1.0, 0.05, 1.05, WOOD, 0, 0.3, 0);
  B.box(0.5, 0.045, 0.74, WOOD, -0.66, 0.3, 0).box(0.76, 0.045, 0.5, WOOD, 0, 0.3, 0.74);
  B.box(1.0, 0.03, 0.035, PALE, 0, 0.14, 0.47, 0, 0, 0.3).box(0.035, 0.03, 1.0, PALE, 0.45, 0.14, 0, 0, 0.3, 0);
  // plaster walls with a dark timber frame
  B.box(0.74, 0.92, 0.84, PLASTER, 0, 0.35, -0.02);
  B.roof(0.74, 0.4, 0.84, PLASTER_L, 0, 1.27, -0.02);
  for (const [x, z] of [[-0.37, -0.44], [0.37, -0.44], [-0.37, 0.4], [0.37, 0.4]]) B.box(0.07, 0.94, 0.07, WOOD_D, x, 0.35, z);
  B.box(0.8, 0.06, 0.9, WOOD_D, 0, 0.74, -0.02);
  B.box(0.8, 0.05, 0.05, WOOD_D, 0, 1.24, 0.4);
  // crown emblem
  B.box(0.24, 0.12, 0.03, GOLD, 0, 0.92, 0.41);
  for (const x of [-0.09, 0, 0.09]) B.box(0.055, 0.1, 0.03, GOLD, x, 1.02, 0.41);
  W.box(0.02, 0.22, 0.22, '#fff', 0.376, 0.9, 0.06);
  B.box(0.03, 0.26, 0.03, PLASTER_L, 0.385, 0.88, 0.06).box(0.03, 0.03, 0.26, PLASTER_L, 0.385, 0.995, 0.06);
  // main roof, side lean-tos, front porch
  R.gable(1.02, 0.56, 1.08, rc, 0, 1.2, -0.02, 0, 7);
  B.box(0.07, 0.07, 1.16, WOOD_D, 0, 1.73, -0.02);
  R.panel(0.74, 0.5, rc, -0.6, 0.86, -0.02, -Math.PI / 2, 0.5, 5);
  R.panel(0.5, 0.42, rc, 0.2, 0.74, 0.62, 0, 0.42, 4);
  R.gable(0.46, 0.2, 0.52, rc, -0.3, 0.68, 0.72, 0, 4);
  B.box(0.05, 0.05, 0.6, WOOD_D, -0.3, 0.86, 0.72);
  for (const [x, z] of [[-0.5, 0.95], [-0.1, 0.95], [0.42, 0.8]]) B.box(0.05, 0.42, 0.05, WOOD_D, x, 0.3, z);
  // stairs, crates, flag pole
  for (let i = 0; i < 5; i++) B.box(0.26, 0.04, 0.08, i % 2 ? WOOD_D : WOOD, 0.52, 0.02 + i * 0.065, 1.08 - i * 0.085, 0.5);
  B.box(0.26, 0.24, 0.26, WOOD_L, 0.6, 0.35, 0.3, 0.2).box(0.2, 0.18, 0.2, WOOD, 0.62, 0.35, 0.56, 0.5).box(0.24, 0.2, 0.24, WOOD, 0.72, 0, 0.75, 0.3);
  B.cyl(0.02, 0.02, 0.5, WOOD_D, 0, 1.7, -0.42, 6);
  const F = new Builder();
  F.add(new THREE.ConeGeometry(0.075, 0.56, 4), '#fff', 0.3, 0, 0, 0, 0, -Math.PI / 2, 1, 1, 0.12);
  if (roofMat) R.merge(F, 0, 2.13, -0.42, flagRy);
  if (!roofMat) {
    B.box(0.035, 0.36, 0.035, WOOD_D, -0.72, 0, 0.7).cyl(0.085, 0.06, 0.09, '#3c3640', -0.72, 0.36, 0.7, 8);
    const FL = new Builder();
    FL.merge(F, 0, 2.13, -0.42, flagRy);
    const flag = new THREE.Mesh(FL.build(), lambert({ color: '#4d86e0', side: THREE.DoubleSide }));
    return group(B.mesh(), flag, glow(W));
  }
  return group(B.mesh(), roofMesh(R, roofMat), glow(W));
}

function castle() {
  const B = new Builder();
  const R = new Builder();
  const W = new Builder();
  // stone enclosure with a timber-floored yard on the left and the keep on the right
  B.box(1.5, 0.1, 1.15, '#7d4c3a', 0, 0, 0);
  for (const [w, d, x, z] of [[1.5, 0.1, 0, -0.56], [0.1, 1.15, -0.72, 0], [0.1, 1.15, 0.72, 0], [0.55, 0.1, -0.46, 0.56]]) {
    B.box(w, 0.52, d, STONE, x, 0, z).box(w + 0.03, 0.05, d + 0.03, STONE_L, x, 0.5, z);
  }
  for (const [x, z] of [[-0.72, 0.56], [0.72, 0.56], [-0.72, -0.56], [0.72, -0.56], [-0.2, 0.56]]) B.box(0.13, 0.66, 0.13, WOOD, x, 0, z).box(0.16, 0.04, 0.16, WOOD_L, x, 0.66, z);
  B.box(0.78, 0.62, 0.86, STONE, 0.28, 0, -0.08);
  B.box(0.84, 0.06, 0.92, WOOD, 0.28, 0.62, -0.08);
  B.box(0.7, 0.56, 0.78, PLASTER_L, 0.28, 0.68, -0.08);
  for (const [x, z] of [[-0.07, 0.31], [0.63, 0.31], [-0.07, -0.47], [0.63, -0.47]]) B.box(0.07, 0.58, 0.07, WOOD, x, 0.68, z);
  B.box(0.76, 0.06, 0.84, WOOD, 0.28, 1.2, -0.08);
  B.roof(0.7, 0.36, 0.78, PLASTER_L, 0.28, 1.26, -0.08);
  W.box(0.3, 0.32, 0.02, '#fff', 0.28, 0.8, 0.315);
  B.box(0.36, 0.04, 0.03, WOOD, 0.28, 1.12, 0.32).box(0.36, 0.04, 0.03, WOOD, 0.28, 0.77, 0.32);
  R.gable(1.0, 0.6, 1.04, TINT, 0.28, 1.22, -0.08, 0, 7);
  B.box(0.07, 0.07, 1.12, WOOD, 0.28, 1.8, -0.08);
  // porch over the door
  B.box(0.26, 0.4, 0.05, WOOD_D, 0.28, 0.02, 0.36);
  for (const x of [0.06, 0.5]) B.box(0.1, 0.12, 0.1, STONE_L, x, 0, 0.74).box(0.05, 0.42, 0.05, WOOD, x, 0.1, 0.74);
  R.gable(0.56, 0.24, 0.5, TINT, 0.28, 0.5, 0.6, 0, 4);
  for (let i = 0; i < 4; i++) B.box(0.05, 0.03, 0.2, WOOD_L, 0.86, 0.1 + i * 0.12, 0.3);
  B.box(0.03, 0.56, 0.03, WOOD, 0.86, 0, 0.2).box(0.03, 0.56, 0.03, WOOD, 0.86, 0, 0.4);
  B.cyl(0.02, 0.02, 0.5, WOOD_D, 0.28, 1.78, -0.5, 6);
  // torch
  B.box(0.12, 0.3, 0.12, STONE_D, -0.5, 0, 0.82).box(0.16, 0.05, 0.16, WOOD_D, -0.5, 0.3, 0.82);
  const FI = new Builder();
  FI.sphere(0.075, '#fff', -0.5, 0.4, 0.82, 1, 1.5, 1);
  const F = new Builder();
  F.add(new THREE.ConeGeometry(0.075, 0.56, 4), '#fff', 0.3, 0, 0, 0, 0, -Math.PI / 2, 1, 1, 0.12);
  const FL = new Builder();
  FL.merge(F, 0.28, 2.2, -0.5, 2.6);
  const flag = new THREE.Mesh(FL.build(), lambert({ color: '#4d86e0', side: THREE.DoubleSide }));
  return group(B.mesh(), roofMesh(R, blueRoofMat), flag, glow(W), glow(FI, fireMat));
}

/** Small hut with a low plank roof, a ridge beam and an optional chimney. */
function hut(mat, chimney = true, wall = PLASTER_L) {
  const B = new Builder();
  B.box(0.52, 0.22, 0.44, wall, 0, 0, 0);
  for (const [x, z] of [[-0.26, -0.22], [0.26, -0.22], [-0.26, 0.22], [0.26, 0.22]]) B.box(0.05, 0.24, 0.05, WOOD_D, x, 0, z);
  B.box(0.56, 0.035, 0.48, WOOD_D, 0, 0, 0);
  B.roof(0.44, 0.16, 0.52, wall, 0, 0.22, 0, Math.PI / 2);
  B.box(0.7, 0.045, 0.05, WOOD_D, 0, 0.415, 0);
  const R = new Builder();
  R.gable(0.66, 0.2, 0.64, TINT, 0, 0.215, 0, Math.PI / 2, 6, 0.03);
  if (chimney) B.box(0.12, 0.1, 0.12, '#4b4048', -0.12, 0.3, 0.13).box(0.07, 0.03, 0.07, '#2a2228', -0.12, 0.4, 0.13);
  const W = new Builder();
  W.box(0.09, 0.09, 0.02, '#fff', -0.12, 0.07, 0.225).box(0.09, 0.09, 0.02, '#fff', 0.12, 0.07, 0.225);
  return group(B.mesh(), roofMesh(R, mat), glow(W));
}

function barracks(upgraded) {
  if (upgraded) {
    const g = hut(blueRoofMat, false);
    const X = new Builder();
    const S = swords(0.95);
    for (const p of S.parts) p.rotateX(0.55);
    X.merge(S, 0, 0.345, 0.18);
    g.add(X.mesh());
    g.scale.setScalar(1.15);
    return g;
  }
  const B = new Builder();
  B.box(0.6, 0.3, 0.46, PLASTER_L, 0, 0, 0);
  for (const [x, z] of [[-0.3, -0.23], [0.3, -0.23], [-0.3, 0.23], [0.3, 0.23]]) B.box(0.055, 0.34, 0.055, WOOD_D, x, 0, z);
  B.box(0.64, 0.04, 0.5, WOOD_D, 0, 0, 0);
  B.panel(0.72, 0.6, ['#9a5a48', '#8c5142'], 0, 0.4, 0.03, 0, 0.3, 6);
  B.box(0.8, 0.07, 0.08, WOOD_D, 0, 0.47, -0.27);
  const S = swords(1.1);
  for (const p of S.parts) p.rotateX(0.3);
  B.merge(S, 0, 0.425, 0.05);
  const W = new Builder();
  W.box(0.09, 0.08, 0.02, '#fff', -0.14, 0.1, 0.235).box(0.09, 0.08, 0.02, '#fff', 0.14, 0.1, 0.235);
  return group(B.mesh(), glow(W));
}

function tower(stone) {
  const B = new Builder();
  if (stone) {
    B.box(0.6, 0.14, 0.6, STONE_D, 0, 0, 0);
    B.slab(0.48, 0.95, 0.48, STONE, STONE_L, 0, 0.1, 0, 0, 0.03, 3);
    B.box(0.56, 0.1, 0.56, STONE_L, 0, 1.0, 0);
    for (const y of [0.5, 0.78]) B.box(0.06, 0.12, 0.02, '#4e454d', 0, y, 0.245).box(0.02, 0.12, 0.06, '#4e454d', 0.245, y, 0);
  } else {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(0.06, 1.02, 0.06, PALE, sx * 0.24, 0, sz * 0.24, 0, sz * -0.05, sx * 0.05);
    for (const y of [0.34, 0.68]) {
      B.box(0.46, 0.035, 0.035, '#a98f80', 0, y, 0.22).box(0.46, 0.035, 0.035, '#a98f80', 0, y, -0.22);
      B.box(0.035, 0.035, 0.46, '#a98f80', 0.22, y, 0).box(0.035, 0.035, 0.46, '#a98f80', -0.22, y, 0);
    }
    B.box(0.5, 0.05, 0.5, '#d6c2b1', 0, 1.0, 0);
  }
  // ballista: wooden stock and swept-back bow arms, teal body, gold trim (aims along local +Z)
  const T = new Builder();
  T.box(0.16, 0.06, 0.16, WOOD_D, 0, 0, 0);
  T.box(0.11, 0.07, 0.62, '#9a5f3c', 0, 0.08, -0.06);
  T.box(0.14, 0.04, 0.14, GOLD, 0, 0.12, -0.3);
  T.box(0.24, 0.12, 0.24, '#3fb3bd', 0, 0.07, 0.06);
  for (const k of [-1, 1]) {
    T.box(0.26, 0.07, 0.1, '#8a5236', k * 0.2, 0.09, 0.15, k * 0.3);
    T.box(0.22, 0.065, 0.09, '#7a4830', k * 0.4, 0.09, 0.04, k * 0.75);
    T.box(0.5, 0.012, 0.012, '#e9dfd2', k * 0.24, 0.12, -0.12, -k * 0.42);
  }
  T.cyl(0.0, 0.035, 0.12, '#d9d9e2', 0, 0.13, 0.32, 5, Math.PI / 2);
  const turret = T.mesh();
  turret.position.y = stone ? 1.1 : 1.05;
  const g = group(B.mesh(), turret);
  g.userData.turret = turret;
  return g;
}

function gate() {
  const B = new Builder();
  const G = '#7d7279';
  const GD = '#645a63';
  const GL = '#91868a';
  for (const x of [-0.8, 0.8]) {
    B.box(0.66, 0.14, 0.66, GD, x, -0.2, 0);
    B.slab(0.54, 1.2, 0.54, G, GL, x, -0.1, 0, 0, 0.03, x > 0 ? 1 : 2);
    B.box(0.62, 0.08, 0.62, GD, x, 1.06, 0);
    for (const [a, b] of [[-0.23, -0.23], [0.23, -0.23], [-0.23, 0.23], [0.23, 0.23], [0, -0.23], [0, 0.23]]) B.box(0.14, 0.13, 0.14, G, x + a, 1.14, b);
    B.box(0.12, 0.16, 0.02, '#4a4250', x, 0.6, 0.275);
  }
  B.box(1.1, 0.42, 0.34, G, 0, 0.6, 0);
  B.box(1.1, 0.05, 0.4, GD, 0, 0.58, 0);
  for (let i = -2; i <= 2; i++) B.box(0.13, 0.11, 0.36, i % 2 ? GD : G, i * 0.22, 1.02, 0);
  return group(B.mesh());
}

const VILLAGE = [[-1.25, -6.6, 0.5], [-2.7, -5.9, -0.3], [0.55, -6.25, 0.9], [1.55, -4.65, -0.6], [1.15, -3.05, 0.4], [-3.3, -3.3, 0.2]];

function padTexture(cost) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const draw = (fill) => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 192);
    g.fillStyle = '#7d5234';
    g.fillRect(14, 14, 228, 164);
    if (fill > 0) {
      g.fillStyle = '#2f6fe0';
      g.fillRect(14, 14, 228 * fill, 164);
    }
    g.strokeStyle = '#fff';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.setLineDash([46, 30]);
    g.lineDashOffset = 23;
    g.strokeRect(14, 14, 228, 164);
    g.setLineDash([]);
    g.font = '86px "Lilita One", Impact, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    const two = cost >= 10;
    g.fillText(String(cost), two ? 92 : 84, 100);
    const cx = two ? 186 : 166;
    g.beginPath();
    g.arc(cx, 96, 34, 0, 7);
    g.fillStyle = '#f6c42c';
    g.fill();
    g.beginPath();
    g.arc(cx, 96, 24, 0, 7);
    g.fillStyle = '#9a6418';
    g.fill();
    g.fillStyle = '#f6c42c';
    g.beginPath();
    g.moveTo(cx - 15, 108);
    g.lineTo(cx - 15, 86);
    g.lineTo(cx - 7, 96);
    g.lineTo(cx, 82);
    g.lineTo(cx + 7, 96);
    g.lineTo(cx + 15, 86);
    g.lineTo(cx + 15, 108);
    g.closePath();
    g.fill();
    tex.needsUpdate = true;
  };
  return { tex, draw };
}

export function buildProps(scene, PADS) {
  const at = (obj, x, z, ry = 0, y = null) => {
    obj.position.set(x, y === null ? groundHeight(x, z) : y, z);
    obj.rotation.y = ry;
    scene.add(obj);
    return obj;
  };
  const P = {};
  P.house = at(bigHouse(null, 0.6), layout.house[0] + 0.2, layout.house[1], -0.6);
  P.house.scale.set(0.97, 0.8, 0.97);
  P.castle = at(castle(), ...layout.house, -0.75);
  P.b1 = at(barracks(false), ...layout.barracks1, -0.05);
  P.b2 = at(barracks(false), ...layout.barracks2, 0.05);
  P.b1u = at(barracks(true), ...layout.barracks1, 0.35);
  P.b2u = at(barracks(true), ...layout.barracks2, 0.6);
  P.t1 = at(tower(false), ...layout.tower1, 0.3);
  P.t2 = at(tower(false), ...layout.tower2, 0.3);
  P.t1u = at(tower(true), layout.tower1[0] + 0.22, layout.tower1[1] + 0.34, 0.3);
  P.t2u = at(tower(true), layout.tower2[0] - 0.49, layout.tower2[1] + 0.68, 0.3);
  P.village = VILLAGE.map(([x, z, r]) => at(hut(blueRoofMat), x, z, r));
  P.enemyMain = at(bigHouse(enemyRoofMat, 0.6), ...layout.enemyMain, -0.6, -1.05);
  P.huts = layout.enemyHuts.map(([x, z], i) => {
    const mat = lambert({ color: RED });
    const h = at(hut(mat), x, z, hash(i * 3.3) * 2.4 - 0.6, -1.05);
    h.userData.mat = mat;
    return h;
  });
  const gp = pathPos(4.15, 0);
  P.gate = at(gate(), gp.x - 0.5, gp.z + 0.7, Math.atan2(gp.tx, gp.tz) + Math.PI / 2 + 1.71, gp.y);
  // cacti are part of the baked terrain textures

  // build pads (ground decals)
  const pads = PADS.map((p) => {
    const { tex, draw } = padTexture(p.cost);
    draw(0);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.645), hazed(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    m.rotation.set(-Math.PI / 2, 0, p.rot);
    const [x, z] = layout[p.key];
    m.position.set(x, 0.012, z);
    m.renderOrder = 1;
    scene.add(m);
    return { ...p, mesh: m, draw, last: -1 };
  });

  // warm lights for the night shot
  const lights = [
    [layout.house[0] + 0.3, 0.9, layout.house[1] + 1.0, 2.6],
    [layout.enemyMain[0] + 0.2, -0.2, layout.enemyMain[1] + 1.0, 2.6],
    [layout.barracks2[0] + 0.2, 0.5, layout.barracks2[1] + 0.6, 1.2],
    [layout.barracks1[0] + 0.2, 0.5, layout.barracks1[1] + 0.6, 1.2],
    [gp.x - 0.4, 0.5, gp.z - 0.2, 1.3],
    [-1.0, 0.5, -6.0, 1.0],
    [1.5, 0.5, -4.0, 1.0],
    [7.6, -0.4, -4.6, 1.2],
  ].map(([x, y, z, k]) => {
    const l = new THREE.PointLight('#ff9a3c', 0, 5.5 * Math.sqrt(k), 1.6);
    l.position.set(x, y, z);
    l.userData.k = k;
    scene.add(l);
    return l;
  });

  const pop = (obj, f, start, len = 11, base = 1) => {
    const u = (f - start) / len;
    obj.visible = u > 0;
    if (u > 0) obj.scale.setScalar(base * (u >= 1 ? 1 : Math.max(0.01, easeOutBack(u))));
  };
  const cRed = new THREE.Color(RED);
  const cBlue = new THREE.Color(BLUE);
  const cWhite = new THREE.Color('#ffffff');
  const teamColor = (mat, f, start) => {
    const u = clamp((f - start) / 9);
    if (u <= 0) mat.color.copy(cRed);
    else if (u < 0.5) mat.color.copy(cRed).lerp(cWhite, u * 2);
    else mat.color.copy(cWhite).lerp(cBlue, (u - 0.5) * 2);
  };
  const bodies = [];
  for (const o of [P.castle, P.b1u, P.b2u, P.enemyMain, ...P.village, ...P.huts]) bodies.push(o.children[0].material);
  const stones = [P.t1u, P.t2u, P.gate].map((o) => o.children[0].material);
  const cDim = new THREE.Color('#4a3a3c');
  const cLit = new THREE.Color('#ffd27a');

  return {
    P,
    update(frame, night, aim) {
      const f = frame; // 1-based
      const up = END.upgradeHome;
      P.house.visible = f < up + 2;
      pop(P.castle, f, up + 1, 12, 1.06);
      pop(P.b1, f, BUILT.barracks1, 11, 0.82);
      pop(P.b2, f, BUILT.barracks2, 11, 0.82);
      pop(P.t1, f, BUILT.tower1);
      pop(P.t2, f, BUILT.tower2);
      if (f >= up + 4) P.b1.visible = P.t1.visible = false;
      if (f >= up + 7) P.b2.visible = P.t2.visible = false;
      pop(P.b1u, f, up + 4, 11, 1.1);
      pop(P.t1u, f, up + 4, 11, 1.15);
      pop(P.b2u, f, up + 7, 11, 1.1);
      pop(P.t2u, f, up + 7, 11, 1.15);
      P.village.forEach((v, i) => pop(v, f, up + 2 + i));
      pop(P.gate, f, up + 8, 10, 1.15);
      // boulder impact: the red main building collapses into rubble, then a blue one pops up in its place
      const hit = f - END.boulderHit;
      const conv = f - END.convertMain;
      const m = P.enemyMain;
      const S = 0.94;
      const SY = 0.83;
      if (hit < 0) {
        m.rotation.z = m.rotation.x = 0;
        m.scale.set(S, SY, S);
      } else if (conv < 0) {
        const k = clamp(hit / 16);
        const e = 1 - (1 - k) * (1 - k);
        m.rotation.z = Math.sin(hit * 1.3) * 0.1 * (1 - k) + 0.24 * e;
        m.rotation.x = -0.16 * e;
        m.scale.set(S * (1 + 0.06 * e), SY * lerp(1, 0.7, e), S * (1 + 0.06 * e));
      } else {
        m.rotation.z = m.rotation.x = 0;
        const k = easeOutBack(clamp(conv / 12, 0.02, 1));
        m.scale.set(S * k, SY * k, S * k);
      }
      teamColor(enemyRoofMat, f, END.convertMain - 5);
      P.huts.forEach((h, i) => {
        teamColor(h.userData.mat, f, END.convertHuts[i]);
        const u = clamp((f - END.convertHuts[i]) / 10);
        h.scale.setScalar(0.9 * (u > 0 && u < 1 ? easeOutBack(Math.max(u, 0.3)) : 1));
      });
      for (const p of pads) {
        const paid = clamp((f - p.pay[0]) / (p.pay[1] - p.pay[0]));
        const vis = f >= p.show && f < p.pay[1] + 1;
        p.mesh.visible = vis;
        if (vis) {
          const s = Math.min(1, (f - p.show + 1) / 6);
          p.mesh.scale.setScalar(p.show > 1 ? easeOutBack(s) : 1);
          const q = Math.round(paid * p.cost);
          if (q !== p.last) {
            p.last = q;
            p.draw(q / p.cost);
          }
        }
      }
      glowMat.color.copy(cDim).lerp(cLit, night);
      for (const m of bodies) m.emissive.setRGB(0.3 * night, 0.11 * night, 0.03 * night);
      for (const m of stones) m.emissive.setRGB(0.2 * night, 0.08 * night, 0.03 * night);
      for (const l of lights) l.intensity = night * 3.4 * l.userData.k;
      for (const t of [P.t1, P.t2, P.t1u, P.t2u]) {
        const k = t === P.t1 || t === P.t1u ? 0 : 1;
        if (aim[k] !== null) t.userData.turret.rotation.y = aim[k] - t.rotation.y;
      }
    },
  };
}

export { path };
