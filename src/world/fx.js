import * as THREE from 'three';
import layout from '../data/layout.json';
import { hash, clamp, lerp, easeOut } from '../core/util.js';
import { pathPos } from '../sim/sim.js';
import { BUILT, END } from '../sim/script.js';
import { hazed, lambert } from './build.js';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const Z = new THREE.Vector3(0, 0, 1);

/** Extra puffs that come from the script rather than the simulation (build pops, capture, upgrade). */
export function scriptPuffs(puffs) {
  const ring = (f, x, y, z, r, n, size, kind = 'sparkle', spread = 3) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + hash(f + i) * 0.8;
      puffs.push({ f: f + Math.floor(hash(i * 3.3 + f) * spread), x: x + Math.cos(a) * r, y: y + 0.15 + hash(i * 7.7 + f) * 0.5, z: z + Math.sin(a) * r, kind, size });
    }
  };
  for (const k of Object.keys(BUILT)) ring(BUILT[k] - 1, layout[k][0], 0, layout[k][1], 0.4, 6, 0.17, 'dust');
  const [mx, mz] = layout.enemyMain;
  ring(END.boulderHit - 1, mx - 0.3, -1.0, mz + 0.5, 0.5, 8, 0.38, 'brown', 6);
  ring(END.boulderHit + 5, mx, -0.8, mz + 0.2, 0.7, 6, 0.3, 'brown', 8);
  ring(END.convertMain - 2, mx, -0.9, mz, 0.7, 10, 0.14, 'sparkle', 8);
  layout.enemyHuts.forEach(([x, z], i) => ring(END.convertHuts[i] - 2, x, -1.0, z, 0.4, 7, 0.11, 'sparkle', 6));
  const up = END.upgradeHome;
  ring(up, layout.house[0], 0.1, layout.house[1], 0.9, 16, 0.17, 'sparkle', 10);
  for (const k of Object.keys(BUILT)) ring(up + 4, layout[k][0], 0.1, layout[k][1], 0.45, 8, 0.13, 'sparkle', 8);
  for (const [x, z] of [[-1.25, -6.6], [-2.7, -5.9], [0.55, -6.25], [1.55, -4.65], [1.15, -3.05], [-3.3, -3.3]]) ring(up + 2, x, 0.1, z, 0.4, 8, 0.13, 'sparkle', 10);
  const gp = pathPos(4.15, 0);
  ring(up + 7, gp.x, gp.y + 0.3, gp.z, 0.8, 10, 0.15, 'sparkle', 8);
  puffs.sort((a, b) => a.f - b.f);
}

function starTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    g.lineWidth = i % 2 ? 3 : 6;
    g.beginPath();
    const a = (i * Math.PI) / 4;
    const r = i % 2 ? 40 : 60;
    g.moveTo(64 - Math.cos(a) * r, 64 - Math.sin(a) * r);
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

const PUFF = {
  pop: { life: 11, col: '#ffe9ea', n: 3 },
  dust: { life: 14, col: '#fff6f0', n: 3 },
  sparkle: { life: 15, col: '#ffffff', n: 3 },
  brown: { life: 16, col: '#b08a78', n: 3 },
  burst: { life: 6, col: '#e7c8ff', flash: true },
  zap: { life: 5, col: '#9fc4ff', flash: true },
};

