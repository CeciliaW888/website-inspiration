/* ==========================================================================
   Tourbillon — calibre TB-25 « Souffle »
   One master clock drives every rotation. The ratios are the real ones.
   ========================================================================== */

import { TAU, pol, ring, gearPath, pinionPath, crossings, spiral, guilloche, rosette, bridge, hide } from './gears.js';

const $ = (s, r = document) => r.querySelector(s);
const svgNS = 'http://www.w3.org/2000/svg';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rd = (v) => Math.round(v * 100) / 100;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* --------------------------------------------------------------------------
   1. THE TRAIN.  Module k = 1.35, so pitch radius = teeth × k and any two
   meshing components are exactly (R1 + R2) apart — the geometry falls out of
   the tooth counts, it is not fitted by eye.

     barrel 80 → centre pinion 10   ⇒ centre  = 8 × barrel   = 1 turn / hour
     centre 64 → third  pinion  8   ⇒ third   = 8 × centre   = 1 turn / 7m30
     third  60 → fourth pinion  8   ⇒ fourth  = 7.5 × third  = 1 turn / minute
     fourth 70 → escape pinion  7   ⇒ escape  = 10 × fourth  = 1 turn / 6 s
     escape 15 teeth, released half a tooth per beat ⇒ 5 beats/s ⇒ 2.5 Hz
   -------------------------------------------------------------------------- */

const K = 1.35;
const CENTRE = { x: 400, y: 400 };

const TRAIN = {
  barrel: { x: 358.41, y: 285.84, N: 80, dir: -1, rph: -1 / 8, arms: 0,
    fr: 'Barillet', en: 'Mainspring barrel', rate: '80 t · 1 turn / 8 h' },
  centre: { x: 400, y: 400, N: 64, pinion: 10, dir: 1, rph: 1, arms: 4,
    fr: 'Roue de centre', en: 'Centre wheel · carries the hands', rate: '64 t · 1 turn / hour' },
  third: { x: 474.45, y: 462.49, N: 60, pinion: 8, dir: -1, rph: -8, arms: 4,
    fr: 'Roue de moyenne', en: 'Third wheel', rate: '60 t · 1 turn / 7 min 30' },
  fourth: { x: 450.74, y: 551.18, N: 70, pinion: 8, dir: 1, rph: 60, arms: 4,
    fr: 'Roue de seconde', en: 'Fourth wheel · small seconds', rate: '70 t · 1 turn / minute' },
  escape: { x: 348.37, y: 569.23, N: 15, pinion: 7, dir: -1, rph: -600, arms: 3,
    fr: 'Roue d’échappement', en: 'Escape wheel', rate: '15 t · 1 turn / 6 s' }
};
for (const k in TRAIN) TRAIN[k].Rp = TRAIN[k].N * K;

const BAL = { x: 232, y: 600, R: 96, fr: 'Balancier', en: 'Balance & hairspring', rate: '2.5 Hz · 18 000 A/h' };
const FORK = { x: 309.7, y: 579.4 };
const CROWN = { x: 34, y: 352, r: 26 };
const RSV = { x: 622, y: 252, r: 50 };

/* --------------------------------------------------------------------------
   2. BUILD
   -------------------------------------------------------------------------- */

const stage = $('#stage');
const hudEl = $('#hud');
const svg = $('#movement');
const tip = $('#tip');

