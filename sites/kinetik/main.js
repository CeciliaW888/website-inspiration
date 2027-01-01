/* KINETIK — gallery mechanics.
   One rAF for the whole exhibition. Vertical scroll drives a horizontal
   rail; a hand-written snap lands each wall on a quintic curve so the
   transport shares the posters' vocabulary of easing. */

import { buildPosters, clamp01, lerp } from './posters.js';

const stage = document.getElementById('stage');
const rail = document.getElementById('rail');
const hudNum = document.getElementById('hudNum');
const hudTitle = document.getElementById('hudTitle');
const idxBtns = Array.from(document.querySelectorAll('#idx button'));
const themeMeta = document.getElementById('themeMeta');

const TITLES = ['Takt', 'Raster', 'Schnitt', 'Puls', 'Fall', 'Drift', 'Kolophon'];
const TONES = ['light', 'light', 'light', 'dark', 'light', 'light', 'light'];
const LAST = 6; // 6 posters + the colophon wall

/* each index button reads only "01".."06" visually — an exhibition label,
   not a sentence — so screen readers need the poster's name spoken too. */
idxBtns.forEach((b, i) => b.setAttribute('aria-label', `Go to poster ${i + 1}, ${TITLES[i]}`));

const reduceQ = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = reduceQ.matches;

const posters = buildPosters(document);

let vh = window.innerHeight;
let stageW = window.innerWidth;
let scrollY = window.scrollY;
let targetP = 0, curP = 0;
let wall = -1;
let t = 0, last = 0, raf = 0;
let stageVisible = true;
let tween = null;
let lastUser = -1e9;
let lastScrollAt = -1e9;
let moved = false;

/* ── layout ─────────────────────────────────────────────────── */

function setUnits() {
  vh = window.innerHeight;
  stageW = stage.clientWidth || window.innerWidth;
  document.documentElement.style.setProperty('--vhpx', vh + 'px');
}

function layoutAll() {
  setUnits();
  const field = document.querySelector('#p-takt .field');
  const r = field.getBoundingClientRect();
  const w = Math.max(1, r.width), h = Math.max(1, r.height);
  for (const p of posters) p.layout(w, h);
  if (reduced) for (const p of posters) p.still();
  applyRail();
}

let layoutQueued = false;
function queueLayout() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => { layoutQueued = false; layoutAll(); });
}

/* ── transport ──────────────────────────────────────────────── */

function applyRail() {
  rail.style.transform = `translate3d(${(-curP * 5 * stageW).toFixed(2)}px,0,0)`;
}

function readScroll() {
  scrollY = window.scrollY;
  lastScrollAt = performance.now();
  targetP = clamp01(scrollY / (vh * 5));
  if (reduced) { curP = targetP; applyRail(); syncChrome(); }
  if (!moved && scrollY > 12) { moved = true; document.body.classList.add('moved'); }
}

function syncChrome() {
  const k = Math.max(0, Math.min(LAST, Math.round(scrollY / vh)));
  if (k === wall) return;
  wall = k;
  hudNum.textContent = k < 6 ? String(k + 1).padStart(2, '0') : '—';
  hudTitle.textContent = TITLES[k];
  document.body.dataset.tone = TONES[k];
  document.documentElement.style.setProperty('--chrome-bg', TONES[k] === 'dark' ? '#1a1a1a' : '#f2f0eb');
  document.documentElement.style.setProperty('--chrome-fg', TONES[k] === 'dark' ? '#f2f0eb' : '#1a1a1a');
  document.documentElement.style.setProperty('--chrome-rule', TONES[k] === 'dark' ? 'rgba(242,240,235,.34)' : 'rgba(26,26,26,.30)');
  if (themeMeta) themeMeta.setAttribute('content', TONES[k] === 'dark' ? '#1a1a1a' : '#f2f0eb');
  idxBtns.forEach((b, i) => b.setAttribute('aria-current', i === k ? 'true' : 'false'));
}

