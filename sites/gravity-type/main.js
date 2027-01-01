/* ============================================================
   GRAVITY — A Kinetic Type Specimen
   One consolidated rAF loop drives four sims:
     · hero      verlet spring letters + grab/throw + font strain
     · pile      stress-test AABB stacking with canvas metrics
     · slant     scroll-velocity → slnt on headings
     · (sliders & waterfall are user/event driven)
   ============================================================ */

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

/* becomes true only once the Recursive webfont is confirmed loaded (see
   boot()) — gates ResizeObserver-triggered rebuilds so they never run
   against fallback-font metrics and cause a visible glyph snap */
let fontsReady = false;

/* shared offscreen canvas for text metrics */
const mctx = document.createElement('canvas').getContext('2d');
function measure(text, weight, sizePx) {
  mctx.font = `${weight} ${sizePx}px "Recursive", sans-serif`;
  const m = mctx.measureText(text);
  const asc = m.actualBoundingBoxAscent || sizePx * 0.72;
  const desc = m.actualBoundingBoxDescent || sizePx * 0.2;
  return { w: m.width, h: asc + desc, asc };
}

/* ============================================================
   THEME TOGGLE
   ============================================================ */
(function theme() {
  const btn = document.querySelector('.theme');
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const STORE_KEY = 'gravity-theme';
  // dataset.theme is already primed by the inline head script (before
  // first paint); this IIFE only needs to sync the UI and persist changes.
  const sync = () => {
    const dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : media.matches;
    btn.setAttribute('aria-pressed', String(dark));
  };
  btn.addEventListener('click', () => {
    const dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : media.matches;
    const next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem(STORE_KEY, next); } catch (_) { /* storage unavailable */ }
    sync();
  });
  media.addEventListener('change', () => {
    // only drift with the OS if the visitor never made an explicit choice
    let explicit = false;
    try { explicit = !!localStorage.getItem(STORE_KEY); } catch (_) { /* ignore */ }
    if (!explicit) { delete root.dataset.theme; sync(); }
  });
  sync();
})();

/* ============================================================
   HERO — verlet spring letters
   ============================================================ */
