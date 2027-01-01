/* ------------------------------------------------------------------
   deco.js — a procedural art-deco ornament generator.

   Everything here is pure geometry: functions take parameters and
   return SVG path data strings. Nothing touches the DOM. The site
   composes these into sunburst fans, stepped frames, chevron runs and
   four distinct generative poster motifs.
   ------------------------------------------------------------------ */

/* xorshift32 — deterministic, so a given seed always draws the same
   ornament. Posters are "generative" but never random between loads. */
export function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  const step = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  /* warm up: xorshift's first outputs track the seed almost linearly,
     which would make nearby seeds pick the same ornament family */
  for (let i = 0; i < 6; i++) step();
  return step;
}

const n = (v) => (Math.round(v * 100) / 100);

/* A fan of straight rays sweeping between two angles. `taper` shortens
   the rays toward the edges of the fan, which is what gives deco
   sunbursts their scalloped silhouette. */
export function sunburst({ cx, cy, r0, r1, count, from = -Math.PI, to = 0, taper = 0, jitter = 0, rand }) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const a = from + (to - from) * t;
    const edge = Math.abs(t * 2 - 1);
    const j = rand && jitter ? (rand() - 0.5) * jitter : 0;
    const len = r1 * (1 - taper * edge * edge) * (1 + j);
    out.push(
      `M${n(cx + Math.cos(a) * r0)} ${n(cy + Math.sin(a) * r0)}` +
      `L${n(cx + Math.cos(a) * len)} ${n(cy + Math.sin(a) * len)}`
    );
  }
  return out;
}

/* Concentric half-arcs — the "rising sun" motif. */
export function arcRings({ cx, cy, r0, gap, count, from = Math.PI, to = 0 }) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = r0 + gap * i;
    const x0 = cx + Math.cos(from) * r, y0 = cy + Math.sin(from) * r;
    const x1 = cx + Math.cos(to) * r, y1 = cy + Math.sin(to) * r;
    out.push(`M${n(x0)} ${n(y0)}A${n(r)} ${n(r)} 0 0 1 ${n(x1)} ${n(y1)}`);
  }
  return out;
}

/* A zigzag run — used for chevron borders and section rules. */
export function chevron(x, y, w, teeth, amp, up = true) {
  const step = w / (teeth * 2);
  let d = `M${n(x)} ${n(y)}`;
  for (let i = 0; i < teeth; i++) {
    d += `l${n(step)} ${n(up ? -amp : amp)}l${n(step)} ${n(up ? amp : -amp)}`;
  }
  return d;
}

/* Rectangle with ziggurat (stepped) corners — the single most deco
   shape there is. `s` is step size, `k` the number of steps. */
export function steppedRect(w, h, s, k) {
  const c = k * s;
  let d = `M${n(c)} 0H${n(w - c)}`;
  for (let i = 0; i < k; i++) d += `v${n(s)}h${n(s)}`;
  d += `V${n(h - c)}`;
  for (let i = 0; i < k; i++) d += `h${n(-s)}v${n(s)}`;
  d += `H${n(c)}`;
  for (let i = 0; i < k; i++) d += `v${n(-s)}h${n(-s)}`;
  d += `V${n(c)}`;
  for (let i = 0; i < k; i++) d += `h${n(s)}v${n(-s)}`;
  return d + 'Z';
}

/* Stepped ziggurat silhouette — skyline towers, screen surrounds. */
export function ziggurat(x, baseY, w, h, tiers) {
  let d = `M${n(x)} ${n(baseY)}`;
  const dw = (w / 2) / tiers, dh = h / tiers;
  let cw = w;
  d += `V${n(baseY - dh)}`;
  for (let i = 1; i < tiers; i++) {
    cw -= dw * 2;
    d += `h${n(dw)}v${n(-dh)}`;
  }
  d += `h${n(cw)}`;
  for (let i = tiers - 1; i >= 1; i--) {
    d += `v${n(dh)}h${n(dw)}`;
  }
  d += `V${n(baseY)}Z`;
  return d;
}

/* A lozenge (diamond) lattice clipped to a box. */
export function lattice(x, y, w, h, cols, rows) {
  const cw = w / cols, ch = h / rows;
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = x + cw * (c + 0.5), cy = y + ch * (r + 0.5);
      out.push(`M${n(cx)} ${n(cy - ch / 2)}L${n(cx + cw / 2)} ${n(cy)}L${n(cx)} ${n(cy + ch / 2)}L${n(cx - cw / 2)} ${n(cy)}Z`);
    }
  }
  return out;
}

/* ------------------------------------------------------------------
   posterArt — the generative bit.

   Given a seed and a canvas size it composes one of four deco motif
   families (rising sun / tower / shell fan / lattice medallion) with
   seed-driven counts, radii and weights, then wraps it in a shared
   stepped border. Returns a flat list of stroke descriptors that the
   caller turns into <path> elements (so it can attach draw-on).
   ------------------------------------------------------------------ */