const quintOut = (x) => 1 - Math.pow(1 - x, 5);

function goTo(k, instant) {
  const target = Math.max(0, Math.min(LAST, k)) * vh;
  if (instant || reduced) { tween = null; window.scrollTo(0, target); return; }
  tween = { from: window.scrollY, to: target, e: 0, dur: 0.66 };
}

function cancelTween() { tween = null; lastUser = performance.now(); }

/* ── the single loop ────────────────────────────────────────── */

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  t += dt;

  if (tween) {
    tween.e += dt;
    const p = clamp01(tween.e / tween.dur);
    window.scrollTo(0, lerp(tween.from, tween.to, quintOut(p)));
    if (p >= 1) tween = null;
  } else if (!reduced && now - lastScrollAt > 170 && now - lastUser > 140) {
    const k = Math.round(scrollY / vh);
    if (Math.abs(k * vh - scrollY) > 1.5 && k >= 0 && k <= LAST) goTo(k);
  }

  if (curP !== targetP) {
    curP += (targetP - curP) * (1 - Math.exp(-dt * 11));
    if (Math.abs(curP - targetP) < 0.00015) curP = targetP;
    applyRail();
  }
  syncChrome();

  if (stageVisible && !reduced) {
    const a = Math.round(curP * 5);
    for (let i = a - 1; i <= a + 1; i++) {
      if (i >= 0 && i < posters.length) posters[i].update(t, dt);
    }
  }
}

function start() {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}
function stop() {
  if (!raf) return;
  cancelAnimationFrame(raf);
  raf = 0;
}

/* ── input ──────────────────────────────────────────────────── */

window.addEventListener('scroll', readScroll, { passive: true });

window.addEventListener('wheel', (e) => {
  cancelTween();
  /* deltaMode isn't always DOM_DELTA_PIXEL (0) — Firefox reports mouse-wheel
     notches as DOM_DELTA_LINE (1), a handful of "3"s rather than pixels.
     Treated as raw pixels that reads as an almost-inert horizontal gesture,
     so the line/page modes are rescaled before the swipe-to-advance check. */
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh : 1;
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (Math.abs(dx) > Math.abs(dy) * 1.2) window.scrollBy(0, dx);
}, { passive: true });

window.addEventListener('touchstart', cancelTween, { passive: true });
window.addEventListener('touchmove', cancelTween, { passive: true });

window.addEventListener('keydown', (e) => {
  const k = Math.max(0, Math.min(LAST, Math.round(scrollY / vh)));
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { cancelTween(); goTo(k + 1); e.preventDefault(); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { cancelTween(); goTo(k - 1); e.preventDefault(); }
  else if (e.key === 'Home') { cancelTween(); goTo(0); e.preventDefault(); }
  else if (e.key === 'End') { cancelTween(); goTo(LAST); e.preventDefault(); }
});

idxBtns.forEach((b) => b.addEventListener('click', () => { cancelTween(); goTo(Number(b.dataset.i)); }));

let lastW = window.innerWidth, lastH = window.innerHeight;
window.addEventListener('resize', () => {
  const dw = Math.abs(window.innerWidth - lastW);
  const dh = Math.abs(window.innerHeight - lastH);
  if (dw < 2 && dh < 90) return; // ignore mobile toolbar breathing
  lastW = window.innerWidth; lastH = window.innerHeight;
  queueLayout();
  readScroll();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop(); else start();
});

new IntersectionObserver((entries) => {
  for (const en of entries) stageVisible = en.isIntersecting;
}, { threshold: 0 }).observe(stage);

reduceQ.addEventListener('change', (e) => {
  reduced = e.matches;
  layoutAll();
  if (reduced) { curP = targetP; applyRail(); } else start();
});

/* ── go ─────────────────────────────────────────────────────── */

layoutAll();
readScroll();
curP = targetP;
applyRail();
wall = -1;
syncChrome();
start();

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => queueLayout());
}
