'use strict';

/* ============================================================
   VITRAIL — Generative Stained-Glass Atelier
   Procedural rose windows: n-fold dihedral Voronoi fracture in
   SVG, transmitted light via multiply-over-lightfield, and a
   projected colored-light pool that falls onto the stone floor.
   ============================================================ */

/* ---------- small utilities ---------- */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ---------- colour helpers ---------- */
const JEWEL = {
  cobalt: '#1e3d8f', ruby: '#a31033', amber: '#d8891c',
  forest: '#1f5c3d', violet: '#582a72', gold: '#caa14a'
};
function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
}
function mix(hex, target, t) {
  const [r, g, b] = hexToRgb(hex), [tr, tg, tb] = target;
  return rgbToHex(lerp(r, tr, t), lerp(g, tg, t), lerp(b, tb, t));
}
const lighten = (h, t) => mix(h, [255, 246, 224], t);
const darken = (h, t) => mix(h, [8, 7, 6], t);

/* ---------- palettes & curated windows ---------- */
const PALETTES = {
  cathedral: { label: 'Cathedral Blue', ring: ['cobalt', 'violet', 'cobalt', 'amber'], boss: 'amber' },
  martyr:    { label: 'Martyr’s Fire',  ring: ['ruby', 'amber', 'ruby', 'cobalt'],   boss: 'gold' },
  hortus:    { label: 'Hortus',         ring: ['forest', 'amber', 'forest', 'cobalt'], boss: 'amber' },
  compline:  { label: 'Compline',       ring: ['violet', 'cobalt', 'violet', 'forest'], boss: 'cobalt' },
  jewel:     { label: 'Full Jewel',     ring: ['cobalt', 'ruby', 'amber', 'forest', 'violet'], boss: 'gold' }
};

const PRESETS = [
  { name: 'Aurelian Rose', label: 'A midday wheel of amber and cobalt; the warm centre said to hold the dawn.', N: 12, complexity: 0.55, palette: 'cathedral', seed: 'aurelian' },
  { name: 'The Martyr’s Wheel', label: 'Ruby spokes radiating from a golden boss — grief rendered as geometry.', N: 8, complexity: 0.7, palette: 'martyr', seed: 'martyr-07' },
  { name: 'Hortus Conclusus', label: 'An enclosed garden in glass: forest greens threaded with harvest amber.', N: 10, complexity: 0.62, palette: 'hortus', seed: 'hortus' },
  { name: 'Compline', label: 'The last office of the day, worked in violet and deep evening cobalt.', N: 14, complexity: 0.75, palette: 'compline', seed: 'compline-ix' },
  { name: 'Sext', label: 'Noonday brilliance — every jewel of the set at its fullest chord.', N: 9, complexity: 0.5, palette: 'jewel', seed: 'sext' },
  { name: 'Vespers', label: 'Evensong: cobalt cooled toward violet, lit low along the horizon.', N: 16, complexity: 0.82, palette: 'compline', seed: 'vespers-2' }
];

/* ============================================================
   GEOMETRY — n-fold dihedral Voronoi within a wedge
   ============================================================ */
const R = 460; // window radius in user units (viewBox -500..500)

