/**
 * Deterministic fixed-step (30 Hz) simulation, run once at start-up for all 1800 frames.
 * Rendering a frame is then a pure lookup, so the piece can be scrubbed and captured frame-exactly.
 *
 * Data-driven (measured from the reference): camera, boulder track, king track, coin counter, build times, giant HP.
 * Simulated around that data: minion / soldier queues, shots, crushes, coins, puffs.
 */
import layout from '../data/layout.json';
import tracks from '../data/tracks.json';
import { Polyline, chaikin, clamp, lerp, hash, track as lin } from '../core/util.js';
import { HUD_KEYS, PADS, GIANTS, BUILT, END } from './script.js';

export const N = 1800;
export const R_BOULDER = 0.75;
export const path = new Polyline(chaikin(layout.path, 3));

const DT = 1 / 30;
const MAX_LANES = 5;
const LANE_W = 0.215;

export function pathPos(s, off, out = {}) {
  path.at(s, out);
  out.x += -out.tz * off;
  out.z += out.tx * off;
  return out;
}

function buildHud() {
  const v = new Int16Array(N);
  let k = 0;
  for (let f = 0; f < N; f++) {
    while (k + 1 < HUD_KEYS.length && HUD_KEYS[k + 1][0] <= f + 1) k++;
    v[f] = HUD_KEYS[k][1];
  }
  return v;
}

