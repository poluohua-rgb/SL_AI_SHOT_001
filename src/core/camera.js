import * as THREE from 'three';
import camData from '../data/camera.json';
import { lerp } from './util.js';

export const VIEW_W = 720;
export const VIEW_H = 1280;
export const FPS = 30;
export const DURATION = 60;

// Camera intrinsics recovered from the reference footage: pitch from the ground-plane
// horizon / rotation fit, focal length in pixels at 1280 px image height.
export const PITCH = (47.5 * Math.PI) / 180;
export const FOCAL_PX = 3890 / Math.tan(PITCH);
// World scale: at zoom d = 1 one world unit covers 100 px at the image centre.
const UNIT_PX = 100;

const KEYS = camData.cam;

export function makeCamera() {
  const fov = (2 * Math.atan(VIEW_H / 2 / FOCAL_PX) * 180) / Math.PI;
  const cam = new THREE.PerspectiveCamera(fov, VIEW_W / VIEW_H, 8, 400);
  cam.rotation.order = 'YXZ';
  return cam;
}

/** Camera rig parameters (yaw°, ground target x/z, zoom) at time t seconds. */
export function cameraParams(t) {
  const f = Math.min(Math.max(t * FPS, 0), KEYS.length - 1);
  const i = Math.floor(f);
  const j = Math.min(i + 1, KEYS.length - 1);
  const u = f - i;
  const a = KEYS[i];
  const b = KEYS[j];
  return { psi: lerp(a[0], b[0], u), gx: lerp(a[1], b[1], u), gz: lerp(a[2], b[2], u), d: lerp(a[3], b[3], u) };
}

export function applyCamera(cam, t) {
  const p = cameraParams(t);
  const psi = (p.psi * Math.PI) / 180;
  const D = (p.d * FOCAL_PX) / UNIT_PX;
  cam.position.set(p.gx + D * Math.sin(psi) * Math.cos(PITCH), D * Math.sin(PITCH), p.gz + D * Math.cos(psi) * Math.cos(PITCH));
  cam.rotation.set(-PITCH, psi, 0);
  cam.updateMatrixWorld();
  return p;
}