function put(id, markup) { const g = $('#' + id); g.innerHTML = markup; return g; }
function node(tag, attrs) {
  const e = document.createElementNS(svgNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

/* --- main plate: perlage, black-polished chamfer, engraved circle ------- */
put('p-plate', `
  <circle cx="400" cy="400" r="347" fill="url(#plateGrad)"/>
  <g clip-path="url(#plateClip)">
    <rect x="53" y="53" width="694" height="694" fill="url(#perlage)"/>
  </g>
  <circle cx="400" cy="400" r="347" fill="none" stroke="url(#bevel)" stroke-width="2.6" stroke-opacity="0.75"/>
  <circle cx="400" cy="400" r="341" fill="none" stroke="#05070d" stroke-width="2" stroke-opacity="0.6"/>
  <circle cx="400" cy="400" r="330" fill="none" stroke="#c8ccd4" stroke-width="0.5" stroke-opacity="0.16"/>
  <text x="400" y="742" text-anchor="middle" font-family="Jost, sans-serif" font-size="11"
        letter-spacing="4.2" fill="#8a8f99" fill-opacity="0.75">TB · 25 &#183; SOUFFLE</text>
`);

/* --- guilloché: concentric rose-engine passes, phase-advanced ----------- */
{
  /* 30 lobes need ~10 samples each or the moiré turns into aliasing */
  const rings = guilloche(58, 322, 24, 30, 5.4, 0.235, 300);
  let s = '<g clip-path="url(#plateClip)" transform="translate(400,400)" fill="none" stroke="url(#sheen)" stroke-width="0.8">';
  for (const d of rings) s += `<path d="${d}"/>`;
  s += '</g>';
  s += `<g clip-path="url(#plateClip)" fill="none" stroke="#d4a373" stroke-opacity="0.085" stroke-width="0.45"
        transform="translate(400,400)">
        <path d="${rosette(300, 110, 150, 3800, 11)}"/></g>`;
  put('p-guilloche', s);
}

/* --- wheels ------------------------------------------------------------- */
function wheelMarkup(w) {
  const Rp = w.Rp;
  const Rr = Rp - Rp * 0.105;
  const rimT = Math.max(4, Rp * 0.09);
  const rIn = Rr - rimT;
  const hub = Math.max(6.5, Rp * 0.13);
  let s = '';
  s += `<path d="${gearPath(w.N, Rp, { hole: rIn })}" fill="url(#rhodium)" fill-rule="evenodd" stroke="#080b14" stroke-width="0.45"/>`;
  if (w.arms) {
    s += `<path d="${crossings(w.arms, hub * 0.95, rIn + 0.8, 0.30, 0.075, 0.3)}" fill="url(#rhodium2)" stroke="#080b14" stroke-width="0.4"/>`;
  } else {
    /* barrel drum, opened: a bright wall and a dark well for the spring */
    s += `<path d="${ring(rIn + 0.8, 1)}${ring(rIn - 9, 0)}" fill="url(#rhodium2)" fill-rule="evenodd" stroke="#080b14" stroke-width="0.5"/>`;
    s += `<circle r="${rd(rIn - 9)}" fill="#0c111d"/>`;
  }
  if (w.pinion) s += `<path d="${pinionPath(w.pinion, w.pinion * K)}" fill="url(#bevel)" stroke="#080b14" stroke-width="0.45"/>`;
  s += `<circle r="${rd(hub)}" fill="url(#rhodium)" stroke="#080b14" stroke-width="0.5"/>`;
  s += `<circle r="${rd(hub * 0.34)}" fill="#080b14"/>`;
  return s;
}

/* club-tooth escape wheel — a hooked profile, not a gear */
function escapeWheel(R) {
  const N = 15, s = TAU / N;
  let teeth = '';
  for (let i = 0; i < N; i++) {
    const a = i * s;
    const p = [
      pol(a - 0.28 * s, R * 0.70), pol(a + 0.30 * s, R * 0.70),
      pol(a + 0.33 * s, R), pol(a + 0.04 * s, R * 0.975), pol(a - 0.03 * s, R * 0.80)
    ];
    teeth += 'M' + p.map((q) => q[0] + ',' + q[1]).join('L') + 'Z';
  }
  let s2 = `<path d="${teeth}" fill="url(#rhodium)" stroke="#080b14" stroke-width="0.35"/>`;
  s2 += `<path d="M${rd(R * 0.71)},0A${rd(R * 0.71)} ${rd(R * 0.71)} 0 1 1 ${rd(-R * 0.71)},0A${rd(R * 0.71)} ${rd(R * 0.71)} 0 1 1 ${rd(R * 0.71)},0Z${ring(R * 0.45, 0)}"
         fill="url(#rhodium2)" fill-rule="evenodd" stroke="#080b14" stroke-width="0.35"/>`;
  s2 += `<path d="${crossings(3, 5, R * 0.46, 0.34, 0.10, 0.4)}" fill="url(#rhodium2)"/>`;
  s2 += `<path d="${pinionPath(7, 7 * K)}" fill="url(#bevel)" stroke="#080b14" stroke-width="0.4"/>`;
  s2 += `<circle r="3.4" fill="#080b14"/>`;
  return s2;
}

const spinners = {};
for (const key in TRAIN) {
  const w = TRAIN[key];
  const g = $('#p-' + key);
  g.setAttribute('data-part', key);
  const inner = node('g', {});
  inner.innerHTML = key === 'escape' ? escapeWheel(w.Rp) : wheelMarkup(w);
  const holder = node('g', { transform: `translate(${w.x},${w.y})` });
  holder.appendChild(inner);
  g.appendChild(holder);
  spinners[key] = inner;

  /* mainspring lives inside the barrel */
  if (key === 'barrel') {
    const ms = node('path', { fill: 'none', stroke: '#8ba4cf', 'stroke-width': 2.3, 'stroke-opacity': 0.92 });
    ms.id = 'mainspring';
    holder.insertBefore(ms, inner.nextSibling);
    const arbor = node('circle', { r: 13, fill: 'url(#bevel)', stroke: '#080b14', 'stroke-width': 0.6 });
    holder.appendChild(arbor);
  }
}

/* --- pallet fork -------------------------------------------------------- */
{
  const sA = [27.4, 6.96], sB = [20.5, -19.6], end = [-44, 11.6];
  const skeleton = `M0,0L${sA[0]},${sA[1]}M0,0L${sB[0]},${sB[1]}M0,0L${end[0]},${end[1]}`;
  const horns = `M${end[0] - 3},${end[1] - 9}L${end[0] - 12},${end[1] - 12}M${end[0] + 1},${end[1] + 8}L${end[0] - 8},${end[1] + 12}`;
  const g = $('#p-fork');
  g.setAttribute('data-part', 'escape');
  const holder = node('g', { transform: `translate(${FORK.x},${FORK.y})` });
  const piv = node('g', {});
  piv.innerHTML =
    `<path d="${skeleton}${horns}" fill="none" stroke="#080b14" stroke-width="9.4" stroke-linecap="round"/>` +
    `<path d="${skeleton}${horns}" fill="none" stroke="url(#bevel)" stroke-width="7" stroke-linecap="round"/>` +
    `<path d="${skeleton}" fill="none" stroke="#eef0f4" stroke-opacity="0.5" stroke-width="1.1" stroke-linecap="round"/>` +
    `<circle r="6.4" fill="url(#rhodium)" stroke="#080b14" stroke-width="0.6"/>` +
    `<circle r="2.4" fill="url(#ruby)"/>` +
    `<rect x="${sA[0] - 3.4}" y="${sA[1] - 2.6}" width="6.8" height="5.2" rx="1" fill="url(#ruby)" stroke="#080b14" stroke-width="0.4" transform="rotate(24 ${sA[0]} ${sA[1]})"/>` +
    `<rect x="${sB[0] - 3.4}" y="${sB[1] - 2.6}" width="6.8" height="5.2" rx="1" fill="url(#ruby)" stroke="#080b14" stroke-width="0.4" transform="rotate(-40 ${sB[0]} ${sB[1]})"/>`;
  holder.appendChild(piv);
  g.appendChild(holder);
  spinners.fork = piv;
}

/* --- balance & hairspring ---------------------------------------------- */
{
  const R = BAL.R, rIn = R - 15;
  let rim = `<path d="${ring(R, 1)}${ring(rIn, 0)}" fill="url(#gold)" fill-rule="evenodd" stroke="#080b14" stroke-width="0.6"/>`;
  rim += `<path d="${crossings(3, 11, rIn + 1, 0.26, 0.062, 0.5)}" fill="url(#gold)" stroke="#080b14" stroke-width="0.5"/>`;
  let screws = '';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + 0.11;
    const p = pol(a, R - 7.5);
    screws += `<circle cx="${p[0]}" cy="${p[1]}" r="4.6" fill="${i % 2 ? 'url(#bevel)' : 'url(#gold)'}" stroke="#080b14" stroke-width="0.55"/>`;
    screws += `<path d="M${rd(p[0] - 3)},${p[1]}L${rd(p[0] + 3)},${p[1]}" stroke="#080b14" stroke-width="0.9" transform="rotate(${rd(a * 57.3)} ${p[0]} ${p[1]})"/>`;
  }
  const roller = `<circle r="21" fill="url(#rhodium2)" stroke="#080b14" stroke-width="0.6"/>
                  <circle r="9" fill="url(#bevel)" stroke="#080b14" stroke-width="0.5"/>
                  <circle cx="15.5" cy="0" r="3.1" fill="url(#ruby)" stroke="#080b14" stroke-width="0.4"/>`;
  const g = $('#p-balance');
  g.setAttribute('data-part', 'balance');
  const holder = node('g', { transform: `translate(${BAL.x},${BAL.y})` });
  const hair = node('path', { fill: 'none', stroke: '#6d86b6', 'stroke-width': 1.35, 'stroke-linecap': 'round' });
  hair.id = 'hair';
  const piv = node('g', {});
  piv.innerHTML = rim + screws + roller;
  holder.appendChild(hair);
  holder.appendChild(piv);
  /* the stud: outer end of the spring, pinned to the cock */
  holder.appendChild(node('circle', { cx: rd(Math.cos(-1.15) * 76), cy: rd(Math.sin(-1.15) * 76), r: 4, fill: 'url(#gold)', stroke: '#080b14', 'stroke-width': 0.5 }));
  g.appendChild(holder);
  spinners.balance = piv;
  spinners.hair = hair;
}

/* --- bridges: union of bosses and links, twice, for a bright anglage ---- */
{
  const BR = [
    { nodes: [[358.41, 285.84, 27], [198, 198, 17], [520, 184, 17]], links: [[0, 1], [0, 2]], w: 23 },
    { nodes: [[474.45, 462.49, 18], [450.74, 551.18, 18], [596, 610, 16]], links: [[0, 1], [1, 2]], w: 19 },
    { nodes: [[348.37, 569.23, 14], [309.7, 579.4, 12], [302, 690, 15]], links: [[0, 1], [1, 2]], w: 15 },
    { nodes: [[232, 600, 31], [150, 515, 18]], links: [[0, 1]], w: 26 },
    { nodes: [[400, 400, 21], [640, 332, 16]], links: [[0, 1]], w: 17 }
  ];
  let outer = '', inner = '';
  for (const b of BR) {
    const grown = bridge(b.nodes, b.links, 1.5);
    const flat = bridge(b.nodes, b.links, 0);
    outer += `<path d="${grown.fill}" fill="url(#bevel)"/>`;
    outer += `<path d="${grown.link}" fill="none" stroke="url(#bevel)" stroke-width="${b.w + 3}" stroke-linecap="round"/>`;
    inner += `<path d="${flat.fill}" fill="url(#plateGrad)"/>`;
    inner += `<path d="${flat.link}" fill="none" stroke="url(#plateGrad)" stroke-width="${b.w}" stroke-linecap="round"/>`;
    inner += `<path d="${flat.fill}" fill="url(#cotes)"/>`;
    inner += `<path d="${flat.link}" fill="none" stroke="url(#cotes)" stroke-width="${b.w}" stroke-linecap="round"/>`;
  }
  /* ruby jewels in gold chatons at every upper pivot */
  const jewels = [[358.41, 285.84], [400, 400], [474.45, 462.49], [450.74, 551.18], [348.37, 569.23], [309.7, 579.4], [232, 600]];
  let jw = '';
  for (const [x, y] of jewels) {
    jw += `<circle cx="${x}" cy="${y}" r="7.4" fill="none" stroke="url(#gold)" stroke-width="1.6"/>`;
    jw += `<circle cx="${x}" cy="${y}" r="5.2" fill="url(#ruby)"/>`;
    jw += `<circle cx="${rd(x - 1.6)}" cy="${rd(y - 1.8)}" r="1.5" fill="#f4c3cd" fill-opacity="0.55"/>`;
  }
  put('p-bridges', `
    <defs>
      <pattern id="cotes" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(26)">
        <rect width="4.5" height="9" fill="#eef0f4" fill-opacity="0.055"/>
        <rect x="4.5" width="4.5" height="9" fill="#05070d" fill-opacity="0.22"/>
      </pattern>
    </defs>
    ${outer}${inner}${jw}
  `);
}

/* --- power reserve sector ---------------------------------------------- */
{
  const a0 = Math.PI * 1.13, a1 = Math.PI * 1.87;
  const p0 = pol(a0, RSV.r - 8), p1 = pol(a1, RSV.r - 8);
  let ticks = '';
  for (let i = 0; i <= 6; i++) {
    const a = a0 + (a1 - a0) * (i / 6);
    const q0 = pol(a, RSV.r - 8), q1 = pol(a, RSV.r - (i % 3 ? 15 : 20));
    ticks += `<path d="M${q0[0]},${q0[1]}L${q1[0]},${q1[1]}" stroke="#c8ccd4" stroke-opacity="${i % 3 ? 0.4 : 0.8}" stroke-width="${i % 3 ? 0.8 : 1.4}"/>`;
  }
  const g = $('#p-reserve');
  const holder = node('g', { transform: `translate(${RSV.x},${RSV.y})` });
  holder.innerHTML = `
    <circle r="${RSV.r}" fill="#0b0f1a" fill-opacity="0.55" stroke="url(#bevel)" stroke-width="1.2" stroke-opacity="0.55"/>
    <path d="M${p0[0]},${p0[1]}A${RSV.r - 8} ${RSV.r - 8} 0 0 1 ${p1[0]},${p1[1]}" fill="none" stroke="#8a8f99" stroke-opacity="0.5" stroke-width="1"/>
    ${ticks}
    <text x="0" y="26" text-anchor="middle" font-family="Jost, sans-serif" font-size="7.4" letter-spacing="2.1" fill="#8a8f99">RÉSERVE</text>
    <text x="${rd(p0[0] + 6)}" y="${rd(p0[1] + 11)}" text-anchor="middle" font-family="Jost, sans-serif" font-size="8" fill="#8a8f99">0</text>
    <text x="${rd(p1[0] - 7)}" y="${rd(p1[1] + 11)}" text-anchor="middle" font-family="Jost, sans-serif" font-size="8" fill="#8a8f99">42</text>
    <g id="rsvHand"><path d="M-2.1,5L-0.9,${rd(-RSV.r + 19)}L0,${rd(-RSV.r + 15)}L0.9,${rd(-RSV.r + 19)}L2.1,5Z"
        fill="url(#gold)" stroke="#080b14" stroke-width="0.5"/></g>
    <circle r="3.4" fill="url(#gold)" stroke="#080b14" stroke-width="0.5"/>`;
  g.appendChild(holder);
}

/* --- the crown (nine o'clock: this is a destro stem) -------------------- */
{
  let flutes = '';
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU;
    const q0 = pol(a, CROWN.r - 6), q1 = pol(a, CROWN.r + 0.5);
    flutes += `M${q0[0]},${q0[1]}L${q1[0]},${q1[1]}`;
  }
  const g = $('#p-crown');
  g.innerHTML = `
    <path d="M90,359 L${CROWN.x + 14},${CROWN.y + 8}" stroke="#080b14" stroke-width="16" stroke-linecap="round" fill="none"/>
    <path d="M90,359 L${CROWN.x + 14},${CROWN.y + 8}" stroke="url(#bevel)" stroke-width="13" stroke-linecap="round" fill="none"/>
    <g transform="translate(${CROWN.x},${CROWN.y})">
      <g id="crownSpin">
        <circle r="${CROWN.r}" fill="url(#rhodium)" stroke="#080b14" stroke-width="0.9"/>
        <path d="${flutes}" stroke="#080b14" stroke-opacity="0.55" stroke-width="1.5"/>
        <circle r="${CROWN.r - 8}" fill="url(#rhodium2)" stroke="#080b14" stroke-width="0.6"/>
        <circle r="6" fill="url(#gold)"/>
      </g>
      <circle id="crownHit" class="hit" r="${CROWN.r + 22}" fill="transparent" tabindex="0" role="slider"
        aria-label="Winding crown — drag in a circle, or use the arrow keys, to wind the mainspring"
        aria-valuemin="0" aria-valuemax="42" aria-valuenow="31"/>
    </g>
    <text x="${CROWN.x}" y="${CROWN.y + CROWN.r + 22}" text-anchor="middle" font-family="Jost, sans-serif"
          font-size="8.4" letter-spacing="2.4" fill="#8a8f99" fill-opacity="0.85">REMONTOIR</text>`;
  spinners.crown = $('#crownSpin');
}

