/* gears.js — procedural horological geometry.
   Everything here is pure: given numbers, it returns SVG path data.
   No DOM, no state. Coordinates are generated around the origin; the
   caller places each part with a translate() on its group. */

export const TAU = Math.PI * 2;

const r2 = (v) => Math.round(v * 100) / 100;
export const pol = (a, r) => [r2(Math.cos(a) * r), r2(Math.sin(a) * r)];
const f = (p) => p[0] + ',' + p[1];

/* A full circle as path data, wound in the given direction.
   Used as an even-odd counter-contour to punch annuli. */
export function ring(r, sweep) {
  return `M${r},0A${r} ${r} 0 1 ${sweep} ${-r},0A${r} ${r} 0 1 ${sweep} ${r},0Z`;
}

/* ---------------------------------------------------------------------
   Toothed wheel. Cycloidal-ish profile: root flank, pitch shoulder,
   rounded tip, mirrored — then a root arc across to the next tooth.
   `hole` punches the centre so the wheel reads as an open rim.
   --------------------------------------------------------------------- */
export function gearPath(N, Rp, o = {}) {
  const add = o.add ?? Rp * 0.085;
  const ded = o.ded ?? Rp * 0.105;
  const wRoot = o.wRoot ?? 0.3;
  const wPitch = o.wPitch ?? 0.225;
  const wTip = o.wTip ?? 0.115;
  const Rt = Rp + add;
  const Rr = Math.max(1, Rp - ded);
  const s = TAU / N;
  let d = '';
  for (let i = 0; i < N; i++) {
    const a = i * s;
    d += (i === 0 ? 'M' : 'L') + f(pol(a - wRoot * s, Rr));
    d += 'L' + f(pol(a - wPitch * s, Rp));
    d += 'L' + f(pol(a - wTip * s, Rt));
    d += `A${r2(Rt)} ${r2(Rt)} 0 0 1 ${f(pol(a + wTip * s, Rt))}`;
    d += 'L' + f(pol(a + wPitch * s, Rp));
    d += 'L' + f(pol(a + wRoot * s, Rr));
    d += `A${r2(Rr)} ${r2(Rr)} 0 0 1 ${f(pol((i + 1) * s - wRoot * s, Rr))}`;
  }
  d += 'Z';
  if (o.hole) d += ring(o.hole, 0);
  return d;
}

/* Pinion: few leaves, long and slender, solid. */
export function pinionPath(n, Rp) {
  return gearPath(n, Rp, {
    add: Rp * 0.42,
    ded: Rp * 0.3,
    wRoot: 0.335,
    wPitch: 0.25,
    wTip: 0.165
  });
}

/* ---------------------------------------------------------------------
   Crossings ("spokes"). Watch wheels are crossed out to save mass;
   the arms taper from a wide hub root to a narrow rim landing.
   --------------------------------------------------------------------- */
export function crossings(n, rHub, rRim, hubHalf, rimHalf, offset = 0) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = offset + (i * TAU) / n;
    d += 'M' + f(pol(a - hubHalf, rHub));
    d += 'L' + f(pol(a - rimHalf, rRim));
    d += `A${r2(rRim)} ${r2(rRim)} 0 0 1 ${f(pol(a + rimHalf, rRim))}`;
    d += 'L' + f(pol(a + hubHalf, rHub));
    d += `A${r2(rHub)} ${r2(rHub)} 0 0 0 ${f(pol(a - hubHalf, rHub))}`;
    d += 'Z';
  }
  return d;
}

/* ---------------------------------------------------------------------
   Spiral spring. The inner end is carried by a rotating arbor, the outer
   end is pinned to a fixed stud — so the coil count between them changes
   as the arbor turns. That difference is the spring breathing.
   --------------------------------------------------------------------- */
export function spiral(rIn, rOut, aIn, aOut, turns, pts = 150, bias = 0.86) {
  const total = aOut + turns * TAU - aIn;
  let d = '';
  for (let i = 0; i <= pts; i++) {
    const s = i / pts;
    const a = aIn + total * s;
    const r = rIn + (rOut - rIn) * Math.pow(s, bias);
    d += (i ? 'L' : 'M') + f(pol(a, r));
  }
  return d;
}

/* ---------------------------------------------------------------------
   Guilloché. A rose engine cuts a continuous line while two cams rock the
   workpiece; concentric passes with a small phase advance produce the
   moiré that reads as "grain d'orge". Same idea, in polar coordinates.
   --------------------------------------------------------------------- */
export function guilloche(rIn, rOut, rings, lobes, amp, phase, pts = 160) {
  const out = [];
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1);
    const base = rIn + (rOut - rIn) * t;
    const ph = k * phase;
    let d = '';
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * TAU;
      const r = base + amp * Math.sin(lobes * a + ph);
      d += (i ? 'L' : 'M') + f(pol(a, r));
    }
    out.push(d + 'Z');
  }
  return out;
}

/* Hypotrochoid — the other rose-engine family, used on the dial plate. */
export function rosette(R, r, d0, pts = 900, laps = 1) {
  const k = (R - r) / r;
  let d = '';
  for (let i = 0; i <= pts; i++) {
    const t = (i / pts) * TAU * laps;
    const x = r2((R - r) * Math.cos(t) + d0 * Math.cos(k * t));
    const y = r2((R - r) * Math.sin(t) - d0 * Math.sin(k * t));
    d += (i ? 'L' : 'M') + x + ',' + y;
  }
  return d;
}

/* ---------------------------------------------------------------------
   Bridge outlines. A bridge is drawn as a union of round bosses and thick
   round-capped links. Drawing the same union twice — once fattened in the
   bevel colour, once at true size in the plate colour — leaves a bright
   one-unit rim: hand anglage, for free.
   --------------------------------------------------------------------- */
export function bridge(nodes, links, grow = 0) {
  let d = '';
  for (const [x, y, r] of nodes) {
    const rr = r + grow;
    d += `M${r2(x + rr)},${r2(y)}A${r2(rr)} ${r2(rr)} 0 1 0 ${r2(x - rr)},${r2(y)}A${r2(rr)} ${r2(rr)} 0 1 0 ${r2(x + rr)},${r2(y)}Z`;
  }
  let s = '';
  for (const [a, b] of links) s += `M${r2(nodes[a][0])},${r2(nodes[a][1])}L${r2(nodes[b][0])},${r2(nodes[b][1])}`;
  return { fill: d, link: s };
}

/* ---------------------------------------------------------------------
   Alligator strap: flank scales, small and even, tapering to the edges.
   Deterministic pseudo-random so the leather is the same every visit.
   --------------------------------------------------------------------- */
export function hide(seed, w, h, rows) {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const ty = (r + 0.5) / rows;
    const edge = Math.abs(ty - 0.5) * 2;
    const ch = (h / rows) * (1.0 - edge * 0.42);
    const cw = ch * (2.5 - edge * 0.9);
    const y = ty * h;
    const cols = Math.ceil(w / cw) + 1;
    const jitter = rnd() * cw;
    for (let c = 0; c < cols; c++) {
      const x = c * cw - jitter;
      const jx = (rnd() - 0.5) * cw * 0.16;
      const jy = (rnd() - 0.5) * ch * 0.16;
      const sw = cw * (0.78 + rnd() * 0.16);
      const sh = ch * (0.74 + rnd() * 0.18);
      cells.push({ x: r2(x + jx), y: r2(y + jy), w: r2(sw), h: r2(sh), t: rnd() });
    }
  }
  return cells;
}
