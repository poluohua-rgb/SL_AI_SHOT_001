import * as THREE from 'three';
import layout from '../data/layout.json';
import { hash, clamp, easeOutBack, lerp } from '../core/util.js';
import { path, pathPos } from '../sim/sim.js';
import { BUILT, END } from '../sim/script.js';
import { Builder, lambert, hazed } from './build.js';
import { groundHeight } from './terrain.js';

const WOOD = '#96603f';
const WOOD_D = '#6d3f2c';
const WOOD_L = '#b77c52';
const ROOF_W = '#7c4632';
const STONE = '#a79c96';
const STONE_D = '#857a78';
const CREAM = '#dfc39a';
const BLUE = '#2f66d6';
const RED = '#cf2a2c';
const GOLD = '#f4c22f';

/** Emissive window material shared by all buildings; brightens at night. */
export const glowMat = hazed(new THREE.MeshBasicMaterial({ color: '#6a4a36' }));
/** Roof material of the enemy base (red → blue on capture). */
export const enemyRoofMat = lambert({ vertexColors: false, color: RED });
const blueRoofMat = lambert({ vertexColors: false, color: BLUE });

function group(...meshes) {
  const g = new THREE.Group();
  for (const m of meshes) g.add(m);
  return g;
}
const glow = (B) => {
  const m = new THREE.Mesh(B.build(), glowMat);
  return m;
};

function woodHouse() {
  const B = new Builder();
  for (const [x, z] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.42], [0.5, 0.42], [0, 0.42]]) B.box(0.07, 0.34, 0.07, WOOD_D, x, 0, z);
  B.box(1.2, 0.06, 1.0, WOOD, 0, 0.3, 0);
  B.box(0.86, 0.46, 0.66, WOOD, 0, 0.36, -0.08);
  B.box(0.3, 0.3, 0.3, WOOD_L, 0.52, 0.36, 0.2).box(0.22, 0.2, 0.22, WOOD, 0.5, 0.36, 0.45, 0.4);
  B.box(1.06, 0.045, 0.42, ROOF_W, 0, 0.74, 0.36, 0, 0.42);
  B.box(0.3, 0.045, 0.8, ROOF_W, -0.56, 0.72, -0.05, 0, 0, 0.5);
  B.box(0.64, 0.42, 0.52, WOOD_L, 0, 0.82, -0.12);
  B.box(0.4, 0.3, 0.02, CREAM, 0, 0.88, 0.15);
  B.box(0.15, 0.1, 0.025, GOLD, 0, 0.98, 0.155);
  B.roof(0.72, 0.3, 0.86, ROOF_W, 0, 1.24, -0.12, Math.PI / 2);
  B.box(0.9, 0.03, 0.05, WOOD_L, 0, 1.52, -0.12);
  B.cyl(0.016, 0.016, 0.52, WOOD_D, 0.02, 1.5, -0.12, 6);
  B.box(0.32, 0.12, 0.012, '#4a86e2', 0.19, 1.88, -0.12);
  for (let i = 0; i < 4; i++) B.box(0.26, 0.05, 0.09, WOOD_L, 0.3, 0.02 + i * 0.07, 0.86 - i * 0.09);
  B.box(0.03, 0.34, 0.03, WOOD_D, -0.72, 0, 0.3).sphere(0.05, '#4d4a50', -0.72, 0.36, 0.3);
  return group(B.mesh());
}

function castle() {
  const B = new Builder();
  B.box(1.35, 0.5, 1.1, STONE, 0, 0, 0);
  for (const [x, z] of [[-0.66, 0.54], [0.66, 0.54], [-0.66, -0.54], [0.66, -0.54]]) B.box(0.22, 0.72, 0.22, STONE_D, x, 0, z).box(0.27, 0.07, 0.27, STONE, x, 0.72, z);
  B.box(1.0, 0.5, 0.8, CREAM, 0, 0.5, -0.02);
  B.box(0.3, 0.34, 0.06, WOOD_D, 0, 0, 0.56);
  B.box(0.62, 0.4, 0.5, CREAM, 0, 1.25, -0.05);
  B.cyl(0.016, 0.016, 0.5, WOOD_D, 0, 1.95, -0.05, 6);
  B.box(0.32, 0.12, 0.012, '#4a86e2', 0.17, 2.3, -0.05);
  const R = new Builder();
  R.roof(0.95, 0.36, 1.2, '#fff', 0, 1.0, -0.02, Math.PI / 2);
  R.roof(0.62, 0.34, 0.76, '#fff', 0, 1.65, -0.05, Math.PI / 2);
  R.box(0.5, 0.05, 0.3, '#fff', 0, 0.62, 0.52, 0, 0.5);
  const W = new Builder();
  W.box(0.16, 0.18, 0.02, '#fff', -0.27, 0.66, 0.39).box(0.16, 0.18, 0.02, '#fff', 0.27, 0.66, 0.39).box(0.2, 0.16, 0.02, '#fff', 0, 1.36, 0.21);
  W.box(0.02, 0.18, 0.16, '#fff', 0.51, 0.66, 0).box(0.02, 0.18, 0.16, '#fff', -0.51, 0.66, 0);
  const roof = new THREE.Mesh(R.build(), blueRoofMat);
  roof.castShadow = true;
  return group(B.mesh(), roof, glow(W));
}

