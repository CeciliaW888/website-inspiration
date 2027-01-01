/* OUTRUN: the Corniche Grand Prix.
   One loop drives the road and the radio; the poster above is SVG and CSS. */

import { createRace } from './race.js';
import { createRadio } from './audio.js';

export const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- the ticker ---------- */

const tasks = [];
let last = 0, raf = 0, running = false;

export function register(fn) { tasks.push(fn); }

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  for (let i = 0; i < tasks.length; i++) tasks[i](now / 1000, dt);
}

function start() {
  if (running) return;
  running = true; last = performance.now();
  raf = requestAnimationFrame(frame);
}
function stop() {
  if (!running) return;
  running = false; cancelAnimationFrame(raf);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop(); else start();
});

/* ---------- boot ---------- */

const race = createRace();
const radio = createRadio();
race.onSpeed = (v, driving) => radio.setDrive(v, driving);

/* pause offscreen simulations */
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.target.id === 'drive') race.setVisible(e.isIntersecting);
    }
  }, { rootMargin: '10% 0px' });
  const drive = document.getElementById('drive');
  if (drive) io.observe(drive);
}

register((t, dt) => {
  race.update(t, dt);
  radio.update(t, dt);
});

start();
