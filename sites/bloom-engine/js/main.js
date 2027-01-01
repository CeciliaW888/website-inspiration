// main.js — gallery wiring: one scheduler, many artworks.

import { Bloom, DEFAULTS, renderOffscreen } from './engine.js';
import { makePalette, RECIPES, RECIPE_KEYS } from './palette.js';
import { mulberry32, seedToHex } from './noise.js';
import { HERO, WORKS } from './works.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FRAME_BUDGET = reduced ? 34 : 13;
const nf = new Intl.NumberFormat('en-GB');

/* ── the single scheduler ─────────────────────────────────── */
const jobs = [];
let rafId = null;
let scrollY = window.scrollY;
let heroFig = null;
let masthead = null;
let stuck = false;

function addJob(bloom, host, priority) {
  const job = { bloom, host, priority, visible: true, bar: null, onDone: null };
  jobs.push(job);
  return job;
}

function orderedJobs() {
  return jobs
    .filter((j) => !j.bloom.done && j.bloom.w)
    .sort((a, b) => (b.visible - a.visible) || (a.priority - b.priority));
}

let dirty = true;

function tick() {
  rafId = null;
  dirty = false;
  const queue = orderedJobs();
  let spent = 0;
  for (const job of queue) {
    if (spent >= FRAME_BUDGET) break;
    const t0 = performance.now();
    job.bloom.step_(Math.max(4, FRAME_BUDGET - spent));
    spent += performance.now() - t0;
    if (job.bar) {
      const p = job.bloom.progress;
      job.bar.style.width = (p * 100).toFixed(1) + '%';
      if (job.bloom.done) job.bar.style.opacity = '0';
    }
    if (job.bloom.done && job.onDone) { job.onDone(job.bloom); job.onDone = null; }
  }

  // The sticky masthead background is a state change, not motion — it must
  // still engage under prefers-reduced-motion (the header needs contrast
  // against whatever scrolls beneath it). Only the parallax drift is motion
  // and only that is skipped.
  if (!reduced && heroFig) {
    heroFig.style.transform = `translate3d(0, ${(-scrollY * 0.045).toFixed(2)}px, 0)`;
  }
  const shouldStick = scrollY > 24;
  if (shouldStick !== stuck) {
    stuck = shouldStick;
    masthead.classList.toggle('is-stuck', stuck);
  }
  updateHeroReadout();
  // Idle out completely when there is no ink left to lay and no scrolling.
  if (dirty || jobs.some((j) => !j.bloom.done && j.bloom.w)) schedule();
}

function schedule() {
  if (rafId !== null || document.hidden) return;
  rafId = requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
  } else schedule();
});
window.addEventListener('scroll', () => {
  scrollY = window.scrollY;
  dirty = true;
  schedule();
}, { passive: true });

/* ── sizing ───────────────────────────────────────────────── */
function fit(bloom, dprCap = 2) {
  const box = bloom.measure(dprCap);
  const changed = bloom.setSize(box.w, box.h);
  if (changed) bloom.restart();
  return changed;
}

/* ── hero ─────────────────────────────────────────────────── */
const heroCanvas = document.getElementById('hero-canvas');
const heroBloom = new Bloom(heroCanvas, HERO.params, HERO.seed, 1);
let heroJob = null;

const roSeed = document.getElementById('ro-seed');
const roField = document.getElementById('ro-field');
const roHarmony = document.getElementById('ro-harmony');
const roStrokes = document.getElementById('ro-strokes');
let lastStrokes = -1;

function updateHeroReadout() {
  if (!heroBloom.palette) return;
  const s = heroBloom.strokes;
  if (s !== lastStrokes) {
    lastStrokes = s;
    roStrokes.textContent = nf.format(s);
  }
}

/* ── collection ───────────────────────────────────────────── */
const grid = document.getElementById('grid');

