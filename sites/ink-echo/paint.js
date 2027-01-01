// paint.js: the painting itself. Units are "li": the silk is 700 tall, whatever the screen.
export const H = 700, LEN = 9400, WATER = 585;
const rngOf = (s) => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const V = new Float32Array(4096); { const r = rngOf(77); for (let i = 0; i < 4096; i++) V[i] = r(); }
const n1 = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return V[i & 4095] * (1 - u) + V[i + 1 & 4095] * u; };
const fbm = (x) => n1(x) * .55 + n1(x * 2.1 + 9) * .28 + n1(x * 4.3 + 21) * .17;
const INK = '34,26,20';
// mineral pigments, crown to foot
const AZURITE = [['#123f6e', '#2f7cab', '#8fb9ad'], ['#174b7c', '#3a8fb5', '#a5c3a4'], ['#1b3f63', '#2c6f95', '#7fae9f']];
const MALACHITE = [['#1f6a58', '#4ba286', '#a9c48f'], ['#2a7862', '#63ad8a', '#bccb92'], ['#1c5c55', '#3f9180', '#9bbd93']];

// ---------- composition: where the mountains stand ---------------------------
const masses = [[620, 760, 400], [1290, 640, 520], [2500, 1000, 560], [3330, 560, 340], [4560, 900, 470], [5240, 620, 585], [6700, 900, 430], [7300, 620, 540], [8560, 900, 500]];
export const mounds = [], distant = [], items = [];
export const skyline = new Float32Array(LEN / 4 + 1).fill(WATER + 30);
function mound(r, x, foot, w, h, blue, list) {
  const N = 46, seed = r() * 900, lean = (r() - .5) * .5, top = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N * 2 - 1, k = Math.pow(Math.cos(t * Math.PI / 2), .62 + .5 * n1(seed)), rough = (fbm(seed + i * .21) - .5) * .42 + (n1(seed + i * .9) - .5) * .09;
    top.push([x + (t + lean * k * .35) * w / 2, foot - h * k * (1 + rough * (1 - t * t * .4))]);
  }
  const crown = Math.min(...top.map((p) => p[1])); if (crown < 34) { const k = (foot - 34) / (foot - crown); for (const p of top) p[1] = foot - (foot - p[1]) * k; }   // leave sky above every peak
  const pal = (blue ? AZURITE : MALACHITE)[Math.floor(r() * 3)];
  list.push({ x, foot, w, h, top, pal, seed, s: Math.floor(r() * 1e9) });
}
{
  const r = rngOf(1113);
  for (const [x, w, h] of masses) {
    const n = Math.round(w / 62);
    // back row tall and blue, front rows low, green and wide: that is the whole recipe
    for (let i = 0; i < n; i++) { const t = (i + .5) / n * 2 - 1 + (r() - .5) * .25, e = Math.pow(Math.max(0, 1 - t * t), .7); mound(r, x + t * w * .40, WATER - 30 + r() * 20, 120 + r() * 120, h * (.35 + .65 * e) * (.78 + r() * .28), r() < .72, mounds); }
    for (let i = 0; i < n * 1.1; i++) { const t = r() * 2 - 1, e = 1 - t * t * .8; mound(r, x + t * w * .52, WATER + 2 + r() * 20, 110 + r() * 130, h * e * (.22 + r() * .26), r() < .4, mounds); }
    for (let i = 0; i < n * .9; i++) { const t = r() * 2 - 1; mound(r, x + t * w * .62, WATER + 22 + r() * 22, 130 + r() * 170, 34 + r() * 62, r() < .15, mounds); }
  }
  mounds.sort((a, b) => a.foot - b.foot || b.h - a.h);
  for (let x = -100; x < LEN + 300; x += 120 + r() * 210) mound(r, x, 505 + r() * 30, 260 + r() * 330, 70 + r() * 210, true, distant);
  for (const m of mounds) for (let i = 1; i < m.top.length; i++) { const [a, b] = [m.top[i - 1], m.top[i]]; for (let x = Math.ceil(a[0] / 4); x * 4 <= b[0]; x++) if (x >= 0 && x < skyline.length) { const y = a[1] + (b[1] - a[1]) * ((x * 4 - a[0]) / (b[0] - a[0] || 1)); if (y < skyline[x]) skyline[x] = y; } }
  // people live where the land meets the water
  const put = (k, x, y, s = 1, f = 1) => items.push({ k, x, y, s, f, seed: Math.floor(r() * 1e6) });
  for (const m of mounds) { if (m.foot < WATER + 12) continue; const c = m.top[23]; if (r() < .5) put('pine', c[0] + (r() - .5) * m.w * .4, c[1] + 12 + r() * 6, .7 + r() * .55, r() < .5 ? -1 : 1); if (r() < .55) for (let i = 0; i < 4; i++) put('tree', c[0] + (r() - .5) * m.w * .7, c[1] + 12 + r() * 22, .6 + r() * .6); }
  for (const [x, n] of [[980, 5], [2120, 7], [3010, 4], [4160, 6], [4960, 3], [6280, 7], [7010, 4], [8150, 6]]) for (let i = 0; i < n; i++) put('hut', x + (i - n / 2) * 44 + r() * 16, WATER - 6 + r() * 30, .8 + r() * .35, r() < .5 ? -1 : 1);
  put('pavilion', 1610, WATER - 8, 1.25); put('pavilion', 5600, WATER - 6, 1.35); put('tower', 2960, skyline[740] + 6, .9); put('tower', 7560, skyline[1890] + 6, .85); put('bridge', 3640, WATER + 20, 1); put('bridge', 8040, WATER + 26, .8);
  for (const [x, y, f] of [[1760, 628, 1], [1960, 654, -1], [3800, 640, 1], [4120, 622, 1], [5790, 650, -1], [6050, 626, 1], [7780, 640, -1], [7990, 662, 1]]) put('boat', x, y, .9 + r() * .3, f);
  items.sort((a, b) => a.y - b.y);
}