export function buildFx(scene, sim) {
  const { puffs, shots, coins, hero } = sim;
  const smokeMat = hazed(new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#8a7068' }));
  const smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), smokeMat, 900);
  smoke.frustumCulled = false;
  smoke.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(900 * 3).fill(1), 3);
  scene.add(smoke);
  const flash = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: starTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }),
    120,
  );
  flash.frustumCulled = false;
  flash.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(120 * 3).fill(1), 3);
  flash.renderOrder = 8;
  scene.add(flash);
  const streak = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 60);
  streak.frustumCulled = false;
  streak.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(60 * 3).fill(1), 3);
  streak.renderOrder = 7;
  scene.add(streak);
  const coinGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.035, 10);
  const coinMesh = new THREE.InstancedMesh(coinGeo, hazed(new THREE.MeshLambertMaterial({ color: '#ffc928', emissive: '#7a4e00' })), 260);
  coinMesh.frustumCulled = false;
  coinMesh.castShadow = true;
  scene.add(coinMesh);
  const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lambert({ vertexColors: false }), 40);
  debris.frustumCulled = false;
  debris.castShadow = true;
  debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(40 * 3), 3);
  for (let i = 0; i < 40; i++) debris.setColorAt(i, _c.set(i % 3 === 0 ? '#c9302f' : i % 3 === 1 ? '#8a5540' : '#b77c52'));
  scene.add(debris);

  let p0 = 0;
  const seg = (mesh, i, a, b, th) => {
    _p.copy(a).add(b).multiplyScalar(0.5);
    _p2.copy(b).sub(a);
    const len = _p2.length();
    _q.setFromUnitVectors(Z, _p2.normalize());
    _m.compose(_p, _q, _s.set(th, th, len));
    mesh.setMatrixAt(i, _m);
  };
  const A = new THREE.Vector3();
  const Bv = new THREE.Vector3();

  return {
    update(f, cam) {
      // ---- smoke + flashes (puffs are sorted by start frame)
      while (p0 < puffs.length && puffs[p0].f + 24 < f) p0++;
      while (p0 > 0 && puffs[p0 - 1].f + 24 >= f) p0--;
      let ns = 0;
      let nf = 0;
      for (let i = p0; i < puffs.length && puffs[i].f <= f; i++) {
        const p = puffs[i];
        const def = PUFF[p.kind];
        const u = (f - p.f) / def.life;
        if (u < 0 || u >= 1) continue;
        if (def.flash) {
          if (nf >= 120) continue;
          const s = p.size * (1.0 + u * 1.4) * (1 - u * 0.5);
          _m.compose(_p.set(p.x, p.y, p.z), cam.quaternion, _s.set(s * 1.5, s * 1.5, 1));
          flash.setMatrixAt(nf, _m);
          flash.setColorAt(nf, _c.set(def.col).multiplyScalar(1 - u * u));
          nf++;
          continue;
        }
        const grow = easeOut(Math.min(1, u * 2.2));
        const fade = u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45;
        for (let k = 0; k < def.n && ns < 900; k++) {
          const a = hash(i * 3.1 + k * 1.9) * 6.283;
          const r = p.size * (0.25 + 0.7 * grow) * (k === 0 ? 0 : 1);
          const s = p.size * (0.55 + 0.45 * hash(i + k * 5.5)) * grow * fade;
          _m.compose(_p.set(p.x + Math.cos(a) * r, p.y + u * p.size * 0.9 + (k === 0 ? 0.05 : 0), p.z + Math.sin(a) * r), _q.identity(), _s.set(s, s * 0.85, s));
          smoke.setMatrixAt(ns, _m);
          smoke.setColorAt(ns, _c.set(def.col));
          ns++;
        }
      }
      smoke.count = ns;
      smoke.instanceMatrix.needsUpdate = true;
      smoke.instanceColor.needsUpdate = true;
      flash.count = nf;
      flash.instanceMatrix.needsUpdate = true;
      flash.instanceColor.needsUpdate = true;

      // ---- arrows + tower beams
      let n = 0;
      const aim = [null, null];
      for (const sh of shots) {
        if (sh.kind === 'beam' && f >= sh.f0 && f < sh.f0 + 40) aim[sh.tower] = Math.atan2(sh.x1 - sh.x0, sh.z1 - sh.z0);
        if (f < sh.f0 || f > sh.f1 || n >= 58) continue;
        A.set(sh.x0, sh.y0, sh.z0);
        Bv.set(sh.x1, sh.y1, sh.z1);
        if (sh.kind === 'arrow') {
          const u1 = clamp((f - sh.f0 + 1) / (sh.f1 - sh.f0 + 1));
          const u0 = Math.max(0, u1 - 0.45);
          _p.copy(A).lerp(Bv, u0);
          const head = _p2.copy(A).lerp(Bv, u1).clone();
          seg(streak, n, _p.clone(), head, 0.03);
          streak.setColorAt(n++, _c.set('#f1e2ff'));
          seg(streak, n, _p.clone(), head, 0.07);
          streak.setColorAt(n++, _c.set('#5a3aa0'));
        } else {
          const k = 1 - (f - sh.f0) / 4;
          seg(streak, n, A, Bv, 0.018 * k + 0.008);
          streak.setColorAt(n++, _c.set('#e9dcff').multiplyScalar(0.6 + 0.4 * k));
          seg(streak, n, A, Bv, 0.05 * k + 0.012);
          streak.setColorAt(n++, _c.set('#6a48c8').multiplyScalar(0.7 * k));
        }
      }
      streak.count = n;
      streak.instanceMatrix.needsUpdate = true;
      streak.instanceColor.needsUpdate = true;

      // ---- coins
      n = 0;
      const hx = hero.x[f];
      const hz = hero.z[f];
      for (const c of coins) {
        if (f < c.f0 || f >= c.f1 || n >= 260) continue;
        let x;
        let y;
        let z;
        const spin = f * 0.35 + c.seed;
        let tilt = 0;
        if (c.kind === 'pay') {
          const u = (f - c.f0) / (c.f1 - c.f0);
          x = lerp(hx, c.x, u);
          z = lerp(hz, c.z, u);
          y = lerp(0.45, c.y + 0.05, u) + Math.sin(u * Math.PI) * 0.7;
          tilt = 1.2;
        } else if (f < c.fFly) {
          const u = clamp((f - c.f0) / 9);
          x = lerp(c.sx, c.x, u);
          z = lerp(c.sz, c.z, u);
          y = lerp(c.sy, c.y + 0.03, u) + Math.sin(u * Math.PI) * 0.55;
          tilt = u < 1 ? 1.2 : 0.25 * Math.sin(c.seed);
        } else {
          const u = (f - c.fFly) / (c.f1 - c.fFly);
          const e = u * u;
          x = lerp(c.x, hx, e);
          z = lerp(c.z, hz, e);
          y = lerp(c.y + 0.03, 0.4, e) + Math.sin(u * Math.PI) * 0.6;
          tilt = 1.2;
        }
        _q.setFromEuler(_e.set(tilt, spin, 0, 'YXZ'));
        _m.compose(_p.set(x, y, z), _q, _s.set(1, 1, 1));
        coinMesh.setMatrixAt(n++, _m);
      }
      coinMesh.count = n;
      coinMesh.instanceMatrix.needsUpdate = true;

      // ---- debris from the smashed main building
      const t = (f - (END.boulderHit - 1)) / 30;
      const [mx, mz] = layout.enemyMain;
      const gone = f >= END.convertMain + 4;
      let nd = 0;
      if (t >= 0 && !gone) {
        for (let i = 0; i < 40; i++) {
          const a = hash(i * 2.7) * 6.283;
          const v = 1.0 + hash(i * 5.1) * 2.2;
          const vy = 2.5 + hash(i * 1.3) * 3;
          const tl = Math.min(t, (vy + Math.sqrt(vy * vy + 2 * 9 * 0.9)) / 9);
          const x = mx + Math.cos(a) * v * tl * 0.8;
          const z = mz + 0.3 + Math.sin(a) * v * tl * 0.8;
          const y = Math.max(-1.03, -0.15 + vy * tl - 4.5 * tl * tl);
          _q.setFromEuler(_e.set(tl * 5 + i, i, tl * 4));
          _m.compose(_p.set(x, y, z), _q, _s.set(0.06 + hash(i) * 0.1, 0.03, 0.2 + hash(i * 9) * 0.25));
          debris.setMatrixAt(nd++, _m);
        }
      }
      debris.count = nd;
      debris.instanceMatrix.needsUpdate = true;
      return aim;
    },
  };
}
