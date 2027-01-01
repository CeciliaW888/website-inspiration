/* ==================================================================
   THE MERIDIAN — main.js
   One rAF loop drives: film grain + projector flicker, the beam and
   its dust, the academy leader on the screen, and the ticket tear.
   Everything else is CSS (bulbs, draw-on, hover) so the loop stays thin.
   ================================================================== */

import { makeRng, sunburst, arcRings, chevron, steppedRect, ziggurat, posterArt, tearLine } from './deco.js';

const NS = 'http://www.w3.org/2000/svg';
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ---------------------------------------------------------------- */
/*  SVG helpers                                                     */
/* ---------------------------------------------------------------- */

function mk(tag, attrs) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

/* Build a list of stroke descriptors into an <svg>, wire draw-on. */
function paint(svg, list, opts = {}) {
  const { stagger = 26, base = 0, drawn = false } = opts;
  const frag = document.createDocumentFragment();
  list.forEach((p, i) => {
    const el = mk('path', {
      d: p.d,
      fill: p.fill || 'none',
      stroke: p.stroke || 'currentColor',
      'stroke-width': p.sw ?? 1,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: p.o ?? 1,
    });
    el.setAttribute('data-draw', '');
    frag.appendChild(el);
    p._el = el;
  });
  svg.appendChild(frag);
  list.forEach((p, i) => {
    const el = p._el;
    let len = 0;
    try { len = el.getTotalLength(); } catch (e) { len = 400; }
    len = Math.ceil(len) + 1;
    el.style.setProperty('--len', len);
    el.style.setProperty('--d', (base + i * stagger) + 'ms');
    if (drawn || reduced) el.classList.add('drawn');
  });
  return list;
}

/* Reveal a group of drawable paths when its section enters view.
   The host keeps a `lit` class so that a resize-driven rebuild can
   restore the finished state instead of vanishing. */
const drawIO = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('lit');
    e.target.querySelectorAll('[data-draw]').forEach((p) => p.classList.add('drawn'));
    drawIO.unobserve(e.target);
  });
}, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });

/* Responsive ornaments: re-generate at real pixel size on resize so
   the linework never stretches. */
const responsive = [];
function ornament(svg, build, opts) {
  if (!svg) return;
  const host = svg.closest('.marquee, .screen-wrap, .stage, section') || svg;
  const entry = { svg, host, build, opts: opts || {} };
  responsive.push(entry);
  layoutOrnament(entry);
  drawIO.observe(host);
}
function layoutOrnament(entry) {
  const r = entry.svg.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width));
  const h = Math.max(1, Math.round(r.height));
  if (entry.w === w && entry.h === h) return;
  entry.w = w; entry.h = h;
  entry.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  entry.svg.setAttribute('preserveAspectRatio', 'none');
  entry.svg.textContent = '';
  paint(entry.svg, entry.build(w, h), { ...entry.opts, drawn: entry.host.classList.contains('lit') });
}

/* ---------------------------------------------------------------- */
/*  1. Facade — sunburst fan behind the marquee                     */
/* ---------------------------------------------------------------- */

ornament(document.querySelector('.fan'), (w, h) => {
  const rand = makeRng(1929);
  const cx = w / 2, cy = h * 1.02;
  const R = Math.hypot(w * 0.6, h) * 1.15;
  const out = [];
  sunburst({ cx, cy, r0: h * 0.06, r1: R, count: 41, from: -Math.PI * 0.995, to: -0.005, taper: 0.22, jitter: 0.03, rand })
    .forEach((d, i) => out.push({ d, sw: i % 3 === 0 ? 1.5 : 0.8, o: i % 3 === 0 ? 0.85 : 0.42 }));
  arcRings({ cx, cy, r0: h * 0.16, gap: h * 0.115, count: 5 })
    .forEach((d, i) => out.push({ d, sw: 1.1, o: 0.5 - i * 0.07 }));
  return out;
}, { stagger: 22 });

/* ---------------------------------------------------------------- */
/*  2. Marquee frame + bulbs                                         */
/* ---------------------------------------------------------------- */