function sectorPolygon(a0, a1, radius, steps) {
  const pts = [[0, 0]];
  for (let i = 0; i <= steps; i++) {
    const a = lerp(a0, a1, i / steps);
    pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  return pts;
}

// Sutherland–Hodgman clip of polygon by the half-plane closer to s than o
function clipHalfPlane(poly, s, o) {
  const mx = (s[0] + o[0]) / 2, my = (s[1] + o[1]) / 2;
  const nx = o[0] - s[0], ny = o[1] - s[1];
  const side = p => (p[0] - mx) * nx + (p[1] - my) * ny; // <=0 keeps s side
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = side(a), db = side(b);
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

function centroid(poly) {
  let x = 0, y = 0, a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const cr = p[0] * q[1] - q[0] * p[1];
    a += cr; x += (p[0] + q[0]) * cr; y += (p[1] + q[1]) * cr;
  }
  if (Math.abs(a) < 1e-6) { // degenerate — average
    let sx = 0, sy = 0; poly.forEach(p => { sx += p[0]; sy += p[1]; });
    return [sx / poly.length, sy / poly.length];
  }
  a *= 0.5;
  return [x / (6 * a), y / (6 * a)];
}

function transform(p, cos, sin, mirror) {
  const y = mirror ? -p[1] : p[1];
  return [p[0] * cos - y * sin, p[0] * sin + y * cos];
}

function pathFrom(poly, cos, sin, mirror) {
  let d = '';
  for (let i = 0; i < poly.length; i++) {
    const t = transform(poly[i], cos, sin, mirror);
    d += (i ? 'L' : 'M') + t[0].toFixed(1) + ' ' + t[1].toFixed(1);
  }
  return d + 'Z';
}

/**
 * Build a rose window as a set of coloured panes with N-fold dihedral symmetry.
 * @returns {panes:[{d,color,cx,cy,rad,shade}], N, boss}
 */
function generateWindow({ N, complexity, palette, seed }) {
  const rng = mulberry32(hashStr(seed + ':' + N + ':' + complexity));
  const pal = PALETTES[palette];
  const alpha = Math.PI / N;              // half-wedge angle
  const bands = 3 + Math.round(complexity * 2); // radial bands
  const wedgeSteps = Math.max(4, Math.round(alpha * 24));
  const half = sectorPolygon(0, alpha, R * 0.995, wedgeSteps);

  // --- seed points inside the half-wedge, organised in radial bands ---
  const seeds = [];
  const innerHole = R * 0.14;             // central boss reserved
  for (let b = 0; b < bands; b++) {
    const r0 = lerp(innerHole, R * 0.985, b / bands);
    const r1 = lerp(innerHole, R * 0.985, (b + 1) / bands);
    const count = 1 + Math.round((0.6 + complexity) * (b + 1));
    for (let i = 0; i < count; i++) {
      const rr = Math.sqrt(lerp(r0 * r0, r1 * r1, rng())); // area-uniform
      const th = lerp(alpha * 0.04, alpha * 0.96, (i + rng() * 0.7) / count);
      seeds.push({ x: Math.cos(th) * rr, y: Math.sin(th) * rr, band: b });
    }
  }

  // --- Voronoi cells by half-plane clipping, kept within the wedge ---
  const cells = [];
  for (let i = 0; i < seeds.length; i++) {
    let poly = half;
    const si = [seeds[i].x, seeds[i].y];
    for (let j = 0; j < seeds.length && poly.length >= 3; j++) {
      if (j === i) continue;
      poly = clipHalfPlane(poly, si, [seeds[j].x, seeds[j].y]);
    }
    if (poly.length >= 3) cells.push({ poly, band: seeds[i].band });
  }

  // --- colour each cell by band; add gentle variation ---
  const ring = pal.ring;
  cells.forEach((c, i) => {
    const base = ring[c.band % ring.length];
    c.color = (i % 5 === 0 && c.band > 0) ? ring[(c.band + 1) % ring.length] : base;
    c.shade = 0.82 + rng() * 0.32; // per-pane luminance jitter
  });

  // --- replicate: mirror across wedge axis, then rotate N times ---
  const panes = [];
  for (let k = 0; k < N; k++) {
    const ang = k * 2 * alpha;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    for (const c of cells) {
      for (const mirror of [false, true]) {
        const d = pathFrom(c.poly, cos, sin, mirror);
        const ce = centroid(c.poly);
        const cy0 = mirror ? -ce[1] : ce[1];
        const cx = ce[0] * cos - cy0 * sin;
        const cy = ce[0] * sin + cy0 * cos;
        panes.push({ d, color: c.color, cx, cy, rad: Math.hypot(cx, cy), shade: c.shade });
      }
    }
  }
  return { panes, N, boss: pal.boss };
}

/* ============================================================
   RENDERING — glass paint + lead/stone frame + floor clone
   ============================================================ */
function gradientDefs() {
  let s = '';
  for (const name in JEWEL) {
    const base = JEWEL[name];
    s += `<radialGradient id="g-${name}" cx="0.42" cy="0.36" r="0.85">` +
         `<stop offset="0" stop-color="${lighten(base, 0.42)}"/>` +
         `<stop offset="0.5" stop-color="${base}"/>` +
         `<stop offset="1" stop-color="${darken(base, 0.34)}"/></radialGradient>`;
  }
  return s;
}

function glassMarkup(win) {
  let s = '';
  // central boss glass
  s += `<circle cx="0" cy="0" r="${(R * 0.135).toFixed(1)}" fill="url(#g-${win.boss})"/>`;
  for (const p of win.panes) {
    s += `<path d="${p.d}" fill="url(#g-${p.color})" fill-opacity="${p.shade.toFixed(3)}"/>`;
  }
  return s;
}

function frameMarkup(win) {
  const N = win.N;
  let lead = '', bevel = '';
  for (const p of win.panes) {
    lead += `<path d="${p.d}"/>`;
    bevel += `<path d="${p.d}"/>`;
  }
  // radial stone mullions at wedge boundaries + concentric tracery rings
  let stone = '';
  const rings = [0.135, 0.42, 0.72, 0.99];
  for (const rr of rings) {
    stone += `<circle cx="0" cy="0" r="${(R * rr).toFixed(1)}" class="mull"/>`;
  }
  for (let k = 0; k < N; k++) {
    const a = (k + 0.5) * (2 * Math.PI / N);
    const x = Math.cos(a) * R, y = Math.sin(a) * R;
    stone += `<line x1="0" y1="0" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="mull spoke"/>`;
  }
  return { lead, bevel, stone };
}

/* Serialise into the live SVG elements */
function paintWindow(win) {
  const glass = document.getElementById('glass');
  const frame = document.getElementById('frame');
  const pool = document.getElementById('pool');
  const poolWash = document.getElementById('pool-wash');

  glass.innerHTML = glassMarkup(win);
  const fm = frameMarkup(win);
  frame.innerHTML =
    `<g class="stone">${fm.stone}</g>` +
    `<g class="lead">${fm.lead}</g>` +
    `<g class="bevel">${fm.bevel}</g>`;
  // floor pool = colour panes only, no lead, so blurred it reads as light.
  // Two copies (soft wash + tighter core) give the projection depth instead
  // of collapsing into one shapeless blur.
  const poolMarkup = glassMarkup(win);
  pool.innerHTML = poolMarkup;
  if (poolWash) poolWash.innerHTML = poolMarkup;
  return glass;
}

/* Reverse-shatter: panes fly in from outward and settle */
function shatter(glass, reduced) {
  const paths = glass.querySelectorAll('path, circle');
  if (reduced) { paths.forEach(p => { p.style.opacity = '1'; p.style.transform = 'none'; }); return; }
  const maxR = R;
  paths.forEach(p => {
    let cx = 0, cy = 0;
    if (p.tagName === 'path') {
      // parse first M for a rough origin
      const m = p.getAttribute('d').match(/M(-?\d+\.?\d*) (-?\d+\.?\d*)/);
      if (m) { cx = +m[1]; cy = +m[2]; }
    }
    const rad = Math.hypot(cx, cy) || 1;
    const push = 0.5 + Math.random() * 0.7;
    const ox = (cx / rad) * maxR * push;
    const oy = (cy / rad) * maxR * push;
    const rot = (Math.random() - 0.5) * 90;
    p.style.transition = 'none';
    p.style.transformBox = 'fill-box';
    p.style.transformOrigin = 'center';
    p.style.opacity = '0';
    p.style.transform = `translate(${ox.toFixed(0)}px, ${oy.toFixed(0)}px) scale(0.15) rotate(${rot.toFixed(0)}deg)`;
    p._delay = clamp(rad / maxR, 0, 1) * 420;
  });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    paths.forEach(p => {
      const d = p._delay || 0;
      p.style.transition =
        `transform 980ms cubic-bezier(.19,1,.28,1) ${d}ms, opacity 640ms ease ${d}ms`;
      p.style.opacity = '1';
      p.style.transform = 'none';
    });
  }));
}