const hero = (() => {
  const stage = document.getElementById('stage');
  const WORD = 'GRAVITY';
  const REST_WGHT = 800;
  let bodies = [];
  let W = 0, H = 0, fontSize = 0;
  let active = false;

  // pointer state
  const ptr = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, down: false, inside: false };
  let grabbed = null;

  function build() {
    stage.textContent = '';
    const rect = stage.getBoundingClientRect();
    W = rect.width; H = rect.height;
    if (W === 0) return;

    // fit the word to the stage width
    const probe = measure(WORD, REST_WGHT, 100);
    const byWidth = (W * 0.985) / (probe.w / 100);
    const byHeight = H * 0.9;
    fontSize = clamp(Math.min(byWidth, byHeight), 40, 460);

    // per-glyph advances at final size
    let widths = [];
    let total = 0;
    for (const ch of WORD) {
      const w = measure(ch, REST_WGHT, fontSize).w;
      widths.push(w); total += w;
    }
    const met = measure(WORD, REST_WGHT, fontSize);
    let x = (W - total) / 2;
    const y = (H - met.h) / 2;

    bodies = [];
    [...WORD].forEach((ch, i) => {
      const el = document.createElement('span');
      el.className = 'glyph';
      el.textContent = ch;
      el.style.fontSize = fontSize + 'px';
      stage.appendChild(el);
      const bw = el.offsetWidth || widths[i];
      const bh = el.offsetHeight || met.h;
      // center each glyph box on its advance slot
      const rx = x + (widths[i] - bw) / 2;
      const ry = y;
      bodies.push({
        el, ch,
        x: rx, y: ry, px: rx, py: ry,
        ax: rx, ay: ry,          // spring anchor (rest)
        w: bw, h: bh,
        wght: REST_WGHT, slnt: 0, casl: 0, hot: 0,
      });
      x += widths[i];
    });
    draw(true);
  }

  function draw(instant) {
    for (const b of bodies) {
      b.el.style.transform =
        `translate(${b.x.toFixed(2)}px, ${b.y.toFixed(2)}px) rotate(${(b.rot || 0).toFixed(2)}deg)`;
      b.el.style.fontVariationSettings =
        `"MONO" 0, "CASL" ${b.casl.toFixed(2)}, "wght" ${b.wght.toFixed(0)}, "slnt" ${b.slnt.toFixed(1)}`;
      b.el.style.setProperty('--strain', (b.hot || 0).toFixed(3));
      b.el.classList.toggle('is-hot', b.hot > 0.5 && b !== grabbed);
      b.el.classList.toggle('is-grabbed', b === grabbed);
    }
    if (instant) for (const b of bodies) { b.px = b.x; b.py = b.y; }
  }

  const K = 0.055;      // spring stiffness
  const DAMP = 0.9;     // velocity damping
  const G = 0.32;       // gravity
  const INFL = 150;     // swipe influence radius (px)

  function step() {
    if (!bodies.length) return;
    // pointer velocity (smoothed)
    ptr.vx = ptr.x - ptr.px;
    ptr.vy = ptr.y - ptr.py;

    for (const b of bodies) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;

      if (b === grabbed) {
        // follow pointer; retain velocity via px/py
        b.px = b.x; b.py = b.y;
        b.x = ptr.x - b.w / 2;
        b.y = ptr.y - b.h / 2;
      } else {
        let vx = (b.x - b.px) * DAMP;
        let vy = (b.y - b.py) * DAMP;

        // spring to anchor
        let fx = (b.ax - b.x) * K;
        let fy = (b.ay - b.y) * K + G;

        // swipe repulsion from a moving pointer
        if (ptr.inside && !ptr.down) {
          const dx = cx - ptr.x, dy = cy - ptr.y;
          const d = Math.hypot(dx, dy);
          if (d < INFL && d > 0.001) {
            const power = (1 - d / INFL);
            const speed = Math.hypot(ptr.vx, ptr.vy);
            const push = power * clamp(speed, 0, 60) * 0.12;
            fx += (dx / d) * push;
            fy += (dy / d) * push;
          }
        }

        b.px = b.x; b.py = b.y;
        b.x += vx + fx;
        b.y += vy + fy;

        // soft bounds — let them stay on stage
        const pad = 6;
        if (b.x < pad) { b.x = pad; b.px = b.x + (b.x - b.px) * 0.4; }
        if (b.x + b.w > W - pad) { b.x = W - pad - b.w; b.px = b.x + (b.x - b.px) * 0.4; }
        if (b.y < pad) { b.y = pad; b.py = b.y + (b.y - b.py) * 0.4; }
        if (b.y + b.h > H - pad) { b.y = H - pad - b.h; b.py = b.y + (b.y - b.py) * 0.4; }
      }

      // ---- speed → variable-font strain (the wow) ----
      const vx = b.x - b.px, vy = b.y - b.py;
      const speed = Math.hypot(vx, vy);
      const strain = clamp(speed / 26, 0, 1);
      b.wght = lerp(b.wght, REST_WGHT + strain * 360, 0.25);
      // slant follows horizontal motion, magnitude in Recursive's -15..0
      const targetSlnt = -clamp(Math.abs(vx) * 1.1, 0, 15);
      b.slnt = lerp(b.slnt, targetSlnt, 0.25);
      b.casl = lerp(b.casl, strain, 0.2);
      b.hot = strain;
      // gentle tumble in the direction of travel
      b.rot = lerp(b.rot || 0, clamp(vx * 0.35, -14, 14), 0.2);
    }

    ptr.px = ptr.x; ptr.py = ptr.y;
    draw(false);
  }

  // ---- pointer interaction ----
  function localPoint(e) {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function pick(x, y) {
    let best = null, bestD = 1e9;
    for (const b of bodies) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const d = Math.hypot(cx - x, cy - y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return bestD < Math.max(fontSize * 0.6, 60) ? best : null;
  }
  stage.addEventListener('pointerdown', (e) => {
    const p = localPoint(e);
    ptr.x = ptr.px = p.x; ptr.y = ptr.py = p.y;
    ptr.down = true; ptr.inside = true;
    grabbed = pick(p.x, p.y);
    if (grabbed) { stage.setPointerCapture(e.pointerId); dismissHint(); }
  });
  stage.addEventListener('pointermove', (e) => {
    const p = localPoint(e);
    ptr.x = p.x; ptr.y = p.y; ptr.inside = true;
    if (!ptr.down && !grabbed) dismissHint();
  });
  const release = () => {
    if (grabbed) {
      // hand back accumulated velocity so it flies
      grabbed = null;
    }
    ptr.down = false;
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('pointerleave', () => { ptr.inside = false; ptr.down = false; });

  const hintEl = document.getElementById('hint');
  let hintGone = false;
  function dismissHint() {
    if (hintGone) return; hintGone = true;
    hintEl.classList.add('is-hidden');
  }

  // static, calm fallback for reduced motion
  function stillLife() {
    const weights = [500, 760, 420, 900, 600, 780, 520];
    bodies.forEach((b, i) => {
      b.wght = weights[i % weights.length];
      b.el.style.fontVariationSettings =
        `"MONO" 0, "CASL" 0, "wght" ${b.wght}, "slnt" 0`;
    });
  }

  const ro = new ResizeObserver(() => {
    // skip rebuilds until the webfont is confirmed loaded — otherwise a
    // ResizeObserver firing early measures fallback-font metrics and the
    // glyphs visibly snap into place once boot() rebuilds correctly
    if (!fontsReady) return;
    build();
    if (REDUCED) stillLife();
  });
  ro.observe(stage);

  const io = new IntersectionObserver((es) => {
    active = es[0].isIntersecting;
  }, { threshold: 0 });
  io.observe(stage);

  return {
    build,
    stillLife,
    step() { if (active && !REDUCED) step(); },
  };
})();

/* ============================================================
   AXIS PLAYGROUND — sliders drive one specimen word
   ============================================================ */
(function playground() {
  const host = document.getElementById('sliders');
  const word = document.getElementById('pg-word');
  const axes = [
    { tag: 'wght', name: 'Weight', desc: 'hairline → black', min: 300, max: 900, val: 640, step: 1 },
    { tag: 'slnt', name: 'Slant', desc: 'upright → oblique', min: -15, max: 0, val: 0, step: 1, invert: true },
    { tag: 'CASL', name: 'Casual', desc: 'linear → casual', min: 0, max: 1, val: 0.5, step: 0.01, pct: true },
    { tag: 'MONO', name: 'Mono', desc: 'proportional → mono', min: 0, max: 1, val: 0, step: 0.01, pct: true },
  ];
  const state = {};
  axes.forEach((a) => (state[a.tag] = a.val));

  function apply() {
    word.style.fontVariationSettings =
      `"MONO" ${state.MONO}, "CASL" ${state.CASL}, "wght" ${state.wght}, "slnt" ${state.slnt}, "CRSV" 0.5`;
  }
  function fmt(a) {
    if (a.pct) return Math.round(state[a.tag] * 100);
    if (a.invert) return Math.abs(state[a.tag]) + '°';
    return Math.round(state[a.tag]);
  }

  axes.forEach((a) => {
    const wrap = document.createElement('div');
    wrap.className = 'slider';
    wrap.innerHTML = `
      <div class="slider__top">
        <span class="slider__name">${a.tag}<small>${a.name} · ${a.desc}</small></span>
        <span class="slider__val" data-out>${''}</span>
      </div>`;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = a.min; input.max = a.max; input.step = a.step; input.value = a.val;
    input.setAttribute('aria-label', `${a.name} axis`);
    const out = wrap.querySelector('[data-out]');
    const render = () => { out.textContent = fmt(a); };
    input.addEventListener('input', () => {
      state[a.tag] = parseFloat(input.value);
      render(); apply();
    });
    wrap.appendChild(input);
    host.appendChild(wrap);
    render();
  });
  apply();
})();

/* ============================================================
   WATERFALL — one line, many sizes
   ============================================================ */
(function waterfall() {
  const host = document.getElementById('falls');
  const phrase = 'The quick brown fox jumps';
  const rows = [
    { px: 13, wght: 460, casl: 0.6, mono: 1, txt: 'The five boxing wizards jump quickly — mono 13' },
    { px: 18, wght: 420, casl: 0.8, mono: 0, txt: 'Type has mass, and mass has consequence' },
    { px: 26, wght: 500, casl: 0.4, mono: 0, txt: phrase + ' over the lazy dog' },
    { px: 40, wght: 620, casl: 0.2, mono: 0, txt: phrase },
    { px: 62, wght: 760, casl: 0, mono: 0, txt: 'Handgloves' },
    { px: 96, wght: 860, casl: 0, mono: 0, txt: 'Gravity' },
  ];
  rows.forEach((r) => {
    const row = document.createElement('div');
    row.className = 'fall';
    const size = document.createElement('span');
    size.className = 'fall__size';
    size.textContent = r.px + 'px';
    const w = document.createElement('span');
    w.className = 'fall__word';
    w.textContent = r.txt;
    w.style.fontSize = `clamp(${Math.max(11, r.px * 0.42)}px, ${r.px / 9}vw, ${r.px}px)`;
    w.style.setProperty('--w', r.wght);
    // weight rides on --w so a hover-driven --hover-boost (see CSS) can
    // thicken the row on approach — the hero's "speed becomes weight"
    // idea, echoed at the scale of attention rather than velocity.
    w.style.fontVariationSettings =
      `"MONO" ${r.mono}, "CASL" ${r.casl}, "wght" calc(var(--w) + var(--hover-boost, 0)), "slnt" 0`;
    row.append(size, w);
    host.appendChild(row);
  });
})();

/* ============================================================
   SCROLL-VELOCITY → slnt on headings
   ============================================================ */
const slant = (() => {
  const els = [...document.querySelectorAll('[data-slant]')].map((el) => ({
    el,
    base: el.classList.contains('foot__big') ? 860 : 780,
    slnt: 0,
  }));
  let lastY = window.scrollY;
  let vel = 0;
  return {
    step() {
      if (REDUCED) return;
      const y = window.scrollY;
      vel = lerp(vel, y - lastY, 0.35);
      lastY = y;
      const target = -clamp(Math.abs(vel) * 0.32, 0, 15);
      for (const s of els) {
        s.slnt = lerp(s.slnt, target, 0.2);
        if (Math.abs(s.slnt) > 0.05) {
          s.el.style.fontVariationSettings =
            `"MONO" 0, "CASL" 0, "wght" ${s.base}, "slnt" ${s.slnt.toFixed(1)}`;
        }
      }
    },
  };
})();

/* ============================================================
   STRESS TEST — drop letters into a pile (AABB stacking)
   ============================================================ */
const pile = (() => {
  const pit = document.getElementById('pit');
  const form = document.getElementById('stress-form');
  const input = document.getElementById('stress-input');
  const clearBtn = document.getElementById('stress-clear');
  let drops = [];
  let W = 0, H = 0;
  let active = false;
  const MAX = 64;
  const G = 0.6;
  const FR = 0.985;        // air friction
  const REST_WGHT = 660;

  function resize() {
    const r = pit.getBoundingClientRect();
    W = r.width; H = r.height;
  }

  function addWord(text) {
    const clean = text.trim().replace(/\s+/g, '').slice(0, 14);
    if (!clean) return;
    resize();
    const size = clamp(W / 9, 34, 108);
    let startX = W / 2 - (clean.length * size * 0.32);
    [...clean].forEach((ch, i) => {
      const m = measure(ch, REST_WGHT, size);
      const el = document.createElement('span');
      el.className = 'drop';
      el.textContent = ch;
      el.style.fontSize = size + 'px';
      pit.appendChild(el);
      const bw = el.offsetWidth || m.w || size * 0.6;
      const bh = el.offsetHeight || m.h || size;
      const maxX = Math.max(2, W - bw - 2); // guard: avoid an inverted clamp range on narrow pits
      const x = clamp(startX + i * size * 0.66 + (Math.random() - 0.5) * 8, 2, maxX);
      const y = -bh - i * 12 - Math.random() * 40;
      drops.push({
        el, x, y, px: x - (Math.random() - 0.5) * 2, py: y - 2,
        w: bw, h: bh, rot: (Math.random() - 0.5) * 20,
        vr: (Math.random() - 0.5) * 6, wght: REST_WGHT,
      });
    });
    // cap total
    while (drops.length > MAX) {
      const d = drops.shift();
      d.el.remove();
    }
    if (REDUCED) settle();
  }

  function settle() {
    // reduced-motion: place letters flat on the floor immediately
    resize();
    let x = 8;
    drops.forEach((d) => {
      if (x + d.w > W - 8) x = 8;
      d.x = x; d.y = H - d.h - 4; d.px = d.x; d.py = d.y; d.rot = 0;
      d.el.style.transform = `translate(${d.x}px, ${d.y}px)`;
      d.el.style.fontVariationSettings = `"MONO" 0, "CASL" 0, "wght" ${REST_WGHT}, "slnt" 0`;
      x += d.w + 6;
    });
  }

  function step() {
    if (!drops.length) return;
    // integrate
    for (const d of drops) {
      let vx = (d.x - d.px) * FR;
      let vy = (d.y - d.py) * FR;
      d.px = d.x; d.py = d.y;
      d.x += vx; d.y += vy + G;
      d.rot += d.vr; d.vr *= 0.96;

      // walls
      if (d.x < 0) { d.x = 0; d.px = d.x + vx * 0.4; d.vr *= 0.7; }
      if (d.x + d.w > W) { d.x = W - d.w; d.px = d.x + vx * 0.4; d.vr *= 0.7; }
      // floor
      if (d.y + d.h > H) {
        d.y = H - d.h;
        d.px = d.x + vx * 0.5;    // horizontal friction
        d.py = d.y + vy * 0.28;   // bounce
        d.vr *= 0.6;
      }
      // fall speed → weight
      const speed = Math.hypot(d.x - d.px, d.y - d.py);
      d.wght = lerp(d.wght, REST_WGHT + clamp(speed * 8, 0, 300), 0.3);
    }

    // AABB separation (a few relaxation passes → stacking)
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < drops.length; i++) {
        for (let j = i + 1; j < drops.length; j++) {
          const a = drops[i], b = drops[j];
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (ox > 0 && oy > 0) {
            if (ox < oy) {
              const s = ox / 2 * (a.x < b.x ? -1 : 1);
              a.x += s; b.x -= s;
            } else {
              const s = oy / 2 * (a.y < b.y ? -1 : 1);
              a.y += s; b.y -= s;
              // damp vertical velocity on stack contact
              a.py = a.y; b.py = b.y;
            }
          }
        }
      }
    }

    // clamp inside walls after separation & render
    for (const d of drops) {
      d.x = clamp(d.x, 0, Math.max(0, W - d.w));
      if (d.y + d.h > H) d.y = H - d.h;
      d.el.style.transform =
        `translate(${d.x.toFixed(2)}px, ${d.y.toFixed(2)}px) rotate(${d.rot.toFixed(1)}deg)`;
      d.el.style.fontVariationSettings =
        `"MONO" 0, "CASL" 0, "wght" ${d.wght.toFixed(0)}, "slnt" 0`;
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    addWord(input.value || 'gravity');
    input.select();
  });
  clearBtn.addEventListener('click', () => {
    drops.forEach((d) => d.el.remove());
    drops = [];
  });
  const ro = new ResizeObserver(resize);
  ro.observe(pit);
  const io = new IntersectionObserver((es) => { active = es[0].isIntersecting; },
    { threshold: 0 });
  io.observe(pit);

  return {
    seed() { resize(); addWord('gravity'); },
    step() { if (active && !REDUCED && drops.length) step(); },
  };
})();

/* ============================================================
   CONSOLIDATED rAF LOOP
   ============================================================ */
let raf = 0;
function frame() {
  hero.step();
  pile.step();
  slant.step();
  raf = requestAnimationFrame(frame);
}
function start() { if (!raf) raf = requestAnimationFrame(frame); }
function stop() { cancelAnimationFrame(raf); raf = 0; }

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop(); else start();
});

/* boot after fonts are ready so metrics are correct */
let booted = false;
function boot() {
  // the 1200ms timeout fallback and the fonts.ready promise can both
  // resolve (e.g. on a slow font fetch that finishes just after the
  // fallback fires) — without this guard boot() would run twice,
  // double-seeding the stress-test pile and snapping the hero mid-interaction
  if (booted) return;
  booted = true;
  fontsReady = true;
  hero.build();
  if (REDUCED) {
    hero.stillLife();
    pile.seed();          // places a settled pile
    return;               // no loop
  }
  pile.seed();
  start();
}

if (document.fonts && document.fonts.ready) {
  const t = setTimeout(boot, 1200); // fallback if fonts stall
  document.fonts.ready.then(() => { clearTimeout(t); boot(); });
} else {
  window.addEventListener('load', boot);
}
