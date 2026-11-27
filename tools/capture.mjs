#!/usr/bin/env node
/**
 * Frame-exact headless capture of the recreation.
 *
 *   node tools/capture.mjs --frames=1,300,900 --out=out/frames      # individual frames (JPEG)
 *   node tools/capture.mjs --video=out/recreation.mp4               # all 1800 frames → H.264 mp4 (+ audio track)
 *
 * Needs Chrome/Chromium (set CHROME=/path/to/chrome if it is not at the default location) and, for --video, ffmpeg.
 */
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const chrome = process.env.CHROME || ['/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME=/path/to/chrome');

let frames = [];
if (args.frames) frames = args.frames.split(',').map(Number);
else {
  const [a, b] = (args.range || '1-1800').split('-').map(Number);
  for (let i = a; i <= b; i++) frames.push(i);
}

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, host: '127.0.0.1' } });
await server.listen();
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars'],
  defaultViewport: { width: 720, height: 1280, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('[page error]', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()));
await page.goto('http://127.0.0.1:5199/?capture=1', { waitUntil: 'networkidle0', timeout: 120000 });
await page.evaluate(() => window.__ready);
await page.evaluate(() => {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 1280;
  window.__grab = (n) => {
    window.__renderFrame(n);
    const g = c.getContext('2d');
    g.drawImage(document.getElementById('gl'), 0, 0, 720, 1280);
    g.drawImage(document.getElementById('hud'), 0, 0, 720, 1280);
    return c.toDataURL('image/jpeg', 0.95).slice(23);
  };
});

let ff = null;
if (args.video) {
  fs.mkdirSync(path.dirname(path.resolve(args.video)), { recursive: true });
  const audio = path.join(root, 'public/audio/reference.m4a');
  const withAudio = fs.existsSync(audio) && args.audio !== '0' && frames.length === 1800;
  const a = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-'];
  if (withAudio) a.push('-i', audio);
  a.push('-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', '30');
  if (withAudio) a.push('-c:a', 'copy', '-shortest');
  a.push('-movflags', '+faststart', path.resolve(args.video));
  ff = spawn('ffmpeg', a, { stdio: ['pipe', 'inherit', 'inherit'] });
}
if (args.out) fs.mkdirSync(path.resolve(args.out), { recursive: true });

const t0 = Date.now();
for (let i = 0; i < frames.length; i++) {
  const n = frames[i];
  const b64 = await page.evaluate((k) => window.__grab(k), n);
  const buf = Buffer.from(b64, 'base64');
  if (args.out) fs.writeFileSync(path.join(path.resolve(args.out), `${String(n).padStart(4, '0')}.jpg`), buf);
  if (ff && !ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  if (i % 100 === 99) console.log(`${i + 1}/${frames.length} frames, ${((Date.now() - t0) / (i + 1)).toFixed(0)} ms/frame`);
}
if (ff) {
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
}
await browser.close();
await server.close();
console.log('done', frames.length, 'frames in', ((Date.now() - t0) / 1000).toFixed(1), 's');
