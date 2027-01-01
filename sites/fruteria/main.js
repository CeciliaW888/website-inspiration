import { FRUIT, paint } from './fruit.js';
const $ = (q) => document.querySelector(q), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, DPR = Math.min(2, devicePixelRatio || 1);
const stall = $('#stall'), pan = $('#pan'), air = $('#air'), c = air.getContext('2d'), euro = (n) => '€' + n.toFixed(2), MAX = 8000;

// ---------- the stall ------------------------------------------------------
for (const f of FRUIT) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'tile'; b.style.setProperty('--c', f.c); b.setAttribute('aria-label', `${f.en}, ${euro(f.kg)} a kilo. Put one on the scale.`);
  b.innerHTML = `<canvas></canvas><b>${f.es}</b><span>${f.en}<i>${euro(f.kg)}/kg</i></span>`; stall.append(b); f.tile = b;
  let from = null; b.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  b.addEventListener('pointermove', (e) => { if (!from || e.pointerType === 'touch' || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 8) return; from = null; const o = make(f); o.held = true; held = { o, dx: 0, dy: 0 }; place(o, e); things.push(o); b.dataset.dragged = 1; });
  b.addEventListener('pointerup', () => { from = null; });
  b.addEventListener('click', () => { if (b.dataset.dragged) { delete b.dataset.dragged; return; } toss(f); });
}
function paintTiles() { for (const f of FRUIT) { const k = f.tile.querySelector('canvas'), w = k.clientWidth, h = k.clientHeight; k.width = w * DPR; k.height = h * DPR; const g = k.getContext('2d'); g.scale(DPR, DPR); paint(g, f, w / 2, h * .53, Math.min(w, h) * .315, -.06); } }

// ---------- physics: circles in a shallow pan ------------------------------
// Everything is measured from the pan's own corner, so the page can scroll under it.
const things = []; let held = null, scaleK = 1, box = pan.getBoundingClientRect(), dip = 0, needle = 0, vneedle = 0, grams = 0;
const make = (f) => ({ f, r: f.r * scaleK, g: Math.round(f.g * (.88 + Math.random() * .24)), x: 0, y: 0, vx: 0, vy: 0, a: (Math.random() - .5) * .8, va: 0, on: false, rest: 0 });
const place = (o, e) => { const r = pan.getBoundingClientRect(), nx = e.clientX - r.left, ny = e.clientY - r.top; o.vx = (nx - o.x) * 18; o.vy = (ny - o.y) * 18; if (Math.abs(o.vx) > 1400) o.vx = 0; if (Math.abs(o.vy) > 1400) o.vy = 0; o.x = nx; o.y = ny; };
function toss(f) { const total = things.reduce((s, o) => s + o.g, 0); if (total + f.g > MAX) { $('#thanks').textContent = 'The scale stops at eight kilos.'; return; } const o = make(f); o.x = box.width * (.3 + Math.random() * .4); o.y = -60 - o.r; o.vx = (Math.random() - .5) * 120; o.vy = 60; o.va = (Math.random() - .5) * 5; things.push(o); if (innerWidth < 760 && box.top < -40) $('.counter').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); }
function step(dt) {
  const floor = box.height - 14 + dip, L = 10, R = box.width - 10;
  for (const o of things) { if (o.held) continue; o.vy += 2100 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.va * dt; o.on = false; }
  for (let it = 0; it < 7; it++) {
    for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
      const a = things[i], b = things[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01, m = (a.r + b.r) * .97; if (d >= m) continue;
      const nx = dx / d, ny = dy / d, wa = a.held ? 0 : 1 / a.r ** 2, wb = b.held ? 0 : 1 / b.r ** 2, w = wa + wb; if (!w) continue; const p = (m - d) * .8;
      a.x -= nx * p * wa / w; a.y -= ny * p * wa / w; b.x += nx * p * wb / w; b.y += ny * p * wb / w;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (rv < 0) { const J = -rv * 1.12 / w; a.vx -= J * nx * wa; a.vy -= J * ny * wa; b.vx += J * nx * wb; b.vy += J * ny * wb; }
      const t = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx; a.va += (t / a.r - a.va) * .03; b.va += (t / b.r - b.va) * .03; const q = t * .06 / w; a.vx += -ny * q * wa; b.vx -= -ny * q * wb;
      if (a.on || b.on) a.on = b.on = true;
    }
    for (const o of things) { if (o.held || o.gone) continue; const over = o.x > L - 4 && o.x < R + 4;
      if (over && o.y + o.r > floor && o.y < floor + 20) { o.y = floor - o.r; if (o.vy > 0) o.vy *= -.22; o.vx *= .985; o.va += (o.vx / o.r - o.va) * .25; o.on = true; }
      if (o.y > floor - o.r * 3.2 && o.y < floor + 10) { const s = .55; if (o.x - o.r < L && o.x > L - 30) { o.x = L + o.r; o.vx = Math.abs(o.vx) * s; } if (o.x + o.r > R && o.x < R + 30) { o.x = R - o.r; o.vx = -Math.abs(o.vx) * s; } } }
  }
  for (let i = things.length - 1; i >= 0; i--) if (things[i].y > innerHeight * 1.5 || Math.abs(things[i].x) > 4000) things.splice(i, 1);
}
air.style.pointerEvents = 'none';
// picking fruit back up out of the pan
addEventListener('pointerdown', (e) => { if (held || !e.target.closest('.scale')) return; const r = pan.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; for (let i = things.length - 1; i >= 0; i--) { const o = things[i]; if (Math.hypot(o.x - x, o.y - y) < Math.max(22, o.r)) { o.held = true; held = { o }; e.preventDefault(); break; } } });
addEventListener('pointermove', (e) => { if (held) place(held.o, e); });
addEventListener('touchmove', (e) => { if (held) e.preventDefault(); }, { passive: false });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (held) { held.o.held = false; held = null; setTimeout(() => FRUIT.forEach((f) => delete f.tile.dataset.dragged), 0); } });

