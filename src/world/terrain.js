import * as THREE from 'three';
import layout from '../data/layout.json';
import terrainData from '../assets/terrain/terrain.json';
import heightsUrl from '../assets/terrain/heights.bin?url';
import { chaikin, pointInPoly, hash } from '../core/util.js';
import { path } from '../sim/sim.js';

const TEX_URLS = import.meta.glob('../assets/terrain/*.jpg', { eager: true, query: '?url', import: 'default' });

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
 * one orthographic "oblique" map per key view direction (gameplay view, six steps of the final camera turn,
 * final view by day and by night). The shader projects the two maps nearest to the current camera yaw onto the
 * mesh and blends them, so the terrain is still ordinary textured 3D geometry rendered live by three.js.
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
uniform vec3 rA; uniform vec3 uA; uniform vec4 pA;
uniform vec3 rB; uniform vec3 uB; uniform vec4 pB;
uniform vec3 rN; uniform vec3 uN; uniform vec4 pN;
uniform float uMix; uniform float uNight;
vec3 look(sampler2D t, vec3 r, vec3 u, vec4 p) {
  return texture2D(t, vec2((dot(vWorld, r) - p.x) * p.z, (p.y - dot(vWorld, u)) * p.w)).rgb;
}
void main() {
  vec3 c = look(tA, rA, uA, pA);
  if (uMix > 0.0) c = mix(c, look(tB, rB, uB, pB), uMix);
  if (uNight > 0.0) c = mix(c, look(tN, rN, uN, pN), uNight);
  gl_FragColor = vec4(c, 1.0);
}`;

function loadTexture(loader, name, aniso) {
  const url = TEX_URLS[`../assets/terrain/${name}.jpg`];
  return loader.loadAsync(url).then((t) => {
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
  });
}

async function buildSurface(renderer) {
  const { grid, views } = terrainData;
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const [buf, night, ...tex] = await Promise.all([
    fetch(heightsUrl).then((r) => r.arrayBuffer()),
    loadTexture(loader, 'final_night', aniso),
    ...views.map((v) => loadTexture(loader, v.name, aniso)),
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
  const last = views[views.length - 1];
  const uniforms = {
    tA: { value: tex[0] }, tB: { value: tex[1] }, tN: { value: night },
    rA: { value: new THREE.Vector3() }, uA: { value: new THREE.Vector3() }, pA: { value: new THREE.Vector4() },
    rB: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, pB: { value: new THREE.Vector4() },
    rN: { value: new THREE.Vector3(...last.r) }, uN: { value: new THREE.Vector3(...last.u) }, pN: { value: par(last) },
    uMix: { value: 0 }, uNight: { value: 0 },
  };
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
    uniforms[`t${slot}`].value = tex[i];
    uniforms[`r${slot}`].value.set(...v.r);
    uniforms[`u${slot}`].value.set(...v.u);
    uniforms[`p${slot}`].value.copy(par(v));
  };
  return {
    group,
    /** psi: camera yaw in degrees (0 = gameplay view, about -57 = final view); night: 0..1 */
    update(psi, night) {
      let i = 0;
      while (i < views.length - 2 && psi < views[i + 1].psi) i++;
      const a = views[i].psi;
      const b = views[i + 1].psi;
      const u = Math.min(1, Math.max(0, (a - psi) / (a - b)));
      set('A', i);
      set('B', i + 1);
      uniforms.uMix.value = u * u * (3 - 2 * u);
      uniforms.uNight.value = night;
      shadowMat.opacity = 0.42 * (1 - night);
    },
  };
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

export async function buildTerrain(renderer) {
  const group = new THREE.Group();
  const surface = await buildSurface(renderer);
  group.add(surface.group);

  // drifting dust clouds below / around the island
  const tex = dustTexture();
  const dustMat = new THREE.SpriteMaterial({ map: tex, color: '#cfa387', transparent: true, opacity: 0.22, depthWrite: false, fog: false });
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
    update(t, psi, night) {
      surface.update(psi, night);
      for (const sp of dust) {
        const u = sp.userData;
        sp.position.x = u.x + Math.sin(t * 0.13 + u.ph) * 0.8;
        sp.position.y = u.y + Math.sin(t * 0.21 + u.ph * 2) * 0.25;
      }
    },
  };
}

export { WALL };
