import * as THREE from 'three';
import layout from '../data/layout.json';
import terrainData from '../assets/terrain/terrain.json';
import heightsUrl from '../assets/terrain/heights.bin?url';
import { chaikin, pointInPoly } from '../core/util.js';
import { path } from '../sim/sim.js';

const TEX_URLS = import.meta.glob('../assets/terrain/*.{jpg,png}', { eager: true, query: '?url', import: 'default' });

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


/**
 * Baked terrain. The geometry is a height field (analytic plateau + path ramp, coarse rock mesas, cliff drop).
 * Its colour comes from textures that were baked out of the reference frames (tools: analysis/terrain_bake.py):
 * one orthographic "oblique" map per key view (gameplay view before and after the camera travels to the enemy
 * base, fifteen steps of the final camera turn, final view by day and by night). The shader projects two
 * neighbouring maps onto the mesh and blends them, so the terrain is still ordinary textured 3D geometry rendered
 * live by three.js. Every map comes with the depth of its texels along the map direction: of the four texels
 * around a fragment only those at about the depth of the best match count, so the colour of what is behind a rock
 * cannot bleed across the rock's silhouette (plain bilinear filtering drew light or dark hairlines there).
 */
const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tN;
uniform sampler2D dA; uniform sampler2D dB; uniform sampler2D dN;
uniform vec3 rA; uniform vec3 uA; uniform vec3 fA; uniform vec4 pA; uniform vec4 qA;
uniform vec3 rB; uniform vec3 uB; uniform vec3 fB; uniform vec4 pB; uniform vec4 qB;
uniform vec3 rN; uniform vec3 uN; uniform vec3 fN; uniform vec4 pN; uniform vec4 qN;
uniform float uMix; uniform float uMixSea; uniform float uSea; uniform float uNight;
// p: a0, b1, texels per unit / width, / height; q: width, height, depth of level 0, depth range
vec3 look(sampler2D t, sampler2D dt, vec3 r, vec3 u, vec3 f, vec4 p, vec4 q) {
  vec2 st = vec2((dot(vWorld, r) - p.x) * p.z, (p.y - dot(vWorld, u)) * p.w) * q.xy - 0.5;
  vec2 i = floor(st);
  vec2 w = st - i;
  float depth = dot(vWorld, f);
  vec2 st0 = (i + 0.5) / q.xy;
  vec2 st1 = (i + 1.5) / q.xy;
  // how far each of the four texels lies from this fragment along the map direction
  vec4 off = abs(vec4(texture2D(dt, st0).r, texture2D(dt, vec2(st1.x, st0.y)).r, texture2D(dt, vec2(st0.x, st1.y)).r, texture2D(dt, st1).r) * q.w + q.z - depth);
  float best = min(min(off.x, off.y), min(off.z, off.w));
  // only the texels about as close as the closest one belong to the surface being shaded
  vec4 same = 1.0 - smoothstep(0.5, 1.0, off - best);
  vec4 wt = vec4((1.0 - w.x) * (1.0 - w.y), w.x * (1.0 - w.y), (1.0 - w.x) * w.y, w.x * w.y) * (same + 1e-4);
  vec4 acc = vec4(texture2D(t, st0).rgb, 1.0) * wt.x + vec4(texture2D(t, vec2(st1.x, st0.y)).rgb, 1.0) * wt.y
    + vec4(texture2D(t, vec2(st0.x, st1.y)).rgb, 1.0) * wt.z + vec4(texture2D(t, st1).rgb, 1.0) * wt.w;
  if (best > 1.0) {
    // No texel here lies at this depth: the map direction saw another surface in front of this fragment (the
    // camera looks past a rock edge the map did not look past). Take the closest texel around that does match,
    // otherwise the colour of the surface in front would be drawn as a streak on what is behind it.
    vec2 mid = floor(st + 0.5) + 0.5;
    for (int k = 1; k <= 11; k++) {
      float rad = k < 7 ? float(k) : float(k) * 2.0 - 6.0;
      float found = 1.0;
      vec2 at = mid;
      for (int a = 0; a < 8; a++) {
        float ang = float(a) * 0.7853982;
        vec2 uv = mid + floor(vec2(cos(ang), sin(ang)) * rad + 0.5);
        float o = abs(texture2D(dt, uv / q.xy).r * q.w + q.z - depth);
        if (o < found) { found = o; at = uv; }
      }
      if (found < 1.0) return texture2D(t, at / q.xy).rgb;
    }
  }
  return acc.rgb / acc.a;
}
void main() {
  vec3 c = look(tA, dA, rA, uA, fA, pA, qA);
  // the dust sea, and the far rocks painted on it, change maps faster than the island (see update)
  float m = vWorld.y < uSea ? uMixSea : uMix;
  if (m > 0.0) c = mix(c, look(tB, dB, rB, uB, fB, pB, qB), m);
  if (uNight > 0.0) c = mix(c, look(tN, dN, rN, uN, fN, pN, qN), uNight);
  gl_FragColor = vec4(c, 1.0);
}`;

function loadTexture(loader, file) {
  const url = TEX_URLS[`../assets/terrain/${file}`];
  return loader.loadAsync(url).then((t) => {
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    // No mip chain: the maps are baked at about one texel per screen pixel, and at a rock silhouette the texture
    // coordinates jump between neighbouring pixels, which would make a mipmapped lookup pick a tiny mip level and
    // draw a dark hairline along the edge.
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    if (file.endsWith('.png')) t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  });
}

async function buildSurface(renderer) {
  const { grid, views, pan, panSea } = terrainData;
  const loader = new THREE.TextureLoader();
  const [buf, night, tex, depth] = await Promise.all([
    fetch(heightsUrl).then((r) => r.arrayBuffer()),
    loadTexture(loader, 'final_night.jpg'),
    Promise.all(views.map((v) => loadTexture(loader, `${v.name}.jpg`))),
    Promise.all(views.map((v) => loadTexture(loader, `${v.name}_d.png`))),
  ]);
  const H = new Float32Array(buf);
  const { nx, nz, x0, z0, step, ymin } = grid;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pos.set([x0 + i * step, H[j * nx + i], z0 + j * step], (j * nx + i) * 3);
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i;
    idx.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], k);
    k += 6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();

  const par = (v) => new THREE.Vector4(v.a0, v.b1, v.ppu / v.w, v.ppu / v.h);
  const dep = (v) => new THREE.Vector4(v.w, v.h, v.d0, v.d1 - v.d0);
  const n = views.length - 1;
  const uniforms = { tN: { value: night }, dN: { value: depth[n] }, uMix: { value: 0 }, uMixSea: { value: 0 }, uSea: { value: grid.ymin + 0.05 }, uNight: { value: 0 } };
  for (const s of ['A', 'B', 'N']) {
    if (s !== 'N') Object.assign(uniforms, { [`t${s}`]: { value: null }, [`d${s}`]: { value: null } });
    for (const k of ['r', 'u', 'f']) uniforms[k + s] = { value: new THREE.Vector3() };
    for (const k of ['p', 'q']) uniforms[k + s] = { value: new THREE.Vector4() };
  }
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms });
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  group.add(mesh);
  // the dust sea around the island: same projection, far beyond the height field
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), mat);
  sea.position.set(3, ymin - 0.02, -4);
  group.add(sea);
  // shadows cast by the live objects (units, buildings) onto the baked surface
  const shadowMat = new THREE.ShadowMaterial({ color: '#2b0a26', opacity: 0.42, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  // only the plateau receives them: on the cliff faces and the dust sea the shadow map would smear
  const top = [];
  for (let t = 0; t < idx.length; t += 3) {
    const ya = pos[idx[t] * 3 + 1];
    const yb = pos[idx[t + 1] * 3 + 1];
    const yc = pos[idx[t + 2] * 3 + 1];
    if (Math.min(ya, yb, yc) > -1.45 && Math.max(ya, yb, yc) - Math.min(ya, yb, yc) < step * 2.5) top.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', geo.attributes.position);
  topGeo.setAttribute('normal', geo.attributes.normal);
  topGeo.setIndex(top);
  const shadow = new THREE.Mesh(topGeo, shadowMat);
  shadow.receiveShadow = true;
  shadow.frustumCulled = false;
  shadow.renderOrder = 1;
  group.add(shadow);

  const set = (slot, i) => {
    const v = views[i];
    if (slot !== 'N') {
      uniforms[`t${slot}`].value = tex[i];
      uniforms[`d${slot}`].value = depth[i];
    }
    uniforms[`r${slot}`].value.set(...v.r);
    uniforms[`u${slot}`].value.set(...v.u);
    uniforms[`f${slot}`].value.set(...v.f);
    uniforms[`p${slot}`].value.copy(par(v));
    uniforms[`q${slot}`].value.copy(dep(v));
  };
  set('N', n);
  set('A', 0);
  set('B', 1);
  return {
    group,
    /**
     * psi: camera yaw in degrees (0 = gameplay view, about -57 = final view); night: 0..1; frame: video frame.
     * views[0] is the island seen from the gameplay poses, views[1] the same direction from the pose in front of the
     * enemy base (cross-faded while the camera travels there), the rest follow the yaw of the final rotation.
     * The far rocks beyond the height field are painted on the dust sea plane, so each map only shows them where its
     * own camera poses saw them. During the travel the sea therefore switches to the second map early (panSea),
     * before the camera has moved far: otherwise the first map's rocks would hang in the sky at stale positions.
     */
    update(psi, night, frame) {
      const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
      let i = 0;
      let u = Math.min(1, Math.max(0, (frame - pan[0]) / (pan[1] - pan[0])));
      let sea = smooth((frame - panSea[0]) / (panSea[1] - panSea[0]));
      if (psi < 0) {
        i = 1;
        while (i < views.length - 2 && psi < views[i + 1].psi) i++;
        const a = views[i].psi;
        const b = views[i + 1].psi;
        u = Math.min(1, Math.max(0, (a - psi) / (a - b)));
        sea = smooth(u);
      }
      set('A', i);
      set('B', i + 1);
      uniforms.uMix.value = smooth(u);
      uniforms.uMixSea.value = sea;
      uniforms.uNight.value = night;
      shadowMat.opacity = 0.42 * (1 - night);
    },
  };
}

export async function buildTerrain(renderer) {
  const group = new THREE.Group();
  const surface = await buildSurface(renderer);
  group.add(surface.group);

  // The dust is in the baked maps. Depth-tested dust sprites over the terrain are not an option: every cliff and
  // far-rock silhouette cuts them off, which shows as hard-edged lighter shapes (worst in the final shot).
  return {
    group,
    update(t, psi, night) {
      surface.update(psi, night, Math.round(t * 30) + 1);
    },
  };
}

export { WALL };