function barracks(upgraded) {
  const B = new Builder();
  B.box(0.62, 0.4, 0.5, upgraded ? CREAM : WOOD, 0, 0, 0);
  B.box(0.66, 0.05, 0.54, WOOD_D, 0, 0, 0);
  if (!upgraded) {
    B.box(0.74, 0.06, 0.62, ROOF_W, 0, 0.4, 0);
    B.box(0.4, 0.3, 0.03, '#e7d6bd', 0, 0.07, 0.26);
    B.box(0.3, 0.035, 0.035, WOOD_D, 0, 0.2, 0.275, 0, 0, 0.75).box(0.3, 0.035, 0.035, WOOD_D, 0, 0.2, 0.275, 0, 0, -0.75);
    B.box(0.05, 0.5, 0.05, WOOD_D, -0.34, 0, 0.27).box(0.05, 0.5, 0.05, WOOD_D, 0.34, 0, 0.27);
    return group(B.mesh());
  }
  const R = new Builder();
  R.roof(0.62, 0.26, 0.8, '#fff', 0, 0.4, 0, Math.PI / 2);
  const roof = new THREE.Mesh(R.build(), blueRoofMat);
  roof.castShadow = true;
  const X = new Builder();
  X.box(0.34, 0.012, 0.05, '#f2f2f2', 0, 0.535, 0.16, 0.7, 0.72).box(0.34, 0.012, 0.05, '#f2f2f2', 0, 0.535, 0.16, -0.7, 0.72);
  const W = new Builder();
  W.box(0.14, 0.14, 0.02, '#fff', 0, 0.14, 0.255);
  return group(B.mesh(), roof, X.mesh(), glow(W));
}

function tower(stone) {
  const B = new Builder();
  if (stone) {
    B.slab(0.5, 0.95, 0.5, STONE, STONE_D, 0, 0, 0, 0, 0.07, 3);
    B.box(0.56, 0.08, 0.56, STONE_D, 0, 0.9, 0);
    for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) B.box(0.12, 0.1, 0.12, STONE, x, 0.98, z);
  } else {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(0.05, 0.86, 0.05, WOOD_D, sx * 0.2, 0, sz * 0.2, 0, sz * -0.07, sx * 0.07);
    B.box(0.44, 0.03, 0.03, WOOD, 0, 0.36, 0.19, 0, 0, 0.5).box(0.44, 0.03, 0.03, WOOD, 0, 0.36, -0.19, 0, 0, -0.5);
    B.box(0.03, 0.03, 0.44, WOOD, 0.19, 0.36, 0, 0, 0.5).box(0.03, 0.03, 0.44, WOOD, -0.19, 0.36, 0, 0, -0.5);
    B.box(0.46, 0.05, 0.46, WOOD_L, 0, 0.84, 0);
    B.box(0.5, 0.04, 0.05, WOOD_D, 0, 0.6, 0.17).box(0.5, 0.04, 0.05, WOOD_D, 0, 0.6, -0.17);
  }
  const T = new Builder();
  T.box(0.1, 0.1, 0.1, WOOD_D, 0, 0, 0);
  T.cyl(0.07, 0.085, 0.42, '#d8a23c', 0, 0.16, -0.16, 8, Math.PI / 2);
  T.cyl(0.092, 0.092, 0.06, '#48c4c6', 0, 0.16, 0.2, 8, Math.PI / 2);
  T.cyl(0.095, 0.095, 0.05, '#48c4c6', 0, 0.16, -0.12, 8, Math.PI / 2);
  T.box(0.5, 0.03, 0.04, '#3aa9b4', 0, 0.16, 0.12);
  const turret = T.mesh();
  turret.position.y = stone ? 1.0 : 0.89;
  const g = group(B.mesh(), turret);
  g.userData.turret = turret;
  return g;
}

