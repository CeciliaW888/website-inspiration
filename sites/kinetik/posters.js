/* KINETIK — six independent choreographies.
   Each poster exposes: layout(w,h), update(t,dt), still().
   Nothing here reads layout during a frame; all measurement happens in layout(). */

/* ── shared timing utilities ─────────────────────────────────
   Every poster's character IS its easing curve, so these live
   in one place and are chosen, never defaulted. */

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/* damped pendulum: overshoots once, settles hard. TAKT's whole personality. */
export function pendulum(t) {
  if (t >= 1) return 1;
  return 1 - Math.exp(-8.6 * t) * Math.cos(10.6 * t);
}
/* guillotine: still, then fast, then still. SCHNITT. */
export function quintInOut(t) {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}
/* a beat leaving the body: instant, then endless tail. PULS. */
export const quartOut = (t) => 1 - Math.pow(1 - t, 4);
export const cubicInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function fitCanvas(cv, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.max(1, Math.round(w * dpr));
  cv.height = Math.max(1, Math.round(h * dpr));
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const PAPER = '#f2f0eb';
const INK = '#1a1a1a';
const RED = '#e63329';
const COBALT = '#2b4bd7';

/* queried once and reused — a fresh MediaQueryList on every click is an
   avoidable allocation, and this file already centralises shared state. */
const reduceMQL = matchMedia('(prefers-reduced-motion: reduce)');

/* ── 01 · TAKT ───────────────────────────────────────────────
   A digit column advancing one slot per beat on a pendulum
   curve; a red beam throwing itself between two stops. */

export class Takt {
  constructor(root) {
    this.el = root.querySelector('#p-takt');
    this.field = this.el.querySelector('.field');
    this.strip = root.querySelector('#taktStrip');
    this.beam = root.querySelector('#taktBeam');
    this.totalEl = root.querySelector('#taktTotal');
    this.beats = Array.from(this.el.querySelectorAll('.takt-beats i'));

    const frag = document.createDocumentFragment();
    for (let i = 0; i < 12; i++) {
      const d = document.createElement('div');
      d.className = 'takt-digit';
      d.style.top = i * 100 + '%';
      d.textContent = String(i % 10);
      frag.appendChild(d);
    }
    this.strip.appendChild(frag);

    this.bpm = 92;
    this.dur = 60 / this.bpm;
    this.acc = 0;
    this.count = 0;
    this.total = 0;
    this.travel = (100 / 26 - 1) * 100; // beam width is 26% of its track
    this.from = 0;
    this.to = this.travel;
    this.write(0);

    this.field.tabIndex = 0;
    this.field.setAttribute('role', 'button');
    this.field.setAttribute('aria-label', 'Advance the metronome by one beat');
    /* under prefers-reduced-motion the shared rAF loop never calls update(),
       so tick() alone would silently update the counter without ever
       repainting the digit or beam — force one immediate frame here. */
    const advance = () => {
      this.tick();
      if (reduceMQL.matches) this.write(1);
    };
    this.field.addEventListener('click', advance);
    this.field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); advance(); }
    });
  }
  layout() {}
  tick() {
    this.count++;
    this.total++;
    this.acc = 0;
    if (this.count >= 11) this.count -= 10;
    this.from = this.to;
    this.to = this.from > this.travel * 0.5 ? 0 : this.travel;
    const b = this.total % 4;
    for (let i = 0; i < 4; i++) this.beats[i].classList.toggle('on', i === b);
    this.totalEl.textContent = String(this.total % 10000).padStart(4, '0');
  }
  write(e) {
    const pos = this.count - 1 + e;
    this.strip.style.transform = `translate3d(0,${(-pos * 100).toFixed(3)}%,0)`;
    this.beam.style.transform = `translate3d(${lerp(this.from, this.to, e).toFixed(3)}%,0,0)`;
  }
  update(t, dt) {
    this.acc += dt;
    if (this.acc >= this.dur) { this.acc -= this.dur; this.tick(); }
    this.write(pendulum(clamp01(this.acc / (this.dur * 0.42))));
  }
  still() {
    this.count = 4; this.total = 4; this.from = 0; this.to = this.travel;
    this.beats[0].classList.add('on');
    this.totalEl.textContent = '0004';
    this.write(1);
  }
}

/* ── 02 · RASTER ─────────────────────────────────────────────
   Two travelling wave sources plus the pointer, summed across a
   raster of ~1 600 dots. Positive crests print black, troughs
   print cobalt. A bust silhouette surfaces and dissolves. */