/* --- hands -------------------------------------------------------------- */
function leaf(len, w) {
  return `M0,${-len}C${w},${rd(-len * 0.6)} ${w * 1.06},${rd(-len * 0.3)} ${w * 0.42},18` +
    `L${-w * 0.42},18C${-w * 1.06},${rd(-len * 0.3)} ${-w},${rd(-len * 0.6)} 0,${-len}Z`;
}
{
  const g = $('#p-hands');
  g.innerHTML = `
    <g transform="translate(${TRAIN.fourth.x},${TRAIN.fourth.y})">
      <g id="handS">
        <path d="M-2.4,24L-0.9,${rd(-TRAIN.fourth.Rp + 22)}L0,${rd(-TRAIN.fourth.Rp + 16)}L0.9,${rd(-TRAIN.fourth.Rp + 22)}L2.4,24Z"
              fill="url(#gold)" stroke="#080b14" stroke-width="1.5" stroke-linejoin="round"/>
        <circle cx="0" cy="21" r="5.4" fill="url(#gold)" stroke="#080b14" stroke-width="0.8"/>
      </g>
      <circle r="3.2" fill="#080b14"/>
    </g>
    <g transform="translate(400,400)">
      <g id="handH">
        <path d="${leaf(196, 15)}" fill="#080b14" stroke="#080b14" stroke-width="4.6" stroke-linejoin="round"/>
        <path d="${leaf(196, 15)}" fill="url(#gold)"/>
        <path d="M0,${-186}L0,-40" stroke="#fff3e2" stroke-opacity="0.45" stroke-width="1.2"/>
      </g>
      <g id="handM">
        <path d="${leaf(300, 12.5)}" fill="#080b14" stroke="#080b14" stroke-width="4.6" stroke-linejoin="round"/>
        <path d="${leaf(300, 12.5)}" fill="url(#gold)"/>
        <path d="M0,${-288}L0,-40" stroke="#fff3e2" stroke-opacity="0.45" stroke-width="1.2"/>
      </g>
      <circle r="9.5" fill="url(#gold)" stroke="#080b14" stroke-width="1.2"/>
      <circle r="3.4" fill="#080b14"/>
    </g>`;
  spinners.handH = $('#handH');
  spinners.handM = $('#handM');
  spinners.handS = $('#handS');
}

