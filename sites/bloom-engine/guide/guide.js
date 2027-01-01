// guide.js — one live plate and one palette ladder, so the writeup is
// illustrated by the thing it describes.

import { Bloom } from '../js/engine.js';
import { makePalette } from '../js/palette.js';
import { mulberry32 } from '../js/noise.js';
import { WORKS } from '../js/works.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const work = WORKS[1]; // Kelp Cathedral
const canvas = document.getElementById('plate');
const bar = document.getElementById('plate-bar');
const bloom = new Bloom(canvas, work.params, work.seed, 0.5);

const ladder = document.getElementById('ladder');
const pal = makePalette('analogous-spark', mulberry32(0x2c7f91a4), 268);
ladder.innerHTML =
  `<span style="background:${pal.bg.hex}" title="ground"></span>` +
  pal.colors.map((c) => `<span style="background:${c.hex}" title="L ${c.L.toFixed(2)}"></span>`).join('');

let rafId = null;
function tick() {
  rafId = null;
  bloom.step_(reduced ? 30 : 11);
  bar.style.width = (bloom.progress * 100).toFixed(1) + '%';
  if (bloom.done) { bar.style.opacity = '0'; return; }
  start();
}
function start() {
  if (rafId !== null || document.hidden || bloom.done) return;
  rafId = requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (rafId !== null) cancelAnimationFrame(rafId); rafId = null; }
  else start();
});

function boot() {
  const box = bloom.measure(2);
  bloom.setSize(box.w, box.h);
  bloom.restart();
  start();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