ornament(document.querySelector('.marquee-frame'), (w, h) => {
  const s = clamp(Math.min(w, h) * 0.028, 6, 15);
  const out = [];
  out.push({ d: shift(steppedRect(w - 26, h - 26, s, 3), 13, 13), sw: 1.6, o: 0.95 });
  out.push({ d: shift(steppedRect(w - 52, h - 52, s * 0.62, 2), 26, 26), sw: 0.8, o: 0.5 });
  /* corner quarter-fans, drawn in place */
  const pad = Math.min(46, w * 0.09);
  [[pad, pad, 0, Math.PI / 2], [w - pad, pad, Math.PI / 2, Math.PI]].forEach(([cx, cy, a0, a1]) => {
    sunburst({ cx, cy, r0: 7, r1: Math.min(w, h) * 0.17, count: 7, from: a0, to: a1, taper: 0.05 })
      .forEach((d) => out.push({ d, sw: 0.75, o: 0.42 }));
  });
  /* the two horizontal hairlines that bracket the title */
  out.push({ d: `M${(w * 0.22).toFixed(1)} ${(h * 0.285).toFixed(1)}H${(w * 0.78).toFixed(1)}`, sw: 0.7, o: 0.3 });
  out.push({ d: `M${(w * 0.22).toFixed(1)} ${(h * 0.735).toFixed(1)}H${(w * 0.78).toFixed(1)}`, sw: 0.7, o: 0.3 });
  return out;
}, { stagger: 30 });

/* translate a path that was generated at origin. steppedRect() (the only
   thing this is ever called on) mixes an absolute M with absolute H/V
   commands for its long edges — a naive "shift just the M" leaves every
   H/V target in the old, unshifted frame, which snaps the outline back
   across the canvas and leaves a stray diagonal at the seam. Translate
   every absolute M/L (both axes) and H/V (their one axis) instead. */
function shift(d, dx, dy) {
  if (!dx && !dy) return d;
  return d.replace(/([MLHV])(-?[\d.]+)(?:[ ,](-?[\d.]+))?/g, (m, cmd, a, b) => {
    if (cmd === 'H') return `H${(+a + dx).toFixed(2)}`;
    if (cmd === 'V') return `V${(+a + dy).toFixed(2)}`;
    return `${cmd}${(+a + dx).toFixed(2)} ${(+b + dy).toFixed(2)}`;
  });
}

(function bulbs() {
  const host = document.querySelector('.bulbs');
  if (!host) return;
  const rand = makeRng(77);
  /* positions in px-inset space so the ring hugs the frame at every
     aspect ratio, not just wide ones */
  const IN = 6;
  const px = (f) => `calc(${IN}px + (100% - ${IN * 2}px) * ${f.toFixed(4)})`;
  const put = (fx, fy, i) => {
    const b = document.createElement('span');
    b.className = 'bulb';
    b.style.left = px(fx); b.style.top = px(fy);
    b.style.setProperty('--d', (-i * 0.11).toFixed(2) + 's');
    const r = rand();
    if (r < 0.055) b.className = 'bulb dead';
    else if (r < 0.16) b.className = 'bulb flick';
    host.appendChild(b);
  };
  const cols = 15, rows = 7;
  let i = 0;
  for (let c = 0; c < cols; c++) put(c / (cols - 1), 0, i++);
  for (let r = 1; r < rows - 1; r++) put(1, r / (rows - 1), i++);
  for (let c = cols - 1; c >= 0; c--) put(c / (cols - 1), 1, i++);
  for (let r = rows - 2; r >= 1; r--) put(0, r / (rows - 1), i++);
})();

/* ---------------------------------------------------------------- */
/*  3. Section rule, proscenium, seats, footer mark                  */
/* ---------------------------------------------------------------- */

ornament(document.querySelector('.rule'), (w, h) => {
  const y = h / 2, m = 42;
  return [
    { d: `M0 ${y}H${w / 2 - m}`, sw: 1, o: .8 },
    { d: `M${w / 2 + m} ${y}H${w}`, sw: 1, o: .8 },
    { d: `M${w / 2} ${y - 9}L${w / 2 + 13} ${y}L${w / 2} ${y + 9}L${w / 2 - 13} ${y}Z`, sw: 1.2, o: 1 },
    { d: chevron(w / 2 - m + 4, y, 32, 2, 5), sw: 1, o: .6 },
    { d: chevron(w / 2 + 4, y, 32, 2, 5), sw: 1, o: .6 },
  ];
}, { stagger: 90 });

ornament(document.querySelector('.proscenium'), (w, h) => {
  const out = [];
  const s = clamp(Math.min(w, h) * 0.02, 5, 12);
  out.push({ d: shift(steppedRect(w - 4, h - 4, s, 3), 2, 2), sw: 1.4, o: .8 });
  out.push({ d: shift(steppedRect(w - 22, h - 22, s * .6, 2), 9, 9), sw: .7, o: .4 });
  /* crown fan over the screen */
  sunburst({ cx: w / 2, cy: 6, r0: 10, r1: Math.min(h * .18, 90), count: 13, from: Math.PI * .12, to: Math.PI * .88, taper: .45 })
    .forEach((d) => out.push({ d, sw: .8, o: .45 }));
  /* drape lines down each side */
  const band = clamp(w * .045, 14, 46);
  for (let i = 0; i < 5; i++) {
    const x = 12 + band * (i / 4);
    out.push({ d: `M${x} ${h * .12}C${x - 3} ${h * .45} ${x + 3} ${h * .6} ${x} ${h * .9}`, sw: .7, o: .3 });
    out.push({ d: `M${w - x} ${h * .12}C${w - x + 3} ${h * .45} ${w - x - 3} ${h * .6} ${w - x} ${h * .9}`, sw: .7, o: .3 });
  }
  out.push({ d: chevron(w * .3, h - 12, w * .4, 8, 5), sw: 1, o: .5 });
  return out;
}, { stagger: 24 });

