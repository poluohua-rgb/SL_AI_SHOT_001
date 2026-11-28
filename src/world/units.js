import * as THREE from 'three';
import { hash, clamp, easeOutBack, lerp, smooth } from '../core/util.js';
import { pathPos, R_BOULDER } from '../sim/sim.js';
import { Builder, lambert } from './build.js';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const tmp = {};

function grunt(main, dark, lit, face) {
  const B = new Builder();
  // rounded little figure: two feet, a ball body, a ball head with a hood, stubby arms and a spear
  B.sphere(0.05, dark, -0.055, 0.035, 0.01, 1, 0.8, 1.3, 1).sphere(0.05, dark, 0.055, 0.035, 0.01, 1, 0.8, 1.3, 1);
  B.sphere(0.125, main, 0, 0.165, 0, 1, 0.95, 0.9, 1);
  B.sphere(0.105, lit, 0, 0.315, 0.01, 1, 0.95, 1, 1);
  B.sphere(0.06, face, 0, 0.3, 0.075, 1, 0.75, 0.6, 1);
  B.sphere(0.045, lit, 0, 0.42, -0.02, 1, 0.9, 1, 1);
  B.sphere(0.045, main, -0.135, 0.17, 0.04, 1, 1, 1, 1).sphere(0.045, main, 0.135, 0.17, 0.04, 1, 1, 1, 1);
  B.cyl(0.01, 0.01, 0.24, '#8d8a96', 0.14, 0.1, 0.02, 5, 0.6);
  B.cyl(0.0, 0.024, 0.07, '#e4e4ee', 0.14, 0.275, 0.15, 5, 0.6);
  return B.build();
}

function giantGeo() {
  const B = new Builder();
  const skin = '#dd8f7c';
  const skinLit = '#eaa48e';
  B.sphere(0.17, '#3c2a34', -0.19, 0.14, -0.04, 1, 1.0, 1.15, 2).sphere(0.17, '#3c2a34', 0.19, 0.14, -0.04, 1, 1.0, 1.15, 2);
  B.sphere(0.42, '#4a3340', 0, 0.38, -0.03, 1.02, 0.55, 0.78, 2);
  B.sphere(0.47, '#a3262f', 0, 0.66, 0.02, 1.04, 0.74, 0.8, 2);
  for (const sx of [-1, 1]) {
    B.sphere(0.2, skin, sx * 0.47, 0.76, 0.1, 1, 1, 1.05, 2);
    B.cyl(0.15, 0.17, 0.4, skin, sx * 0.47, 0.7, 0.12, 10, 1.4);
    B.sphere(0.19, skinLit, sx * 0.44, 0.75, 0.56, 1, 0.95, 0.95, 2);
  }
  B.sphere(0.17, skin, 0, 0.98, 0.14, 1, 0.8, 0.9, 2);
  B.sphere(0.29, '#6a6170', 0, 1.1, 0.06, 1, 0.86, 1.02, 2);
  B.cyl(0.31, 0.31, 0.045, '#4c4452', 0, 1.02, 0.06, 14);
  return B.build();
}

function heroGeo() {
  const B = new Builder();
  B.box(0.065, 0.11, 0.07, '#39406c', -0.05, 0, 0).box(0.065, 0.11, 0.07, '#39406c', 0.05, 0, 0);
  B.box(0.2, 0.17, 0.14, '#f3ead6', 0, 0.1, 0);
  B.box(0.21, 0.045, 0.15, '#2f6fe6', 0, 0.1, 0);
  B.box(0.16, 0.13, 0.15, '#f1c49c', 0, 0.27, 0.005);
  B.box(0.17, 0.06, 0.16, '#5b3721', 0, 0.36, -0.01);
  B.cyl(0.095, 0.075, 0.07, '#f8c82c', 0, 0.41, 0, 6);
  for (let i = 0; i < 6; i++) B.box(0.035, 0.05, 0.035, '#ffd84a', Math.cos(i * 1.047) * 0.085, 0.47, Math.sin(i * 1.047) * 0.085);
  B.box(0.22, 0.26, 0.03, '#2e6fea', 0, 0.06, -0.12, 0, -0.45);
  B.box(0.23, 0.03, 0.12, '#2e6fea', 0, 0.26, -0.1);
  B.cyl(0.1, 0.1, 0.03, '#efe2c4', -0.15, 0.17, 0.05, 10, 0, 0, Math.PI / 2);
  B.box(0.03, 0.34, 0.03, '#8a5a3a', 0.15, 0.06, 0.1, 0, 0.5);
  return B.build();
}