/* --- specular pool: light on polished metal ----------------------------- */
put('p-light', `<g clip-path="url(#plateClip)"><circle id="pool" cx="270" cy="250" r="300" fill="url(#specular)"/></g>`);
const pool = $('#pool');

/* --- hit targets --------------------------------------------------------- */
{
  const g = $('#p-hits');
  const order = [
    ['barrel', TRAIN.barrel.x, TRAIN.barrel.y, 104],
    ['balance', BAL.x, BAL.y, 92],
    ['centre', 400, 400, 62],
    ['third', TRAIN.third.x, TRAIN.third.y, 62],
    ['fourth', TRAIN.fourth.x, TRAIN.fourth.y, 66],
    ['escape', TRAIN.escape.x, TRAIN.escape.y, 34]
  ];
  for (const [id, x, y, r] of order) {
    const meta = id === 'balance' ? BAL : TRAIN[id];
    const c = node('circle', {
      class: 'hit', cx: x, cy: y, r, 'data-hit': id, tabindex: '0', role: 'button',
      'aria-label': `${meta.fr} — ${meta.en}, ${meta.rate}`
    });
    g.appendChild(c);
  }
}

/* --- the strap ----------------------------------------------------------- */
{
  const W = 1200, H = 420;
  const shape = `M40,120 C40,92 62,74 96,74 L1104,74 C1138,74 1160,92 1160,120
                 L1160,300 C1160,328 1138,346 1104,346 L96,346 C62,346 40,328 40,300 Z`;
  $('#strapShape').setAttribute('d', shape);
  const cells = hide(20250727, W, H, 13);
  let s = `<path d="${shape}" fill="url(#leather)"/><g clip-path="url(#strapClip)">`;
  for (const c of cells) {
    const light = 0.06 + c.t * 0.13;
    s += `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="${rd(Math.min(c.w, c.h) * 0.3)}"
           fill="#6a2939" fill-opacity="${rd(light)}" stroke="#180810" stroke-opacity="0.5" stroke-width="1.1"/>`;
    s += `<path d="M${rd(c.x + 2)},${rd(c.y + 2.4)}L${rd(c.x + c.w - 3)},${rd(c.y + 2.4)}"
           stroke="#c58a94" stroke-opacity="${rd(0.05 + c.t * 0.09)}" stroke-width="1.3"/>`;
  }
  s += '</g>';
  s += `<path d="${shape}" fill="none" stroke="#180810" stroke-opacity="0.85" stroke-width="3"/>`;
  s += `<g fill="none" stroke="#d8c2a4" stroke-opacity="0.62" stroke-width="2.4" stroke-linecap="round"
         stroke-dasharray="9 7.6">
        <path d="M74,110 L1126,110"/><path d="M74,310 L1126,310"/></g>`;
  s += `<g clip-path="url(#strapClip)" fill="none" stroke="#ffd9c0" stroke-opacity="0.06" stroke-width="70">
        <path d="M-40,10 L520,470"/></g>`;
  put('strapBody', s);
}