export class Raster {
  constructor(root) {
    this.el = root.querySelector('#p-raster');
    this.field = this.el.querySelector('.field');
    this.cv = root.querySelector('#rasterCanvas');
    this.ctx = this.cv.getContext('2d');
    this.w = 1; this.h = 1;
    this.cols = 40; this.rows = 40;
    this.px = -1; this.py = -1;
    this.cur = 0; this.curTarget = 0;

    const move = (e) => {
      const r = this.field.getBoundingClientRect();
      this.px = e.clientX - r.left;
      this.py = e.clientY - r.top;
      this.curTarget = 1;
    };
    this.field.addEventListener('pointermove', move, { passive: true });
    this.field.addEventListener('pointerdown', move, { passive: true });
    this.field.addEventListener('pointerleave', () => { this.curTarget = 0; }, { passive: true });
  }
  layout(w, h) {
    this.w = w; this.h = h;
    this.ctx = fitCanvas(this.cv, w, h);
    const N = 1620;
    this.cols = Math.max(12, Math.round(Math.sqrt(N * (w / h))));
    this.rows = Math.max(10, Math.round(N / this.cols));
    this.dx = w / this.cols;
    this.dy = h / this.rows;
    this.maxR = Math.min(this.dx, this.dy) * 0.52;
    this.wl = Math.max(46, Math.min(w, h) * 0.155);
    this.k = (Math.PI * 2) / this.wl;
    this.decay = 1 / (Math.min(w, h) * 1.15);
  }
  draw(t) {
    const { ctx, w, h, cols, rows, dx, dy, maxR, k, decay } = this;
    ctx.clearRect(0, 0, w, h);

    const s0x = w * (0.5 + 0.30 * Math.cos(t * 0.11));
    const s0y = h * (0.5 + 0.30 * Math.sin(t * 0.083));
    const s1x = w * (0.5 + 0.34 * Math.cos(t * 0.067 + 2.1));
    const s1y = h * (0.5 + 0.28 * Math.sin(t * 0.13 + 1.2));
    const w0 = t * 3.1, w1 = t * 2.4 + 1.7, wc = t * 5.0;

    /* the portrait: a bust field that swells in and out every 26 s */
    const cyc = (t % 26) / 26;
    const mask = smoothstep(0.06, 0.34, cyc) * (1 - smoothstep(0.62, 0.94, cyc));
    const hx = w * 0.5, hy = h * 0.36, rh = Math.min(w, h) * 0.19;
    const sx = w * 0.5, sy = hy + rh * 2.35, sw = rh * 2.15, sh = rh * 1.45;

    const inkPath = new Path2D();
    const cobPath = new Path2D();
    const TAU = Math.PI * 2;

    for (let j = 0; j < rows; j++) {
      const y = (j + 0.5) * dy;
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.5) * dx;

        let ax = x - s0x, ay = y - s0y;
        let d = Math.sqrt(ax * ax + ay * ay);
        let a = Math.sin(d * k - w0) * Math.exp(-d * decay);

        ax = x - s1x; ay = y - s1y;
        d = Math.sqrt(ax * ax + ay * ay);
        a += Math.sin(d * k - w1) * Math.exp(-d * decay) * 0.92;

        if (this.cur > 0.002) {
          ax = x - this.px; ay = y - this.py;
          d = Math.sqrt(ax * ax + ay * ay);
          a += Math.sin(d * k * 1.24 - wc) * Math.exp(-d * decay * 2.1) * 1.35 * this.cur;
        }

        if (mask > 0.002) {
          const dhx = x - hx, dhy = y - hy;
          const head = 1 - smoothstep(rh * 0.84, rh * 1.04, Math.sqrt(dhx * dhx + dhy * dhy));
          const bx = (x - sx) / sw, by = (y - sy) / sh;
          const bust = (1 - smoothstep(0.9, 1.06, Math.sqrt(bx * bx + by * by))) * (y > hy + rh * 0.55 ? 1 : 0);
          const m = Math.max(head, bust);
          a *= 1 + mask * (m * 1.45 - 0.66);
        }

        const mag = Math.min(1, Math.abs(a) * 1.15);
        const r = maxR * (0.085 + 0.915 * mag * mag);
        if (r < 0.3) continue;
        const p = a >= 0 ? inkPath : cobPath;
        p.moveTo(x + r, y);
        p.arc(x, y, r, 0, TAU);
      }
    }
    ctx.fillStyle = INK; ctx.fill(inkPath);
    ctx.fillStyle = COBALT; ctx.fill(cobPath);
  }
  update(t, dt) {
    this.cur += (this.curTarget - this.cur) * (1 - Math.exp(-dt * 4.5));
    this.draw(t);
  }
  still() { this.cur = 0; this.draw(7.6); }
}