export function simulate() {
  const tmp = {};
  const hud = buildHud();

  // ---------------------------------------------------------------- boulder
  const B = tracks.boulder;
  const bEnd = END.boulderHit - 1;
  const boulder = { x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), s: new Float32Array(N), q: new Float32Array(N * 4), end: bEnd };
  {
    let q = [0, 0, 0, 1];
    for (let f = 0; f < N; f++) {
      const b = B[Math.min(f, B.length - 1)];
      boulder.x[f] = b[0];
      boulder.z[f] = b[1];
      boulder.s[f] = f <= bEnd ? b[2] : -50;
      path.at(b[2], tmp);
      boulder.y[f] = tmp.y + R_BOULDER * 0.96;
      if (f > 0 && f <= bEnd) {
        const ds = b[2] - B[f - 1][2];
        const a = ds / R_BOULDER;
        const ax = tmp.tz;
        const az = -tmp.tx;
        const h = a / 2;
        const sn = Math.sin(h);
        const d = [ax * sn, 0, az * sn, Math.cos(h)];
        q = [
          d[3] * q[0] + d[0] * q[3] + d[1] * q[2] - d[2] * q[1],
          d[3] * q[1] - d[0] * q[2] + d[1] * q[3] + d[2] * q[0],
          d[3] * q[2] + d[0] * q[1] - d[1] * q[0] + d[2] * q[3],
          d[3] * q[3] - d[0] * q[0] - d[1] * q[1] - d[2] * q[2],
        ];
        const l = Math.hypot(...q);
        q = q.map((v) => v / l);
      }
      boulder.q.set(q, f * 4);
    }
  }

  // ---------------------------------------------------------------- hero track
  const H = tracks.hero;
  const hero = { x: new Float32Array(N), z: new Float32Array(N), face: new Float32Array(N), speed: new Float32Array(N), shotAge: new Float32Array(N).fill(99), paying: new Uint8Array(N) };
  for (let f = 0; f < N; f++) {
    hero.x[f] = H[f][0];
    hero.z[f] = H[f][1];
    const a = H[Math.max(0, f - 2)];
    const b = H[Math.min(N - 1, f + 2)];
    hero.speed[f] = Math.hypot(b[0] - a[0], b[1] - a[1]) / (4 * DT);
  }
  for (const p of PADS) for (let f = p.pay[0] - 8; f <= p.pay[1]; f++) hero.paying[f - 1] = 1;

  // ---------------------------------------------------------------- queues
  const MAXR = 700;
  const red = { s: new Float32Array(MAXR * N).fill(NaN), lanes: new Uint8Array(MAXR), born: new Int16Array(MAXR), death: new Int16Array(MAXR * MAX_LANES).fill(32000), n: 0 };
  const blue = { s: new Float32Array(MAXR * N).fill(NaN), born: new Int16Array(MAXR), join: new Int16Array(MAXR), squad: new Int16Array(MAXR), idx: new Int8Array(MAXR), n: 0 };
  const squads = [];
  const giants = GIANTS.map((g) => ({ ...g, s: new Float32Array(N).fill(NaN), enter: 0 }));
  const shots = [];
  const puffs = [];
  const deaths = [];

  const redRows = [];
  const lanesAt = (f) => (f < 200 ? 2 : f < 520 ? 3 : f < 900 ? 4 : 5);
  const spAt = (lanes) => (lanes === 2 ? 0.28 : 0.245);
  const addRed = (s, f) => {
    const i = red.n++;
    const lanes = lanesAt(f);
    red.lanes[i] = lanes;
    red.born[i] = f;
    const row = { i, s, lanes, alive: lanes, mask: (1 << lanes) - 1 };
    redRows.push(row);
    return row;
  };
  for (let k = 0; k < 5; k++) addRed(8.5 - k * 0.28, 0);
  for (let s = 5.3; s > 0; s -= 0.28) addRed(s, 0);

  const killMinion = (row, lane, f, how) => {
    if (!(row.mask & (1 << lane))) return;
    row.mask &= ~(1 << lane);
    row.alive--;
    red.death[row.i * MAX_LANES + lane] = f;
    pathPos(row.s, (lane - (row.lanes - 1) / 2) * LANE_W, tmp);
    deaths.push({ f, x: tmp.x, y: tmp.y, z: tmp.z });
    puffs.push({ f, x: tmp.x, y: tmp.y + 0.18, z: tmp.z, kind: how === 'crush' ? 'dust' : 'pop', size: how === 'crush' ? 0.3 : 0.22 });
  };

  // blue squads: 6 soldiers = 3 path rows of 2
  const JOIN_S = 15.25;
  const mkSquads = (key, first, period, last) => {
    const [bx, bz] = layout[key];
    const side = key === 'barracks1' ? [-0.95, 0.25] : [0.75, 0.75];
    for (let f = first; f <= last; f += period) squads.push({ f, x: bx + side[0], z: bz + side[1], rows: [] });
  };
  mkSquads('barracks1', BUILT.barracks1 + 18, 270, 1390);
  mkSquads('barracks2', BUILT.barracks2 + 16, 250, 1390);
  squads.sort((a, b) => a.f - b.f);
  path.at(JOIN_S, tmp);
  const joinPt = { x: tmp.x, z: tmp.z };
  for (const sq of squads) {
    sq.walk = Math.round((Math.hypot(joinPt.x - sq.x, joinPt.z - sq.z) / 1.25) * 30);
    sq.depart = sq.f + 36;
    sq.join = sq.depart + sq.walk;
  }
  const blueRows = [];
  let squadPtr = 0;

  const liveGiants = (f) => giants.filter((g) => g.die - 1 > f);
  let lastHeroShot = -99;
  const lastTowerShot = [-99, -99];
  const towers = [
    { key: 'tower1', built: BUILT.tower1 - 1, pos: layout.tower1 },
    { key: 'tower2', built: BUILT.tower2 - 1, pos: layout.tower2 },
  ];
  const pendingKills = [];

  for (let f = 0; f < N; f++) {
    const sb = boulder.s[f];
    const hasBoulder = f <= bEnd;
    const frontLimit = hasBoulder ? sb - R_BOULDER : 99;

    // ---- giants
    const live = liveGiants(f);
    for (const g of giants) {
      if (g.die - 1 <= f) continue;
      const ahead = live.filter((o) => o.wave === g.wave && o.slot < g.slot).length;
      const target = frontLimit - 0.5 - ahead * 1.0;
      const cf = g.contact - 1;
      let s;
      if (f < cf) {
        const sC = boulder.s[cf] - R_BOULDER - 0.5 - g.slot * 1.0;
        s = Math.min(target, sC - (g.speed * (cf - f)) / 30);
      } else {
        const prev = Number.isNaN(g.s[f - 1]) ? target : g.s[f - 1];
        s = Math.min(target, prev + 1.6 * DT);
      }
      if (s > -0.6) g.s[f] = s;
    }
    const gPos = giants.filter((g) => !Number.isNaN(g.s[f])).map((g) => g.s[f]);

    // ---- hero / tower shots resolve
    for (let k = pendingKills.length - 1; k >= 0; k--) {
      const pk = pendingKills[k];
      if (pk.f === f) {
        if (pk.row.mask & (1 << pk.lane)) killMinion(pk.row, pk.lane, f, 'shot');
        pendingKills.splice(k, 1);
      }
    }

    // ---- red rows
    let lim = frontLimit;
    let first = true;
    for (const row of redRows) {
      if (row.alive <= 0) continue;
      const sp = spAt(row.lanes);
      let gl = Infinity;
      for (const gs of gPos) if (gs > row.s - 0.3 && gs < gl) gl = gs;
      const cap = Math.min(lim - (first ? 0.2 : sp), gl - 0.62);
      let s = Math.min(row.s + 0.85 * DT, cap);
      if (first && gl === Infinity && s < row.s) s = row.s;
      row.s = s;
      if (hasBoulder && row.s > frontLimit + 0.12) {
        for (let l = 0; l < row.lanes; l++) killMinion(row, l, f, 'crush');
        continue;
      }
      if (!hasBoulder && row.s > 1.2) {
        for (let l = 0; l < row.lanes; l++) killMinion(row, l, f, 'shot');
        continue;
      }
      red.s[row.i * N + f] = row.s;
      lim = row.s;
      first = false;
    }
    if (f < 1372) {
      const last = redRows[redRows.length - 1];
      const sp = spAt(lanesAt(f));
      if (!last || last.alive <= 0 || last.s >= -0.4 + sp) addRed(-0.4, f);
    }

    // ---- blue squads join the path as rows
    while (squadPtr < squads.length && squads[squadPtr].join <= f) {
      const sq = squads[squadPtr];
      for (let k = 0; k < 3; k++) {
        const i = blue.n++;
        blue.born[i] = sq.f;
        blue.join[i] = sq.join;
        blue.squad[i] = squadPtr;
        blue.idx[i] = k;
        const row = { i, s: JOIN_S + k * 0.34 };
        blueRows.push(row);
        sq.rows.push(i);
      }
      squadPtr++;
    }
    {
      let lim2 = hasBoulder ? sb + R_BOULDER + 0.2 : 1.0;
      const v = f > 1360 ? 2.3 : 1.3;
      for (const row of blueRows) {
        row.s = Math.max(row.s - v * DT, lim2);
        blue.s[row.i * N + f] = row.s;
        lim2 = row.s + 0.34;
      }
    }

    // ---- shooting
    const frontRow = redRows.find((r) => r.alive > 0 && !Number.isNaN(red.s[r.i * N + f]));
    const frontGiant = giants.filter((g) => !Number.isNaN(g.s[f])).sort((a, b) => b.s[f] - a.s[f])[0];
    const pickTarget = () => {
      const gFront = frontGiant && (!frontRow || frontGiant.s[f] > frontRow.s - 0.2);
      if (frontGiant && gFront) {
        pathPos(frontGiant.s[f], 0, tmp);
        return { x: tmp.x, y: tmp.y + 0.75, z: tmp.z, giant: frontGiant };
      }
      if (frontRow) {
        const lanesAlive = [];
        for (let l = 0; l < frontRow.lanes; l++) if (frontRow.mask & (1 << l)) lanesAlive.push(l);
        const lane = lanesAlive[Math.floor(hash(f * 3.1) * lanesAlive.length)];
        pathPos(frontRow.s, (lane - (frontRow.lanes - 1) / 2) * LANE_W, tmp);
        return { x: tmp.x, y: tmp.y + 0.2, z: tmp.z, row: frontRow, lane };
      }
      return null;
    };
    if (f < 1440 && hero.speed[f] < 0.45 && !hero.paying[f] && f - lastHeroShot >= 15) {
      const t = pickTarget();
      if (t && Math.hypot(t.x - hero.x[f], t.z - hero.z[f]) < 4.2) {
        lastHeroShot = f;
        const fl = 4;
        shots.push({ f0: f, f1: f + fl, kind: 'arrow', x0: hero.x[f], y0: 0.42, z0: hero.z[f], x1: t.x, y1: t.y, z1: t.z });
        puffs.push({ f: f + fl, x: t.x, y: t.y, z: t.z, kind: 'burst', size: 0.3 });
        if (t.row) pendingKills.push({ f: f + fl, row: t.row, lane: t.lane });
        hero.shotAge[f] = 0;
        hero.face[f] = Math.atan2(t.x - hero.x[f], t.z - hero.z[f]);
      }
    }
    towers.forEach((tw, k) => {
      if (f < tw.built + 12 || f > 1500) return;
      const t = pickTarget();
      if (!t) return;
      const period = t.giant ? 9 : 22;
      if (f - lastTowerShot[k] < period) return;
      if (Math.hypot(t.x - tw.pos[0], t.z - tw.pos[1]) > 7.5) return;
      lastTowerShot[k] = f;
      shots.push({ f0: f, f1: f + 3, kind: 'beam', x0: tw.pos[0], y0: 1.05, z0: tw.pos[1], x1: t.x, y1: t.y, z1: t.z, tower: k });
      puffs.push({ f: f + 1, x: t.x, y: t.y, z: t.z, kind: 'zap', size: t.giant ? 0.42 : 0.28 });
      if (t.row) pendingKills.push({ f: f + 2, row: t.row, lane: t.lane });
    });
    red.n = Math.min(red.n, MAXR - 1);
  }

  // hero facing + shot age
  {
    let face = -2.2;
    let age = 99;
    let lastShotFace = null;
    for (let f = 0; f < N; f++) {
      if (hero.shotAge[f] === 0) {
        age = 0;
        lastShotFace = hero.face[f];
      } else age++;
      let want = face;
      if (hero.speed[f] > 0.45) {
        const a = H[Math.max(0, f - 2)];
        const b = H[Math.min(N - 1, f + 2)];
        want = Math.atan2(b[0] - a[0], b[1] - a[1]);
      } else if (age < 40 && lastShotFace !== null) want = lastShotFace;
      let d = want - face;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      face += d * 0.35;
      hero.face[f] = face;
      hero.shotAge[f] = age;
    }
  }

  // giant deaths
  for (const g of giants) {
    const f = g.die - 1;
    let fs = f - 1;
    while (fs > 0 && Number.isNaN(g.s[fs])) fs--;
    pathPos(g.s[fs], 0, tmp);
    for (let k = 0; k < 5; k++) puffs.push({ f: f + k, x: tmp.x + (hash(k + g.die) - 0.5) * 0.7, y: tmp.y + 0.3 + hash(k * 7 + 1) * 0.6, z: tmp.z + (hash(k * 3 + g.die) - 0.5) * 0.7, kind: 'dust', size: 0.45 });
    for (let k = 0; k < 6; k++) deaths.push({ f, x: tmp.x + (hash(k * 5 + 2) - 0.5) * 0.6, y: tmp.y, z: tmp.z + (hash(k * 9 + 4) - 0.5) * 0.6 });
  }
  deaths.sort((a, b) => a.f - b.f);

  // victory: every soldier pops into a coin that stays on the ground until the final payout
  const vanish = [];
  squads.forEach((sq, qi) => {
    for (let k = 0; k < 3; k++) for (let l = 0; l < 2; l++) {
      const id = qi * 6 + k * 2 + l;
      const fv = END.soldiersToCoins + (id % 14);
      sq.vanish = sq.vanish || [];
      sq.vanish[k * 2 + l] = fv;
      if (sq.rows.length && fv >= sq.join) {
        pathPos(blue.s[sq.rows[k] * N + fv], (l - 0.5) * 0.27, tmp);
        vanish.push({ f: fv, x: tmp.x, y: tmp.y, z: tmp.z });
        puffs.push({ f: fv, x: tmp.x, y: tmp.y + 0.2, z: tmp.z, kind: 'pop', size: 0.24 });
      }
    }
  });

  // ---------------------------------------------------------------- coins (driven by the counter)
  const coins = [];
  const [mx, mz] = layout.enemyMain;
  let dPtr = 0;
  let used = 0;
  let finalCoin = 0;
  for (let k = 1; k < HUD_KEYS.length; k++) {
    const fe = HUD_KEYS[k][0] - 1;
    const dv = HUD_KEYS[k][1] - HUD_KEYS[k - 1][1];
    if (dv > 0) {
      for (let j = 0; j < dv; j++) {
        const id = coins.length;
        let src;
        if (fe >= 1670) {
          // final payout from the pile in front of the captured main building
          src = vanish.length ? vanish[finalCoin++ % vanish.length] : { x: mx - 0.5, y: -1.05, z: mz + 1, f: END.convertMain };
          const jx = (hash(id) - 0.5) * 0.12;
          const jz = (hash(id * 3.3) - 0.5) * 0.12;
          coins.push({ kind: 'gain', f0: src.f, fFly: fe - 14, f1: fe, sx: src.x, sy: src.y + 0.2, sz: src.z, x: src.x + jx, y: src.y, z: src.z + jz, seed: id });
          continue;
        }
        while (dPtr + 1 < deaths.length && deaths[dPtr + 1].f <= fe - 14) {
          dPtr++;
          used = 0;
        }
        const d = deaths[Math.max(0, dPtr - used)] || deaths[0];
        used = (used + 1) % 6;
        const f0 = Math.max(d.f, fe - 70);
        const a = hash(id * 2.3) * 6.28;
        const r = 0.12 + hash(id * 5.1) * 0.3;
        coins.push({ kind: 'gain', f0, fFly: fe - 10, f1: fe, sx: d.x, sy: d.y + 0.2, sz: d.z, x: d.x + Math.cos(a) * r, y: d.y, z: d.z + Math.sin(a) * r, seed: id });
      }
    } else {
      const pad = PADS.find((p) => fe + 1 >= p.pay[0] && fe + 1 <= p.pay[1]);
      const [px, pz] = layout[pad.key];
      for (let j = 0; j < -dv; j++) coins.push({ kind: 'pay', f0: fe - 9, f1: fe, x: px + (hash(coins.length) - 0.5) * 0.3, y: 0, z: pz + (hash(coins.length * 7) - 0.5) * 0.2, seed: coins.length });
    }
  }

  puffs.sort((a, b) => a.f - b.f);
  return { N, hud, boulder, hero, red, blue, squads, joinPt, giants, shots, puffs, coins, MAX_LANES, LANE_W, JOIN_S };
}

export function giantHp(g, frame1) {
  return Math.max(0, Math.round(lin(g.hp, frame1)));
}

export { clamp, lerp };