/* --------------------------------------------------------------------------
   3. STATE + INTERACTION
   -------------------------------------------------------------------------- */

const state = {
  beats: 0,          // half-oscillations since load, integrated
  power: 31,         // hours of reserve
  surge: 0,          // winding transient
  amp: 132,          // balance amplitude, degrees each way
  lightX: 270, lightY: 250,
  ptrX: -1, ptrY: -1,
  hot: null,
  lastSpring: -1,
  lastSec: -1
};

let rect = svg.getBoundingClientRect();
const cam = { cx: 400, cy: 400, k: 1, dof: 0, bx: 0 };
const camT = { cx: 400, cy: 400, k: 1, dof: 0, bx: 0, i: 0, j: 0, blend: 0 };
let stageOff = false;

/* bx biases the frame sideways on wide screens so the copy column never
   fights the component it is describing. */
const CHAPTERS = [
  { cx: 400, cy: 400, k: 0.90, dof: 0, bx: 108, focus: null },
  { cx: 356, cy: 288, k: 1.92, dof: 3.1, bx: -92, focus: ['barrel'] },
  { cx: 430, cy: 470, k: 1.52, dof: 2.7, bx: -78, focus: ['centre', 'third', 'fourth'] },
  { cx: 331, cy: 574, k: 3.05, dof: 3.5, bx: -105, focus: ['escape'] },
  { cx: 240, cy: 598, k: 2.20, dof: 3.1, bx: -95, focus: ['balance'] },
  { cx: 400, cy: 400, k: 1.02, dof: 0, bx: -60, focus: null },
  { cx: 400, cy: 400, k: 1.28, dof: 2.2, bx: 0, focus: null },
  { cx: 400, cy: 400, k: 1.28, dof: 2.2, bx: 0, focus: null }
];
const wideQ = window.matchMedia('(min-width: 861px)');
let biasScale = wideQ.matches ? 1 : 0;

