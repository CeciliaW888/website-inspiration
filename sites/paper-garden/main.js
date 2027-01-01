/* =========================================================================
   Paper Garden — main.js
   Cut-paper botanical world. All visuals are hand-authored SVG.

   Modules:
     · scene assembly (hills, clouds, sun rays, butterflies, beds)
     · hand-rolled path-parameter morph (blooming)
     · scroll engine (pinned horizontal on desktop, vertical on mobile)
     · one consolidated rAF loop (sun arc, drift, butterflies, sway, tweens)
     · plant-a-seed interaction (L-system stem + procedural flower)
   ========================================================================= */

const SVGNS = 'http://www.w3.org/2000/svg';
const doc = document;
const root = doc.documentElement;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Flip the hidden-until-revealed CSS states on only once we know JS is here
// to bring them back — keeps the page fully readable if this script never runs.
root.classList.add('js-anim');

/* ---------- tiny helpers -------------------------------------------------- */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

function el(tag, attrs, kids) {
  const n = doc.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (kids) for (const c of kids) n.appendChild(c);
  return n;
}

/* ---------- shared animation clock --------------------------------------- */
const tweens = [];         // active one-shot tweens {t0,dur,fn,onDone}
const sways = [];          // persistent swaying plant groups (all — driven by the rAF loop)
const plantedSways = [];   // subset of `sways` belonging to seed-bed flowers, so
                            // "Clear the bed" only removes those, not the decorative
                            // about-panel plants that share the same animation array.
let clock = 0;             // seconds

function tween(dur, fn, onDone) {
  tweens.push({ t: 0, dur, fn, onDone });
}

/* =========================================================================
   1 · PAPER SHAPE GENERATORS
   ========================================================================= */