function buildCards() {
  const frag = document.createDocumentFragment();
  WORKS.forEach((work, i) => {
    const li = document.createElement('li');
    li.className = 'card reveal';
    li.style.transitionDelay = reduced ? '0ms' : `${(i % 4) * 70}ms`;
    li.innerHTML = `
      <button class="card__btn" type="button">
        <span class="frame">
          <canvas aria-label="${work.name}, generative artwork"></canvas>
          <span class="frame__veil" aria-hidden="true"></span>
          <span class="frame__bar" aria-hidden="true"></span>
        </span>
        <span class="card__meta">
          <span class="card__name">${work.name}</span>
          <span class="card__seed">${seedToHex(work.seed)}</span>
        </span>
        <span class="card__label">${work.label}</span>
        <span class="card__open">Open in studio →</span>
      </button>`;
    const canvas = li.querySelector('canvas');
    const bloom = new Bloom(canvas, work.params, work.seed, 0.34);
    const job = addJob(bloom, li, 10 + i);
    job.bar = li.querySelector('.frame__bar');
    li.querySelector('.card__btn').addEventListener('click', () => loadIntoStudio(work));
    frag.appendChild(li);
  });
  grid.appendChild(frag);
}

/* ── colour spines ────────────────────────────────────────── */
const spines = document.getElementById('spines');

function renderSpines(seed) {
  const rand = mulberry32(seed);
  const keys = RECIPE_KEYS;
  const html = [];
  for (let i = 0; i < 5; i++) {
    const key = keys[i % keys.length];
    const pal = makePalette(key, rand);
    const swatches = pal.colors
      .slice()
      .reverse()
      .map((c) => `<span class="spine__swatch" style="background:${c.hex}"></span>`)
      .join('');
    const spec = pal.colors
      .slice()
      .reverse()
      .map((c) => `L ${c.L.toFixed(2)}  C ${c.C.toFixed(3)}`)
      .join('<br>');
    html.push(`<div class="spine">
      ${swatches}
      <span class="spine__swatch spine__ground" style="background:${pal.bg.hex}"></span>
      <span class="spine__meta">
        <span class="spine__label">${RECIPES[key].label}</span>
        <span class="spine__vals">H ${Math.round(pal.baseHue)}°<br>${spec}</span>
      </span>
    </div>`);
  }
  spines.innerHTML = html.join('');
}

/* ── studio ───────────────────────────────────────────────── */
const studioCanvas = document.getElementById('studio-canvas');
const studioBloom = new Bloom(studioCanvas, { ...HERO.params }, HERO.seed, 1);
let studioJob = null;
const seedInput = document.getElementById('seed');
const studioSeedLabel = document.getElementById('studio-seed-label');
const studioStatus = document.getElementById('studio-status');
const hint = document.getElementById('hint');

const SLIDERS = [
  ['fieldScale', 2], ['turbulence', 2], ['swirl', 2],
  ['particles', 0], ['life', 0], ['weight', 2], ['alpha', 3],
];
const SELECTS = ['recipe', 'spawn', 'blend'];
const KEYMAP = { fieldScale: 'fs', turbulence: 'tb', swirl: 'sw', particles: 'n', life: 'li', weight: 'wt', alpha: 'al', recipe: 'r', spawn: 'sp', blend: 'bl' };

function fillRecipes() {
  const sel = document.getElementById('recipe');
  sel.innerHTML = RECIPE_KEYS.map((k) => `<option value="${k}">${RECIPES[k].label}</option>`).join('');
}

function syncControls(params, seed) {
  seedInput.value = seedToHex(seed);
  for (const [id, dp] of SLIDERS) {
    const el = document.getElementById(id);
    el.value = params[id];
    document.getElementById('v-' + id).textContent = Number(params[id]).toFixed(dp);
  }
  for (const id of SELECTS) document.getElementById(id).value = params[id];
}

function readControls() {
  const p = { ...studioBloom.params };
  for (const [id] of SLIDERS) p[id] = parseFloat(document.getElementById(id).value);
  for (const id of SELECTS) p[id] = document.getElementById(id).value;
  return p;
}

