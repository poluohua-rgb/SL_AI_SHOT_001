import * as THREE from 'three';
import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/noto-sans-kr/korean-500.css';
import { makeCamera, applyCamera, VIEW_W, VIEW_H, FPS, DURATION, FOCAL_PX } from './core/camera.js';
import { clamp, smooth } from './core/util.js';
import { simulate } from './sim/sim.js';
import { PADS, END } from './sim/script.js';
import { haze } from './world/build.js';
import { buildTerrain } from './world/terrain.js';
import { buildProps } from './world/props.js';
import { buildUnits } from './world/units.js';
import { buildFx, scriptPuffs } from './world/fx.js';
import { drawHud } from './hud.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture');
if (CAPTURE) document.body.classList.add('capture');

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const stage = document.getElementById('stage');
const dpr = CAPTURE ? 1 : Math.min(window.devicePixelRatio || 1, 2);
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: CAPTURE });
renderer.setPixelRatio(dpr);
renderer.setSize(VIEW_W, VIEW_H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
hudCanvas.width = VIEW_W * dpr;
hudCanvas.height = VIEW_H * dpr;
const hud = hudCanvas.getContext('2d');
hud.scale(dpr, dpr);

const scene = new THREE.Scene();
const camera = makeCamera();
const DAY = { bg: new THREE.Color('#c99c80'), sky: new THREE.Color('#fff2e6'), ground: new THREE.Color('#e3a892'), sun: new THREE.Color('#fff1dc') };
const NIGHT = { bg: new THREE.Color('#30387a'), sky: new THREE.Color('#6672ea'), ground: new THREE.Color('#b8506a'), sun: new THREE.Color('#8fa0ff') };
scene.background = DAY.bg.clone();
const hemi = new THREE.HemisphereLight(DAY.sky.clone(), DAY.ground.clone(), 2.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(DAY.sun.clone(), 2.3);
sun.position.set(2 + 0.62 * 40, 1.0 * 40, -5 - 0.5 * 40);
sun.target.position.set(2, 0, -5);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 5, far: 110 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 2.5;
scene.add(sun, sun.target);

async function start() {
  // fonts first: the pad decals and the HUD are rasterised with them
  await document.fonts.load('40px "Lilita One"');
  await document.fonts.load('500 21px "Noto Sans KR"', '확률형 아이템 포함');
  const sim = simulate();
  scriptPuffs(sim.puffs);
  const terrain = await buildTerrain(renderer);
  scene.add(terrain.group);
  const props = buildProps(scene, PADS);
  const units = buildUnits(scene, sim);
  const fx = buildFx(scene, sim);

  const v = new THREE.Vector3();
  const project = (x, y, z) => {
    v.set(x, y, z).project(camera);
    return { x: (v.x * 0.5 + 0.5) * VIEW_W, y: (-v.y * 0.5 + 0.5) * VIEW_H };
  };
  const dustDay = new THREE.Color('#cfa387');
  const dustNight = new THREE.Color('#2c3374');

  /** Render video frame `frame` (1-based, 1..1800). Everything on screen is a pure function of this number. */
  function renderFrame(frame) {
    const f = clamp(Math.round(frame), 1, sim.N) - 1;
    const t = f / FPS;
    const cam = applyCamera(camera, t);
    const night = smooth(END.night[0], END.night[1], f + 1);
    scene.background.copy(DAY.bg).lerp(NIGHT.bg, night);
    haze.uHazeCol.value.copy(scene.background);
    const D = (cam.d * FOCAL_PX) / 100;
    haze.uHazeD.value.set(D + 1.0, D + 13, 0.62);
    haze.uHazeY.value.set(-2.6, -8.2);
    hemi.color.copy(DAY.sky).lerp(NIGHT.sky, night);
    hemi.groundColor.copy(DAY.ground).lerp(NIGHT.ground, night);
    hemi.intensity = 1.85 - 0.85 * night;
    sun.color.copy(DAY.sun).lerp(NIGHT.sun, night);
    sun.intensity = 2.1 - 1.8 * night;
    // the key light follows the camera yaw, as in the reference (shadows keep falling to the lower left)
    const sa = (cam.psi * Math.PI) / 180;
    const sx = 0.62 + 0.0 * sa;
    sun.position.set(2 + (sx * Math.cos(sa) - 0.5 * Math.sin(sa)) * 40, 40, -5 + (-sx * Math.sin(sa) - 0.5 * Math.cos(sa)) * 40);
    terrain.dustMat.color.copy(dustDay).lerp(dustNight, night);
    terrain.update(t, cam.psi, night);
    units.update(f, t);
    const aim = fx.update(f, camera);
    props.update(f + 1, night, aim);
    renderer.render(scene, camera);
    drawHud(hud, f + 1, sim.hud[f], units.labels, project, cam.d);
  }

  // ------------------------------------------------------------------ playback
  const ui = { play: document.getElementById('play'), seek: document.getElementById('seek'), time: document.getElementById('time'), sound: document.getElementById('sound') };
  const audio = new Audio(`${import.meta.env.BASE_URL}audio/reference.m4a`);
  audio.preload = 'auto';
  audio.muted = true;
  let playing = !CAPTURE;
  let clock = Number(params.get('t') || 0);
  let last = performance.now();

  function fit() {
    if (CAPTURE) return;
    const s = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
    stage.style.transform = `scale(${s}) translate(-50%, -50%)`;
  }
  window.addEventListener('resize', fit);
  fit();

  function setPlaying(p) {
    playing = p;
    ui.play.textContent = p ? '❚❚' : '▶';
    if (p && !audio.muted) {
      audio.currentTime = clock;
      audio.play().catch(() => {});
    } else audio.pause();
  }
  ui.play.onclick = () => setPlaying(!playing);
  ui.sound.onclick = () => {
    audio.muted = !audio.muted;
    ui.sound.textContent = audio.muted ? '🔇' : '🔊';
    setPlaying(playing);
  };
  ui.seek.oninput = () => {
    clock = Number(ui.seek.value);
    if (!audio.paused) audio.currentTime = clock;
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') setPlaying(!playing);
    if (e.code === 'ArrowRight') clock = Math.min(DURATION - 1 / FPS, clock + 1 / FPS);
    if (e.code === 'ArrowLeft') clock = Math.max(0, clock - 1 / FPS);
  });

  function tick(now) {
    const dt = (now - last) / 1000;
    last = now;
    if (playing) {
      if (!audio.paused && !audio.muted && Math.abs(audio.currentTime - clock) < 0.5) clock = audio.currentTime;
      else clock += Math.min(dt, 0.1);
      if (clock >= DURATION) {
        clock = 0;
        if (!audio.paused) audio.currentTime = 0;
      }
    }
    renderFrame(Math.floor(clock * FPS) + 1);
    ui.seek.value = String(clock);
    ui.time.textContent = `${clock.toFixed(2).padStart(5, '0')} / ${DURATION.toFixed(2)}`;
    requestAnimationFrame(tick);
  }

  window.__renderFrame = renderFrame;
  if (CAPTURE) renderFrame(Number(params.get('frame') || 1));
  else requestAnimationFrame(tick);
  return true;
}

window.__ready = start();
