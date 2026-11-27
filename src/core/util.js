export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const linstep = (a, b, v) => clamp((v - a) / (b - a));
export const easeOut = (t) => 1 - (1 - t) * (1 - t);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** Deterministic hash → [0,1). All "randomness" in the piece goes through this so every frame is a pure function of time. */
export function hash(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
export function hash2(a, b) {
  return hash(a * 12.9898 + b * 78.233 + 0.5);
}
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Piecewise-linear lookup over sorted [x, y] pairs. */
export function track(keys, x) {
  const n = keys.length;
  if (x <= keys[0][0]) return keys[0][1];
  if (x >= keys[n - 1][0]) return keys[n - 1][1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid][0] <= x) lo = mid;
    else hi = mid;
  }
  const a = keys[lo];
  const b = keys[hi];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
}

/** Step lookup: value of the last key with key.x <= x. */
export function stepTrack(keys, x) {
  let lo = 0;
  let hi = keys.length - 1;
  if (x < keys[0][0]) return keys[0][1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid][0] <= x) lo = mid;
    else hi = mid;
  }
  return keys[hi][0] <= x ? keys[hi][1] : keys[lo][1];
}

/** Arc-length parametrised polyline of [x, y, z] points. */
export class Polyline {
  constructor(pts) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      this.cum.push(this.cum[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]));
    }
    this.length = this.cum[this.cum.length - 1];
  }
  /** Position, unit tangent (xz) at arc length s (extrapolates linearly beyond the ends). */
  at(s, out = {}) {
    const { pts, cum } = this;
    let i = 1;
    if (s <= 0) i = 1;
    else if (s >= this.length) i = pts.length - 1;
    else {
      let lo = 0;
      let hi = cum.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= s) lo = mid;
        else hi = mid;
      }
      i = hi;
    }
    const a = pts[i - 1];
    const b = pts[i];
    const seg = cum[i] - cum[i - 1];
    const u = (s - cum[i - 1]) / seg;
    out.x = a[0] + (b[0] - a[0]) * u;
    out.y = a[1] + (b[1] - a[1]) * clamp(u);
    out.z = a[2] + (b[2] - a[2]) * u;
    out.tx = (b[0] - a[0]) / seg;
    out.tz = (b[2] - a[2]) / seg;
    return out;
  }
  /** Arc length of the point on the polyline closest to (x, z). */
  project(x, z) {
    const { pts, cum } = this;
    let best = Infinity;
    let bestS = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const u = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz));
      const px = a[0] + dx * u;
      const pz = a[2] + dz * u;
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) {
        best = d;
        bestS = cum[i - 1] + u * (cum[i] - cum[i - 1]);
      }
    }
    return bestS;
  }
}

/** Chaikin-smoothed copy of a polyline (keeps endpoints). */
export function chaikin(pts, iterations = 2) {
  let p = pts;
  for (let k = 0; k < iterations; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      q.push(a.map((v, j) => v * 0.75 + b[j] * 0.25));
      q.push(a.map((v, j) => v * 0.25 + b[j] * 0.75));
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function distToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0];
    const az = pts[i - 1][1];
    const dx = pts[i][0] - ax;
    const dz = pts[i][1] - az;
    const u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const d = Math.hypot(ax + dx * u - x, az + dz * u - z);
    if (d < best) best = d;
  }
  return best;
}
