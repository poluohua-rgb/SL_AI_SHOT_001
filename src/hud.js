import { CAPTION, END } from './sim/script.js';
import { clamp } from './core/util.js';
import { giantHp } from './sim/sim.js';

const FONT = '"Lilita One", Impact, "Arial Black", sans-serif';

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function crown(g, cx, cy, s) {
  g.beginPath();
  g.moveTo(cx - 11 * s, cy + 9 * s);
  g.lineTo(cx - 11 * s, cy - 6 * s);
  g.lineTo(cx - 5.5 * s, cy + 0.5 * s);
  g.lineTo(cx, cy - 9 * s);
  g.lineTo(cx + 5.5 * s, cy + 0.5 * s);
  g.lineTo(cx + 11 * s, cy - 6 * s);
  g.lineTo(cx + 11 * s, cy + 9 * s);
  g.closePath();
  g.fill();
}

export function drawHud(g, frame, value, labels, project, camD) {
  g.clearRect(0, 0, 720, 1280);

  // giant HP labels (world-anchored)
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  for (const l of labels) {
    const p = project(l.x, l.y, l.z);
    const size = 38 / camD;
    g.font = `${size}px ${FONT}`;
    g.lineWidth = size * 0.2;
    g.strokeStyle = '#8f3350';
    const txt = String(giantHp(l.g, frame));
    g.strokeText(txt, p.x, p.y);
    g.fillStyle = '#fff';
    g.fillText(txt, p.x, p.y);
  }

  // caption that fades in for the last shot
  const ca = clamp((frame - END.caption[0]) / (END.caption[1] - END.caption[0]));
  if (ca > 0) {
    g.font = '500 21px "Noto Sans KR", "Malgun Gothic", sans-serif';
    g.textAlign = 'left';
    g.fillStyle = `rgba(255,255,255,${0.34 * ca})`;
    g.fillText(CAPTION, 6, 640);
  }

  // coin counter pill
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 3;
  g.shadowOffsetY = 1;
  rr(g, 535, 20, 167, 66, 17);
  g.fillStyle = '#fff';
  g.fill();
  g.restore();
  rr(g, 540.5, 25.5, 156, 55, 12);
  g.fillStyle = '#4b4b4b';
  g.fill();
  g.font = `57px ${FONT}`;
  g.textAlign = 'center';
  g.save();
  g.translate(591, 55.5);
  g.scale(0.8, 1);
  g.lineWidth = 6;
  g.strokeStyle = '#2b2b2b';
  g.strokeText(String(value), 0, 1.5);
  g.fillStyle = '#f6f6f6';
  g.fillText(String(value), 0, 0);
  g.restore();
  const cx = 655;
  const cy = 52;
  const gr = g.createLinearGradient(0, cy - 23, 0, cy + 23);
  gr.addColorStop(0, '#fff24a');
  gr.addColorStop(0.55, '#ffd61a');
  gr.addColorStop(1, '#f7a600');
  g.beginPath();
  g.arc(cx, cy, 22.5, 0, 7);
  g.fillStyle = gr;
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = '#d98a00';
  g.stroke();
  const gi = g.createLinearGradient(0, cy - 16, 0, cy + 16);
  gi.addColorStop(0, '#8a4c10');
  gi.addColorStop(1, '#a86414');
  g.beginPath();
  g.arc(cx, cy, 15.5, 0, 7);
  g.fillStyle = gi;
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = '#e09a10';
  g.stroke();
  g.fillStyle = '#ffec8a';
  crown(g, cx, cy + 0.5, 1.0);
}