/* ============================================================
   LIGHTFIELD — animated canvas behind the glass (multiply src)
   ============================================================ */
class Lightfield {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.streak = document.createElement('canvas');
    this.sctx = this.streak.getContext('2d');
    this.resize();
  }
  resize() {
    // re-read devicePixelRatio here too — it can change (display swap,
    // browser zoom) between the initial construction and a later resize.
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.buildStreaks();
  }
  buildStreaks() {
    const s = this.streak, c = this.sctx;
    s.width = 512; s.height = 512;
    c.fillStyle = '#cfc7ba'; c.fillRect(0, 0, 512, 512);
    // wavy translucent streaks — the "streaky glass" modulation
    for (let i = 0; i < 220; i++) {
      const y = Math.random() * 512;
      const light = Math.random() > 0.5;
      c.strokeStyle = light ? 'rgba(255,252,244,0.10)' : 'rgba(60,54,44,0.12)';
      c.lineWidth = 1 + Math.random() * 4;
      c.beginPath();
      c.moveTo(-20, y);
      for (let x = -20; x <= 532; x += 32) {
        c.lineTo(x, y + Math.sin(x * 0.02 + i) * (6 + Math.random() * 22));
      }
      c.stroke();
    }
    // value blotches for glass unevenness
    for (let i = 0; i < 90; i++) {
      const g = c.createRadialGradient(Math.random() * 512, Math.random() * 512, 0,
        Math.random() * 512, Math.random() * 512, 40 + Math.random() * 120);
      g.addColorStop(0, 'rgba(255,255,255,0.06)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    }
  }
  /** sx, sy in normalised [-1,1] window space; glow 0..1 intensity */
  draw(sx, sy, glow) {
    const ctx = this.ctx, w = this.w, h = this.h, d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#0c0a08';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2 + sx * w * 0.34;
    const cy = h / 2 + sy * h * 0.34;
    const rad = Math.max(w, h) * 0.62;
    // ambient dark-stone lift so glass never goes pure black
    ctx.globalCompositeOperation = 'lighter';
    let amb = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
    amb.addColorStop(0, 'rgba(58,52,40,1)');
    amb.addColorStop(1, 'rgba(20,17,12,1)');
    ctx.fillStyle = amb; ctx.fillRect(0, 0, w, h);
    // the sun — warm transmitted light
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const i = glow;
    g.addColorStop(0, `rgba(255,246,226,${0.95 * i})`);
    g.addColorStop(0.25, `rgba(255,228,178,${0.72 * i})`);
    g.addColorStop(0.55, `rgba(228,182,120,${0.34 * i})`);
    g.addColorStop(1, 'rgba(120,96,60,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // streaky glass texture modulates the light
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(this.streak, 0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

/* ============================================================
   ATELIER — orchestration, sun control, animation loop
   ============================================================ */
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  params: { ...PRESETS[0], N: PRESETS[0].N, complexity: PRESETS[0].complexity, palette: PRESETS[0].palette, seed: PRESETS[0].seed },
  sun: { x: -0.35, y: -0.5 },      // current
  target: { x: -0.35, y: -0.5 },   // eased-to
  dragging: false,
  orbit: 0,
  glow: 1,
  running: true
};

let lightfield;

function loadWindow(params, animate = true) {
  state.params = { ...params };
  const win = generateWindow(params);
  const glass = paintWindow(win);
  if (animate) shatter(glass, reducedMotion);
  const plateName = document.getElementById('plate-name');
  const plateLabel = document.getElementById('plate-label');
  if (plateName) plateName.textContent = params.name || 'Untitled Window';
  if (plateLabel) plateLabel.textContent = params.label || '';
  // reflect controls
  const nS = document.getElementById('sym'); if (nS) nS.value = params.N;
  const cS = document.getElementById('cpx'); if (cS) cS.value = Math.round(params.complexity * 100);
  const pS = document.getElementById('pal'); if (pS) pS.value = params.palette;
  syncReadouts();
}

function syncReadouts() {
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('sym-val', state.params.N + '-fold');
  set('cpx-val', Math.round(state.params.complexity * 100) + '%');
  set('pal-val', PALETTES[state.params.palette].label);
}

/* --- sun dragging over the window --- */
function initSun() {
  const stage = document.getElementById('window');
  const sun = document.getElementById('sun');
  if (!stage || !sun) return;
  // The window's bounding rect is read constantly while dragging (every
  // pointermove). Reading it fresh each time forces a layout query on a
  // high-frequency input event, so cache it for the duration of a drag and
  // only refresh on the events that can actually change it.
  let stageRect = null;
  const toNorm = (clientX, clientY) => {
    const r = stageRect || (stageRect = stage.getBoundingClientRect());
    const nx = ((clientX - r.left) / r.width) * 2 - 1;
    const ny = ((clientY - r.top) / r.height) * 2 - 1;
    const len = Math.hypot(nx, ny);
    const max = 0.92;
    if (len > max) return { x: nx / len * max, y: ny / len * max };
    return { x: nx, y: ny };
  };
  const start = e => {
    state.dragging = true;
    stageRect = stage.getBoundingClientRect();
    stage.classList.add('grabbing');
    move(e);
    if (e.pointerId != null) stage.setPointerCapture?.(e.pointerId);
  };
  const move = e => {
    if (!state.dragging) return;
    const p = toNorm(e.clientX, e.clientY);
    state.target.x = p.x; state.target.y = p.y;
    // Under reduced motion the master rAF loop never runs (it's the source
    // of the continuous drift/easing motion we're asked to remove), so the
    // drag would otherwise silently do nothing. Render one direct, un-eased
    // frame per input event instead — the interaction stays real, nothing
    // animates on its own.
    if (reducedMotion) { state.sun.x = p.x; state.sun.y = p.y; renderOnce(); }
    e.preventDefault?.();
  };
  const end = () => {
    if (!state.dragging) return;
    state.dragging = false;
    state.holdUntil = performance.now() + 12000;   // leave the light where it was put
    stageRect = null;
    stage.classList.remove('grabbing');
    // The idle orbit is frozen (not advanced) while dragging, so its stored
    // angle goes stale. Resync it to where the sun actually was released,
    // otherwise the very next idle frame snaps the light back toward the
    // pre-drag orbit position instead of continuing from the drop point.
    if (!reducedMotion) state.orbit = Math.atan2(state.target.y, state.target.x);
  };
  stage.addEventListener('pointerdown', start);
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', end);
  window.addEventListener('resize', () => { stageRect = null; }, { passive: true });
  // keyboard nudge for accessibility
  sun.addEventListener('keydown', e => {
    const step = 0.08; let h = false;
    if (e.key === 'ArrowLeft') { state.target.x -= step; h = true; }
    if (e.key === 'ArrowRight') { state.target.x += step; h = true; }
    if (e.key === 'ArrowUp') { state.target.y -= step; h = true; }
    if (e.key === 'ArrowDown') { state.target.y += step; h = true; }
    if (h) {
      state.dragging = true;
      state.target.x = clamp(state.target.x, -0.92, 0.92);
      state.target.y = clamp(state.target.y, -0.92, 0.92);
      e.preventDefault();
      if (reducedMotion) {
        state.sun.x = state.target.x; state.sun.y = state.target.y;
        renderOnce();
        state.dragging = false;
      } else {
        clearTimeout(sun._kt);
        sun._kt = setTimeout(() => {
          state.dragging = false;
          state.orbit = Math.atan2(state.target.y, state.target.x);
        }, 2500);
      }
    }
  });
}

/* --- controls --- */
function initControls() {
  const sym = document.getElementById('sym');
  const cpx = document.getElementById('cpx');
  const pal = document.getElementById('pal');
  const refr = document.getElementById('refracture');
  const apply = (reseed) => {
    const p = { ...state.params };
    if (sym) p.N = +sym.value;
    if (cpx) p.complexity = +cpx.value / 100;
    if (pal) p.palette = pal.value;
    p.name = 'Improvisation';
    p.label = 'A window fractured live at the bench — ' +
      p.N + '-fold, ' + PALETTES[p.palette].label.toLowerCase() + '.';
    if (reseed) p.seed = 'live-' + Math.floor(Math.random() * 1e9);
    loadWindow(p, true);
  };
  sym?.addEventListener('input', () => { syncLive(); });
  cpx?.addEventListener('input', () => { syncLive(); });
  const syncLive = () => {
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    if (sym) set('sym-val', sym.value + '-fold');
    if (cpx) set('cpx-val', cpx.value + '%');
  };
  sym?.addEventListener('change', () => apply(false));
  cpx?.addEventListener('change', () => apply(false));
  pal?.addEventListener('change', () => { const set = document.getElementById('pal-val'); if (set) set.textContent = PALETTES[pal.value].label; apply(false); });
  refr?.addEventListener('click', () => apply(true));
}

/* --- gallery of six curated windows --- */
function buildGallery() {
  const grid = document.getElementById('gallery-grid');
  if (!grid) return;
  PRESETS.forEach((preset, idx) => {
    const win = generateWindow(preset);
    const bossHex = JEWEL[win.boss] || JEWEL.gold;
    const fig = document.createElement('figure');
    fig.className = 'card';
    // tint each card's hover glow to its own boss jewel, rather than one
    // generic amber halo for every palette
    fig.style.setProperty('--glow-hi', lighten(bossHex, 0.55));
    fig.style.setProperty('--glow-mid', bossHex);
    fig.innerHTML =
      `<button class="card__btn" aria-label="Load ${preset.name} into the atelier">
         <span class="card__glow"></span>
         <svg class="card__glass" viewBox="-500 -500 1000 1000" aria-hidden="true">${glassMarkup(win)}</svg>
         <svg class="card__frame" viewBox="-500 -500 1000 1000" aria-hidden="true">${(() => { const f = frameMarkup(win); return `<g class="stone">${f.stone}</g><g class="lead">${f.lead}</g><g class="bevel">${f.bevel}</g>`; })()}</svg>
       </button>
       <figcaption>
         <span class="card__no">${String(idx + 1).padStart(2, '0')}</span>
         <span class="card__name">${preset.name}</span>
         <span class="card__label">${preset.label}</span>
       </figcaption>`;
    fig.querySelector('.card__btn').addEventListener('click', () => {
      loadWindow(preset, true);
      document.getElementById('atelier')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    });
    grid.appendChild(fig);
  });
}

/* Paint one frame from the current state.sun position — no easing, no
   drift. Shared by the animated loop and the reduced-motion direct-drag
   path, so both stay in sync with a single source of truth. */
function renderOnce() {
  // glow strengthens as the sun sits centre-behind the glass
  const centreDist = Math.hypot(state.sun.x, state.sun.y);
  state.glow = lerp(0.72, 1.12, 1 - clamp(centreDist / 1.1, 0, 1));

  lightfield.draw(state.sun.x, state.sun.y, state.glow);

  // move the sun handle
  const sun = document.getElementById('sun');
  // left/top are percentages of the window; a translate % would be of the sun itself
  if (sun) {
    sun.style.left = (50 + state.sun.x * 50).toFixed(2) + '%';
    sun.style.top = (50 + state.sun.y * 50).toFixed(2) + '%';
  }

  // floor pool falls opposite the sun; intensity tracks glow
  const floor = document.getElementById('floor');
  if (floor) {
    floor.style.setProperty('--px', (-state.sun.x * 26).toFixed(1) + '%');
    floor.style.setProperty('--pdepth', (state.sun.y * 6).toFixed(1) + '%');
    floor.style.setProperty('--pi', clamp(state.glow - 0.35, 0.25, 0.9).toFixed(3));
  }
}

/* --- master animation loop --- */
function loop(now) {
  if (!state.running) return;
  // ease sun toward target; drift when idle
  if (!state.dragging && !reducedMotion && !(now < state.holdUntil)) {
    state.orbit += 0.0016;
    const rr = 0.52;
    state.target.x = Math.cos(state.orbit) * rr;
    state.target.y = Math.sin(state.orbit * 0.8) * rr * 0.7 - 0.08;
  }
  const k = state.dragging ? 0.3 : 0.03;
  state.sun.x = lerp(state.sun.x, state.target.x, k);
  state.sun.y = lerp(state.sun.y, state.target.y, k);

  renderOnce();
  requestAnimationFrame(loop);
}

function start() {
  const canvas = document.getElementById('lightfield');
  lightfield = new Lightfield(canvas);
  document.getElementById('defs-glass').innerHTML = gradientDefs();

  loadWindow(state.params, !reducedMotion);
  initSun();
  initControls();
  buildGallery();

  let ro;
  if ('ResizeObserver' in window) {
    ro = new ResizeObserver(() => lightfield.resize());
    ro.observe(canvas);
  } else {
    window.addEventListener('resize', () => lightfield.resize());
  }

  // pause when the atelier scrolls fully out of view
  const atelier = document.getElementById('atelier');
  if ('IntersectionObserver' in window && atelier) {
    new IntersectionObserver(entries => {
      const vis = entries[0].isIntersecting;
      if (vis && !state.running && !document.hidden) { state.running = true; requestAnimationFrame(loop); }
      else if (!vis) { state.running = false; }
    }, { threshold: 0.01 }).observe(atelier);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) state.running = false;
    else if (!state.running) { state.running = true; requestAnimationFrame(loop); }
  });

  if (reducedMotion) {
    // one static, well-lit frame — the master loop never runs, but the
    // sun remains directly draggable via renderOnce() in initSun()/keydown.
    state.sun.x = state.target.x = -0.28;
    state.sun.y = state.target.y = -0.42;
    renderOnce();
  } else {
    requestAnimationFrame(loop);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