// ---------- dial & receipt -------------------------------------------------
{ let s = '<circle cx="130" cy="130" r="122" fill="#fff6e4" stroke="#2a1230" stroke-width="8"/>'; for (let i = 0; i < 80; i++) { const a = i / 80 * 6.2832 - 1.5708, b = i % 10 ? i % 5 ? 104 : 98 : 90, q = (r) => `${(130 + Math.cos(a) * r).toFixed(1)} ${(130 + Math.sin(a) * r).toFixed(1)}`; s += `<path d="M${q(b)}L${q(112)}" stroke="#2a1230" stroke-width="${i % 10 ? 2.5 : 5}"/>`; if (i % 10 === 0) s += `<text x="${130 + Math.cos(a) * 72}" y="${130 + Math.sin(a) * 72 + 7}" text-anchor="middle">${i / 10}</text>`; } $('#dial').innerHTML = s + '<g id="hand"><path d="M125 150L130 34l5 116z" fill="#f23d2e"/><circle cx="130" cy="130" r="13" fill="#2a1230"/></g>'; }
const hand = $('#hand'); let key = '';
function ledger() {
  const on = things.filter((o) => o.on && !o.held), by = new Map(); for (const o of on) { const q = by.get(o.f) || { n: 0, g: 0 }; q.n++; q.g += o.g; by.set(o.f, q); } const k = [...by].map(([f, q]) => f.id + q.n + '.' + q.g).join(); grams = on.reduce((s, o) => s + o.g, 0); if (k === key) return; 
  const old = new Map([...$('#lines').children].map((l) => [l.dataset.id, l.textContent])); key = k; let sum = 0; $('#lines').innerHTML = [...by].map(([f, q]) => { const p = Math.round(f.kg * q.g / 10) / 100; sum += p; const t = `${q.n} ${f.es}`, h = `${(q.g / 1000).toFixed(2)} kg ${p.toFixed(2)}`; return `<li data-id="${f.id}" class="${old.get(f.id) === t + h ? '' : 'new'}"><span>${t}</span><span>${h}</span></li>`; }).join('');
  $('#sum').textContent = euro(sum); $('#kg').textContent = grams < 1000 ? `${grams} g` : `${(grams / 1000).toFixed(2)} kg`; $('#pay').disabled = $('#clear').disabled = !on.length; $('#lines').scrollTop = 1e4; if (!paying) $('#thanks').textContent = on.length ? 'Lift anything off to change your mind.' : 'Drop something on the scale.';
}
let paying = false; const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));
function sweep() { for (const o of things) { o.gone = true; o.on = false; o.vy = -500 - Math.random() * 400; o.vx = (Math.random() - .5) * 900; } }
$('#clear').onclick = () => { if (reduced) things.length = 0; else sweep(); };
$('#pay').onclick = async () => { if (paying) return; paying = true; $('#thanks').textContent = '¡Gracias! Eat the peach today.'; $('#pay').disabled = true; await wait(900); const p = $('#paper'); p.classList.add('torn'); await wait(720); if (reduced) things.length = 0; else sweep(); await wait(60); things.forEach((o) => { o.on = false; }); paying = false; p.classList.remove('torn'); p.classList.add('fresh'); setTimeout(() => p.classList.remove('fresh'), 420); };