// ---------- brush ------------------------------------------------------------
function brush(c, pts, w, a, seed = 0) { c.lineCap = 'round'; for (let i = 1; i < pts.length; i++) { const k = .45 + 1.1 * n1(seed + i * .35); c.strokeStyle = `rgba(${INK},${a * (.6 + .5 * n1(seed + 40 + i * .5))})`; c.lineWidth = w * k; c.beginPath(); c.moveTo(...pts[i - 1]); c.lineTo(...pts[i]); c.stroke(); } }
const outline = (c, m) => { c.beginPath(); c.moveTo(m.top[0][0], m.foot + 30); for (const p of m.top) c.lineTo(p[0], p[1]); c.lineTo(m.top.at(-1)[0], m.foot + 30); c.closePath(); };

function paintMound(c, m) {
  const r = rngOf(m.s), crown = Math.min(...m.top.map((p) => p[1])), hh = m.foot - crown;
  c.save(); outline(c, m); c.clip();
  // opaque silk first, so nearer hills cover farther ones; then pigment, thickest at the crown
  let g = c.createLinearGradient(0, crown, 0, m.foot + 16); g.addColorStop(0, '#c9b07a'); g.addColorStop(.72, '#c9ae74'); g.addColorStop(1, 'rgba(205,178,120,0)'); c.fillStyle = g; c.fillRect(m.x - m.w, crown - 40, m.w * 2, hh + 90);
  g = c.createLinearGradient(0, crown, 0, m.foot); g.addColorStop(0, m.pal[0]); g.addColorStop(.30, m.pal[1]); g.addColorStop(.62, m.pal[2] + 'cc'); g.addColorStop(.86, 'rgba(190,140,70,.28)'); g.addColorStop(1, 'rgba(190,140,70,0)'); c.fillStyle = g; c.fillRect(m.x - m.w, crown - 40, m.w * 2, hh + 60);
  // folds: each a lit edge with pigment pooled under it
  const folds = Math.round(3 + hh / 60);
  for (let j = 1; j <= folds; j++) {
    const k = 1 - j / (folds + 1.2), ox = (r() - .5) * m.w * .5 * (1 - k), pts = m.top.map(([x, y], i) => [m.x + (x - m.x) * k * .92 + ox, m.foot - (m.foot - y) * k * (1 + .10 * (n1(m.seed + j * 7 + i * .5) - .5)) + 6]);
    const top = Math.min(...pts.map((p) => p[1])), fh = Math.max(18, (m.foot - top) * .55);
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.lineTo(pts.at(-1)[0], m.foot + 20); c.lineTo(pts[0][0], m.foot + 20); c.closePath();
    const q = c.createLinearGradient(0, top, 0, top + fh); q.addColorStop(0, (j % 2 ? m.pal[1] : m.pal[0]) + 'a8'); q.addColorStop(.5, m.pal[2] + '66'); q.addColorStop(1, m.pal[2] + '00'); c.fillStyle = q; c.fill();
    brush(c, pts.slice(5, -5), 1.1, .34, m.seed + j * 3);
  }
  // texture strokes, "split hemp": short, dry, running down the slope
  const n = Math.round(m.w * hh / 620); c.lineCap = 'round';
  for (let i = 0; i < n; i++) { const t = r(), p = m.top[Math.floor(t * 46)], d = r() * r() * hh * .7 + 3, x = p[0] + (m.x - p[0]) * d / hh * .3, y = p[1] + d, dir = (t - .5) * 1.7, l = 8 + r() * 17; c.strokeStyle = `rgba(20,34,46,${.10 + r() * .22})`; c.lineWidth = .5 + r() * .9; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + dir * l * .3, y + l * .5, x + dir * l, y + l); c.stroke(); }
  c.restore();
  brush(c, m.top.slice(1, -1), 2.1, .78, m.seed);
  // moss along the ridge
  for (let i = 3; i < 44; i++) if (r() < .5) { const p = m.top[i]; for (let k = 0; k < 2; k++) { c.fillStyle = `rgba(22,44,38,${.35 + r() * .4})`; c.beginPath(); c.ellipse(p[0] + (r() - .5) * 7, p[1] - 1 + r() * 5, 1.1 + r() * 1.5, 1 + r() * .9, 0, 0, 7); c.fill(); } }
}
function paintDistant(c, m) { const crown = Math.min(...m.top.map((p) => p[1])), g = c.createLinearGradient(0, crown, 0, m.foot); g.addColorStop(0, 'rgba(62,104,118,.44)'); g.addColorStop(.55, 'rgba(96,136,130,.18)'); g.addColorStop(1, 'rgba(120,150,130,0)'); outline(c, m); c.fillStyle = g; c.fill(); }