// A rolling hill silhouette across `w`, undulating with a few sine bumps.
function hillPath(w, h, base, bumps, seed) {
  let d = `M0 ${h} L0 ${base}`;
  const step = w / 60;
  for (let x = 0; x <= w; x += step) {
    let y = base;
    for (let b = 0; b < bumps.length; b++) {
      const p = bumps[b];
      y -= Math.sin((x / w) * Math.PI * p.f + p.ph + seed) * p.a * 0.5 + p.a * 0.5;
    }
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L${w} ${h} Z`;
  return d;
}

function buildHills() {
  const specs = [
    { sel: '.hills-far', fills: ['#cdddbd', '#c1d4ad'], base: 300, seed: 0.4 },
    { sel: '.hills-mid', fills: ['#b7c9a8', '#a9bd98'], base: 340, seed: 1.7 },
    { sel: '.hills-near', fills: ['#a6bd94', '#98b184'], base: 300, seed: 3.1 },
  ];
  for (const s of specs) {
    const svg = doc.querySelector(s.sel);
    if (!svg) continue;
    const W = 2400, H = 520;
    const bumpsA = [
      { f: 2.2, a: 120, ph: s.seed }, { f: 5.1, a: 46, ph: s.seed * 2 }, { f: 8.3, a: 20, ph: s.seed * 3 },
    ];
    const bumpsB = [
      { f: 1.6, a: 150, ph: s.seed + 1 }, { f: 3.7, a: 60, ph: s.seed * 1.5 }, { f: 7.0, a: 24, ph: s.seed },
    ];
    svg.appendChild(el('path', { d: hillPath(W, H, s.base + 30, bumpsB, s.seed + 2), fill: s.fills[1], filter: 'url(#paper-lift-lg)', opacity: '0.9' }));
    svg.appendChild(el('path', { d: hillPath(W, H, s.base, bumpsA, s.seed), fill: s.fills[0], filter: 'url(#paper-lift)' }));
    // a couple of paper trees / bushes on the near ridge
    if (s.sel === '.hills-near') {
      for (let i = 0; i < 7; i++) {
        const x = 140 + i * 320 + rand(-40, 40);
        svg.appendChild(bush(x, s.base - rand(-6, 24), rand(0.7, 1.15)));
      }
    }
  }
}

function bush(x, y, sc) {
  const g = el('g', { transform: `translate(${x} ${y}) scale(${sc})`, filter: 'url(#paper-lift-sm)' });
  g.appendChild(el('rect', { x: -4, y: -20, width: 8, height: 44, rx: 3, fill: '#6d5a3f' }));
  const crown = '#8ea877';
  g.appendChild(el('ellipse', { cx: 0, cy: -46, rx: 34, ry: 30, fill: crown }));
  g.appendChild(el('ellipse', { cx: -22, cy: -30, rx: 24, ry: 22, fill: '#9db785' }));
  g.appendChild(el('ellipse', { cx: 22, cy: -32, rx: 22, ry: 21, fill: '#84a06d' }));
  g.appendChild(el('ellipse', { cx: -8, cy: -58, rx: 20, ry: 18, fill: '#a7c08f' }));
  return g;
}

// Paper cloud: overlapping rounded lumps.
function cloud(scale, tint) {
  const g = el('g', { transform: `scale(${scale})` });
  const inner = el('g', { filter: 'url(#paper-lift)' });
  const c = tint || '#ffffff';
  const parts = [
    [0, 24, 46, 26], [40, 16, 40, 30], [82, 26, 38, 24], [-38, 26, 36, 22], [22, 6, 34, 30],
  ];
  for (const [cx, cy, rx, ry] of parts) inner.appendChild(el('ellipse', { cx, cy, rx, ry, fill: c }));
  inner.appendChild(el('ellipse', { cx: 60, cy: 30, rx: 60, ry: 16, fill: '#eef4f0' }));
  g.appendChild(inner);
  return g;
}

function buildClouds() {
  const host = doc.querySelector('.clouds');
  if (!host) return;
  const defs = [
    { x: 6, y: 8, s: 1.15, t: '#ffffff' },
    { x: 34, y: 30, s: 0.8, t: '#f4f8fb' },
    { x: 62, y: 12, s: 1.0, t: '#ffffff' },
    { x: 86, y: 34, s: 0.7, t: '#eef4f8' },
  ];
  for (const d of defs) {
    const wrap = doc.createElement('div');
    wrap.className = 'cloud';
    wrap.style.cssText = `position:absolute;left:${d.x}%;top:${d.y}%;`;
    wrap.dataset.speed = (0.4 + d.s * 0.5).toFixed(2);
    const svg = el('svg', { viewBox: '-70 -10 220 80', width: 220 * d.s, height: 80 * d.s });
    svg.style.overflow = 'visible';
    svg.appendChild(cloud(1, d.t));
    wrap.appendChild(svg);
    host.appendChild(wrap);
  }
}

function buildSunRays() {
  const g = doc.querySelector('.sun-rays');
  if (!g) return;
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r0 = 62, r1 = 92;
    const x0 = 120 + Math.cos(a) * r0, y0 = 120 + Math.sin(a) * r0;
    const x1 = 120 + Math.cos(a) * r1, y1 = 120 + Math.sin(a) * r1;
    const wx = Math.cos(a + Math.PI / 2) * 7, wy = Math.sin(a + Math.PI / 2) * 7;
    g.appendChild(el('path', {
      d: `M${(x0 - wx).toFixed(1)} ${(y0 - wy).toFixed(1)} L${x1.toFixed(1)} ${y1.toFixed(1)} L${(x0 + wx).toFixed(1)} ${(y0 + wy).toFixed(1)} Z`,
    }));
  }
}

/* ---------- FLOWER: hand-rolled morph bloom ------------------------------- */
// Petal as a teardrop from origin up to (0,-len). Morph by interpolating
// len / width / spread-angle between bud (t=0) and open (t=1).
function petalPath(len, wid) {
  const c1 = len * 0.34, c2 = len * 0.84;
  return `M0 0 C ${-wid} ${-c1} ${-wid} ${-c2} 0 ${-len} C ${wid} ${-c2} ${wid} ${-c1} 0 0 Z`;
}

function makeFlower(opts) {
  const n = opts.petals;
  const size = opts.size || 1;
  const hueA = opts.hueA, hueB = opts.hueB, coreHue = opts.core;
  const g = el('g', { class: 'flower' });
  const scaleG = el('g', { transform: `scale(${size})` });
  g.appendChild(scaleG);

  const outerLen = rand(48, 58), innerLen = outerLen * 0.62;
  const petals = [];
  // back layer
  const backG = el('g', { filter: 'url(#paper-lift-sm)' });
  const frontG = el('g', {});
  scaleG.appendChild(backG);
  scaleG.appendChild(frontG);

  for (let i = 0; i < n; i++) {
    const openA = (i / n) * 360;
    const p = el('path', { fill: `hsl(${hueA} 46% ${lerp(80, 72, i / n)}%)` });
    backG.appendChild(p);
    petals.push({ p, openA, len: outerLen, wid: outerLen * 0.42 });
  }
  const innerN = Math.max(3, n - 1);
  const innerPetals = [];
  for (let i = 0; i < innerN; i++) {
    const openA = (i / innerN) * 360 + 24;
    const p = el('path', { fill: `hsl(${hueB} 48% 78%)` });
    frontG.appendChild(p);
    innerPetals.push({ p, openA, len: innerLen, wid: innerLen * 0.5 });
  }
  const core = el('circle', { r: 1, fill: `hsl(${coreHue} 60% 60%)`, filter: 'url(#paper-lift-sm)' });
  const coreDots = el('g', {});
  scaleG.appendChild(core);
  scaleG.appendChild(coreDots);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    coreDots.appendChild(el('circle', { cx: Math.cos(a) * 5, cy: Math.sin(a) * 5, r: 1.6, fill: `hsl(${coreHue} 62% 74%)` }));
  }

  function setBloom(t) {
    const e = easeOut(clamp(t, 0, 1));
    for (const pt of petals) {
      const len = lerp(9, pt.len, e);
      const wid = lerp(3, pt.wid, e);
      pt.p.setAttribute('d', petalPath(len, wid));
      pt.p.setAttribute('transform', `rotate(${lerp(pt.openA * 0.1, pt.openA, e).toFixed(2)})`);
    }
    for (const pt of innerPetals) {
      const len = lerp(6, pt.len, e);
      const wid = lerp(2.4, pt.wid, e);
      pt.p.setAttribute('d', petalPath(len, wid));
      pt.p.setAttribute('transform', `rotate(${lerp(pt.openA * 0.1, pt.openA, e).toFixed(2)})`);
    }
    core.setAttribute('r', lerp(3, 11, e).toFixed(2));
    coreDots.setAttribute('opacity', clamp((e - 0.5) * 2, 0, 1).toFixed(2));
    coreDots.setAttribute('transform', `scale(${lerp(0.2, 1, e).toFixed(2)})`);
  }
  setBloom(0);
  return { g, setBloom };
}

// simple curved stem with two leaves for the seasonal beds
function simpleStem(h) {
  const g = el('g', {});
  const sway = rand(-14, 14);
  const d = `M0 0 C ${sway * 0.5} ${-h * 0.4} ${sway} ${-h * 0.7} 0 ${-h}`;
  g.appendChild(el('path', { d, fill: 'none', stroke: '#4a6042', 'stroke-width': 5, 'stroke-linecap': 'round', filter: 'url(#paper-lift-sm)' }));
  g.appendChild(leaf(-4, -h * 0.42, -38, 0.9));
  g.appendChild(leaf(4, -h * 0.62, 40, 1.05));
  return g;
}

function leaf(x, y, ang, sc) {
  const g = el('g', { transform: `translate(${x} ${y}) rotate(${ang}) scale(${sc})` });
  g.appendChild(el('path', {
    d: 'M0 0 C 10 -6 24 -6 34 2 C 24 10 10 10 0 0 Z',
    fill: '#8aa473', filter: 'url(#paper-lift-sm)',
  }));
  g.appendChild(el('path', { d: 'M2 1 C 14 0 24 1 32 2', fill: 'none', stroke: '#6f8a5b', 'stroke-width': 1.3 }));
  return g;
}

/* ---------- L-SYSTEM stem (for planted flowers) --------------------------- */
// axiom F, one rewrite → a trunk with two leaf branches. Turtle interprets.
function lsystemStem(height) {
  const rules = { F: 'F[+L]F[-L]F' };
  let s = 'F';
  s = s.replace(/F/g, () => rules.F); // single rewrite
  const seg = height / 5;            // 5 F's after rewrite
  const state = { x: 0, y: 0, a: -90 + rand(-6, 6) };
  const stack = [];
  let d = `M0 0`;
  const leaves = [];
  const drift = rand(-8, 8);
  for (const ch of s) {
    if (ch === 'F') {
      state.a += drift * 0.12;
      const nx = state.x + Math.cos(state.a * Math.PI / 180) * seg;
      const ny = state.y + Math.sin(state.a * Math.PI / 180) * seg;
      d += ` L${nx.toFixed(1)} ${ny.toFixed(1)}`;
      state.x = nx; state.y = ny;
    } else if (ch === '+') state.a += rand(24, 36);
    else if (ch === '-') state.a -= rand(24, 36);
    else if (ch === '[') stack.push({ ...state });
    else if (ch === ']') { const p = stack.pop(); state.x = p.x; state.y = p.y; state.a = p.a; }
    else if (ch === 'L') leaves.push({ x: state.x, y: state.y, a: state.a });
  }
  return { d, top: { x: state.x, y: state.y }, leaves };
}

/* =========================================================================
   2 · BUTTERFLIES — Catmull-Rom flight with banking
   ========================================================================= */
function catmull(pts, t) {
  const n = pts.length;
  const f = t * n;
  const i = Math.floor(f);
  const lt = f - i;
  const p0 = pts[(i - 1 + n) % n], p1 = pts[i % n], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
  const t2 = lt * lt, t3 = t2 * lt;
  const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * lt + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  const y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * lt + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
  return { x, y };
}

function makeButterfly(hue) {
  const g = el('g', {});
  const wingL = el('g', {});
  const wingR = el('g', {});
  const wingPath = (mx) => `M0 0 C ${mx * 26} -22 ${mx * 40} -6 ${mx * 30} 10 C ${mx * 22} 22 ${mx * 8} 20 0 6 Z`;
  const lowPath = (mx) => `M0 4 C ${mx * 16} 8 ${mx * 22} 22 ${mx * 14} 30 C ${mx * 6} 34 ${mx * 2} 22 0 12 Z`;
  wingL.appendChild(el('path', { d: wingPath(-1), fill: `hsl(${hue} 52% 78%)` }));
  wingL.appendChild(el('path', { d: lowPath(-1), fill: `hsl(${hue + 12} 46% 70%)` }));
  wingL.appendChild(el('circle', { cx: -26, cy: -4, r: 4, fill: `hsl(${hue - 20} 40% 60%)` }));
  wingR.appendChild(el('path', { d: wingPath(1), fill: `hsl(${hue} 52% 80%)` }));
  wingR.appendChild(el('path', { d: lowPath(1), fill: `hsl(${hue + 12} 46% 72%)` }));
  wingR.appendChild(el('circle', { cx: 26, cy: -4, r: 4, fill: `hsl(${hue - 20} 40% 62%)` }));
  const body = el('g', {});
  body.appendChild(el('ellipse', { cx: 0, cy: 2, rx: 2.4, ry: 12, fill: '#5b4a4f' }));
  body.appendChild(el('circle', { cx: 0, cy: -11, r: 3, fill: '#5b4a4f' }));
  body.appendChild(el('path', { d: 'M0 -13 C -5 -22 -6 -24 -7 -26', fill: 'none', stroke: '#5b4a4f', 'stroke-width': 1 }));
  body.appendChild(el('path', { d: 'M0 -13 C 5 -22 6 -24 7 -26', fill: 'none', stroke: '#5b4a4f', 'stroke-width': 1 }));
  const inner = el('g', { filter: 'url(#paper-lift-sm)' });
  inner.appendChild(wingL); inner.appendChild(wingR); inner.appendChild(body);
  g.appendChild(inner);
  return { g, wingL, wingR };
}

/* =========================================================================
   3 · SCENE ASSEMBLY
   ========================================================================= */
buildHills();
buildClouds();
buildSunRays();

// Butterflies + flight paths
const flyHost = doc.querySelector('.butterflies');
const flyers = [];
if (flyHost) {
  const hues = [6, 45, 200, 20];
  const nFly = reduceMotion ? 0 : (innerWidth < 700 ? 2 : 4);
  for (let i = 0; i < nFly; i++) {
    const b = makeButterfly(hues[i % hues.length]);
    flyHost.appendChild(b.g);
    // a looping waypoint ring in 1000x620 space
    const cx = rand(180, 820), cy = rand(120, 380), rx = rand(160, 320), ry = rand(90, 190);
    const pts = [];
    const k = 6;
    for (let j = 0; j < k; j++) {
      const a = (j / k) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * rx * rand(0.7, 1.1), y: cy + Math.sin(a) * ry * rand(0.7, 1.1) - Math.sin(a * 2) * 20 });
    }
    flyers.push({ ...b, pts, u: Math.random(), speed: rand(0.014, 0.024), flap: rand(9, 13), phase: rand(0, 6.28), scale: rand(0.7, 1.05) });
  }
}

// Seasonal blooms
const bloomCards = [];
doc.querySelectorAll('.bloom-card').forEach((card) => {
  const svg = card.querySelector('.bloom');
  const stem = simpleStem(150);
  stem.setAttribute('transform', 'translate(130 288)');
  svg.appendChild(stem);
  const fl = makeFlower({
    petals: +card.dataset.petals,
    hueA: +card.dataset.huea, hueB: +card.dataset.hueb, core: +card.dataset.core,
    size: 1.5,
  });
  fl.g.setAttribute('transform', 'translate(130 120)');
  svg.appendChild(fl.g);
  card.style.setProperty('--sway', `${rand(-3, 3).toFixed(1)}deg`);
  bloomCards.push({ card, fl, bloomed: false });
});

// About-panel foreground plants (static decorative bed)
(function aboutBed() {
  const svg = doc.querySelector('.bed-about');
  if (!svg) return;
  const W = 900;
  const kinds = [[16, 355, 46], [200, 340, 200], [15, 200, 30], [45, 260, 20], [6, 300, 350]];
  for (let i = 0; i < 9; i++) {
    const x = 40 + i * 100 + rand(-24, 24);
    const h = rand(120, 200);
    const g = el('g', { transform: `translate(${x} 380)` });
    const stem = simpleStem(h);
    g.appendChild(stem);
    const [ha, hb, cor] = kinds[i % kinds.length];
    const fl = makeFlower({ petals: randInt(5, 8), hueA: ha, hueB: hb, core: cor, size: rand(0.8, 1.25) });
    fl.g.setAttribute('transform', `translate(0 ${-h})`);
    fl.setBloom(1);
    g.appendChild(fl.g);
    svg.appendChild(g);

    // These are decorative, but the brief promises every plant sways from
    // the root on hover — not just the ones a visitor grows themselves.
    if (!reduceMotion) {
      const sway = { g, bx: x, by: 380, tx: 0, ty: 0, baseAmp: rand(0.5, 1.1), speed: rand(0.7, 1.2), phase: rand(0, 6.28), hover: false };
      sways.push(sway);
      g.style.pointerEvents = 'auto';
      g.style.cursor = 'pointer';
      g.addEventListener('pointerenter', () => { sway.hover = true; });
      g.addEventListener('pointerleave', () => { sway.hover = false; });
    }
    // grass
    void W;
  }
  // grass tufts
  for (let i = 0; i < 26; i++) grassTuft(svg, rand(0, 900), 380, rand(0.6, 1.2));
})();

function grassTuft(svg, x, y, sc) {
  const g = el('g', { transform: `translate(${x} ${y}) scale(${sc})` });
  const c = `#7f9a68`;
  for (let i = -2; i <= 2; i++) {
    const bend = i * 6 + rand(-3, 3);
    g.appendChild(el('path', { d: `M0 0 Q ${bend} -18 ${bend * 1.4} -34`, fill: 'none', stroke: c, 'stroke-width': 3, 'stroke-linecap': 'round' }));
  }
  svg.appendChild(g);
}

/* =========================================================================
   4 · TEXT: letter-by-letter rise + reveals
   ========================================================================= */
function splitLetters(node) {
  const kids = Array.from(node.childNodes);
  node.textContent = '';
  let idx = 0;
  for (const k of kids) {
    if (k.nodeType === 3) {
      // Letters are inline-blocks, so a line could break between any two of them.
      // Each word gets a nowrap wrapper: lines only ever break at a space.
      for (const part of k.textContent.split(/([ \u00a0]+)/)) {
        if (!part) continue;
        if (/^[ \u00a0]+$/.test(part)) {
          node.appendChild(doc.createTextNode(' '));
          continue;
        }
        const word = doc.createElement('span');
        word.className = 'word';
        for (const ch of part) {
          const s = doc.createElement('span');
          s.className = 'ltr';
          s.textContent = ch;
          s.style.transitionDelay = (idx * 0.03) + 's';
          word.appendChild(s);
          idx++;
        }
        node.appendChild(word);
      }
    } else {
      node.appendChild(k.cloneNode(true));
    }
  }
}
doc.querySelectorAll('.rise').forEach(splitLetters);

// Masthead wayfinding tag: names whichever clearing is currently in view.
// The garden itself claims "no season it can be held to" — this isn't a
// calendar, it's a small museum-label wink at where you've wandered to.
const seasonTag = doc.querySelector('.season-tag');

const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const t = e.target;
    if (t.hasAttribute('data-reveal') || t.classList.contains('rise')) t.classList.add('seen');
    if (t.classList.contains('panel')) {
      t.classList.add('in-view');
      if (seasonTag && t.dataset.label) seasonTag.textContent = t.dataset.label;
    }
    io.unobserve(t);
  }
}, { rootMargin: '-8% 0px -8% 0px', threshold: 0.12 });

