/* ============================================================
   MYCELIUM — The Quiet Network
   Agent-based hyphal growth. Every filament here is simulated:
   a tip is a position, a heading and a rule about when to split.
   ============================================================ */

const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const TAU = Math.PI * 2;

/* ---------- helpers ---------- */

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function sprite(r, g, b) {
  const s = 64, cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const x = cv.getContext('2d');
  const grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grd.addColorStop(0.18, `rgba(${r},${g},${b},0.55)`);
  grd.addColorStop(0.45, `rgba(${r},${g},${b},0.16)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grd;
  x.fillRect(0, 0, s, s);
  return cv;
}
const SPR = {
  hyphae: sprite(216, 245, 232),
  uv: sprite(159, 107, 255),
  amber: sprite(255, 200, 107),
};
function glowDot(ctx, spr, x, y, size, alpha) {
  ctx.globalAlpha = alpha;
  ctx.drawImage(spr, x - size, y - size, size * 2, size * 2);
}

/* minimal binary heap for Dijkstra */
class Heap {
  constructor() { this.n = []; this.p = []; }
  get size() { return this.n.length; }
  push(node, pri) {
    const n = this.n, p = this.p;
    n.push(node); p.push(pri);
    let i = n.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (p[par] <= p[i]) break;
      [n[par], n[i]] = [n[i], n[par]];
      [p[par], p[i]] = [p[i], p[par]];
      i = par;
    }
  }
  pop() {
    const n = this.n, p = this.p;
    const top = n[0];
    const ln = n.pop(), lp = p.pop();
    if (n.length) {
      n[0] = ln; p[0] = lp;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < p.length && p[l] < p[m]) m = l;
        if (r < p.length && p[r] < p[m]) m = r;
        if (m === i) break;
        [n[m], n[i]] = [n[i], n[m]];
        [p[m], p[i]] = [p[i], p[m]];
        i = m;
      }
    }
    return top;
  }
}

/* distance from a point to a segment — the scalpel has a blade width */
function pointSegD2(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = x0 + t * dx - px, ey = y0 + t * dy - py;
  return ex * ex + ey * ey;
}

/* segment intersection (scalpel vs. filament) */
function segHit(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/* ============================================================
   Culture — one living network on one canvas
   ============================================================ */

const CELL = 8;

/* module-scope flag: skip the widest bloom pass while time-lapsing */
let fast = false;

class Culture {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.o = Object.assign({
      mode: 'field',        // field | colony | trade | sever | signal
      disc: false,
      density: 150,         // px² per node
      tipArea: 38000,       // px² per tip
      maxTipsCap: 36,
      stepLen: 1.7,
      nodeEvery: 4,
      branch: 0.016,
      fuseR: 4.4,
      senseR: 150,
      tropism: 0.5,
      radial: 0,        // outward bias — how a colony expands from its inoculum
      rate: 1,          // simulation steps per frame at 60fps
      wander: 0.14,     // hyphae run fairly straight; this is the jitter
      fuseKeep: 0.3,    // chance a tip survives its own fusion and grows on
      presim: 0.4,
      pulseEvery: 2.6,
      waveEvery: 0,
      portals: 0,
      seed: 1337,
      readout: null,
      onStatus: null,
    }, opts);
    this.rng = mulberry32(this.o.seed);
    this.fine = document.createElement('canvas');
    this.glow = document.createElement('canvas');
    this.visible = false;
    this.started = false;
    this.acc = 0;
    this.w = 0; this.h = 0;
    this.resize(true);
  }

  /* ---------- geometry ---------- */

  resize(init) {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round(r.width));
    const h = Math.max(2, Math.round(r.height));
    if (!init && Math.abs(w - this.w) < 3 && Math.abs(h - this.h) < 3) return;
    this.w = w; this.h = h;
    this.cx = w / 2; this.cy = h / 2;
    this.R = Math.min(w, h) / 2 - 2;
    for (const c of [this.canvas, this.fine, this.glow]) {
      c.width = Math.round(w * DPR);
      c.height = Math.round(h * DPR);
    }
    this.fctx = this.fine.getContext('2d');
    this.gctx = this.glow.getContext('2d');
    for (const c of [this.ctx, this.fctx, this.gctx]) {
      c.setTransform(DPR, 0, 0, DPR, 0, 0);
      c.lineCap = 'round';
      c.lineJoin = 'round';
    }
    this.reset();
  }

  inBounds(x, y) {
    if (this.o.disc) {
      const dx = x - this.cx, dy = y - this.cy;
      return dx * dx + dy * dy < this.R * this.R;
    }
    return x > 1 && y > 1 && x < this.w - 1 && y < this.h - 1;
  }

  randPoint(inset = 0.94) {
    if (this.o.disc) {
      const a = this.rng() * TAU;
      const r = this.R * inset * Math.sqrt(this.rng());
      return { x: this.cx + Math.cos(a) * r, y: this.cy + Math.sin(a) * r };
    }
    // open ground: richer lower down, thinning toward the surface
    return { x: this.rng() * this.w, y: this.h * (1 - Math.pow(this.rng(), 1.55)) };
  }

  /* ---------- graph ---------- */

  gkey(x, y) { return ((x / CELL) | 0) * 100003 + ((y / CELL) | 0); }

  addNode(x, y, tipId, seq) {
    const i = this.nodes.length;
    this.nodes.push({ x, y, tip: tipId, seq });
    this.adj.push([]);
    const k = this.gkey(x, y);
    let a = this.grid.get(k);
    if (!a) { a = []; this.grid.set(k, a); }
    a.push(i);
    return i;
  }

  addEdge(a, b, w) {
    if (a === b || a < 0 || b < 0) return -1;
    const na = this.nodes[a], nb = this.nodes[b];
    const len = Math.hypot(nb.x - na.x, nb.y - na.y) || 0.01;
    const i = this.edges.length;
    this.edges.push({ a, b, len, cut: false, w: w || 1 });
    this.adj[a].push({ n: b, w: len, e: i });
    this.adj[b].push({ n: a, w: len, e: i });
    return i;
  }

  nearNode(x, y, r, tip) {
    const gx = (x / CELL) | 0, gy = (y / CELL) | 0;
    const r2 = r * r;
    let best = -1, bd = r2;
    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iy = gy - 1; iy <= gy + 1; iy++) {
        const arr = this.grid.get(ix * 100003 + iy);
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const idx = arr[k];
          const n = this.nodes[idx];
          if (n.tip === tip.id && tip.seq - n.seq < 26) continue;
          const dx = n.x - x, dy = n.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bd) { bd = d2; best = idx; }
        }
      }
    }
    return best;
  }

  /* ---------- lifecycle ---------- */

  reset() {
    const area = this.o.disc ? Math.PI * this.R * this.R : this.w * this.h;
    this.maxNodes = Math.round(clamp(area / this.o.density, 700, 11000));
    this.cap = this.maxNodes;
    // wound response and dropped nutrients both raise the cap over time —
    // give that a ceiling so a long scalpel session can't grow the graph
    // (and every Dijkstra reroute on it) without bound
    this.hardCap = Math.round(this.maxNodes * 1.6);
    this.maxTips = Math.round(clamp(area / this.o.tipArea, 7, this.o.maxTipsCap));
    this.nodes = []; this.adj = []; this.edges = [];
    this.tips = []; this.attr = []; this.pulses = [];
    this.grid = new Map();
    this.portals = [];
    this.tipId = 0;
    this.stats = { fuse: 0, cut: 0 };
    this.mature = false;
    this.wave = null; this.dist = null;
    this.cutLine = null; this.bridged = 0; this.healTips = 0; this.wound = null;
    this.pulseTimer = 1.2;
    this.waveTimer = 3.5;
    this.statusState = null;
    this.t = 0;
    this.fieldPhase = this.rng() * 10;
    this.presimLeft = 0;
    this.started = false;
    this.fctx.clearRect(0, 0, this.w, this.h);
    this.gctx.clearRect(0, 0, this.w, this.h);
    this.structDirty = false;
    this.healCheck = 0;
    this.seed();
    const nodesPerStep = Math.max(1, this.maxTips / this.o.nodeEvery);
    const frac = REDUCE ? 0.98 : this.o.presim;
    this.presimLeft = Math.round((this.maxNodes * frac) / nodesPerStep);
    this.needsDraw = true;
  }

  mkTip(x, y, a, last, heal, gen) {
    const g = gen || 0;
    return {
      id: this.tipId++, x, y, a, last, seq: 0, n: 0, age: 0,
      target: null, grace: 16, heal: !!heal, gen: g,
      wgt: clamp(1 - g * 0.06, 0.42, 1),
      side: heal && this.cutLine ? this.sideOf(x, y) : 0,
    };
  }

  seedAt(x, y, dirs, spread) {
    const idx = this.addNode(x, y, -1, 0);
    for (let i = 0; i < dirs.length; i++) {
      this.tips.push(this.mkTip(x, y, dirs[i] + (this.rng() - 0.5) * (spread || 0.2), idx));
    }
    return idx;
  }

  seed() {
    const o = this.o, R = this.R;
    const nAttr = Math.round(clamp(this.maxNodes / 26, 18, 150));
    for (let i = 0; i < nAttr; i++) {
      const p = this.randPoint(0.9);
      this.attr.push({ x: p.x, y: p.y, used: false, flash: 0, born: 0 });
    }
    if (o.mode === 'field') {
      const n = Math.max(3, Math.round(this.w / 320));
      for (let i = 0; i < n; i++) {
        const x = (this.w * (i + 0.5)) / n + (this.rng() - 0.5) * 90;
        const idx = this.seedAt(clamp(x, 20, this.w - 20), this.h - 3, [-1.9, -1.5, -1.1, -0.6, -2.4], 0.3);
        this.portals.push(idx);
      }
      for (let i = 0; i < 2; i++) {
        const y = this.h * (0.3 + this.rng() * 0.5);
        const left = this.rng() < 0.5;
        const idx = this.seedAt(left ? 3 : this.w - 3, y, left ? [-0.3, 0.15, 0.5] : [Math.PI + 0.3, Math.PI - 0.15, Math.PI - 0.5], 0.25);
        this.portals.push(idx);
      }
    } else if (o.mode === 'trade' || o.mode === 'sever') {
      const hosts = o.mode === 'sever' ? 2 : 3;
      for (let i = 0; i < hosts; i++) {
        const a = o.mode === 'sever' ? (i === 0 ? Math.PI : 0) : -Math.PI / 2 + (i * TAU) / hosts;
        const x = this.cx + Math.cos(a) * R * 0.9;
        const y = this.cy + Math.sin(a) * R * 0.9;
        const inward = Math.atan2(this.cy - y, this.cx - x);
        const idx = this.seedAt(x, y, [inward - 0.55, inward - 0.18, inward + 0.18, inward + 0.55], 0.16);
        this.portals.push(idx);
      }
      // a little interior noise so routes are genuinely braided
      for (let i = 0; i < 2; i++) {
        const p = this.randPoint(0.45);
        this.seedAt(p.x, p.y, [0, 2.1, 4.2], 0.4);
      }
    } else {
      // colony / signal: inoculation at centre, radial
      const dirs = [];
      const k = 7;
      for (let i = 0; i < k; i++) dirs.push((i * TAU) / k);
      const idx = this.seedAt(this.cx + (this.rng() - 0.5) * 20, this.cy + (this.rng() - 0.5) * 20, dirs, 0.35);
      this.portals.push(idx);
    }
  }

  /* ---------- drawing primitives ---------- */

  drawSeg(ax, ay, bx, by, boost) {
    // both bloom passes stay in the hyphae family (--hyphae #d8f5e8) — a
    // stray teal/blue haze here would drift the whole culture off-palette
    const g = this.gctx, f = this.fctx;
    const b = boost || 1;
    g.strokeStyle = 'rgba(216,245,232,' + (0.045 * b).toFixed(4) + ')';
    g.lineWidth = 4.2;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    if (!fast) {
      g.strokeStyle = 'rgba(216,245,232,' + (0.012 * b).toFixed(4) + ')';
      g.lineWidth = 11;
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    }
    f.strokeStyle = 'rgba(216,245,232,' + (0.42 * b).toFixed(4) + ')';
    f.lineWidth = 1;
    f.beginPath(); f.moveTo(ax, ay); f.lineTo(bx, by); f.stroke();
  }

  redrawStructure() {
    this.fctx.clearRect(0, 0, this.w, this.h);
    this.gctx.clearRect(0, 0, this.w, this.h);
    const ns = this.nodes;
    for (let i = 0; i < this.edges.length; i++) {
      const e = this.edges[i];
      if (e.cut) continue;
      const a = ns[e.a], b = ns[e.b];
      this.drawSeg(a.x, a.y, b.x, b.y, e.w);
    }
  }

  /* ---------- growth ---------- */

  step() {
    const o = this.o;
    if (this.nodes.length >= this.cap) {
      if (this.tips.length) this.tips.length = 0;
      this.mature = true;
      return;
    }
    const tips = this.tips;
    for (let i = tips.length - 1; i >= 0; i--) {
      const t = tips[i];
      // a wound response is not instant: the fungus takes hours to answer
      if (t.delay > 0) { t.delay--; continue; }
      t.age++;
      if (t.grace > 0) t.grace--;

      // re-target every sixth step. A nutrient claimed by another tip is
      // ignored for a while, so tips fan out instead of braiding into cables.
      if (!t.target || t.target.used || t.age % 6 === 0) {
        let best = null, bd = o.senseR * o.senseR;
        const cosA = Math.cos(t.a), sinA = Math.sin(t.a);
        for (let k = 0; k < this.attr.length; k++) {
          const a = this.attr[k];
          if (a.used) continue;
          if (a.claim !== t.id && a.claim !== undefined && this.t - a.claimT < 90) continue;
          const dx = a.x - t.x, dy = a.y - t.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= bd) continue;
          // never turn back on itself: only nutrients ahead of the tip count
          if (!t.heal && (dx * cosA + dy * sinA) < 0.15 * Math.sqrt(d2)) continue;
          bd = d2; best = a;
        }
        if (best) { best.claim = t.id; best.claimT = this.t; }
        t.target = best;
      }

      let turn = (this.rng() - 0.5) * o.wander;
      turn += 0.022 * Math.sin(t.x * 0.0115 + t.y * 0.0091 + this.fieldPhase);
      if (t.target) {
        let diff = Math.atan2(t.target.y - t.y, t.target.x - t.x) - t.a;
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        if (Math.abs(diff) > 1.35 && !t.heal) t.target = null;
        else turn += clamp(diff, -0.11, 0.11) * (t.heal ? 1.5 : o.tropism);
      }
      if (o.radial && !t.heal) {
        const rx = t.x - this.cx, ry = t.y - this.cy;
        if (rx * rx + ry * ry > 400) {
          let od = Math.atan2(ry, rx) - t.a;
          while (od > Math.PI) od -= TAU;
          while (od < -Math.PI) od += TAU;
          turn += clamp(od, -0.1, 0.1) * o.radial;
        }
      }
      t.a += turn;

      const sl = t.heal ? o.stepLen * 0.66 : o.stepLen;
      const nx = t.x + Math.cos(t.a) * sl;
      const ny = t.y + Math.sin(t.a) * sl;
      if (!this.inBounds(nx, ny)) { tips.splice(i, 1); continue; }

      const hit = t.grace > 0 ? -1 : this.nearNode(nx, ny, o.fuseR, t);
      this.drawSeg(t.x, t.y, nx, ny, t.wgt);
      t.x = nx; t.y = ny;

      if (hit >= 0) {
        this.addEdge(t.last, hit, t.wgt);
        this.stats.fuse++;
        if (t.heal && this.cutLine && this.sideOf(this.nodes[hit].x, this.nodes[hit].y) !== t.side) {
          this.bridged++;
        }
        // most tips stop at a graft; a few press on through the junction
        if (this.rng() > o.fuseKeep) { tips.splice(i, 1); continue; }
        t.last = hit; t.grace = 12; t.n = 0;
        t.a += (this.rng() < 0.5 ? -1 : 1) * (0.3 + this.rng() * 0.4);
        continue;
      }

      if (++t.n >= o.nodeEvery) {
        t.n = 0; t.seq++;
        const idx = this.addNode(t.x, t.y, t.id, t.seq);
        this.addEdge(t.last, idx, t.wgt);
        t.last = idx;
      }

      if (t.target) {
        const dx = t.target.x - t.x, dy = t.target.y - t.y;
        if (dx * dx + dy * dy < 30) {
          t.target.used = true;
          t.target.flash = 1;
          t.target = null;
          // a fed tip is a vigorous tip: thicker, and it forks
          t.gen = Math.max(0, t.gen - 3);
          t.wgt = clamp(1 - t.gen * 0.06, 0.42, 1);
          for (let b = 0; b < 2 && tips.length < this.maxTips; b++) {
            tips.push(this.mkTip(t.x, t.y, t.a + (b ? 1 : -1) * (0.6 + this.rng() * 0.7), t.last, false, t.gen + 1));
          }
          if (this.attr.length < 220) {
            const p = this.randPoint(0.9);
            this.attr.push({ x: p.x, y: p.y, used: false, flash: 0, born: 0 });
          }
        }
      }

      if (tips.length < this.maxTips && this.rng() < o.branch) {
        tips.push(this.mkTip(
          t.x, t.y,
          t.a + (this.rng() < 0.5 ? -1 : 1) * (0.5 + this.rng() * 0.55),
          t.last, false, t.gen + 1
        ));
      }
    }

    this.t++;
    // keep the growing front populated: tips are lost at the rim and at grafts
    if (tips.length < this.maxTips * 0.45 && this.t % 9 === 0 && this.nodes.length < this.cap) {
      this.reseed();
    }
  }

  reseed() {
    if (!this.nodes.length) return;
    const k = Math.min(5, Math.max(1, Math.round(this.maxTips * 0.12)));
    for (let i = 0; i < k; i++) {
      if (this.tips.length >= this.maxTips) break;
      const idx = (this.rng() * this.nodes.length) | 0;
      const n = this.nodes[idx];
      this.tips.push(this.mkTip(n.x, n.y, this.rng() * TAU, idx, false, 2));
    }
    let live = 0;
    for (const a of this.attr) if (!a.used) live++;
    if (live < 6 && this.attr.length < 200) {
      for (let i = 0; i < 14; i++) {
        const p = this.randPoint(0.9);
        this.attr.push({ x: p.x, y: p.y, used: false, flash: 0, born: 0 });
      }
    }
  }

  /* ---------- routing ---------- */

  distances(src) {
    const N = this.nodes.length;
    const d = new Float32Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    d[src] = 0;
    const h = new Heap();
    h.push(src, 0);
    while (h.size) {
      const u = h.pop();
      const du = d[u];
      const list = this.adj[u];
      for (let i = 0; i < list.length; i++) {
        const l = list[i];
        if (this.edges[l.e].cut) continue;
        const nd = du + l.w;
        if (nd < d[l.n]) { d[l.n] = nd; prev[l.n] = u; h.push(l.n, nd); }
      }
    }
    return { d, prev };
  }

  route(from, to) {
    if (from == null || to == null || from === to) return null;
    if (from >= this.nodes.length || to >= this.nodes.length) return null;
    const { d, prev } = this.distances(from);
    if (!isFinite(d[to])) return null;
    const path = [];
    let cur = to;
    let guard = 0;
    while (cur !== -1 && guard++ < 40000) { path.push(cur); if (cur === from) break; cur = prev[cur]; }
    path.reverse();
    if (path[0] !== from) return null;
    return this.makePulsePath(path);
  }

  makePulsePath(path) {
    const cum = new Float32Array(path.length);
    const ns = this.nodes;
    for (let i = 1; i < path.length; i++) {
      const a = ns[path[i - 1]], b = ns[path[i]];
      cum[i] = cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y);
    }
    const edgeIds = [];
    for (let i = 1; i < path.length; i++) {
      const list = this.adj[path[i - 1]];
      for (let k = 0; k < list.length; k++) if (list[k].n === path[i]) { edgeIds.push(list[k].e); break; }
    }
    return { path, cum, edgeIds, total: cum[cum.length - 1] };
  }

  spawnPulse(from, to) {
    const r = this.route(from, to);
    if (!r || r.total < 20) return;
    this.pulses.push({
      ...r, pos: 0, from, to, stalled: false, retry: 0, life: 0,
    });
  }

  autoPulse() {
    const P = this.portals;
    if (this.o.mode === 'field') {
      if (this.nodes.length < 60) return;
      const a = (this.rng() * this.nodes.length) | 0;
      const b = (this.rng() * this.nodes.length) | 0;
      const na = this.nodes[a], nb = this.nodes[b];
      if (Math.hypot(na.x - nb.x, na.y - nb.y) < this.w * 0.3) return;
      this.spawnPulse(a, b);
    } else if (P.length >= 2) {
      let i = (this.rng() * P.length) | 0;
      let j = (i + 1 + ((this.rng() * (P.length - 1)) | 0)) % P.length;
      this.spawnPulse(P[i], P[j]);
    }
  }

  startWave(nodeIdx) {
    if (this.nodes.length < 40) return;
    const idx = nodeIdx != null ? nodeIdx : (this.rng() * this.nodes.length) | 0;
    const { d } = this.distances(idx);
    let max = 0;
    for (let i = 0; i < d.length; i++) if (isFinite(d[i]) && d[i] > max) max = d[i];
    this.dist = d;
    this.wave = { r: 0, max, src: idx };
  }

  nearestNode(x, y) {
    let best = -1, bd = Infinity;
    const ns = this.nodes;
    for (let i = 0; i < ns.length; i++) {
      const dx = ns[i].x - x, dy = ns[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = i; }
    }
    return best;
  }

  /* ---------- interaction ---------- */

  sideOf(x, y) {
    const c = this.cutLine;
    if (!c) return 0;
    return Math.sign((c.x1 - c.x0) * (y - c.y0) - (c.y1 - c.y0) * (x - c.x0)) || 1;
  }

  cut(x0, y0, x1, y1) {
    const ns = this.nodes;
    const BLADE = 9;                 // the scalpel takes a swath, not a hairline
    const B2 = BLADE * BLADE;
    let n = 0;
    let mx = 0, my = 0;
    const ends = [];
    for (let i = 0; i < this.edges.length; i++) {
      const e = this.edges[i];
      if (e.cut) continue;
      const a = ns[e.a], b = ns[e.b];
      const da = pointSegD2(a.x, a.y, x0, y0, x1, y1);
      const db = pointSegD2(b.x, b.y, x0, y0, x1, y1);
      if (da < B2 || db < B2 || segHit(a.x, a.y, b.x, b.y, x0, y0, x1, y1)) {
        e.cut = true; n++;
        mx += (a.x + b.x) / 2; my += (a.y + b.y) / 2;
        // only nodes outside the swath are wound faces; the rest is dead tissue
        if (da > B2) ends.push(e.a);
        if (db > B2) ends.push(e.b);
      }
    }
    if (!n) return 0;
    this.stats.cut += n;
    mx /= n; my /= n;
    this.cutLine = { x0, y0, x1, y1 };
    this.bridged = 0;
    // rebuild adjacency without severed edges; repaint at most once a frame
    for (let i = 0; i < this.adj.length; i++) this.adj[i] = this.adj[i].filter((l) => !this.edges[l.e].cut);
    this.structDirty = true;
    // wound response: nutrients in the gap, new tips from both faces —
    // a fast drag calls cut() many times, so every growth here is capped
    this.cap = Math.min(this.hardCap, Math.max(this.cap, this.nodes.length + 420));
    this.mature = false;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
      if (this.inBounds(px, py) && this.attr.length < 260) this.attr.push({ x: px, y: py, used: false, flash: 0.6, born: 0 });
    }
    const pick = Math.min(ends.length, 9);
    for (let i = 0; i < pick; i++) {
      if (this.tips.length >= this.maxTips + 24) break; // bound the tip count a scalpel drag can create
      const idx = ends[((i * ends.length) / pick) | 0];
      const nd = ns[idx];
      if (!nd) continue;
      // aim across the wound, not along it
      const a = Math.atan2(my - nd.y, mx - nd.x) + (this.rng() - 0.5) * 0.7;
      const tip = this.mkTip(nd.x, nd.y, a, idx, true);
      tip.grace = 22;
      tip.delay = 55 + Math.round(this.rng() * 130) + i * 8;
      this.tips.push(tip);
    }
    this.healTips = this.tips.length;
    this.wound = { x0, y0, x1, y1, f: 1 };
    // living traffic must find another way
    for (const p of this.pulses) p.needsReroute = true;
    this.setStatus('cut', `Severed — ${n} filaments — re-routing`);
    this.cutAt = performance.now();
    this.needsDraw = true;
    return n;
  }

  setStatus(state, text) {
    if (this.statusState === state && this.statusText === text) return;
    this.statusState = state;
    this.statusText = text;
    if (this.o.onStatus) this.o.onStatus(state, text);
  }

  dropNutrient(x, y) {
    if (!this.inBounds(x, y)) return;
    // a double-click is trivially spammable — cap the attractor pool so a
    // fast clicker can't grow it (and the per-step scan of it) without bound
    if (this.attr.length < 260) this.attr.push({ x, y, used: false, flash: 1, born: 0 });
    this.cap = Math.min(this.hardCap, Math.max(this.cap, this.nodes.length + 220));
    this.mature = false;
    // wake the nearest structure so something visibly answers
    const near = this.nearestNode(x, y);
    if (near >= 0) {
      const n = this.nodes[near];
      for (let i = 0; i < 3; i++) {
        if (this.tips.length >= this.maxTips + 6) break;
        this.tips.push(this.mkTip(n.x, n.y, Math.atan2(y - n.y, x - n.x) + (this.rng() - 0.5) * 0.6, near));
      }
    }
    this.needsDraw = true;
  }

  /* ---------- per-frame ---------- */

  update(dt, mult) {
    // chunked pre-simulation: the culture is already established when first seen
    if (this.presimLeft > 0) {
      const chunk = Math.min(this.presimLeft, Math.max(14, Math.round(5200 / this.maxTips)));
      for (let i = 0; i < chunk; i++) this.step();
      this.presimLeft -= chunk;
      this.needsDraw = true;
      if (this.presimLeft > 0) return;
    }

    if (REDUCE) {
      // calm fallback: settle to a finished culture, then hold perfectly still
      if (!this.mature) {
        for (let i = 0; i < 140; i++) this.step();
        this.needsDraw = true;
      }
      return;
    }

    this.acc += dt * 60 * this.o.rate * mult;
    let steps = Math.min(this.o.rate * 26 + 2, Math.floor(this.acc));
    this.acc -= steps;
    fast = mult > 1;
    while (steps-- > 0) this.step();
    fast = false;

    const pm = mult > 1 ? 3 : 1;

    // attractor flashes
    for (let i = this.attr.length - 1; i >= 0; i--) {
      const a = this.attr[i];
      if (a.flash > 0) a.flash = Math.max(0, a.flash - dt * 1.5);
      if (a.used && a.flash <= 0 && a.born === 0) this.attr.splice(i, 1);
    }

    // pulses
    if (this.o.pulseEvery) {
      this.pulseTimer -= dt * pm;
      if (this.pulseTimer <= 0 && this.pulses.length < 5) {
        this.pulseTimer = this.o.pulseEvery * (0.7 + this.rng() * 0.7);
        this.autoPulse();
      }
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.life += dt;
      if (p.needsReroute) {
        p.needsReroute = false;
        let broken = false;
        for (const e of p.edgeIds) if (this.edges[e].cut) { broken = true; break; }
        if (broken) this.reroutePulse(p);
      }
      if (p.stalled) {
        p.retry -= dt;
        if (p.retry <= 0) { p.retry = 0.45; this.reroutePulse(p); }
        continue;
      }
      p.pos += dt * 165 * pm;
      if (p.pos >= p.total) {
        // traffic thickens the road it used
        for (const e of p.edgeIds) {
          const ed = this.edges[e];
          if (!ed || ed.cut) continue;
          ed.w = Math.min(2.4, ed.w + 0.28);
          const a = this.nodes[ed.a], b = this.nodes[ed.b];
          this.drawSeg(a.x, a.y, b.x, b.y, 0.55);
        }
        this.pulses.splice(i, 1);
      }
    }

    // signal waves
    if (this.o.waveEvery) {
      this.waveTimer -= dt * pm;
      if (this.waveTimer <= 0 && !this.wave) {
        this.waveTimer = this.o.waveEvery;
        this.startWave();
      }
    }
    if (this.wave) {
      this.wave.r += dt * 240 * pm;
      if (this.wave.r > this.wave.max + 70) this.wave = null;
    }

    if (this.wound && this.wound.f > 0) this.wound.f = Math.max(0, this.wound.f - dt * 1.1);

    // healing verdict — checked on a timer, never per frame (Dijkstra is not free)
    if (this.cutLine) {
      this.healCheck -= dt;
      if (this.bridged >= 3) {
        this.setStatus('healed', `Healed — ${this.bridged} new filaments crossed the scar`);
        this.cutLine = null;
      } else if (this.bridged >= 1) {
        this.setStatus('healing', 'Healing — new growth is crossing the wound');
      } else if (this.healCheck <= 0) {
        this.healCheck = 0.7;
        if (this.statusState === 'cut' && performance.now() - this.cutAt > 1400 && this.portals.length > 1) {
          if (this.route(this.portals[0], this.portals[1])) {
            this.setStatus('rerouted', 'Re-routed — traffic took the long way round');
          }
        }
      }
    }
    this.needsDraw = true;
  }

  reroutePulse(p) {
    // find where the bead currently is, then look for a new way onward
    let i = 0;
    while (i < p.cum.length - 1 && p.cum[i + 1] < p.pos) i++;
    const here = p.path[i];
    const r = this.route(here, p.to);
    if (r) {
      Object.assign(p, r);
      p.pos = 0; p.stalled = false; p.from = here;
    } else {
      p.stalled = true;
      p.pos = Math.min(p.pos, p.total);
      if (!p.retry) p.retry = 0.45;
    }
  }

  posAt(p, s) {
    const cum = p.cum, path = p.path, ns = this.nodes;
    const t = clamp(s, 0, p.total);
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= t) lo = mid; else hi = mid;
    }
    const a = ns[path[lo]], b = ns[path[hi]];
    const seg = cum[hi] - cum[lo] || 1;
    const f = (t - cum[lo]) / seg;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  draw(time) {
    const ctx = this.ctx;
    if (this.structDirty) { this.structDirty = false; this.redrawStructure(); }
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1;
    ctx.drawImage(this.glow, 0, 0, this.w, this.h);
    ctx.drawImage(this.fine, 0, 0, this.w, this.h);

    // nutrients waiting to be found
    for (let i = 0; i < this.attr.length; i++) {
      const a = this.attr[i];
      if (a.used) {
        if (a.flash > 0) glowDot(ctx, SPR.amber, a.x, a.y, 5 + (1 - a.flash) * 26, a.flash * 0.5);
        continue;
      }
      const pulse = 0.55 + 0.45 * Math.sin(time * 0.0016 + a.x * 0.05);
      glowDot(ctx, SPR.amber, a.x, a.y, 3.4 + pulse * 1.6, 0.12 + pulse * 0.1 + a.flash * 0.5);
    }

    // signal wavefront, travelling along the real graph
    if (this.wave && this.dist) {
      const band = 52, r = this.wave.r, ns = this.nodes, d = this.dist;
      ctx.lineCap = 'round';
      for (let i = 0; i < this.edges.length; i++) {
        const e = this.edges[i];
        if (e.cut) continue;
        const da = d[e.a], db = d[e.b];
        if (!isFinite(da) || !isFinite(db)) continue;
        const m = (da + db) * 0.5;
        const k = r - m;
        if (k < 0 || k > band) continue;
        const f = 1 - k / band;
        const a = ns[e.a], b = ns[e.b];
        ctx.strokeStyle = `rgba(175,130,255,${(f * 0.75).toFixed(3)})`;
        ctx.lineWidth = 0.8 + f * 1.5;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      const src = ns[this.wave.src];
      if (src) glowDot(ctx, SPR.uv, src.x, src.y, 13, 0.4);
    }

    // nutrient traffic
    for (let i = 0; i < this.pulses.length; i++) {
      const p = this.pulses[i];
      const head = this.posAt(p, p.pos);
      // lit wire behind the bead
      const ns = this.nodes;
      let lo = 0;
      while (lo < p.cum.length - 1 && p.cum[lo + 1] < p.pos) lo++;
      const tailLen = 46;
      ctx.lineCap = 'round';
      for (let k = lo; k >= 0; k--) {
        const back = p.pos - p.cum[k];
        if (back > tailLen) break;
        const a = ns[p.path[k]];
        const b = k === lo ? head : ns[p.path[k + 1]];
        const f = 1 - back / tailLen;
        ctx.strokeStyle = `rgba(255,205,120,${(f * 0.6).toFixed(3)})`;
        ctx.lineWidth = 0.9 + f * 1.4;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      const dim = p.stalled ? 0.35 + 0.25 * Math.sin(time * 0.008) : 1;
      glowDot(ctx, SPR.amber, head.x, head.y, 9, 0.75 * dim);
      glowDot(ctx, SPR.amber, head.x, head.y, 3, 0.9 * dim);
    }

    // living tips
    for (let i = 0; i < this.tips.length; i++) {
      const t = this.tips[i];
      const heal = t.heal;
      glowDot(ctx, heal ? SPR.uv : SPR.hyphae, t.x, t.y, heal ? 10 : 7.5, 0.4);
      glowDot(ctx, SPR.hyphae, t.x, t.y, 1.9, 0.85);
    }

    // hosts
    if (this.o.mode === 'trade' || this.o.mode === 'sever') {
      for (const idx of this.portals) {
        const n = this.nodes[idx];
        if (!n) continue;
        glowDot(ctx, SPR.amber, n.x, n.y, 15, 0.22);
        ctx.strokeStyle = 'rgba(255,200,107,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(n.x, n.y, 6.5, 0, TAU); ctx.stroke();
      }
    }

    // the wound itself, glowing violet as it is made
    if (this.wound && this.wound.f > 0) {
      const wd = this.wound;
      ctx.strokeStyle = `rgba(159,107,255,${(wd.f * 0.5).toFixed(3)})`;
      ctx.lineWidth = 2 + wd.f * 16;
      ctx.beginPath(); ctx.moveTo(wd.x0, wd.y0); ctx.lineTo(wd.x1, wd.y1); ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // scalpel trace
    if (this.scalpel) {
      const s = this.scalpel;
      ctx.strokeStyle = 'rgba(159,107,255,0.85)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
      ctx.setLineDash([]);
    }
    this.needsDraw = false;
  }

  writeReadout() {
    const el = this.o.readout;
    if (!el) return;
    const txt = `nodes ${this.nodes.length.toLocaleString('en-GB')} — tips ${this.tips.length} — fusions ${this.stats.fuse}` +
      (this.stats.cut ? ` — cut ${this.stats.cut}` : '');
    if (el.textContent !== txt) el.textContent = txt;
  }
}

/* ============================================================
   Wiring
   ============================================================ */

const sims = [];
const state = { lapse: false, day: 12, hidden: false };

function register(canvasId, opts) {
  const cv = document.getElementById(canvasId);
  if (!cv) return null;
  const sim = new Culture(cv, opts);
  sims.push(sim);
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) sim.visible = e.isIntersecting;
  }, { rootMargin: '220px 0px' });
  io.observe(cv);
  return sim;
}

const hero = register('c-hero', {
  mode: 'field', disc: false, density: 96, tipArea: 8200, maxTipsCap: 150,
  stepLen: 1.8, nodeEvery: 4, branch: 0.032, senseR: 110, tropism: 0.45,
  wander: 0.10, fuseKeep: 0.34, rate: 0.5,
  presim: 0.46, pulseEvery: 3.6, waveEvery: 9.5, seed: 20260712,
});

const growth = register('c-growth', {
  mode: 'colony', disc: true, density: 66, tipArea: 4000, maxTipsCap: 84,
  stepLen: 1.6, nodeEvery: 4, branch: 0.042, senseR: 78, tropism: 0.55,
  wander: 0.095, fuseKeep: 0.28, rate: 0.72, radial: 0.55,
  presim: 0.42, pulseEvery: 0, waveEvery: 0, seed: 7741,
  readout: document.getElementById('r-growth'),
});

const trade = register('c-trade', {
  mode: 'trade', disc: true, density: 72, tipArea: 4400, maxTipsCap: 74,
  stepLen: 1.6, nodeEvery: 4, branch: 0.04, senseR: 85, tropism: 0.5,
  wander: 0.095, fuseKeep: 0.3, rate: 0.72,
  presim: 0.6, pulseEvery: 1.9, waveEvery: 0, seed: 3312,
  readout: document.getElementById('r-trade'),
});

const severEl = document.getElementById('s-sever');
const sever = register('c-sever', {
  mode: 'sever', disc: true, density: 70, tipArea: 4200, maxTipsCap: 76,
  stepLen: 1.6, nodeEvery: 4, branch: 0.042, senseR: 85, tropism: 0.48,
  wander: 0.095, fuseKeep: 0.32, rate: 0.72,
  presim: 0.62, pulseEvery: 1.7, waveEvery: 0, seed: 9021,
  readout: document.getElementById('r-sever'),
  onStatus: (stateName, text) => {
    if (!severEl) return;
    severEl.dataset.state = stateName;
    severEl.textContent = text;
  },
});

const signal = register('c-signal', {
  mode: 'signal', disc: true, density: 68, tipArea: 4100, maxTipsCap: 80,
  stepLen: 1.6, nodeEvery: 4, branch: 0.041, senseR: 80, tropism: 0.5,
  wander: 0.095, fuseKeep: 0.3, rate: 0.72, radial: 0.32,
  presim: 0.55, pulseEvery: 0, waveEvery: 5.2, seed: 5150,
  readout: document.getElementById('r-signal'),
});

// the closing bed: a slow, wide culture under the last words
register('c-coda', {
  mode: 'field', disc: false, density: 110, tipArea: 9000, maxTipsCap: 90,
  stepLen: 1.8, nodeEvery: 4, branch: 0.03, senseR: 110, tropism: 0.45,
  wander: 0.10, fuseKeep: 0.34, rate: 0.42,
  presim: 0.5, pulseEvery: 5.5, waveEvery: 13, seed: 88231,
});

/* ---------- interactions ---------- */

function localPoint(sim, ev) {
  const r = sim.canvas.getBoundingClientRect();
  return { x: ((ev.clientX - r.left) / r.width) * sim.w, y: ((ev.clientY - r.top) / r.height) * sim.h };
}

for (const sim of sims) {
  if (!sim) continue;
  const cv = sim.canvas;
  cv.addEventListener('dblclick', (ev) => {
    const p = localPoint(sim, ev);
    sim.dropNutrient(p.x, p.y);
    if (REDUCE) sim.draw(performance.now());
  });
}

if (signal) {
  signal.canvas.addEventListener('pointerdown', (ev) => {
    const p = localPoint(signal, ev);
    const idx = signal.nearestNode(p.x, p.y);
    if (idx >= 0) signal.startWave(idx);
    if (REDUCE) signal.draw(performance.now());
  });
}

if (sever) {
  const cv = sever.canvas;
  let drag = null;
  cv.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    cv.setPointerCapture(ev.pointerId);
    const p = localPoint(sever, ev);
    drag = { x0: p.x, y0: p.y, lx: p.x, ly: p.y };
    sever.scalpel = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  });
  cv.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const p = localPoint(sever, ev);
    sever.scalpel = { x0: drag.x0, y0: drag.y0, x1: p.x, y1: p.y };
    if (Math.hypot(p.x - drag.lx, p.y - drag.ly) > 6) {
      sever.cut(drag.lx, drag.ly, p.x, p.y);
      drag.lx = p.x; drag.ly = p.y;
      if (REDUCE) sever.draw(performance.now());
    }
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    sever.scalpel = null;
    sever.needsDraw = true;
    if (REDUCE) sever.draw(performance.now());
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', end);

  const btnSever = document.getElementById('btn-sever');
  if (btnSever) btnSever.addEventListener('click', () => {
    const a = Math.random() * Math.PI;
    const R = sever.R * 0.82;
    const n = sever.cut(
      sever.cx + Math.cos(a) * R, sever.cy + Math.sin(a) * R,
      sever.cx - Math.cos(a) * R, sever.cy - Math.sin(a) * R
    );
    if (!n && severEl) severEl.textContent = 'No filaments on that line — try again';
    if (REDUCE) sever.draw(performance.now());
  });
  const btnRegrow = document.getElementById('btn-regrow');
  if (btnRegrow) btnRegrow.addEventListener('click', () => {
    sever.o.seed = (Math.random() * 1e9) | 0;
    sever.rng = mulberry32(sever.o.seed);
    sever.reset();
    if (severEl) { severEl.dataset.state = ''; severEl.textContent = 'Fresh inoculation — two hosts, one route'; }
    if (REDUCE) sever.draw(performance.now());
  });
}

/* time-lapse */
const lapseBtn = document.getElementById('lapse');
if (lapseBtn) {
  lapseBtn.addEventListener('click', () => {
    state.lapse = !state.lapse;
    lapseBtn.setAttribute('aria-pressed', String(state.lapse));
  });
}

/* UV lamp halo */
const halo = document.getElementById('halo');
const pointer = { x: innerWidth / 2, y: innerHeight * 0.4, tx: innerWidth / 2, ty: innerHeight * 0.4, on: false };
if (halo && !REDUCE && window.matchMedia('(pointer: fine)').matches) {
  window.addEventListener('pointermove', (ev) => {
    pointer.tx = ev.clientX; pointer.ty = ev.clientY;
    if (!pointer.on) { pointer.on = true; pointer.x = ev.clientX; pointer.y = ev.clientY; halo.style.opacity = '1'; }
  }, { passive: true });
}

/* clock */
const clockEl = document.getElementById('clock');

/* resize */
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { for (const s of sims) if (s) s.resize(false); }, 220);
}, { passive: true });

/* ---------- one loop to drive it all ---------- */

let last = performance.now();
let readoutTimer = 0;
let raf = 0;

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const mult = state.lapse ? 20 : 1;

  if (halo && pointer.on) {
    pointer.x += (pointer.tx - pointer.x) * 0.14;
    pointer.y += (pointer.ty - pointer.y) * 0.14;
    halo.style.transform = `translate3d(${pointer.x.toFixed(1)}px, ${pointer.y.toFixed(1)}px, 0)`;
  }

  for (let i = 0; i < sims.length; i++) {
    const s = sims[i];
    if (!s || !s.visible) continue;
    s.update(dt, mult);
    if (s.needsDraw) s.draw(now);
  }

  readoutTimer -= dt;
  if (readoutTimer <= 0) {
    readoutTimer = 0.25;
    for (const s of sims) if (s && s.visible) s.writeReadout();
    state.day += 0.25 * (state.lapse ? 0.42 : 0.021);
    if (clockEl) clockEl.textContent = `Day ${state.day.toFixed(1)} — 21.4 °C`;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(raf); raf = 0;
  } else if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
});

// initial layout can settle before the first measurement (fonts, sticky, etc.)
requestAnimationFrame(() => {
  for (const s of sims) if (s) s.resize(false);
  last = performance.now();
  raf = requestAnimationFrame(frame);
});