function parseSeed(v) {
  const n = parseInt(String(v).trim().replace(/^0x/i, ''), 16);
  return Number.isFinite(n) ? n >>> 0 : HERO.seed;
}

let restartTimer = null;
function studioRestart(delay = 0) {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    studioBloom.params = readControls();
    studioBloom.seed = parseSeed(seedInput.value);
    studioSeedLabel.textContent = `${seedToHex(studioBloom.seed)} · ${RECIPES[studioBloom.params.recipe].label}`;
    if (!studioBloom.w) fit(studioBloom);
    else studioBloom.restart();
    if (studioJob) { studioJob.bar.style.opacity = '0.55'; studioJob.bar.style.width = '0%'; }
    studioStatus.textContent = 'depositing ink';
    document.documentElement.style.setProperty('--accent', studioBloom.palette.spark.hex);
    schedule();
  }, delay);
}

function loadIntoStudio(work) {
  const p = { ...DEFAULTS, ...work.params };
  syncControls(p, work.seed);
  studioBloom.params = p;
  studioRestart(0);
  document.getElementById('studio').scrollIntoView({
    behavior: reduced ? 'auto' : 'smooth', block: 'start',
  });
  hint.textContent = `Loaded “${work.name}”. Change anything — the seed still reproduces it.`;
}

function currentURL() {
  const u = new URL(window.location.href);
  u.hash = '';
  u.search = '';
  const p = readControls();
  const q = new URLSearchParams();
  q.set('seed', seedToHex(parseSeed(seedInput.value)));
  for (const [k, short] of Object.entries(KEYMAP)) {
    const v = p[k];
    q.set(short, typeof v === 'number' ? String(+v.toFixed(4)) : String(v));
  }
  // Drift (buoyancy/wind) isn't a slider, but four of the eight permanent
  // works are built on it — drop it and a shared link mints a different
  // artwork than the one on screen. Only worth the query params when it
  // actually does something.
  const drift = p.drift || [0, 0];
  if (drift[0] || drift[1]) {
    q.set('dx', String(+drift[0].toFixed(3)));
    q.set('dy', String(+drift[1].toFixed(3)));
  }
  return u.toString() + '?' + q.toString() + '#studio';
}

function applyURLParams() {
  const q = new URLSearchParams(window.location.search);
  if (![...q.keys()].length) return false;
  const p = { ...HERO.params };
  for (const [k, short] of Object.entries(KEYMAP)) {
    if (!q.has(short)) continue;
    const raw = q.get(short);
    p[k] = SELECTS.includes(k) ? raw : parseFloat(raw);
  }
  if (!RECIPES[p.recipe]) p.recipe = 'analogous-spark';
  if (q.has('dx') || q.has('dy')) {
    p.drift = [q.has('dx') ? parseFloat(q.get('dx')) : 0, q.has('dy') ? parseFloat(q.get('dy')) : 0];
  }
  const seed = q.has('seed') ? parseSeed(q.get('seed')) : HERO.seed;
  syncControls({ ...DEFAULTS, ...p }, seed);
  studioBloom.params = { ...DEFAULTS, ...p };
  studioBloom.seed = seed;
  return true;
}

function wireStudio() {
  fillRecipes();
  const fromURL = applyURLParams();
  if (!fromURL) syncControls(studioBloom.params, studioBloom.seed);

  for (const [id, dp] of SLIDERS) {
    const el = document.getElementById(id);
    const out = document.getElementById('v-' + id);
    el.addEventListener('input', () => {
      out.textContent = Number(el.value).toFixed(dp);
      studioRestart(140);
    });
  }
  for (const id of SELECTS) {
    document.getElementById(id).addEventListener('change', () => {
      if (id === 'recipe') {
        const light = RECIPES[document.getElementById('recipe').value].ground === 'light';
        document.getElementById('blend').value = light ? 'source-over' : 'lighter';
      }
      studioRestart(0);
    });
  }
  seedInput.addEventListener('change', () => studioRestart(0));
  document.getElementById('reseed').addEventListener('click', () => {
    seedInput.value = seedToHex((Math.random() * 0xffffffff) >>> 0);
    studioRestart(0);
  });

  document.getElementById('copy').addEventListener('click', async (e) => {
    const url = currentURL();
    try {
      await navigator.clipboard.writeText(url);
      e.currentTarget.textContent = 'Link copied';
    } catch {
      window.prompt('Copy this link', url);
    }
    setTimeout(() => { e.currentTarget.textContent = 'Copy link'; }, 2200);
  });

  document.getElementById('download').addEventListener('click', (e) => exportPNG(e.currentTarget));

  if (fromURL) {
    hint.textContent = 'Restored from a shared link — identical, stroke for stroke.';
    requestAnimationFrame(() => document.getElementById('studio').scrollIntoView({ block: 'start' }));
  }
}