doc.querySelectorAll('[data-reveal], .rise, .panel').forEach((n) => io.observe(n));

// Seasonal bloom trigger
const bloomIO = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const card = bloomCards.find((b) => b.card === e.target);
    if (card && !card.bloomed) {
      card.bloomed = true;
      if (reduceMotion) { card.fl.setBloom(1); }
      else tween(1.25, (t) => card.fl.setBloom(easeInOut(t)));
    }
    bloomIO.unobserve(e.target);
  }
}, { threshold: 0.35 });
bloomCards.forEach((b) => bloomIO.observe(b.card));

/* =========================================================================
   5 · SCROLL ENGINE
   ========================================================================= */
const track = doc.querySelector('.track');
const gardenScroll = doc.querySelector('.garden-scroll');
const panels = doc.querySelectorAll('.panel');
const sun = doc.querySelector('.sun-svg');
const desktopMQ = matchMedia('(min-width: 861px) and (pointer: fine)');
// Queried once — the loop below used to call querySelectorAll on every single
// animation frame for a handful of static elements; cache them instead.
const hillEls = doc.querySelectorAll('.hills');
const cloudEls = doc.querySelectorAll('.clouds .cloud');

let mode = 'vertical';
let vw = innerWidth, vh = innerHeight;
let progress = 0;
let cachedScroll = 0;
let maxTranslate = 0;     // horizontal travel distance, measured from layout
let vRange = 0;           // vertical scrollable range, cached — not read per-frame