ornament(document.querySelector('.seats'), (w, h) => {
  const out = [];
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const n = 9 + r * 3;
    const y = h * (0.36 + r * 0.26);
    const cw = w / n;
    const bh = h * (0.3 - r * 0.04);
    for (let i = 0; i < n; i++) {
      const x = cw * i + cw * 0.12;
      const ww = cw * 0.76;
      out.push({
        d: `M${x.toFixed(1)} ${(y + bh).toFixed(1)}V${(y + bh * 0.34).toFixed(1)}Q${(x + ww / 2).toFixed(1)} ${(y - bh * 0.22).toFixed(1)} ${(x + ww).toFixed(1)} ${(y + bh * 0.34).toFixed(1)}V${(y + bh).toFixed(1)}`,
        sw: 1, o: 0.28 + r * 0.16, fill: '#0a0706',
      });
    }
  }
  return out;
}, { stagger: 6 });

/* the facts plaque — a small stepped-corner frame with a corner fan,
   the same module family as the proscenium and poster borders, so the
   one prose-and-list section in the house still reads as gilded */
ornament(document.querySelector('.facts-frame'), (w, h) => {
  const out = [];
  const s = clamp(Math.min(w, h) * 0.05, 4, 9);
  out.push({ d: shift(steppedRect(w - 3, h - 3, s, 2), 1.5, 1.5), sw: 1.2, o: .85 });
  sunburst({ cx: w, cy: 0, r0: 6, r1: Math.min(w, h) * 0.22, count: 6, from: Math.PI * .55, to: Math.PI, taper: .1 })
    .forEach((d) => out.push({ d, sw: .7, o: .4 }));
  return out;
}, { stagger: 45 });

(function footMark() {
  const svg = document.querySelector('.foot-mark svg');
  if (!svg) return;
  const out = [];
  sunburst({ cx: 60, cy: 34, r0: 5, r1: 30, count: 11, from: -Math.PI * .96, to: -Math.PI * .04, taper: .35 })
    .forEach((d) => out.push({ d, sw: .8, o: .7 }));
  out.push({ d: 'M6 36H114', sw: 1, o: .9 });
  paint(svg, out, { stagger: 40 });
  drawIO.observe(svg.closest('.foot'));
})();

/* ---------------------------------------------------------------- */
/*  4. Generative poster plates                                      */
/* ---------------------------------------------------------------- */

document.querySelectorAll('.poster').forEach((li, idx) => {
  const svg = li.querySelector('.poster-art');
  const seed = +li.dataset.seed || 1;
  paint(svg, posterArt(seed, 300, 420).map((p) => ({ d: p.d, sw: p.sw, o: p.op })), { stagger: 14, base: idx * 90 });
  drawIO.observe(li);
});

/* ---------------------------------------------------------------- */
/*  5. The ticket                                                    */
/* ---------------------------------------------------------------- */

const TW = 640, TH = 230, PERF = 208;
const ticketSvg = document.querySelector('.ticket');
let tearState = null;