/* ── 03 · SCHNITT ────────────────────────────────────────────
   Two plates, one 24° cut. The red edge is the blade. */

export class Schnitt {
  constructor(root) {
    this.el = root.querySelector('#p-schnitt');
    this.field = this.el.querySelector('.field');
    this.a = root.querySelector('#schA');
    this.b = root.querySelector('#schB');
    this.edge = root.querySelector('#schEdge');
    this.aw = this.a.querySelector('.sch-stack');
    this.bw = this.b.querySelector('.sch-stack');
    this.words = ['Ordnung', 'Zufall', 'Ruhe', 'Stoss', 'Vorher', 'Nachher', 'Ganz', 'Halb'];
    this.wi = 1;
    this.lines = 0;
    this.shown = ['Ordnung', 'Zufall'];
    this.hold = 1.85;
    this.cut = 1.05;
    this.tmr = 0;
    this.dir = 1; // 1 = the black plate advances, -1 = it retreats
    this.u = 0;
    this.w = 1; this.h = 1; this.rot = 14;
  }
  layout(w, h) {
    this.w = w; this.h = h;
    this.rot = (Math.atan((0.26 * w) / h) * 180) / Math.PI;

    /* the word repeats until it fills the plate: the cut then slices
       through a wall of type instead of a single line */
    const fsW = w / (7.2 * 0.60);
    const n = Math.max(2, Math.min(10, Math.round(h / (fsW * 0.84))));
    const fs = Math.min(fsW, h / (n * 0.84));
    this.field.style.setProperty('--sch-fs', fs.toFixed(1) + 'px');
    if (n !== this.lines) {
      this.lines = n;
      for (const stack of [this.aw, this.bw]) {
        stack.textContent = '';
        for (let i = 0; i < n; i++) {
          const d = document.createElement('div');
          d.className = 'sch-line';
          stack.appendChild(d);
        }
      }
    }
    this.setWord(this.aw, this.shown[0]);
    this.setWord(this.bw, this.shown[1]);
  }
  setWord(stack, word) {
    const rows = stack.children;
    for (let i = 0; i < rows.length; i++) {
      rows[i].innerHTML = i === 0 ? `<em>${word[0]}</em>${word.slice(1)}` : word;
    }
  }
  nextWord(el) {
    this.wi = (this.wi + 1) % this.words.length;
    const word = this.words[this.wi];
    this.shown[el === this.aw ? 0 : 1] = word;
    this.setWord(el, word);
  }
  write() {
    const u = this.u;
    const xt = -32 + 164 * u;
    const xb = xt - 26;
    this.b.style.clipPath = `polygon(0% 0%, ${xt.toFixed(2)}% 0%, ${xb.toFixed(2)}% 100%, 0% 100%)`;
    const cx = (((xt + xb) / 2) / 100) * this.w;
    this.edge.style.transform = `translate(calc(${cx.toFixed(1)}px - 50%),0) rotate(${this.rot.toFixed(2)}deg)`;
    this.edge.style.opacity = u > 0.005 && u < 0.995 ? '1' : '0';
  }
  update(t, dt) {
    this.tmr += dt;
    if (this.tmr < this.hold) { this.write(); return; }
    const p = clamp01((this.tmr - this.hold) / this.cut);
    const e = quintInOut(p);
    this.u = this.dir > 0 ? e : 1 - e;
    this.write();
    if (p >= 1) {
      this.tmr = 0;
      if (this.dir > 0) this.nextWord(this.aw); else this.nextWord(this.bw);
      this.dir *= -1;
    }
  }
  still() { this.u = 0.58; this.write(); }
}

/* ── 04 · PULS ───────────────────────────────────────────────
   120 bpm, drawn. Rings leave the centre on a quartic tail;
   every fourth is the downbeat and the downbeat is red. */