// ---------- seasons --------------------------------------------------------
{ const M = 'JFMAMJJASOND', now = new Date().getMonth() + 1, names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']; let h = '<div role="row"><span role="columnheader"></span>' + [...M].map((m, i) => `<span class="h" role="columnheader" aria-label="${names[i]}">${m}</span>`).join('') + '</div>'; for (const f of FRUIT) h += `<div role="row"><span class="n" role="rowheader">${f.es}</span>` + [...M].map((_, i) => { const on = f.m.includes(i + 1); return `<span role="cell" class="${on ? '' : 'off'}${i + 1 === now ? ' now' : ''}" style="${on ? `background:${f.tint}` : ''}" aria-label="${names[i]}: ${on ? 'in season' : 'not in season'}"></span>`; }).join('') + '</div>'; $('#cal').innerHTML = h; }

// ---------- loop -----------------------------------------------------------
function size() { air.width = innerWidth * DPR; air.height = innerHeight * DPR; box = pan.getBoundingClientRect(); const k = Math.min(1.05, box.width / 430); if (k !== scaleK) { for (const o of things) { o.r = o.f.r * k; o.x *= k / scaleK; } scaleK = k; } paintTiles(); }
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) return; const dt = Math.min(.04, (now - last) / 1000); last = now; box = pan.getBoundingClientRect(); acc += dt; while (acc > 1 / 120) { step(1 / 120); acc -= 1 / 120; }
  ledger(); dip += (Math.min(16, grams / 300) - dip) * .15; pan.style.setProperty('--dip', dip.toFixed(1) + 'px');
  const goal = grams / MAX * 360; vneedle += ((goal - needle) * 130 - vneedle * 9) * dt; needle += vneedle * dt; hand.setAttribute('transform', `rotate(${(reduced ? goal : needle).toFixed(2)} 130 130)`);
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, air.width, air.height); c.setTransform(DPR, 0, 0, DPR, box.left * DPR, box.top * DPR); for (const o of things) if (!o.held) paint(c, o.f, o.x, o.y, o.r, o.a); if (held) paint(c, held.o.f, held.o.x, held.o.y, held.o.r * 1.12, held.o.a);
}
size(); addEventListener('resize', size); requestAnimationFrame(frame);
// something is already on the scale when you walk in
['naranja', 'limon', 'pera', 'melocoton', 'fresa'].forEach((id, i) => setTimeout(() => toss(FRUIT.find((f) => f.id === id)), 300 + i * 220));