const DRAW = {
  pine(c, o, r) { c.strokeStyle = '#3b2a1c'; c.lineWidth = 3.2; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(4, -16, -7, -28, 3, -52); c.stroke(); for (const [x, y, w] of [[3, -56, 15], [-11, -42, 14], [14, -40, 13], [-8, -28, 11], [12, -24, 9]]) { c.lineWidth = 1.3; c.beginPath(); c.moveTo(0, y + 8); c.lineTo(x, y); c.stroke(); for (let i = 0; i < 20; i++) { const a = -Math.PI * r(); c.strokeStyle = `rgba(${18 + r() * 20},${62 + r() * 34},${52 + r() * 10},.85)`; c.lineWidth = .9; const px = x + (r() - .5) * w * 1.3; c.beginPath(); c.moveTo(px, y + 1); c.lineTo(px + Math.cos(a) * 6, y + Math.sin(a) * 6); c.stroke(); } } },
  tree(c, o, r) { c.strokeStyle = '#3b2a1c'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 0); c.lineTo((r() - .5) * 4, -15); c.stroke(); const col = r() < .14 ? '170,62,34' : r() < .4 ? '44,92,60' : '28,68,58'; for (let i = 0; i < 24; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * 9; c.fillStyle = `rgba(${col},${.35 + r() * .45})`; c.beginPath(); c.arc(Math.cos(a) * d, -19 + Math.sin(a) * d * .8, 1 + r() * 1.5, 0, 7); c.fill(); } },
  hut(c) { c.fillStyle = '#e9dbb4'; c.strokeStyle = `rgba(${INK},.85)`; c.lineWidth = 1; c.beginPath(); c.rect(-13, -12, 26, 12); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-3, 0); c.lineTo(-3, -8); c.lineTo(4, -8); c.lineTo(4, 0); c.stroke(); c.fillStyle = '#6d5a45'; c.beginPath(); c.moveTo(-18, -11); c.quadraticCurveTo(-11, -14, -9, -22); c.lineTo(10, -22); c.quadraticCurveTo(12, -14, 18, -11); c.closePath(); c.fill(); c.stroke(); },
  roof(c, w, y, h) { c.beginPath(); c.moveTo(-w, y); c.quadraticCurveTo(-w * .42, y - 2, -w * .2, y - h); c.lineTo(w * .2, y - h); c.quadraticCurveTo(w * .42, y - 2, w, y); c.quadraticCurveTo(0, y - 4, -w, y); c.fillStyle = '#24506b'; c.fill(); c.stroke(); },
  pavilion(c) { c.strokeStyle = `rgba(${INK},.9)`; c.lineWidth = 1.3; for (const x of [-16, -6, 6, 16]) { c.strokeStyle = '#a53a22'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, -24); c.stroke(); } c.strokeStyle = `rgba(${INK},.9)`; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-22, 0); c.lineTo(22, 0); c.moveTo(-20, -6); c.lineTo(20, -6); c.stroke(); DRAW.roof(c, 27, -22, 13); DRAW.roof(c, 15, -35, 13); },
  tower(c) { c.lineWidth = 1; for (let i = 0; i < 5; i++) { const w = 10 - i * 1.3, y = -i * 15; c.fillStyle = '#e6d3a2'; c.strokeStyle = `rgba(${INK},.85)`; c.fillRect(-w, y - 15, w * 2, 15); c.strokeRect(-w, y - 15, w * 2, 15); DRAW.roof(c, w + 7, y - 13, 6); } c.beginPath(); c.moveTo(0, -80); c.lineTo(0, -96); c.stroke(); },
  bridge(c) { c.strokeStyle = '#5d3a22'; c.lineWidth = 1.4; for (let i = -7; i <= 7; i++) { const y = -18 + i * i * .22; c.beginPath(); c.moveTo(i * 20, y); c.lineTo(i * 20 - 2, 16); c.stroke(); } for (const d of [0, 7]) { c.lineWidth = d ? 1 : 3; c.beginPath(); c.moveTo(-150, -7 - d); c.quadraticCurveTo(0, -30 - d, 150, -7 - d); c.stroke(); } },
  boat(c, o) { c.strokeStyle = `rgba(${INK},.9)`; c.lineWidth = 1.2; c.fillStyle = '#7a5433'; c.beginPath(); c.moveTo(-27, -5); c.quadraticCurveTo(-15, 5, 2, 5); c.quadraticCurveTo(20, 4, 30, -7); c.quadraticCurveTo(0, 0, -27, -5); c.fill(); c.stroke(); if (o.seed % 2) { c.fillStyle = '#efe0b6'; c.beginPath(); c.moveTo(3, -2); c.lineTo(3, -44); c.quadraticCurveTo(25, -32, 22, -6); c.closePath(); c.fill(); c.stroke(); for (let i = 1; i < 5; i++) { c.lineWidth = .6; c.beginPath(); c.moveTo(3, -2 - i * 8); c.lineTo(20 - i * i * .3, -7 - i * 6); c.stroke(); } } else { c.fillStyle = '#a98a55'; c.beginPath(); c.moveTo(-9, -2); c.quadraticCurveTo(-9, -17, 2, -17); c.quadraticCurveTo(13, -17, 13, -3); c.closePath(); c.fill(); c.stroke(); } c.fillStyle = '#241b14'; c.beginPath(); c.arc(-18, -16, 2.2, 0, 7); c.fill(); c.lineWidth = 3.4; c.strokeStyle = '#e8dcbb'; c.beginPath(); c.moveTo(-18, -12); c.lineTo(-17, -5); c.stroke(); c.lineWidth = .9; c.strokeStyle = `rgba(${INK},.8)`; c.beginPath(); c.moveTo(-13, -21); c.lineTo(-26, 9); c.stroke(); },
  goose(c, o, r, t = 0) { const f = Math.sin(t * 5 + o.seed) * 4; c.strokeStyle = `rgba(${INK},.85)`; c.lineWidth = 1.7; c.lineCap = 'round'; c.beginPath(); c.moveTo(-9, -4 - f); c.quadraticCurveTo(-3, -4, 0, 0); c.quadraticCurveTo(3, -4, 9, -4 - f); c.stroke(); c.beginPath(); c.moveTo(0, 0); c.lineTo(7, 2); c.stroke(); },
};
export function drawItem(c, o, t) { c.save(); c.translate(o.x, o.y); c.scale(o.s * (o.f || 1), o.s); DRAW[o.k](c, o, rngOf(o.seed + 5), t); c.restore(); }