function setMode() {
  vw = innerWidth; vh = innerHeight;
  const horizontal = desktopMQ.matches && !reduceMotion;
  mode = horizontal ? 'horizontal' : 'vertical';
  if (mode === 'horizontal') {
    root.classList.add('h-scroll');
    gardenScroll.style.height = (panels.length * 100) + 'vh';
    track.style.width = 'max-content';
    maxTranslate = Math.max(0, track.scrollWidth - vw);   // one layout read
  } else {
    root.classList.remove('h-scroll');
    gardenScroll.style.height = '';
    track.style.width = '';
    track.style.transform = '';
    maxTranslate = 0;
  }
  // one layout read here, on setMode (resize / mode switch) — never inside frame()
  vRange = Math.max(0, doc.body.scrollHeight - vh);
}

function onScroll() { cachedScroll = window.scrollY || window.pageYOffset; }

function computeProgress() {
  if (mode === 'horizontal') {
    const range = (panels.length - 1) * vh;
    progress = range > 0 ? clamp(cachedScroll / range, 0, 1) : 0;
  } else {
    progress = vRange > 0 ? clamp(cachedScroll / vRange, 0, 1) : 0;
  }
}

/* =========================================================================
   6 · CONSOLIDATED rAF LOOP
   ========================================================================= */