const GROUPS = [
  ['p-guilloche', 0.5], ['p-plate', 0.5], ['p-barrel', 1], ['p-centre', 1], ['p-third', 1],
  ['p-fourth', 1], ['p-escape', 1], ['p-fork', 1], ['p-balance', 1], ['p-bridges', 0.45],
  ['p-reserve', 0.55], ['p-crown', 0.55], ['p-hands', 0.42]
];
const FOCUSKEY = {
  'p-barrel': 'barrel', 'p-centre': 'centre', 'p-third': 'third', 'p-fourth': 'fourth',
  'p-escape': 'escape', 'p-fork': 'escape', 'p-balance': 'balance'
};
const gRefs = GROUPS.map(([id, w]) => ({ el: $('#' + id), id, w, blur: -1, frozen: false }));
const gById = {};
for (const g of gRefs) gById[g.id] = g;

let sections = [];
function measure() {
  rect = svg.getBoundingClientRect();
  biasScale = wideQ.matches ? 1 : 0;
  sections = [...document.querySelectorAll('.chapter')].map((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top + window.scrollY, h: r.height };
  });
}
measure();
window.addEventListener('resize', measure, { passive: true });
window.addEventListener('load', measure);
/* Cormorant Garamond and Jost arrive via font-display: swap, after `load` has
   often already fired — a late swap reflows every panel's height, which would
   leave the scroll→camera mapping measured against stale offsets. Re-measure
   once the real faces are in. */
if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

let scrollY = window.scrollY;
window.addEventListener('scroll', () => { scrollY = window.scrollY; }, { passive: true });

/* continuous position through the story, in chapter units */
function storyPos() {
  if (!sections.length) return 0;
  const eye = scrollY + window.innerHeight * 0.5;
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const c = s.top + s.h * 0.5;
    if (eye <= c) {
      if (i === 0) return 0;
      const p = sections[i - 1];
      const pc = p.top + p.h * 0.5;
      return i - 1 + clamp((eye - pc) / (c - pc), 0, 1);
    }
  }
  return sections.length - 1;
}
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function targetCam() {
  const p = storyPos();
  const i = Math.min(CHAPTERS.length - 1, Math.floor(p));
  const j = Math.min(CHAPTERS.length - 1, i + 1);
  const t = easeInOut(clamp(p - i, 0, 1));
  const A = CHAPTERS[i], B = CHAPTERS[j];
  camT.cx = lerp(A.cx, B.cx, t);
  camT.cy = lerp(A.cy, B.cy, t);
  camT.k = lerp(A.k, B.k, t);
  camT.dof = lerp(A.dof, B.dof, t);
  camT.bx = lerp(A.bx, B.bx, t) * biasScale;
  camT.blend = t; camT.i = i; camT.j = j;
  return p;
}

function applyCam(instant) {
  const s = instant ? 1 : 0.12;
  cam.cx = lerp(cam.cx, camT.cx, s);
  cam.cy = lerp(cam.cy, camT.cy, s);
  cam.k = lerp(cam.k, camT.k, s);
  cam.dof = lerp(cam.dof, camT.dof, s);
  cam.bx = lerp(cam.bx, camT.bx, s);
  $('#cam').setAttribute('transform',
    `translate(${rd(400 + cam.bx)},400) scale(${rd(cam.k)}) translate(${rd(-cam.cx)},${rd(-cam.cy)})`);

  const A = CHAPTERS[camT.i], B = CHAPTERS[camT.j], t = camT.blend;
  for (const g of gRefs) {
    const key = FOCUSKEY[g.id];
    const bA = A.focus && key && A.focus.includes(key) ? 0 : A.dof * g.w;
    const bB = B.focus && key && B.focus.includes(key) ? 0 : B.dof * g.w;
    const want = Math.round(lerp(bA, bB, t) * 4) / 4;
    if (want !== g.blur) {
      g.blur = want;
      g.el.style.filter = want > 0.05 ? `blur(${want}px)` : '';
      g.frozen = want > 1.15;
    }
  }
}

