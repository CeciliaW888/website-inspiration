// engine.js — the Bloom Engine itself.
//
// Particles are released into a baked curl field and advected; every step is
// deposited as translucent ink. Nothing is composed. Density is the only
// drawing instrument: where paths agree, the image thickens.

import { mulberry32, buildFlowField } from './noise.js';
import { makePalette, oklchToHex } from './palette.js';

const TMP = new Float32Array(2);

export const DEFAULTS = {
  recipe: 'analogous-spark',
  baseHue: null,
  fieldScale: 2.4,
  turbulence: 0.5,
  particles: 6000,
  life: 300,
  stepLen: 0.0021,
  weight: 2.0,
  alpha: 0.06,
  blend: 'lighter',
  spawn: 'uniform',
  drift: [0, 0],
  swirl: 0,
  colorScale: 1.5,
  sparkChance: 0.07,
};

export class Bloom {
  constructor(canvas, params = {}, seed = 1, fidelity = 1) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.params = { ...DEFAULTS, ...params };
    this.seed = seed >>> 0;
    // Stroke count is resolution-independent: the artwork is defined by how
    // many paths it contains, not how many pixels they land on. Small preview
    // tiles trade stroke count for weight so density reads the same.
    this.fidelity = fidelity;
    this.w = 0; this.h = 0;
    this.done = false;
    this.index = 0;
    this.total = 0;
    this.strokes = 0;
    this.palette = null;
    this.onProgress = null;
  }

  measure(dprCap = 2) {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(dprCap, window.devicePixelRatio || 1);
    return {
      w: Math.max(2, Math.round(r.width * dpr)),
      h: Math.max(2, Math.round(r.height * dpr)),
    };
  }

  /** Size the backing store from a pre-measured box (no layout read per frame). */
  setSize(w, h) {
    if (w === this.w && h === this.h) return false;
    this.w = w; this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    return true;
  }

  restart() {
    const p = this.params;
    const rand = mulberry32(this.seed);
    const w = this.w, h = this.h;
    if (!w || !h) return;

    this.palette = makePalette(p.recipe, rand, p.baseHue);
    const pal = this.palette;

    // Ground: flat fill plus a barely-there centre lift, so density has depth.
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.bg.hex;
    ctx.fillRect(0, 0, w, h);
    const lift = oklchToHex(
      Math.min(0.98, Math.max(0.02, pal.bg.L + (pal.light ? -0.022 : 0.05))),
      pal.bg.C, pal.bg.H
    );
    const g = ctx.createRadialGradient(w * 0.5, h * 0.44, 0, w * 0.5, h * 0.44, Math.max(w, h) * 0.72);
    g.addColorStop(0, lift);
    g.addColorStop(1, pal.bg.hex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const aspect = w / h;
    this.field = buildFlowField({
      res: Math.max(96, Math.min(256, Math.round(Math.min(w, h) * 0.42))),
      rand,
      fieldScale: p.fieldScale,
      turbulence: p.turbulence,
      drift: p.drift,
      swirl: p.swirl,
      aspect,
    });

    // A second, much slower field decides colour regions — this is why the
    // work reads as a few coloured masses rather than confetti.
    this.colorField = buildFlowField({
      res: 64, rand, fieldScale: p.colorScale, turbulence: 0.2, aspect,
    });

    const f = this.fidelity;
    this.total = Math.max(60, Math.round(p.particles * f));
    this.inkAlpha = p.alpha * Math.pow(1 / f, 0.75);
    this.index = 0;
    this.strokes = 0;
    this.done = false;
    this.rand = rand;
    this.min = Math.min(w, h);
    this.step = p.stepLen * this.min;
    this.lw = Math.max(0.4, (p.weight * Math.pow(1 / f, 0.25) * this.min) / 1000);
    this.chunk = Math.max(12, Math.round(p.life / 12));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = p.blend;
    if (this.onProgress) this.onProgress(this);
  }

  spawn(rand) {
    const w = this.w, h = this.h, s = this.params.spawn;
    if (s === 'edge') return [rand() * w, h * (0.94 + rand() * 0.12)];
    if (s === 'band') return [rand() * w, h * (0.5 + (rand() - 0.5) * 0.44)];
    if (s === 'column') return [w * (0.5 + (rand() - 0.5) * 0.86), rand() * h];
    if (s === 'ring') {
      const a = rand() * Math.PI * 2;
      const r = (0.14 + rand() * 0.3) * Math.min(w, h);
      return [w * 0.5 + Math.cos(a) * r, h * 0.5 + Math.sin(a) * r];
    }
    return [rand() * w, rand() * h];
  }

  pickColor(x, y, rand) {
    const pal = this.palette;
    const n = pal.colors.length;
    this.colorField.sample(x / this.w, y / this.h, TMP);
    let t = (TMP[0] * 0.5 + TMP[1] * 0.35) * 0.9 + 0.5;
    t = Math.min(0.999, Math.max(0, t));
    let i = Math.floor(t * (n - 1));
    if (rand() < this.params.sparkChance) i = n - 1;
    return pal.colors[i];
  }

  /** Advance the artwork for at most `budget` milliseconds. */
  step_(budget) {
    if (this.done || !this.w) return;
    const t0 = performance.now();
    const ctx = this.ctx;
    const p = this.params;
    const rand = this.rand;
    const w = this.w, h = this.h;
    const margin = this.min * 0.12;
    const chunk = this.chunk;
    const life = p.life;

    ctx.globalCompositeOperation = p.blend;

    while (this.index < this.total) {
      let [x, y] = this.spawn(rand);
      const col = this.pickColor(x, y, rand);
      const aJit = 0.6 + rand() * 0.85;
      const wJit = 0.5 + rand() * 1.1;
      const len = Math.round(life * (0.55 + rand() * 0.75));
      ctx.strokeStyle = col.hex;

      let k = 0;
      while (k < len) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        const end = Math.min(len, k + chunk);
        for (; k < end; k++) {
          this.field.sample(x / w, y / h, TMP);
          x += TMP[0] * this.step;
          y += TMP[1] * this.step;
          ctx.lineTo(x, y);
        }
        const t = k / len;
        const env = Math.sin(Math.PI * Math.pow(t, 0.62));
        ctx.globalAlpha = this.inkAlpha * aJit * (0.18 + env * 0.95);
        ctx.lineWidth = this.lw * wJit * (0.45 + env * 0.7);
        ctx.stroke();
        this.strokes += chunk;
        if (x < -margin || x > w + margin || y < -margin || y > h + margin) break;
      }

      this.index++;
      // Checked every 4th particle rather than every 16th: with 'lighter'
      // compositing and thousands of strokes, 16 particles' worth of path
      // building can overshoot a 13ms budget noticeably before the check
      // ever fires. Finer-grained checks keep each job's overrun small
      // enough that the shared frame budget stays meaningful.
      if ((this.index & 3) === 0 && performance.now() - t0 > budget) break;
    }

    if (this.index >= this.total) {
      this.done = true;
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.onProgress) this.onProgress(this);
  }

  get progress() {
    return this.total ? Math.min(1, this.index / this.total) : 0;
  }
}

/** Render a full artwork off-screen at an arbitrary size (used for 2× export). */
export function renderOffscreen(params, seed, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const b = new Bloom(c, params, seed, 1);
  b.w = w; b.h = h;
  b.restart();
  return b;
}