function enemyMain() {
  const B = new Builder();
  for (const [x, z] of [[-0.6, -0.48], [0.6, -0.48], [-0.6, 0.5], [0.6, 0.5]]) B.box(0.08, 0.3, 0.08, WOOD_D, x, 0, z);
  B.box(1.4, 0.06, 1.18, WOOD, 0, 0.26, 0);
  B.box(1.05, 0.52, 0.82, '#8a5540', 0, 0.32, -0.06);
  B.box(0.3, 0.34, 0.04, WOOD_D, 0, 0.32, 0.36);
  B.box(0.76, 0.46, 0.62, '#a0694a', 0, 0.9, -0.1);
  B.box(0.3, 0.2, 0.02, CREAM, 0, 1.02, 0.22);
  B.cyl(0.018, 0.018, 0.5, WOOD_D, 0, 1.7, -0.1, 6);
  for (let i = 0; i < 4; i++) B.box(0.3, 0.05, 0.1, WOOD_L, 0, 0.01 + i * 0.065, 0.95 - i * 0.1);
  const R = new Builder();
  R.box(1.3, 0.05, 0.46, '#fff', 0, 0.8, 0.42, 0, 0.42);
  R.box(0.34, 0.05, 0.95, '#fff', -0.68, 0.78, -0.05, 0, 0, 0.5).box(0.34, 0.05, 0.95, '#fff', 0.68, 0.78, -0.05, 0, 0, -0.5);
  R.roof(0.86, 0.36, 1.02, '#fff', 0, 1.36, -0.1, Math.PI / 2);
  R.box(0.34, 0.13, 0.012, '#fff', 0.18, 2.06, -0.1);
  const roof = new THREE.Mesh(R.build(), enemyRoofMat);
  roof.castShadow = true;
  const W = new Builder();
  W.box(0.16, 0.16, 0.02, '#fff', -0.3, 0.5, 0.36).box(0.16, 0.16, 0.02, '#fff', 0.3, 0.5, 0.36).box(0.16, 0.14, 0.02, '#fff', 0, 1.02, 0.235);
  return group(B.mesh(), roof, glow(W));
}

function hut(mat, cream) {
  const B = new Builder();
  B.box(0.5, 0.26, 0.42, cream ? CREAM : '#8a5540', 0, 0, 0);
  B.box(0.54, 0.04, 0.46, WOOD_D, 0, 0, 0);
  B.box(0.12, 0.17, 0.02, WOOD_D, 0, 0, 0.215);
  const R = new Builder();
  R.roof(0.56, 0.26, 0.66, '#fff', 0, 0.26, 0, Math.PI / 2);
  const roof = new THREE.Mesh(R.build(), mat);
  roof.castShadow = true;
  const W = new Builder();
  W.box(0.1, 0.1, 0.02, '#fff', 0.15, 0.1, 0.215);
  return group(B.mesh(), roof, glow(W));
}

function gate() {
  const B = new Builder();
  for (const x of [-0.78, 0.78]) {
    B.slab(0.52, 1.25, 0.52, STONE, STONE_D, x, -0.2, 0, 0, 0.04, x > 0 ? 1 : 2);
    for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) B.box(0.13, 0.12, 0.13, STONE, x + a, 1.03, b);
  }
  B.box(1.1, 0.38, 0.36, STONE, 0, 0.62, 0);
  for (let i = -2; i <= 2; i++) B.box(0.13, 0.1, 0.36, STONE_D, i * 0.22, 1.0, 0);
  B.box(1.1, 0.05, 0.4, STONE_D, 0, 0.58, 0);
  return group(B.mesh(lambert({ flatShading: true })));
}