/* ---- wheel interrogation ---------------------------------------------- */
function setHot(key, clientX, clientY) {
  if (state.hot === key) { if (key) moveTip(clientX, clientY); return; }
  state.hot = key;
  for (const g of gRefs) g.el.classList.toggle('is-hot', !!key && FOCUSKEY[g.id] === key);
  stage.classList.toggle('is-dim', !!key);
  if (key) {
    const m = key === 'balance' ? BAL : TRAIN[key];
    tip.innerHTML = `<b>${m.fr}</b>${m.en}<br><span>${m.rate}</span>`;
    tip.classList.add('is-on');
    moveTip(clientX, clientY);
  } else tip.classList.remove('is-on');
}
function moveTip(x, y) {
  if (x == null) return;
  tip.style.transform = `translate(${Math.round(clamp(x, 90, window.innerWidth - 90))}px, ${Math.round(y)}px) translate(-50%, -150%)`;
}

svg.addEventListener('pointerover', (e) => {
  const h = e.target.closest ? e.target.closest('.hit') : null;
  if (h) setHot(h.dataset.hit, e.clientX, e.clientY);
});
svg.addEventListener('pointerout', (e) => {
  if (!e.target.classList || !e.target.classList.contains('hit')) return;
  const to = e.relatedTarget;
  if (to && to.classList && to.classList.contains('hit')) return;
  setHot(null);
});
svg.addEventListener('focusin', (e) => {
  if (e.target.classList && e.target.classList.contains('hit')) {
    const r = e.target.getBoundingClientRect();
    setHot(e.target.dataset.hit, r.left + r.width / 2, r.top + r.height / 2);
  }
});
svg.addEventListener('focusout', (e) => {
  if (e.target.classList && e.target.classList.contains('hit')) setHot(null);
});

window.addEventListener('pointermove', (e) => {
  state.ptrX = e.clientX; state.ptrY = e.clientY;
  if (state.hot) moveTip(e.clientX, e.clientY);
}, { passive: true });

/* ---- winding ------------------------------------------------------------ */
const crownHit = $('#crownHit');
let winding = false, lastAngle = 0, crownRot = 0;

function crownCentre() {
  return {
    x: rect.left + ((CROWN.x - cam.cx) * cam.k + 400 + cam.bx) / 800 * rect.width,
    y: rect.top + ((CROWN.y - cam.cy) * cam.k + 400) / 800 * rect.height
  };
}
function wind(delta) {
  crownRot += delta * 57.2958;
  if (delta > 0) {
    state.power = Math.min(42, state.power + (delta / TAU) * 7);
    state.surge = Math.min(1, state.surge + delta * 0.5);
    crownHit.setAttribute('aria-valuenow', Math.round(state.power));
    document.querySelector('.cue')?.classList.add('is-used');
  }
}
crownHit.addEventListener('pointerdown', (e) => {
  winding = true; crownHit.classList.add('is-winding');
  const c = crownCentre();
  lastAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x);
  crownHit.setPointerCapture(e.pointerId);
  e.preventDefault();
});
crownHit.addEventListener('pointermove', (e) => {
  if (!winding) return;
  const c = crownCentre();
  const a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
  let d = a - lastAngle;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  lastAngle = a;
  wind(d);
});
const stopWind = () => { winding = false; crownHit.classList.remove('is-winding'); };
crownHit.addEventListener('pointerup', stopWind);
crownHit.addEventListener('pointercancel', stopWind);
crownHit.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { wind(0.9); e.preventDefault(); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { crownRot -= 40; e.preventDefault(); }
});

/* --------------------------------------------------------------------------
   4. THE LOOP — one rAF, everything derived from it
   -------------------------------------------------------------------------- */

const clockEl = $('#clock');
const ampEl = $('#ampRead');
const rsvHand = $('#rsvHand');
const mainspring = $('#mainspring');

function snapStep(p) {
  const q = Math.min(1, p / 0.24);
  const e = 1 - Math.pow(1 - q, 4);
  return e - 0.045 * Math.sin(Math.PI * q) * (1 - q);
}