export function posterArt(seed, w, h) {
  const rand = makeRng(seed);
  const family = Math.floor(rand() * 4);
  const P = [];
  const add = (d, sw = 1, op = 1, cls = '') => {
    (Array.isArray(d) ? d : [d]).forEach((x) => P.push({ d: x, sw, op, cls }));
  };

  /* shared architecture: stepped border + inner rule */
  add(steppedRect(w - 18, h - 18, 7, 3), 1.5, 0.85, 'frame');
  add(`M${n(w * 0.5 - 9)} ${n(h - 27)}h18`, 1, 0.5);

  const cx = w / 2;

  if (family === 0) {
    /* rising sun over a horizon */
    const horizon = h * (0.60 + rand() * 0.08);
    const rays = 13 + Math.floor(rand() * 8);
    add(sunburst({ cx, cy: horizon, r0: h * 0.055, r1: h * (0.44 + rand() * 0.1), count: rays, from: -Math.PI * 0.98, to: -Math.PI * 0.02, taper: 0.34, jitter: 0.05, rand }), 0.9, 0.62);
    add(arcRings({ cx, cy: horizon, r0: h * 0.06, gap: h * 0.033, count: 4 + Math.floor(rand() * 3) }), 1.6, 0.95);
    add(`M${n(20)} ${n(horizon)}H${n(w - 20)}`, 1.4, 0.8);
    add(chevron(24, horizon + h * 0.10, w - 48, 7, h * 0.022), 1, 0.55);
    add(chevron(24, horizon + h * 0.16, w - 48, 7, h * 0.022), 1, 0.35);
  } else if (family === 1) {
    /* a city of towers, lit from behind */
    const base = h * 0.78;
    add(sunburst({ cx, cy: base, r0: h * 0.10, r1: h * 0.66, count: 19, from: -Math.PI * 0.94, to: -Math.PI * 0.06, taper: 0.5 }), 0.75, 0.4);
    const towers = 3 + Math.floor(rand() * 2);
    const span = (w - 70) / towers;
    for (let i = 0; i < towers; i++) {
      const tw = span * (0.52 + rand() * 0.26);
      const th = h * (0.22 + rand() * 0.30);
      const x = 35 + span * i + (span - tw) / 2;
      add(ziggurat(x, base, tw, th, 3), 1.5, 0.95);
      /* window slots */
      const rows = 3 + Math.floor(rand() * 3);
      for (let r = 0; r < rows; r++) {
        const y = base - 10 - r * 12;
        add(`M${n(x + tw * 0.3)} ${n(y)}h${n(tw * 0.4)}`, 0.8, 0.45);
      }
    }
    add(`M${n(20)} ${n(base)}H${n(w - 20)}`, 1.6, 0.9);
  } else if (family === 2) {
    /* shell fan from a corner */
    const corner = rand() < 0.5 ? 26 : w - 26;
    const from = corner < w / 2 ? -Math.PI * 0.48 : -Math.PI * 0.52;
    const to = corner < w / 2 ? 0.02 : -Math.PI * 1.02;
    const cy = h * 0.30;
    add(arcRings({ cx: corner, cy, r0: h * 0.10, gap: h * 0.055, count: 6, from, to }), 1.35, 0.9);
    add(sunburst({ cx: corner, cy, r0: h * 0.10, r1: h * 0.46, count: 11, from, to, taper: 0.1 }), 0.8, 0.5);
    const bandY = h * 0.66;
    add(`M${n(22)} ${n(bandY)}H${n(w - 22)}`, 1.4, 0.85);
    add(`M${n(22)} ${n(bandY + 7)}H${n(w - 22)}`, 0.7, 0.5);
    add(lattice(w * 0.5 - 54, bandY + 22, 108, 34, 3, 1), 1.1, 0.8);
    add(chevron(22, h * 0.86, w - 44, 9, 7), 1, 0.45);
  } else {
    /* medallion in a lozenge field */
    const cy = h * 0.44;
    add(lattice(20, 20, w - 40, h - 40, 5, 7), 0.6, 0.28);
    add(arcRings({ cx, cy, r0: h * 0.09, gap: h * 0.028, count: 3, from: Math.PI * 2, to: 0 }), 1.3, 0.9);
    add(sunburst({ cx, cy, r0: h * 0.095, r1: h * 0.20, count: 24, from: 0, to: Math.PI * 2, taper: 0 }), 0.8, 0.55);
    add(`M${n(cx)} ${n(cy - h * 0.30)}V${n(cy - h * 0.19)}M${n(cx)} ${n(cy + h * 0.19)}V${n(cy + h * 0.30)}`, 1.4, 0.9);
    add(chevron(26, h * 0.83, w - 52, 8, 8), 1.1, 0.6);
  }
  return P;
}

/* Perforation jag — one shared polyline so the two torn halves of the
   ticket fit each other exactly. Returns points in ticket space. */
export function tearLine(x, h, steps, rand) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const wob = (rand() - 0.5) * 13 + Math.sin(t * Math.PI * 7) * 2.5;
    pts.push([x + wob, t * h]);
  }
  pts[0][0] = x; pts[pts.length - 1][0] = x;
  return pts;
}