let last = performance.now();
let running = true;

function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;

  computeProgress();

  // -- horizontal track translate (measured travel distance)
  if (mode === 'horizontal') {
    const x = progress * maxTranslate;
    track.style.transform = `translate3d(${(-x).toFixed(2)}px,0,0)`;
  }

  // -- parallax hills (pan opposite to travel)
  const pan = mode === 'horizontal' ? progress * vw * 1.1 : progress * 120;
  hillEls.forEach((h) => {
    const depth = parseFloat(h.dataset.depth) || 0.5;
    h.style.transform = `translate3d(${(-pan * depth).toFixed(1)}px,0,0)`;
  });

  // -- clouds: gentle drift + parallax
  cloudEls.forEach((c) => {
    const sp = parseFloat(c.dataset.speed) || 0.6;
    const drift = reduceMotion ? 0 : (clock * sp * 6) % (vw + 400);
    c.style.transform = `translate3d(${(drift - pan * 0.22).toFixed(1)}px,0,0)`;
  });

  // -- sun rides an arc across the sky tied to scroll
  if (sun) {
    const sx = lerp(vw * 0.06, vw * 0.82, progress);
    const arc = Math.sin(progress * Math.PI);
    const sy = lerp(vh * 0.18, vh * 0.04, arc) + (1 - arc) * vh * 0.14;
    sun.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
    const warmth = 0.75 + arc * 0.25;
    sun.style.opacity = warmth.toFixed(2);
  }

  // -- butterflies
  for (const f of flyers) {
    f.u = (f.u + f.speed * dt * 60 * 0.016) % 1;
    const p = catmull(f.pts, f.u);
    const p2 = catmull(f.pts, (f.u + 0.006) % 1);
    const ang = Math.atan2(p2.y - p.y, p2.x - p.x) * 180 / Math.PI;
    const flap = Math.sin(clock * f.flap + f.phase);
    const ws = 0.35 + Math.abs(flap) * 0.65;
    f.g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${(ang + 90).toFixed(1)}) scale(${f.scale})`);
    f.wingL.setAttribute('transform', `scale(${ws.toFixed(2)},1)`);
    f.wingR.setAttribute('transform', `scale(${ws.toFixed(2)},1)`);
  }

  // -- persistent plant sway
  for (const s of sways) {
    const amp = s.baseAmp * (s.hover ? 2.4 : 1);
    const a = Math.sin(clock * s.speed + s.phase) * amp;
    s.g.setAttribute('transform', `rotate(${a.toFixed(2)} ${s.bx} ${s.by}) translate(${s.tx} ${s.ty})`);
  }

  // -- active tweens
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = clamp(tw.t / tw.dur, 0, 1);
    tw.fn(k);
    if (k >= 1) { if (tw.onDone) tw.onDone(); tweens.splice(i, 1); }
  }

  requestAnimationFrame(frame);
}

function start() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
function stop() { running = false; }

doc.addEventListener('visibilitychange', () => { if (doc.hidden) stop(); else start(); });
addEventListener('scroll', onScroll, { passive: true });
let resizeRAF = 0;
addEventListener('resize', () => {
  cancelAnimationFrame(resizeRAF);
  resizeRAF = requestAnimationFrame(() => { setMode(); computeProgress(); });
}, { passive: true });

setMode();
onScroll();
computeProgress();
requestAnimationFrame(frame);

// Webfonts arrive after first layout (font-display: swap) and can reflow
// text height/width — recompute the cached scroll range once they settle,
// rather than re-reading layout on every animation frame forever after.
if (doc.fonts && doc.fonts.ready) {
  doc.fonts.ready.then(() => { setMode(); computeProgress(); }).catch(() => {});
}

/* =========================================================================
   7 · PLANT A SEED
   ========================================================================= */
const seedbed = doc.getElementById('seedbed');
const growSvg = seedbed ? seedbed.querySelector('.grow-svg') : null;
const grownN = doc.getElementById('grown-n');
const clearBtn = doc.getElementById('clear-bed');
let grown = 0;

const FLOWER_PALETTE = [
  { a: 6, b: 352, c: 43 },   // blush
  { a: 45, b: 30, c: 18 },   // butter/terracotta
  { a: 205, b: 150, c: 45 }, // sky/sage
  { a: 20, b: 8, c: 30 },    // terracotta
  { a: 320, b: 300, c: 340 },// dusk mallow
  { a: 260, b: 230, c: 280 },// paper iris
];

function plantAt(clientX, clientY) {
  if (!growSvg) return;
  const rect = growSvg.getBoundingClientRect();
  const W = rect.width, H = rect.height;
  // The bed is the whole field in front of the hills, drawn in real pixels. A
  // seed roots exactly where it is pressed; nearer the viewer means larger.
  const px = clamp(clientX - rect.left, 50, W - 50);
  const horizon = H * 0.72;
  const soilY = clamp(clientY - rect.top, horizon, H - 24);
  const near = clamp((soilY - horizon) / (H - horizon), 0, 1);
  const depth = lerp(0.85, 1.5, near) * (W < 700 ? 0.72 : 1);

  const height = rand(130, 230) * depth;
  const pal = FLOWER_PALETTE[randInt(0, FLOWER_PALETTE.length - 1)];
  const hj = (h) => h + rand(-8, 8);
  const petals = randInt(5, 9);
  const size = rand(0.95, 1.4) * depth;

  // outer group: rooted position, kept in depth order; inner group: sway
  const root = el('g', { transform: `translate(${px.toFixed(1)} ${soilY.toFixed(1)})`, 'data-y': soilY.toFixed(1) });
  const plant = el('g', {});
  root.appendChild(plant);
  const behind = Array.from(growSvg.children).find((n) => parseFloat(n.dataset.y) > soilY);
  growSvg.insertBefore(root, behind || null);

  // L-system stem
  const ls = lsystemStem(height);
  const stemPath = el('path', {
    d: ls.d, fill: 'none', stroke: '#496042', 'stroke-width': 4.5,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#paper-lift-sm)',
  });
  plant.appendChild(stemPath);

  // stem draw-on
  const len = stemPath.getTotalLength();
  stemPath.style.strokeDasharray = len;
  stemPath.style.strokeDashoffset = len;

  // leaves (appear as stem passes them)
  const leafNodes = [];
  for (const lf of ls.leaves) {
    const lg = leaf(lf.x, lf.y, lf.a + (lf.a < -90 ? -20 : 20), 0.9);
    lg.setAttribute('opacity', '0');
    lg.dataset.grow = '0';
    plant.appendChild(lg);
    leafNodes.push({ lg, y: lf.y });
  }

  // flower at stem top
  const fl = makeFlower({ petals, hueA: hj(pal.a), hueB: hj(pal.b), core: pal.c, size });
  fl.g.setAttribute('transform', `translate(${ls.top.x.toFixed(1)} ${ls.top.y.toFixed(1)})`);
  fl.g.setAttribute('opacity', '0');
  plant.appendChild(fl.g);

  if (reduceMotion) {
    stemPath.style.strokeDashoffset = 0;
    leafNodes.forEach((n) => { n.lg.setAttribute('opacity', '1'); n.lg.setAttribute('transform', n.lg.getAttribute('transform')); });
    fl.g.setAttribute('opacity', '1'); fl.setBloom(1);
  } else {
    // grow stem, then reveal leaves, then bloom
    tween(0.85, (t) => {
      const e = easeOut(t);
      stemPath.style.strokeDashoffset = (len * (1 - e)).toFixed(1);
      const passed = e * height;
      for (const n of leafNodes) {
        const need = -n.y;
        const o = clamp((passed - need + 20) / 30, 0, 1);
        n.lg.setAttribute('opacity', o.toFixed(2));
      }
    }, () => {
      fl.g.setAttribute('opacity', '1');
      tween(0.9, (t) => fl.setBloom(easeInOut(t)));
    });
  }

  // persistent sway from the root
  const sway = {
    g: plant, bx: 0, by: 0, tx: 0, ty: 0,
    baseAmp: rand(0.8, 1.8), speed: rand(0.8, 1.4), phase: rand(0, 6.28), hover: false,
  };
  sways.push(sway);
  plantedSways.push(sway);
  plant.style.pointerEvents = 'auto';
  plant.style.cursor = 'pointer';
  plant.addEventListener('pointerenter', () => { sway.hover = true; });
  plant.addEventListener('pointerleave', () => { sway.hover = false; });

  grown++;
  if (grownN) grownN.textContent = grown;
  if (clearBtn) clearBtn.hidden = false;
  seedbed.classList.add('touched');
}

if (seedbed) {
  seedbed.addEventListener('pointerdown', (ev) => {
    if (ev.button != null && ev.button !== 0) return;
    plantAt(ev.clientX, ev.clientY);
  });
  seedbed.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      const r = seedbed.getBoundingClientRect();
      plantAt(r.left + rand(r.width * 0.1, r.width * 0.9), r.top + r.height * rand(0.78, 0.94));
    }
  });
}
if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    if (!growSvg) return;
    // remove planted groups & only *their* sways — the decorative about-panel
    // plants share the same `sways` array and must keep swaying after this.
    while (growSvg.firstChild) growSvg.removeChild(growSvg.firstChild);
    for (const s of plantedSways) {
      const i = sways.indexOf(s);
      if (i !== -1) sways.splice(i, 1);
    }
    plantedSways.length = 0;
    grown = 0;
    if (grownN) grownN.textContent = '0';
    clearBtn.hidden = true;
    seedbed.classList.remove('touched');
  });
}

/* Seed one demo flower so the empty bed is never lonely (skipped for RM). */
if (seedbed && growSvg && !reduceMotion) {
  addEventListener('load', () => {
    setTimeout(() => {
      const r = growSvg.getBoundingClientRect();
      // three to begin with, clear of the card, so the field is never lonely
      if (r.width) for (const [fx, fy] of [[0.62, 0.8], [0.74, 0.9], [0.87, 0.78]]) plantAt(r.left + r.width * fx, r.top + r.height * fy);
    }, 400);
  });
}