export class Puls {
  constructor(root) {
    this.el = root.querySelector('#p-puls');
    this.field = this.el.querySelector('.field');
    this.cv = root.querySelector('#pulsCanvas');
    this.ctx = this.cv.getContext('2d');
    this.marks = Array.from(this.el.querySelectorAll('.puls-count i'));
    this.marks[0].classList.add('down');
    this.rings = [];
    this.acc = 0;
    this.beat = -1;
    this.dur = 0.5; // 120 bpm
    this.life = 2.8;
    this.w = 1; this.h = 1;
  }
  layout(w, h) {
    this.w = w; this.h = h;
    this.ctx = fitCanvas(this.cv, w, h);
    this.cx = w * 0.63;
    this.cy = h * 0.42;
    this.maxR = Math.min(w * 0.78, h * 0.86);
  }
  fire() {
    this.beat++;
    const down = this.beat % 4 === 0;
    this.rings.push({ age: 0, down });
    for (let i = 0; i < 4; i++) this.marks[i].classList.toggle('on', i === this.beat % 4);
  }
  draw() {
    const { ctx, w, h, cx, cy, maxR } = this;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(230,51,41,.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - maxR * 0.06, cy); ctx.lineTo(cx + maxR * 0.06, cy);
    ctx.moveTo(cx, cy - maxR * 0.06); ctx.lineTo(cx, cy + maxR * 0.06);
    ctx.stroke();

    for (const r of this.rings) {
      const p = r.age / this.life;
      if (p > 1) continue;
      const rad = quartOut(p) * maxR;
      const fade = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.lineWidth = (r.down ? 5 : 2) * (1 - 0.55 * p);
      ctx.strokeStyle = r.down
        ? `rgba(230,51,41,${(fade * 0.95).toFixed(3)})`
        : `rgba(242,240,235,${(fade * 0.9).toFixed(3)})`;
      ctx.stroke();
    }
  }
  update(t, dt) {
    this.acc += dt;
    while (this.acc >= this.dur) { this.acc -= this.dur; this.fire(); }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt;
      if (this.rings[i].age > this.life) this.rings.splice(i, 1);
    }
    this.draw();
  }
  still() {
    this.rings = [
      { age: 0.25, down: true }, { age: 0.85, down: false },
      { age: 1.5, down: false }, { age: 2.2, down: false },
    ];
    this.marks[0].classList.add('on');
    this.draw();
  }
}

/* ── 05 · FALL ───────────────────────────────────────────────
   Four tenses of fallen, released from above, integrated with
   real gravity, landing in a flag setting. */

export class Fall {
  constructor(root) {
    this.el = root.querySelector('#p-fall');
    this.field = this.el.querySelector('.field');
    this.block = root.querySelector('#fallBlock');
    const lines = ['Fall', 'Fällt', 'Fiel', 'Gefallen'];
    this.chars = [];
    let n = 0;
    lines.forEach((line, li) => {
      const row = document.createElement('div');
      row.className = 'fall-line';
      for (let i = 0; i < line.length; i++) {
        const s = document.createElement('span');
        s.className = 'fall-ch' + (li === 0 && i === 0 ? ' hot' : '');
        s.textContent = line[i];
        row.appendChild(s);
        this.chars.push({ el: s, li, delay: li * 0.3 + i * 0.055, y: 0, v: 0, done: false });
        n++;
      }
      this.block.appendChild(row);
    });
    this.count = n;
    this.T = 0;
    this.h = 600;
    this.rest = 0;
  }
  layout(w, h) {
    this.h = h;
    let fs = Math.min(h * 0.2, w / (8 * 0.62));
    this.block.style.setProperty('--fall-fs', fs.toFixed(2) + 'px');
    /* trust the metrics, not the estimate: measure the widest line once
       and rescale so the flag setting always clears the right margin */
    let widest = 0;
    for (const line of this.block.children) {
      const g = line.children;
      if (!g.length) continue;
      const l = g[0].getBoundingClientRect().left;
      const r = g[g.length - 1].getBoundingClientRect().right;
      widest = Math.max(widest, r - l);
    }
    if (widest > w) {
      fs *= (w / widest) * 0.995;
      this.block.style.setProperty('--fall-fs', fs.toFixed(2) + 'px');
    }
    const bh = this.block.offsetHeight;
    const top = h - bh; // the block is anchored to the floor
    for (const c of this.chars) {
      c.start = -(top + c.el.offsetTop + fs * 1.35);
    }
    this.g = h * 3.4;
    this.reset();
  }
  reset() {
    this.T = 0; this.rest = 0;
    for (const c of this.chars) { c.y = c.start || -900; c.v = 0; c.done = false; this.paint(c); }
  }
  paint(c) { c.el.style.transform = `translate3d(0,${c.y.toFixed(2)}px,0)`; }
  update(t, dt) {
    this.T += dt;
    let all = true;
    for (const c of this.chars) {
      if (c.done) continue;
      all = false;
      if (this.T < c.delay) continue;
      c.v += this.g * dt;
      c.y += c.v * dt;
      if (c.y >= 0) {
        if (Math.abs(c.v) > this.h * 0.16) { c.y = 0; c.v = -c.v * 0.23; }
        else { c.y = 0; c.v = 0; c.done = true; }
      }
      this.paint(c);
    }
    if (all) {
      this.rest += dt;
      if (this.rest > 3.4) this.reset();
    }
  }
  still() {
    for (const c of this.chars) { c.y = 0; c.v = 0; c.done = true; this.paint(c); }
    this.rest = 0;
  }
}

