import { H, LEN, WATER, paintSilk, paintLand, drawItem, items, skyline } from './paint.js';
import { generateSeal } from './seal.js';
const $ = (q) => document.querySelector(q), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const room = $('#room'), track = $('#track'), cv = $('#painting'), c = cv.getContext('2d'), roll = $('#scroll'), cover = $('.cover'), colo = $('.colophon');
const DPR = Math.min(2, devicePixelRatio || 1), TILE = 900;
let vw, h, u, cw, total, x = 0, goal = 0, tiles = new Map();
const KEY = 'ink-echo'; let mine = []; try { mine = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* private window: nothing kept */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mine.slice(-60))); } catch { /* fine */ } };

// the painting starts where the cover ends; units of silk scale with its height
function measure() {
  vw = innerWidth; const r = cv.getBoundingClientRect(); const nh = r.height; if (nh !== h) tiles.clear(); h = nh; u = h / H; cw = cover.offsetWidth; total = cw + LEN * u + colo.offsetWidth;
  track.style.width = total + 'px'; room.style.height = total - vw + innerHeight + 'px'; cv.width = Math.round(vw * DPR); cv.height = Math.round(h * DPR);
  document.querySelectorAll('.verse').forEach((v) => { v.style.left = cw + v.dataset.x * u + 'px'; }); goal = scrollY; dirty = true;
}
function tile(i) { // one length of silk at a time, kept until it is far away
  const t = document.createElement('canvas'), k = u * DPR; t.width = Math.ceil(TILE * k); t.height = Math.ceil(H * k); const g = t.getContext('2d'); g.setTransform(k, 0, 0, k, -i * TILE * k, 0); paintSilk(g, i * TILE, TILE + 2); paintLand(g, i * TILE, TILE + 2); tiles.set(i, t); return t;
}
let dirty = true, last = performance.now(), T = 0;
const boats = items.filter((o) => o.k === 'boat').map((o) => ({ ...o, x0: o.x }));
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) return; const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  goal = scrollY; x += (goal - x) * (reduced ? 1 : 1 - Math.exp(-dt * 11)); if (Math.abs(goal - x) < .2) x = goal;
  track.style.transform = `translate3d(${-x}px,0,0)`;
  const s0 = (x - cw) / u, s1 = s0 + vw / u; let fresh = 0; c.setTransform(1, 0, 0, 1, 0, 0);
  const i0 = Math.max(0, Math.floor(s0 / TILE)), i1 = Math.min(Math.ceil(LEN / TILE) - 1, Math.floor(s1 / TILE));
  for (let i = i0; i <= i1; i++) { const t = tiles.get(i) || tile(i); c.drawImage(t, Math.round((cw - x + i * TILE * u) * DPR), 0); }
  for (const i of [i1 + 1, i0 - 1]) if (!fresh && i >= 0 && i < LEN / TILE && !tiles.has(i)) { tile(i); fresh = 1; }
  for (const k of tiles.keys()) if (k < i0 - 2 || k > i1 + 2) tiles.delete(k);
  // what moves, and what you have added
  c.setTransform(u * DPR, 0, 0, u * DPR, (cw - x) * DPR, 0);
  for (const b of boats) { if (!reduced) b.x = b.x0 + Math.sin(T * .05 + b.seed) * 46; if (b.x > s0 - 60 && b.x < s1 + 60) { b.y += Math.sin(T * .9 + b.seed) * .01; drawItem(c, b, T); } }
  for (const o of mine) { const age = o.t0 ? Math.min(1, (now - o.t0) / 500) : 1, d = { ...o, s: o.s * (reduced ? 1 : 1 - Math.pow(1 - age, 3)) };
    if (o.k === 'goose') { for (let i = 0; i < 7; i++) { const a = Math.ceil(i / 2), sd = i % 2 ? 1 : -1, t = reduced ? 0 : ((now / 1000 * 9 + o.seed) % 400) - 200; drawItem(c, { k: 'goose', x: o.x + t - a * 19, y: o.y + a * 9 * sd, s: .85 * d.s, seed: o.seed + i, f: 1 }, reduced ? 0 : T); } } else if (o.x > s0 - 60 && o.x < s1 + 60) { if (o.k === 'boat' && !reduced) d.x += Math.sin(T * .06 + o.seed) * 30; drawItem(c, d, T); } }
}
// pull the silk by hand; a still press adds something instead
let hold = null;
roll.addEventListener('pointerdown', (e) => { if (e.target.closest('input,button,a')) return; hold = { x: e.clientX, y: e.clientY, s: scrollY, far: 0, touch: e.pointerType === 'touch' }; });
addEventListener('pointermove', (e) => { if (!hold) return; hold.far = Math.max(hold.far, Math.hypot(e.clientX - hold.x, e.clientY - hold.y)); if (hold.far > 6) { roll.classList.add('held'); scrollTo(0, hold.s + hold.x - e.clientX); } });
addEventListener('pointercancel', () => { hold = null; roll.classList.remove('held'); });
addEventListener('pointerup', (e) => {
  if (!hold) return; const still = hold.far <= 6; hold = null; roll.classList.remove('held'); if (!still) return;
  const r = cv.getBoundingClientRect(), px = (e.clientX - r.left + x - cw) / u, py = (e.clientY - r.top) / u; if (px < 20 || px > LEN - 20 || py < 0 || py > H) return;
  const land = skyline[Math.round(px / 4)], seed = Math.floor(Math.random() * 1e5); const k = py > Math.max(WATER + 14, 0) && py > land + 20 && land > WATER - 60 || py > 632 ? 'boat' : py > land ? 'pine' : 'goose';
  mine.push({ k, x: px, y: py, s: k === 'pine' ? 1.1 : 1, f: Math.random() < .5 ? -1 : 1, seed, t0: performance.now() }); save();
});
addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); scrollBy({ left: 0, top: d * vw * .5, behavior: reduced ? 'auto' : 'smooth' }); } });
$('#sealform').addEventListener('submit', (e) => { e.preventDefault(); const s = generateSeal($('#name').value.trim() || '墨', 320); s.className = 'stamp'; s.setAttribute('aria-hidden', 'true'); const n = colo.querySelectorAll('.stamp').length % 6; s.style.cssText = `left:${8 + (n % 3) * 30}%;bottom:${19 + Math.floor(n / 3) * 17}%;rotate:${(Math.random() * 6 - 3).toFixed(1)}deg`; colo.append(s); });
let rz; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(measure); });
mine.forEach((o) => { delete o.t0; }); measure(); x = goal = scrollY; requestAnimationFrame(frame); document.fonts?.ready.then(measure);