(function buildTicket() {
  if (!ticketSvg) return;
  const rand = makeRng(1842);
  const jag = tearLine(PERF, TH, 22, rand);
  const jagStr = jag.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

  const defs = mk('defs', {});
  const cl = mk('clipPath', { id: 'tk-l' });
  cl.appendChild(mk('polygon', { points: `-40,-40 ${jagStr.split(' ')[0]} ${jagStr} -40,${TH + 40}` }));
  const cr = mk('clipPath', { id: 'tk-r' });
  cr.appendChild(mk('polygon', { points: `${TW + 40},-40 ${jagStr} ${TW + 40},${TH + 40}` }));
  defs.append(cl, cr);
  ticketSvg.appendChild(defs);

  const art = () => {
    const g = mk('g', {});
    const card = shift(steppedRect(TW - 16, TH - 16, 9, 2), 8, 8);
    g.appendChild(mk('path', { d: card, fill: '#150f0c', stroke: 'none' }));
    const add = (d, sw, o, fill) => g.appendChild(mk('path', { d, fill: fill || 'none', stroke: 'currentColor', 'stroke-width': sw, opacity: o, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    add(card, 1.5, .95);
    add(shift(steppedRect(TW - 40, TH - 40, 6, 2), 20, 20), .7, .45);
    add(chevron(258, 196, 340, 10, 5), .9, .5);
    sunburst({ cx: 424, cy: 150, r0: 14, r1: 92, count: 17, from: -Math.PI * .94, to: -Math.PI * .06, taper: .35 })
      .forEach((d) => add(d, .6, .22));
    /* stub ornament */
    sunburst({ cx: 104, cy: 175, r0: 8, r1: 52, count: 9, from: -Math.PI * .9, to: -Math.PI * .1, taper: .3 })
      .forEach((d) => add(d, .6, .3));
    add(`M104 40v12M104 62v10`, 1, .6);
    /* perforation */
    add(`M${PERF} 12V${TH - 12}`, 1, .55);
    for (let y = 20; y < TH - 14; y += 13) g.appendChild(mk('circle', { cx: PERF, cy: y, r: 1.5, fill: '#0d0a08' }));

    const txt = (x, y, str, size, family, ls, op, anchor, style) => {
      const t = mk('text', {
        x, y, 'font-size': size, 'font-family': family, fill: 'currentColor',
        'letter-spacing': ls, opacity: op, 'text-anchor': anchor || 'start',
      });
      if (style) t.setAttribute('font-style', style);
      t.textContent = str;
      g.appendChild(t);
    };
    txt(320, 74, 'The Meridian', 40, 'Limelight, Georgia, serif', '0', 1, 'middle');
    txt(320, 100, 'PICTURE PALACE · MCMXXIX', 10, 'Cormorant, Georgia, serif', '4.4', .8, 'middle');
    txt(320, 143, 'ADMIT ONE', 15, 'Cormorant, Georgia, serif', '9', .95, 'middle');
    txt(320, 172, 'STALLS · ROW F · SEAT 12', 11, 'Cormorant, Georgia, serif', '3.6', .7, 'middle');
    txt(104, 100, 'STUB', 11, 'Cormorant, Georgia, serif', '5', .8, 'middle');
    txt(104, 126, 'No. 001929', 13, 'Cormorant, Georgia, serif', '1.2', .95, 'middle');
    txt(104, 36, 'EVENING', 9, 'Cormorant, Georgia, serif', '3.4', .6, 'middle');
    txt(104, 212, 'TWO SHILLINGS', 8, 'Cormorant, Georgia, serif', '2.6', .5, 'middle');
    return g;
  };

  const gl = mk('g', { class: 'half', 'clip-path': 'url(#tk-l)' });
  gl.appendChild(art());
  const gr = mk('g', { class: 'half', 'clip-path': 'url(#tk-r)' });
  gr.appendChild(art());
  ticketSvg.append(gl, gr);

  const btn = document.getElementById('tear');
  const status = document.querySelector('.ticket-status');
  const halves = { l: gl, r: gr };
  let tornStatic = false; /* reduced-motion has no physics tearState to
    check truthiness against, so it needs its own flag or the ticket can
    never be reset back to whole */

  function reset() {
    tearState = null;
    tornStatic = false;
    gl.setAttribute('transform', '');
    gr.setAttribute('transform', '');
    btn.textContent = 'Tear the ticket';
    status.textContent = '';
    ticketSvg.style.cursor = 'pointer';
  }

  function tear() {
    if (reduced) {
      if (tornStatic) { reset(); return; }
      tornStatic = true;
      gl.setAttribute('transform', 'translate(-34 11) rotate(-6.5 104 115)');
      gr.setAttribute('transform', 'translate(42 18) rotate(8 424 115)');
    } else {
      if (tearState) { reset(); return; }
      /* a snap, then a damped settle — torn paper, not a catapult */
      tearState = {
        halves,
        l: { x: 0, y: 0, r: 0, vx: -6.5, vy: -2.2, vr: -1.7, tx: -34, ty: 11, tr: -6.5, cx: 104, cy: 115 },
        r: { x: 0, y: 0, r: 0, vx: 7.8, vy: -3.0, vr: 2.3, tx: 42, ty: 18, tr: 8, cx: 424, cy: 115 },
        t: 0,
      };
    }
    btn.textContent = 'Print another';
    status.textContent = 'Torn at eight forty-one. Row F, seat twelve — the stub is yours.';
  }

  btn.addEventListener('click', tear);
  ticketSvg.addEventListener('click', tear);
  ticketSvg.style.cursor = 'pointer';
})();

/* ---------------------------------------------------------------- */
/*  6. House lights                                                  */
/* ---------------------------------------------------------------- */

const switchBtn = document.getElementById('switch');
const stage = document.querySelector('.stage');
let dimTarget = 0;      /* 0 = house lights up, 1 = down */
let dim = 0;            /* eased */
let showT = 0;          /* seconds since the arc struck */
let autoDimmed = false;
let userTouched = false;

function setLights(down) {
  dimTarget = down ? 1 : 0;
  root.classList.toggle('dimmed', down);
  switchBtn.setAttribute('aria-pressed', String(down));
  if (down) showT = 0;
}

switchBtn.addEventListener('click', () => {
  userTouched = true;
  const down = dimTarget < 0.5;
  setLights(down);
  if (down && stage) {
    const r = stage.getBoundingClientRect();
    if (r.top > innerHeight * 0.6 || r.bottom < innerHeight * 0.4) {
      stage.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    }
  }
});

/* The house dims itself when you take your seat. */
let stageVisible = 0;
if (stage) {
  new IntersectionObserver((es) => {
    es.forEach((e) => {
      stageVisible = e.intersectionRatio;
      if (!userTouched) {
        /* dim when you are seated, raise them again as you leave */
        if (e.intersectionRatio > 0.55 && dimTarget < 0.5) { autoDimmed = true; setLights(true); }
        else if (autoDimmed && e.intersectionRatio < 0.25 && dimTarget > 0.5) { setLights(false); }
      }
    });
  }, { threshold: [0, 0.12, 0.25, 0.4, 0.55, 0.75, 0.95] }).observe(stage);
}

/* ---------------------------------------------------------------- */
/*  7. Canvas layer — grain, beam, leader                            */
/* ---------------------------------------------------------------- */

const DPR = Math.min(2, devicePixelRatio || 1);

/* --- film grain: four pre-rendered noise tiles, cycled ----------- */
const grainCv = document.getElementById('grain');
const gctx = grainCv.getContext('2d', { alpha: true });
const TILE = 128;
const patterns = [];
let gw = 0, gh = 0;

(function buildGrain() {
  for (let k = 0; k < 4; k++) {
    const c = document.createElement('canvas');
    c.width = c.height = TILE;
    const x = c.getContext('2d');
    const img = x.createImageData(TILE, TILE);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 118 + (Math.random() * 150 - 75);
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 46 + Math.random() * 52;
    }
    x.putImageData(img, 0, 0);
    patterns.push(gctx.createPattern(c, 'repeat'));
  }
})();

function sizeGrain() {
  gw = innerWidth; gh = innerHeight;
  grainCv.width = gw; grainCv.height = gh;
}

let grainClock = 0, grainIdx = 0, grainOx = 0, grainOy = 0;
function drawGrain(dt, t) {
  grainClock += dt;
  /* reduced motion: hold on one still tile rather than cycling — the grain
     stays as texture but stops being a 60fps flicker */
  if (grainClock > 0.055 && !reduced) {
    grainClock = 0;
    grainIdx = (grainIdx + 1) & 3;
    grainOx = Math.random() * TILE | 0;
    grainOy = Math.random() * TILE | 0;
  }
  gctx.clearRect(0, 0, gw, gh);
  gctx.save();
  gctx.translate(-grainOx, -grainOy);
  gctx.fillStyle = patterns[grainIdx];
  gctx.globalAlpha = 0.9;
  gctx.fillRect(0, 0, gw + TILE, gh + TILE);
  gctx.restore();
  /* projector flicker — a breathing warm wash over everything */
  if (!reduced) {
    const f = flicker(t);
    gctx.globalAlpha = 0.05 + f * 0.06 + dim * 0.03;
    gctx.fillStyle = '#f5e6bd';
    gctx.fillRect(0, 0, gw, gh);
    gctx.globalAlpha = 1;
  }
}

function flicker(t) {
  return (Math.sin(t * 11.3) * 0.5 + Math.sin(t * 27.7) * 0.3 + Math.sin(t * 3.9) * 0.2) * 0.5 + 0.5;
}

/* --- the beam ---------------------------------------------------- */
const beamCv = document.querySelector('.beam');
const bctx = beamCv ? beamCv.getContext('2d') : null;
let bw = 0, bh = 0;
let port = { x: 0, y: 0 }, target = { x0: 0, x1: 0, y: 0 };
const motes = [];
for (let i = 0; i < 90; i++) motes.push({ u: Math.random(), v: Math.random() * 2 - 1, s: 0.02 + Math.random() * 0.08, p: Math.random() * Math.PI * 2, r: 0.5 + Math.random() * 1.3 });

function sizeBeam() {
  if (!beamCv || !stage) return;
  const r = stage.getBoundingClientRect();
  bw = Math.round(r.width); bh = Math.round(r.height);
  beamCv.width = Math.round(bw * DPR); beamCv.height = Math.round(bh * DPR);
  bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const booth = stage.querySelector('.booth');
  const screen = stage.querySelector('.screen');
  if (booth && screen) {
    const b = booth.getBoundingClientRect(), s = screen.getBoundingClientRect();
    port.x = b.left - r.left + b.width / 2;
    port.y = b.top - r.top + b.height * 0.88;
    /* the cone terminates on the screen plane, so it lands rather than
       being sliced off by the screen's own opaque surface */
    target.x0 = s.left - r.left;
    target.x1 = s.right - r.left;
    target.y = s.top - r.top + 3;
  }
}

const PORT_HALF = 13;

function drawBeam(t) {
  if (!bctx) return;
  bctx.clearRect(0, 0, bw, bh);
  if (dim < 0.02) return;
  /* reduced motion: the beam still lands (it's a light switch, not an
     animation) but it stops breathing and the dust stops drifting */
  const a = dim * (reduced ? 0.87 : 0.74 + flicker(t) * 0.26);
  const px = port.x, py = port.y;
  const p0 = { x: target.x0 - 4, y: target.y };
  const p1 = { x: target.x1 + 4, y: target.y };
  bctx.save();
  bctx.beginPath();
  bctx.moveTo(px - PORT_HALF, py);
  bctx.lineTo(px + PORT_HALF, py);
  bctx.lineTo(p1.x, p1.y);
  bctx.lineTo(p0.x, p0.y);
  bctx.closePath();
  bctx.clip();

  bctx.globalCompositeOperation = 'lighter';
  /* three nested cones fake a soft-edged volume */
  const mid = (p0.x + p1.x) / 2;
  for (let s = 0; s < 3; s++) {
    const k = 1 - s * 0.3;                    /* narrowing */
    const g = bctx.createLinearGradient(px, py, mid, p1.y);
    const amp = [0.15, 0.12, 0.10][s] * a;
    g.addColorStop(0, `rgba(250,241,215,${amp})`);
    g.addColorStop(0.5, `rgba(238,222,182,${amp * 0.78})`);
    g.addColorStop(1, `rgba(220,198,150,${amp * 0.52})`);
    bctx.fillStyle = g;
    bctx.beginPath();
    bctx.moveTo(px - PORT_HALF * k, py);
    bctx.lineTo(px + PORT_HALF * k, py);
    bctx.lineTo(mid + (p1.x - mid) * k, p1.y);
    bctx.lineTo(mid - (mid - p0.x) * k, p1.y);
    bctx.closePath();
    bctx.fill();
  }
  /* the bloom where the beam lands */
  const bl = bctx.createRadialGradient(mid, p1.y, 2, mid, p1.y, (p1.x - p0.x) * 0.6);
  bl.addColorStop(0, `rgba(255,246,222,${0.11 * a})`);
  bl.addColorStop(1, 'rgba(255,246,222,0)');
  bctx.fillStyle = bl;
  bctx.fillRect(0, 0, bw, bh);

  /* dust in the beam */
  bctx.fillStyle = `rgba(255,245,220,${0.5 * a})`;
  for (let i = 0; i < motes.length; i++) {
    const m = motes[i];
    if (!reduced) {
      m.u += m.s * 0.0016;
      if (m.u > 1) m.u -= 1;
    }
    const drift = reduced ? 0 : Math.sin(t * 0.35 + m.p) * 0.22;
    const u = m.u;
    const cx = px + (((p0.x + p1.x) / 2) - px) * u;
    const halfW = PORT_HALF + (((p1.x - p0.x) / 2) - PORT_HALF) * u;
    const y = py + (p1.y - py) * u;
    const x = cx + (m.v + drift) * halfW;
    bctx.globalAlpha = (0.25 + 0.75 * Math.sin(u * Math.PI)) * a;
    bctx.beginPath();
    bctx.arc(x, y, m.r, 0, 6.283);
    bctx.fill();
  }
  bctx.globalAlpha = 1;

  /* grain, but denser inside the beam */
  bctx.globalCompositeOperation = 'overlay';
  bctx.translate(-grainOx, -grainOy);
  bctx.fillStyle = patterns[(grainIdx + 2) & 3];
  bctx.globalAlpha = 0.42 * a;
  bctx.fillRect(0, 0, bw + TILE, bh + TILE);
  bctx.restore();

  /* feather the last few pixels so the beam lands rather than stops */
  bctx.save();
  bctx.globalCompositeOperation = 'destination-out';
  const fade = bctx.createLinearGradient(0, target.y - 26, 0, target.y + 1);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,.85)');
  bctx.fillStyle = fade;
  bctx.fillRect(0, target.y - 26, bw, 28);
  bctx.restore();
  bctx.globalCompositeOperation = 'source-over';
  bctx.globalAlpha = 1;
}

/* --- the academy leader on the screen ---------------------------- */
const leadCv = document.querySelector('.leader');
const lctx = leadCv ? leadCv.getContext('2d') : null;
let lw = 0, lh = 0;
let fontsReady = false;
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fontsReady = true; });