function boulderGeo() {
  // a sphere whose colour is quantised into ~32 soft facets (the faces of a truncated icosahedron)
  const g = new THREE.IcosahedronGeometry(R_BOULDER, 4);
  const centres = [];
  const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
  for (let i = 0; i < ico.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(ico, i);
    const b = new THREE.Vector3().fromBufferAttribute(ico, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(ico, i + 2);
    centres.push(a.clone().add(b).add(c).normalize());
    for (const v of [a, b, c]) if (!centres.some((q) => q.distanceTo(v) < 1e-3)) centres.push(v.clone().normalize());
  }
  const shade = centres.map((_, i) => 0.74 + hash(i * 3.3 + 1) * 0.42);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    _p.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    let best = 0;
    let d0 = 9;
    let d1 = 9;
    for (let k = 0; k < centres.length; k++) {
      const d = _p.distanceToSquared(centres[k]);
      if (d < d0) { d1 = d0; d0 = d; best = k; } else if (d < d1) d1 = d;
    }
    // thin light seam where two facets meet
    const edge = 1 - Math.min(1, (Math.sqrt(d1) - Math.sqrt(d0)) / 0.08);
    c.set('#b4acb0').multiplyScalar(shade[best] * (1 - edge) + 1.5 * edge);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

const V_FORM = [[-0.14, 0], [0.14, 0], [-0.42, -0.24], [0.42, -0.24], [-0.7, -0.48], [0.7, -0.48]];

export function buildUnits(scene, sim) {
  const { N, red, blue, squads, giants, boulder, hero, MAX_LANES, LANE_W, joinPt } = sim;
  const mat = lambert();
  const mk = (geo, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.castShadow = true;
    m.receiveShadow = false;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const redMesh = mk(grunt('#c5161f', '#6e1016', '#d81c27', '#4a0f16'), 1800);
  const blueMesh = mk(grunt('#3a66cf', '#243c7f', '#4677e2', '#17254f'), 500);
  const gGeo = giantGeo();
  const giantMeshes = giants.map(() => {
    const m = new THREE.Mesh(gGeo, mat);
    m.castShadow = true;
    scene.add(m);
    return m;
  });
  const heroMesh = new THREE.Mesh(heroGeo(), mat);
  heroMesh.castShadow = true;
  scene.add(heroMesh);
  const boulderMesh = new THREE.Mesh(boulderGeo(), lambert());
  boulderMesh.castShadow = true;
  boulderMesh.receiveShadow = true;
  scene.add(boulderMesh);

  const put = (mesh, i, x, y, z, ry, s, lean = 0, roll = 0) => {
    _q.setFromEuler(_e.set(lean, ry, roll, 'YXZ'));
    _m.compose(_p.set(x, y, z), _q, _s.set(s, s, s));
    mesh.setMatrixAt(i, _m);
  };

  return {
    labels: [],
    update(f, t) {
      // f: 0-based frame
      const fp = Math.max(0, f - 1);
      // ---- boulder
      const hit = f - boulder.end;
      boulderMesh.visible = hit <= 2;
      if (boulderMesh.visible) {
        boulderMesh.position.set(boulder.x[f], boulder.y[f], boulder.z[f]);
        boulderMesh.quaternion.set(boulder.q[f * 4], boulder.q[f * 4 + 1], boulder.q[f * 4 + 2], boulder.q[f * 4 + 3]);
        boulderMesh.scale.setScalar(hit > 0 ? 1 - hit * 0.3 : 1);
      }
      // ---- red minions
      let n = 0;
      for (let r = 0; r < red.n; r++) {
        const s = red.s[r * N + f];
        const lanes = red.lanes[r];
        if (Number.isNaN(s)) continue;
        const moving = s - (Number.isNaN(red.s[r * N + fp]) ? s : red.s[r * N + fp]) > 0.003;
        const age = f - red.born[r];
        const sc = 0.93 * (red.born[r] === 0 ? 1 : clamp(age / 8)) * smooth(-0.5, 0.25, s);
        if (sc <= 0.01) continue;
        for (let l = 0; l < lanes; l++) {
          if (red.death[r * MAX_LANES + l] <= f) continue;
          const id = r * 8 + l;
          const off = (l - (lanes - 1) / 2) * LANE_W + (hash(id) - 0.5) * 0.07;
          pathPos(s + (hash(id * 1.7) - 0.5) * 0.1, off, tmp);
          const ph = t * 13 + hash(id * 2.3) * 6.28;
          const bob = moving ? Math.abs(Math.sin(ph)) * 0.035 : Math.abs(Math.sin(ph * 0.8)) * 0.012;
          put(redMesh, n++, tmp.x, tmp.y + bob, tmp.z, Math.atan2(tmp.tx, tmp.tz), sc, 0.12, moving ? Math.sin(ph) * 0.08 : 0);
        }
      }
      redMesh.count = n;
      redMesh.instanceMatrix.needsUpdate = true;

      // ---- blue soldiers
      n = 0;
      for (let qi = 0; qi < squads.length; qi++) {
        const sq = squads[qi];
        if (f < sq.f) continue;
        const dirA = Math.atan2(joinPt.x - sq.x, joinPt.z - sq.z);
        const ca = Math.cos(dirA);
        const sa = Math.sin(dirA);
        for (let k = 0; k < 3; k++) {
          for (let l = 0; l < 2; l++) {
            if (f >= sq.vanish[k * 2 + l]) continue;
            const id = qi * 6 + k * 2 + l;
            const fo = V_FORM[k * 2 + l];
            const fx = sq.x + fo[0] * 0.8 * ca + fo[1] * 0.8 * sa;
            const fz = sq.z - fo[0] * 0.8 * sa + fo[1] * 0.8 * ca;
            const ph = t * 13 + hash(id * 3.1) * 6.28;
            let x;
            let y;
            let z;
            let ry;
            let moving = true;
            if (f < sq.join) {
              const u = clamp((f - sq.depart) / (sq.join - sq.depart));
              pathPos(sim.JOIN_S + k * 0.34, (l - 0.5) * 0.27, tmp);
              x = lerp(fx, tmp.x, u);
              z = lerp(fz, tmp.z, u);
              y = 0;
              ry = dirA;
              moving = f >= sq.depart;
            } else {
              const row = sq.rows[k];
              const s = blue.s[row * N + f];
              const sPrev = blue.s[row * N + fp];
              moving = Math.abs(s - sPrev) > 0.003;
              pathPos(s + (hash(id * 1.3) - 0.5) * 0.06, (l - 0.5) * 0.27 + (hash(id) - 0.5) * 0.05, tmp);
              x = tmp.x;
              y = tmp.y;
              z = tmp.z;
              ry = Math.atan2(-tmp.tx, -tmp.tz);
            }
            const sc = 0.92 * easeOutBack(clamp((f - sq.f + 1) / 9));
            const bob = moving ? Math.abs(Math.sin(ph)) * 0.035 : 0;
            put(blueMesh, n++, x, y + bob, z, ry, sc, 0.1, moving ? Math.sin(ph) * 0.08 : 0);
          }
        }
      }
      blueMesh.count = n;
      blueMesh.instanceMatrix.needsUpdate = true;

      // ---- giants
      this.labels.length = 0;
      giants.forEach((g, i) => {
        const m = giantMeshes[i];
        const s = g.s[f];
        m.visible = !Number.isNaN(s);
        if (!m.visible) return;
        pathPos(s, 0, tmp);
        const sPrev = Number.isNaN(g.s[fp]) ? s : g.s[fp];
        const walking = Math.abs(s - sPrev) > 0.004;
        const ph = t * 7 + i;
        const sc = smooth(-0.6, 0.3, s) * 1.0;
        m.position.set(tmp.x, tmp.y + (walking ? Math.abs(Math.sin(ph)) * 0.05 : 0), tmp.z);
        m.rotation.set(0.2 + Math.sin(ph * 0.7) * 0.03, Math.atan2(tmp.tx, tmp.tz), walking ? Math.sin(ph) * 0.06 : 0, 'YXZ');
        m.scale.setScalar(sc);
        if (sc > 0.9) this.labels.push({ x: tmp.x, y: tmp.y + 1.5, z: tmp.z, g });
      });

      // ---- hero
      const walking = hero.speed[f] > 0.45;
      const ph = t * 14;
      const rec = hero.shotAge[f] < 5 ? (5 - hero.shotAge[f]) / 5 : 0;
      heroMesh.position.set(hero.x[f], (walking ? Math.abs(Math.sin(ph)) * 0.05 : 0) + 0.0, hero.z[f]);
      heroMesh.rotation.set(walking ? 0.15 : -rec * 0.25, hero.face[f], walking ? Math.sin(ph) * 0.07 : 0, 'YXZ');
      heroMesh.scale.setScalar(1.08);
    },
  };
}
