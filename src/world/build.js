import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/** Shared uniforms for the height + distance dust haze that every material in the scene uses. */
export const haze = {
  uHazeCol: { value: new THREE.Color('#d6aa90') },
  uHazeY: { value: new THREE.Vector2(-1.5, -6.5) },
  uHazeD: { value: new THREE.Vector3(30, 80, 0.5) },
};

export function hazed(mat) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, haze);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHaze;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp; vHaze = vec2(wp.y, -mvPosition.z); }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHaze; uniform vec3 uHazeCol; uniform vec2 uHazeY; uniform vec3 uHazeD;')
      .replace(
        '#include <tonemapping_fragment>',
        `{ float hy = smoothstep(uHazeY.x, uHazeY.y, vHaze.x);
           float hd = smoothstep(uHazeD.x, uHazeD.y, vHaze.y) * uHazeD.z;
           gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeCol, max(hy * hy * (3.0 - 2.0 * hy), hd)); }
        #include <tonemapping_fragment>`,
      );
  };
  return mat;
}

export const lambert = (opts = {}) => hazed(new THREE.MeshLambertMaterial({ vertexColors: true, ...opts }));

function colored(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.set(color);
  for (let i = 0; i < n; i++) col.set([_c.r, _c.g, _c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Tiny low-poly modelling helper: collects coloured primitives and merges them into one vertex-coloured geometry. */
export class Builder {
  constructor() {
    this.parts = [];
  }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = colored(geo, color);
    _m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(_m);
    this.parts.push(g);
    return this;
  }
  /** Box whose origin is the centre of its bottom face. */
  box(w, h, d, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    return this.add(g, color, x, y, z, rx, ry, rz);
  }
  /** Box with a different colour on its top face. */
  slab(w, h, d, side, top, x, y, z, ry = 0, taper = 0, seed = 0) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.translate(0, h / 2, 0);
    const p = g.attributes.position;
    const n = p.count;
    const col = new Float32Array(n * 3);
    const cs = new THREE.Color(side);
    const ct = top.isColor ? top : new THREE.Color(top);
    const rnd = (k) => {
      const v = Math.sin((seed + k) * 91.7 + 13.3) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let i = 0; i < n; i++) {
      const faceIdx = Math.floor(i / 6);
      const c = faceIdx === 2 ? ct : cs;
      col.set([c.r, c.g, c.b], i * 3);
      if (p.getY(i) > h * 0.5) {
        const sx = Math.sign(p.getX(i));
        const sz = Math.sign(p.getZ(i));
        const k = (sx > 0 ? 1 : 0) + (sz > 0 ? 2 : 0);
        p.setX(i, p.getX(i) - sx * taper * w * (0.3 + rnd(k)));
        p.setZ(i, p.getZ(i) - sz * taper * d * (0.3 + rnd(k + 4)));
        p.setY(i, p.getY(i) - rnd(k + 8) * taper * h * 0.5);
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    _m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(_m);
    this.parts.push(g);
    return this;
  }
  cyl(rTop, rBot, h, color, x = 0, y = 0, z = 0, seg = 8, rx = 0, ry = 0, rz = 0) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    g.translate(0, h / 2, 0);
    return this.add(g, color, x, y, z, rx, ry, rz);
  }
  sphere(r, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, detail = 1) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, x, y, z, 0, 0, 0, sx, sy, sz);
  }
  /** Gable roof: ridge along local Z, origin at centre of its base. */
  roof(w, h, d, color, x = 0, y = 0, z = 0, ry = 0) {
    const a = w / 2;
    const b = d / 2;
    // prettier-ignore
    const v = [
      -a, 0, b, a, 0, b, 0, h, b,
      a, 0, -b, -a, 0, -b, 0, h, -b,
      a, 0, b, a, 0, -b, 0, h, -b, a, 0, b, 0, h, -b, 0, h, b,
      -a, 0, -b, -a, 0, b, 0, h, b, -a, 0, -b, 0, h, b, 0, h, -b,
      -a, 0, -b, a, 0, -b, a, 0, b, -a, 0, -b, a, 0, b, -a, 0, b,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return this.add(g, color, x, y, z, 0, ry, 0);
  }
  /** Four-sided pyramid / hip roof. */
  pyramid(w, h, d, color, x = 0, y = 0, z = 0, ry = 0) {
    const g = new THREE.ConeGeometry(Math.SQRT1_2, h, 4, 1);
    g.rotateY(Math.PI / 4);
    g.scale(w, 1, d);
    g.translate(0, h / 2, 0);
    return this.add(g, color, x, y, z, 0, ry, 0);
  }
  /** Plank gable roof: ridge along local Z; `cols` are alternating plank colours. */
  gable(w, h, d, cols, x = 0, y = 0, z = 0, ry = 0, n = 6, t = 0.035) {
    const S = new Builder();
    const L = Math.hypot(w / 2, h);
    const a = Math.atan2(h, w / 2);
    const dz = d / n;
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        S.add(new THREE.BoxGeometry(L, t, dz * 0.985), cols[(i + (s > 0 ? 1 : 0)) % cols.length], (s * w) / 4, h / 2, -d / 2 + (i + 0.5) * dz, 0, 0, -s * a);
      }
    }
    return this.merge(S, x, y, z, ry);
  }
  /** Plank lean-to panel: high edge at local -Z, sloping down towards +Z by `pitch`. */
  panel(w, len, cols, x = 0, y = 0, z = 0, ry = 0, pitch = 0.4, n = 4, t = 0.035) {
    const S = new Builder();
    const dx = w / n;
    for (let i = 0; i < n; i++) S.add(new THREE.BoxGeometry(dx * 0.985, t, len), cols[i % cols.length], -w / 2 + (i + 0.5) * dx, 0, 0, pitch, 0, 0);
    return this.merge(S, x, y, z, ry);
  }
  merge(other, x = 0, y = 0, z = 0, ry = 0, s = 1) {
    _m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), new THREE.Vector3(s, s, s));
    for (const p of other.parts) this.parts.push(p.clone().applyMatrix4(_m));
    return this;
  }
  build() {
    const parts = this.parts.map((g) => {
      if (!g.attributes.normal) g.computeVertexNormals();
      return g;
    });
    return mergeGeometries(parts, false);
  }
  mesh(mat) {
    const m = new THREE.Mesh(this.build(), mat || lambert());
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}