function drawMech(dt) {
  const now = new Date();
  const secs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000;
  const hours = secs / 3600;

  /* the escapement runs on its own integrated beat counter so a wind can
     genuinely quicken it; the hands stay married to the wall clock. */
  state.beats += dt * 5 * (1 + 0.3 * state.surge);
  state.surge *= Math.exp(-dt * 1.1);
  state.power = Math.max(4, state.power - dt / 40);
  state.amp = 118 + 22 * (state.power / 42) + 26 * state.surge;

  const bi = Math.floor(state.beats);
  const bf = state.beats - bi;

  for (const key in TRAIN) {
    if (gById['p-' + key].frozen) continue;
    let deg;
    if (key === 'escape') deg = -(bi + snapStep(bf)) * 12;
    else deg = TRAIN[key].rph * hours * 360;
    spinners[key].setAttribute('transform', `rotate(${rd(deg % 360)})`);
  }

  if (!gById['p-fork'].frozen) {
    const dir = bi % 2 === 0 ? 1 : -1;
    spinners.fork.setAttribute('transform', `rotate(${rd(dir * (2 * snapStep(bf) - 1) * 6.6)})`);
  }

  if (!gById['p-balance'].frozen) {
    const a = state.amp * Math.sin(Math.PI * state.beats);
    spinners.balance.setAttribute('transform', `rotate(${rd(a)})`);
    spinners.hair.setAttribute('d', spiral(21.5, 76, (a * Math.PI) / 180 + 1.6, -1.15, 10, 260, 0.82));
  }

  if (!gById['p-hands'].frozen) {
    spinners.handH.setAttribute('transform', `rotate(${rd(((hours % 12) / 12) * 360)})`);
    spinners.handM.setAttribute('transform', `rotate(${rd(((secs % 3600) / 3600) * 360)})`);
    spinners.handS.setAttribute('transform', `rotate(${rd(Math.floor(secs * 5) * 1.2 % 360)})`);
  }

  /* power reserve + mainspring, both cheap and rarely redrawn */
  const pr = state.power / 42;
  rsvHand.setAttribute('transform', `rotate(${rd(-133 + pr * 133 * 2)})`);
  if (Math.abs(pr - state.lastSpring) > 0.012) {
    state.lastSpring = pr;
    mainspring.setAttribute('d', spiral(16, 74, 0.4, 0.4, 4.2 + pr * 5, 460, 1));
  }

  spinners.crown.setAttribute('transform', `rotate(${rd(crownRot % 360)})`);

  const s = now.getSeconds();
  if (s !== state.lastSec) {
    state.lastSec = s;
    const p2 = (n) => String(n).padStart(2, '0');
    clockEl.textContent = `${p2(now.getHours())}:${p2(now.getMinutes())}:${p2(s)}`;
    clockEl.setAttribute('datetime', now.toISOString());
    if (ampEl) ampEl.textContent = Math.round(state.amp * 2) + '°';
  }
}

const gradeEl = $('#grade');
let gradeH = -1, gradeC = -1;
function drawGrade(p) {
  const gh = Math.round(clamp(1 - p / 0.8, 0, 1) * 50) / 50;
  const gc = Math.round(clamp((p - 0.2) / 0.8, 0, 1) * clamp((5.8 - p) / 0.4, 0, 1) * 50) / 50;
  if (gh !== gradeH) { gradeH = gh; gradeEl.style.setProperty('--gh', gh); }
  if (gc !== gradeC) { gradeC = gc; gradeEl.style.setProperty('--gc', gc); }
}

const sheen = $('#sheen');
let sheenA = 999;
function drawSheen(p) {
  /* the rose-engine cuts only show their light when it moves across them */
  const a = Math.round((p * 47 + scrollY * 0.035) / 5) * 5;
  if (a === sheenA) return;
  sheenA = a;
  sheen.setAttribute('gradientTransform', `rotate(${a} 0.5 0.5)`);
}

function drawLight() {
  let tx = 270, ty = 250;
  if (state.ptrX >= 0) {
    const vx = ((state.ptrX - rect.left) / rect.width) * 800;
    const vy = ((state.ptrY - rect.top) / rect.height) * 800;
    tx = cam.cx + (vx - 400 - cam.bx) / cam.k;
    ty = cam.cy + (vy - 400) / cam.k;
  }
  state.lightX = lerp(state.lightX, tx, 0.07);
  state.lightY = lerp(state.lightY, ty, 0.07);
  pool.setAttribute('cx', rd(state.lightX));
  pool.setAttribute('cy', rd(state.lightY));
  pool.setAttribute('r', rd(300 / Math.max(1, cam.k * 0.72)));
}

let running = true, inView = true, last = performance.now(), rafId = 0;
function frame(t) {
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  const p = targetCam();
  const off = p > 5.62;
  if (off !== stageOff) {
    stageOff = off;
    stage.classList.toggle('stage--off', off);
    hudEl.classList.toggle('hud--off', off);
  }
  drawGrade(p);
  if (off) return;
  applyCam(false);
  drawMech(dt);
  drawLight();
  drawSheen(p);
}

function start() {
  if (running || document.hidden || !inView) return;
  running = true; last = performance.now(); rafId = requestAnimationFrame(frame);
}
function stop() { running = false; cancelAnimationFrame(rafId); }

document.addEventListener('visibilitychange', () => {
  if (reduced) return; // calm fallback never spins up the full rAF loop
  document.hidden ? stop() : start();
});

/* the simulation only exists while the story is on screen */
const io = new IntersectionObserver((entries) => {
  inView = entries[0].isIntersecting;
  if (reduced) return;
  inView ? start() : stop();
}, { threshold: 0 });
io.observe($('#chapters'));

if (reduced) {
  /* calm fallback: the watch is still set to your time, it simply does not
     animate. The camera cuts between chapters instead of dollying. */
  const tick = () => {
    const p = targetCam();
    drawGrade(p);
    const off = p > 5.62;
    if (off !== stageOff) {
    stageOff = off;
    stage.classList.toggle('stage--off', off);
    hudEl.classList.toggle('hud--off', off);
  }
    applyCam(true);
    drawMech(0);
    drawLight();
  };
  state.beats = 0.25;
  tick();
  setInterval(() => { if (!document.hidden) tick(); }, 1000);
  /* scrollY is already kept current by the listener registered above;
     this one only needs to re-render the (otherwise static) frame. */
  window.addEventListener('scroll', () => {
    drawGrade(targetCam());
    applyCam(true);
  }, { passive: true });
} else {
  targetCam();
  applyCam(true);
  rafId = requestAnimationFrame(frame);
}