function sizeLeader() {
  if (!leadCv) return;
  const r = leadCv.getBoundingClientRect();
  lw = Math.max(1, Math.round(r.width)); lh = Math.max(1, Math.round(r.height));
  leadCv.width = Math.round(lw * DPR); leadCv.height = Math.round(lh * DPR);
  lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

const COUNT_START = 0.55, COUNT_STEP = 0.85, COUNT_N = 7; /* 8 down to 2 */
const TITLE_AT = COUNT_START + COUNT_STEP * COUNT_N + 0.35;

function drawLeader(t) {
  if (!lctx) return;
  lctx.clearRect(0, 0, lw, lh);
  if (dim < 0.02) return;
  const lit = dim;
  const f = reduced ? 1 : 0.88 + flicker(t * 1.7) * 0.12;
  const cx = lw / 2, cy = lh / 2;
  const R = Math.min(lw, lh) * 0.34;
  const tt = reduced ? TITLE_AT + 1 : showT;

  /* film base */
  lctx.globalAlpha = lit;
  lctx.fillStyle = '#100b08';
  lctx.fillRect(0, 0, lw, lh);
  const vg = lctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, Math.max(lw, lh) * 0.7);
  vg.addColorStop(0, `rgba(70,56,36,${0.55 * f})`);
  vg.addColorStop(1, 'rgba(8,6,4,0)');
  lctx.fillStyle = vg;
  lctx.fillRect(0, 0, lw, lh);

  if (tt >= COUNT_START && tt < TITLE_AT - 0.2) {
    const k = (tt - COUNT_START) / COUNT_STEP;
    const idx = Math.min(COUNT_N - 1, Math.floor(k));
    const frac = k - idx;
    const num = 8 - idx;

    /* rotating sweep — one revolution per number, always reaching the
       corners so it reads as a wipe rather than a stray wedge */
    lctx.save();
    lctx.beginPath();
    lctx.moveTo(cx, cy);
    lctx.arc(cx, cy, Math.hypot(lw, lh), -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    lctx.closePath();
    lctx.fillStyle = `rgba(239,227,194,${0.04 * f * lit})`;
    lctx.fill();
    lctx.restore();

    /* the leader target: circle + crosshair */
    lctx.strokeStyle = `rgba(201,164,74,${0.75 * f * lit})`;
    lctx.lineWidth = 1.2;
    lctx.beginPath(); lctx.arc(cx, cy, R, 0, 6.283); lctx.stroke();
    lctx.globalAlpha = lit * 0.5;
    lctx.beginPath(); lctx.arc(cx, cy, R * 1.28, 0, 6.283); lctx.stroke();
    lctx.beginPath();
    lctx.moveTo(cx - R * 1.7, cy); lctx.lineTo(cx + R * 1.7, cy);
    lctx.moveTo(cx, cy - R * 1.7); lctx.lineTo(cx, cy + R * 1.7);
    lctx.stroke();
    lctx.globalAlpha = lit;

    /* sweep hand */
    const ang = -Math.PI / 2 + frac * Math.PI * 2;
    lctx.strokeStyle = `rgba(239,227,194,${0.85 * f * lit})`;
    lctx.lineWidth = 1.6;
    lctx.beginPath(); lctx.moveTo(cx, cy);
    lctx.lineTo(cx + Math.cos(ang) * R * 1.28, cy + Math.sin(ang) * R * 1.28);
    lctx.stroke();

    /* the numeral */
    const size = R * 1.15;
    lctx.font = `600 ${size}px Cormorant, Georgia, serif`;
    lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
    lctx.fillStyle = `rgba(239,227,194,${0.94 * f * lit})`;
    lctx.fillText(String(num), cx, cy + size * 0.03);

    /* cue dot, top right, for the last fifth of each number */
    if (frac > 0.8) {
      lctx.beginPath();
      lctx.arc(lw - lw * 0.075, lh * 0.13, Math.min(lw, lh) * 0.028, 0, 6.283);
      lctx.fillStyle = `rgba(255,248,226,${0.8 * lit})`;
      lctx.fill();
    }
  } else if (tt >= TITLE_AT) {
    const k = clamp((tt - TITLE_AT) / 1.4, 0, 1);
    const e = 1 - Math.pow(1 - k, 3);
    lctx.globalAlpha = lit * e;
    /* fan behind the title */
    lctx.strokeStyle = `rgba(201,164,74,${0.4 * f})`;
    lctx.lineWidth = 0.9;
    const fy = lh * 0.92;
    for (let i = 0; i <= 22; i++) {
      const a = -Math.PI * 0.97 + (Math.PI * 0.94) * (i / 22);
      const edge = Math.abs(i / 22 * 2 - 1);
      const len = Math.max(lw, lh) * (0.95 - 0.35 * edge * edge) * (0.6 + 0.4 * e);
      lctx.beginPath();
      lctx.moveTo(cx + Math.cos(a) * lh * 0.08, fy + Math.sin(a) * lh * 0.08);
      lctx.lineTo(cx + Math.cos(a) * len, fy + Math.sin(a) * len);
      lctx.stroke();
    }
    lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
    const s1 = Math.max(9, Math.min(lw, lh) * 0.052);
    lctx.font = `600 ${s1}px Cormorant, Georgia, serif`;
    lctx.fillStyle = `rgba(201,164,74,${0.9 * f})`;
    lctx.letterSpacing = (s1 * 0.3).toFixed(1) + 'px';
    lctx.fillText('THE MERIDIAN PRESENTS', cx, lh * 0.30);
    lctx.letterSpacing = '0px';
    const s2 = Math.min(lw * 0.105, lh * 0.20);
    lctx.font = `${s2}px ${fontsReady ? 'Limelight, ' : ''}Georgia, serif`;
    lctx.fillStyle = `rgba(243,233,205,${0.96 * f})`;
    lctx.fillText('The Gilded Hour', cx, lh * 0.48);
    lctx.strokeStyle = `rgba(201,164,74,${0.7 * f})`;
    lctx.lineWidth = 1;
    lctx.beginPath();
    lctx.moveTo(cx - lw * 0.14, lh * 0.62); lctx.lineTo(cx + lw * 0.14, lh * 0.62);
    lctx.stroke();
    const s3 = Math.max(8, Math.min(lw, lh) * 0.042);
    lctx.font = `400 ${s3}px Cormorant, Georgia, serif`;
    lctx.letterSpacing = (s3 * 0.22).toFixed(1) + 'px';
    lctx.fillStyle = `rgba(239,227,194,${0.6 * f})`;
    lctx.fillText('1931 · 94 MINUTES', cx, lh * 0.72);
    lctx.letterSpacing = '0px';
  }

  /* scratches and dirt on the print */
  if (!reduced) {
    lctx.globalAlpha = lit;
    lctx.strokeStyle = 'rgba(255,246,222,0.20)';
    lctx.lineWidth = 0.8;
    for (let i = 0; i < 2; i++) {
      const seedy = Math.sin(Math.floor(t * 7) * 91.7 + i * 13.3);
      if (seedy > 0.35) {
        const x = (Math.abs(Math.sin(Math.floor(t * 7) * 31.1 + i)) * lw);
        lctx.beginPath();
        lctx.moveTo(x, lh * (0.1 + i * 0.3));
        lctx.lineTo(x + 1.5, lh * (0.5 + i * 0.35));
        lctx.stroke();
      }
    }
    lctx.globalAlpha = 1;
  }
  lctx.globalAlpha = 1;
}

/* ---------------------------------------------------------------- */
/*  8. Resize + the single loop                                      */
/* ---------------------------------------------------------------- */

let resizeRaf = 0;
function onResize() {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    sizeGrain(); sizeBeam(); sizeLeader();
    responsive.forEach(layoutOrnament);
  });
}
addEventListener('resize', onResize, { passive: true });
addEventListener('orientationchange', onResize, { passive: true });
sizeGrain(); sizeBeam(); sizeLeader();
/* fonts change the marquee's height — re-measure once they land */
if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize);
setTimeout(onResize, 350);
setTimeout(onResize, 1400);
drawIO.observe(document.querySelector('.facade'));

let last = performance.now();
let running = true;

function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;

  /* ease the house lights */
  dim += (dimTarget - dim) * clamp(dt * 2.6, 0, 1);
  if (dimTarget > 0.5) showT += dt;

  drawGrain(dt, t);
  if (stageVisible > 0.01) { drawBeam(t); drawLeader(t); }

  /* ticket physics */
  if (tearState) {
    tearState.t += dt;
    const k = Math.min(1, dt * 60);
    ['l', 'r'].forEach((side) => {
      const p = tearState[side];
      /* damped spring toward the resting offset */
      p.vx += (p.tx - p.x) * 0.11 * k; p.vx *= Math.pow(0.87, k);
      p.vy += (p.ty - p.y) * 0.11 * k; p.vy *= Math.pow(0.87, k);
      p.vr += (p.tr - p.r) * 0.11 * k; p.vr *= Math.pow(0.87, k);
      p.x += p.vx * k; p.y += p.vy * k; p.r += p.vr * k;
      tearState.halves[side].setAttribute('transform',
        `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.r.toFixed(2)} ${p.cx} ${p.cy})`);
    });
    if (tearState.t > 2.6) tearState = null;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { running = false; }
  else if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
});