/* ── 2× export ────────────────────────────────────────────── */
let exporting = false;
function exportPNG(btn) {
  if (exporting || !studioBloom.w) return;
  exporting = true;
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Rendering 2×…';
  studioStatus.textContent = 'rendering export';

  const rect = studioCanvas.getBoundingClientRect();
  const w = Math.round(rect.width * 2);
  const h = Math.round(rect.height * 2);
  const off = renderOffscreen(readControls(), parseSeed(seedInput.value), w, h);

  const pump = () => {
    off.step_(60);
    if (!off.done) {
      btn.textContent = `Rendering ${Math.round(off.progress * 100)}%`;
      setTimeout(pump, 0);
      return;
    }
    off.canvas.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `bloom-${seedToHex(off.seed).slice(2).toLowerCase()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      btn.textContent = label;
      btn.disabled = false;
      exporting = false;
      studioStatus.textContent = 'export saved';
    }, 'image/png');
  };
  setTimeout(pump, 0);
}

/* ── observers ────────────────────────────────────────────── */
function wireObservers() {
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        const job = jobs.find((j) => j.host === en.target);
        if (job) job.visible = en.isIntersecting;
      }
      schedule();
    }, { rootMargin: '320px 0px' });
    for (const j of jobs) io.observe(j.host);

    const reveal = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); reveal.unobserve(en.target); }
      }
    }, { rootMargin: '0px 0px -8%' });
    document.querySelectorAll('.reveal').forEach((el) => reveal.observe(el));
  } else {
    document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-in'));
  }
}

/* ── resize ───────────────────────────────────────────────── */
let resizeTimer = null;
let lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (Math.abs(window.innerWidth - lastW) < 2) return;
    lastW = window.innerWidth;
    for (const j of jobs) fit(j.bloom);
    schedule();
  }, 220);
}, { passive: true });

/* ── boot ─────────────────────────────────────────────────── */
function boot() {
  masthead = document.getElementById('masthead');
  heroFig = document.querySelector('.hero__work');

  heroJob = addJob(heroBloom, document.querySelector('.hero__work'), 0);
  heroJob.bar = document.getElementById('hero-bar');

  buildCards();

  studioJob = addJob(studioBloom, document.querySelector('.studio__stage'), 5);
  studioJob.bar = document.getElementById('studio-bar');
  studioJob.onDone = () => { studioStatus.textContent = 'complete'; };

  wireStudio();
  renderSpines(0x9e3779b9);
  document.getElementById('roll').addEventListener('click', () => {
    renderSpines((Math.random() * 0xffffffff) >>> 0);
  });

  for (const j of jobs) fit(j.bloom);

  roSeed.textContent = seedToHex(HERO.seed);
  roField.textContent = HERO.params.fieldScale.toFixed(2);
  roHarmony.textContent = heroBloom.palette ? heroBloom.palette.label : '—';
  studioSeedLabel.textContent = `${seedToHex(studioBloom.seed)} · ${RECIPES[studioBloom.params.recipe].label}`;
  studioStatus.textContent = 'depositing ink';
  if (studioBloom.palette) {
    document.documentElement.style.setProperty('--accent', studioBloom.palette.spark.hex);
  }

  wireObservers();
  schedule();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