/* ── 06 · DRIFT ──────────────────────────────────────────────
   One red square, five legs, ninety seconds, no input.
   The trail is recomputed from the clock, never accumulated. */

const PATH = [
  [0.07, 0.88], [0.07, 0.20], [0.44, 0.20], [0.44, 0.66], [0.86, 0.66], [0.86, 0.13],
];
const LEG = 18;      // 13.4 s of travel, 4.6 s of standing still
const MOVE = 13.4;
const LOOP = LEG * (PATH.length - 1); // 90 s

export class Drift {
  constructor(root) {
    this.el = root.querySelector('#p-drift');
    this.field = this.el.querySelector('.field');
    this.cv = root.querySelector('#driftCanvas');
    this.ctx = this.cv.getContext('2d');
    this.clock = root.querySelector('#driftClock');
    this.lastTenth = -1;
    this.w = 1; this.h = 1;
  }
  layout(w, h) {
    this.w = w; this.h = h;
    this.ctx = fitCanvas(this.cv, w, h);
    this.pts = PATH.map(([x, y]) => [x * w, y * h]);
    this.sq = Math.min(w, h) * 0.115;
  }
  draw(tt) {
    const { ctx, w, h, pts } = this;
    ctx.clearRect(0, 0, w, h);

    /* construction lines — a technical drawing of an itinerary */
    ctx.strokeStyle = 'rgba(26,26,26,.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [x, y] of pts) {
      ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h);
      ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5);
    }
    ctx.stroke();

    /* the itinerary, published in advance — the square has no secrets */
    ctx.setLineDash([2, 7]);
    ctx.strokeStyle = 'rgba(26,26,26,.34)';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.setLineDash([]);

    const m = Math.max(5, Math.min(this.w, this.h) * 0.014);
    ctx.strokeStyle = 'rgba(26,26,26,.42)';
    ctx.beginPath();
    for (const [px, py] of pts) ctx.rect(px - m, py - m, m * 2, m * 2);
    ctx.stroke();

    const leg = Math.min(Math.floor(tt / LEG), pts.length - 2);
    const local = tt - leg * LEG;
    const mp = clamp01(local / MOVE);
    const e = cubicInOut(mp);
    const a = pts[leg], b = pts[leg + 1];
    const x = lerp(a[0], b[0], e), y = lerp(a[1], b[1], e);

    /* trail: legs already walked, plus the current position */
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= leg; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(x, y);
    ctx.stroke();

    /* a tick at every corner it has turned */
    ctx.beginPath();
    for (let i = 0; i <= leg; i++) {
      const [px, py] = pts[i];
      ctx.moveTo(px - 7, py); ctx.lineTo(px + 7, py);
      ctx.moveTo(px, py - 7); ctx.lineTo(px, py + 7);
    }
    ctx.stroke();

    /* the square turns only while it is standing still */
    const rp = clamp01((local - MOVE) / (LEG - MOVE));
    const rot = (leg * 90 + 90 * (1 - Math.pow(1 - rp, 5))) * (Math.PI / 180);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = RED;
    ctx.fillRect(-this.sq / 2, -this.sq / 2, this.sq, this.sq);
    ctx.restore();

    const tenth = Math.floor(tt * 10);
    if (tenth !== this.lastTenth) {
      this.lastTenth = tenth;
      const s = Math.floor(tt);
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      this.clock.textContent = `T + ${mm}:${ss},${tenth % 10}  /  01:30`;
    }
  }
  update(t) { this.draw(t % LOOP); }
  still() { this.draw(48.5); }
}

export function buildPosters(root) {
  return [new Takt(root), new Raster(root), new Schnitt(root), new Puls(root), new Fall(root), new Drift(root)];
}