function cactus(size) {
  const B = new Builder();
  const G = '#6f9c50';
  const G2 = '#84ad5e';
  if (size > 0.75) {
    B.cyl(0.075, 0.085, 0.62, G, 0, 0, 0, 7).sphere(0.075, G, 0, 0.62, 0);
    B.cyl(0.05, 0.05, 0.16, G2, 0.14, 0.26, 0, 6, 0, 0, -Math.PI / 2).cyl(0.05, 0.05, 0.2, G2, 0.18, 0.24, 0, 6).sphere(0.05, G2, 0.18, 0.44, 0);
    B.cyl(0.045, 0.045, 0.14, G2, -0.03, 0.38, 0, 6, 0, 0, Math.PI / 2).cyl(0.045, 0.045, 0.16, G2, -0.16, 0.36, 0, 6).sphere(0.045, G2, -0.16, 0.52, 0);
  } else {
    B.sphere(0.17, G, 0, 0.15, 0, 1, 1.1, 1).sphere(0.1, G2, 0.12, 0.09, 0.06);
  }
  const m = B.mesh();
  m.scale.setScalar(size > 0.75 ? size : size / 0.5);
  return m;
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
  P.house = at(woodHouse(), ...layout.house, 0.45);
  P.house.scale.setScalar(1.2);
  P.castle = at(castle(), ...layout.house, 0.45);
  P.b1 = at(barracks(false), ...layout.barracks1, 0.35);
  P.b2 = at(barracks(false), ...layout.barracks2, 0.6);
  P.b1u = at(barracks(true), ...layout.barracks1, 0.35);
  P.b2u = at(barracks(true), ...layout.barracks2, 0.6);
  P.t1 = at(tower(false), ...layout.tower1, 0.3);
  P.t2 = at(tower(false), ...layout.tower2, 0.3);
  P.t1u = at(tower(true), ...layout.tower1, 0.3);
  P.t2u = at(tower(true), ...layout.tower2, 0.3);
  P.village = VILLAGE.map(([x, z, r]) => at(hut(blueRoofMat, true), x, z, r));
  P.enemyMain = at(enemyMain(), ...layout.enemyMain, 0.5, -1.05);
  P.huts = layout.enemyHuts.map(([x, z], i) => {
    const mat = enemyRoofMat.clone();
    hazed(mat);
    const h = at(hut(mat, false), x, z, hash(i * 3.3) * 2.4 - 0.6, -1.05);
    h.userData.mat = mat;
    return h;
  });
  const gp = pathPos(4.15, 0);
  P.gate = at(gate(), gp.x, gp.z, Math.atan2(gp.tx, gp.tz) + Math.PI / 2, gp.y);
  for (const [x, , z, s] of layout.cacti) at(cactus(s), x, z, hash(x * 7) * 6);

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
  const cDim = new THREE.Color('#6a4a36');
  const cLit = new THREE.Color('#ffd27a');

  return {
    P,
    update(frame, night, aim) {
      const f = frame; // 1-based
      const up = END.upgradeHome;
      P.house.visible = f < up + 2;
      pop(P.castle, f, up + 1, 12, 1.25);
      pop(P.b1, f, BUILT.barracks1);
      pop(P.b2, f, BUILT.barracks2);
      pop(P.t1, f, BUILT.tower1);
      pop(P.t2, f, BUILT.tower2);
      if (f >= up + 4) P.b1.visible = P.t1.visible = false;
      if (f >= up + 7) P.b2.visible = P.t2.visible = false;
      pop(P.b1u, f, up + 4);
      pop(P.t1u, f, up + 4, 11, 1.15);
      pop(P.b2u, f, up + 7);
      pop(P.t2u, f, up + 7, 11, 1.15);
      P.village.forEach((v, i) => pop(v, f, up + 2 + i));
      pop(P.gate, f, up + 8, 10, 1.15);
      // boulder impact: the red main building collapses into rubble, then a blue one pops up in its place
      const hit = f - END.boulderHit;
      const conv = f - END.convertMain;
      const m = P.enemyMain;
      const S = 0.9;
      if (hit < 0) {
        m.rotation.z = m.rotation.x = 0;
        m.scale.setScalar(S);
      } else if (conv < 0) {
        const k = clamp(hit / 16);
        const e = 1 - (1 - k) * (1 - k);
        m.rotation.z = Math.sin(hit * 1.3) * 0.1 * (1 - k) + 0.14 * e;
        m.rotation.x = -0.1 * e;
        m.scale.set(S * (1 + 0.12 * e), S * lerp(1, 0.2, e), S * (1 + 0.12 * e));
      } else {
        m.rotation.z = m.rotation.x = 0;
        m.scale.setScalar(S * easeOutBack(clamp(conv / 12, 0.02, 1)));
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
      for (const l of lights) l.intensity = night * 3.4 * l.userData.k;
      for (const t of [P.t1, P.t2, P.t1u, P.t2u]) {
        const k = t === P.t1 || t === P.t1u ? 0 : 1;
        if (aim[k] !== null) t.userData.turret.rotation.y = aim[k] - t.rotation.y;
      }
    },
  };
}

export { path };