// one length of silk, x0..x0+w
export function paintSilk(c, x0, w) {
  const r = rngOf(x0 * 13 + 5); const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#c4a566'); g.addColorStop(.3, '#d8bf88'); g.addColorStop(.75, '#d5ba80'); g.addColorStop(1, '#c2a365'); c.fillStyle = g; c.fillRect(x0, 0, w, H);
  for (let y = 0; y < H; y += 2.2) { c.strokeStyle = `rgba(110,76,30,${.025 + r() * .05})`; c.lineWidth = .7; c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + w, y); c.stroke(); }
  for (let i = 0; i < w / 3; i++) { c.fillStyle = `rgba(90,58,20,${r() * .05})`; c.fillRect(x0 + r() * w, r() * H, 1 + r() * 2, 20 + r() * 130); }
  for (const m of distant) if (m.x + m.w > x0 && m.x - m.w < x0 + w) paintDistant(c, m);
  // water: a net of small arcs, as Wang Ximeng drew it
  for (let y = WATER - 42; y < H; y += 9) { const k = (y - WATER + 42) / (H - WATER + 42); for (let x = Math.floor(x0 / 30) * 30 - 30; x < x0 + w + 30; x += 30) { const o = (Math.round(y / 9) % 2) * 15, j = n1(x * .07 + y) * 5; c.strokeStyle = `rgba(32,72,84,${.07 + .17 * k * n1(x * .011 + y * .05)})`; c.lineWidth = .8; c.beginPath(); c.moveTo(x + o, y + j); c.quadraticCurveTo(x + o + 15, y + j - 6, x + o + 30, y + j); c.stroke(); } }
}
export function paintLand(c, x0, w) {
  const hit = (x, m) => x + m > x0 && x - m < x0 + w;
  let k = 0; const M = mounds.filter((m) => hit(m.x, m.w)), I = items.filter((o) => hit(o.x, 170) && o.k !== 'boat');
  for (const m of M) { while (k < I.length && I[k].k !== 'pine' && I[k].k !== 'tree' && I[k].y < m.foot - 30) drawItem(c, I[k++]); paintMound(c, m); }
  for (const o of I) drawItem(c, o);
  // mist sits in the valleys
  for (let i = 0; i < LEN / 130; i++) { const x = i * 130 + n1(i * 3.1) * 120, y = 410 + n1(i * 5 + 31) * 120, rx = 150 + n1(i + 60) * 190; if (x + rx < x0 || x - rx > x0 + w) continue; c.save(); c.translate(x, y); c.scale(1, .13); const g = c.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, 'rgba(226,207,158,.62)'); g.addColorStop(1, 'rgba(226,207,158,0)'); c.fillStyle = g; c.fillRect(-rx, -rx, rx * 2, rx * 2); c.restore(); }
}
