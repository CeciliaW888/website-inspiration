/* race.js — a pseudo-3D road caster in the OutRun tradition.
   The road is a list of segments carrying curve + height; each frame the
   nearest 240 are projected into screen space, filled back-to-front, and
   decorated with procedurally drawn sprites scaled by depth.
   The camera lags the car laterally — that lag is the g-force. */

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- constants ---------- */

const SEG_LEN = 200;
const RUMBLE = 3;
const ROAD_W = 2000;
const LANES = 3;
const CAM_H = 1000;
const CAM_DEPTH = 1 / Math.tan((100 / 2) * Math.PI / 180);
const DRAW_DIST = 240;
const MAX_SPEED = SEG_LEN * 60;
const ACCEL = MAX_SPEED / 4.6;
const BRAKING = -MAX_SPEED;
const DECEL = -MAX_SPEED / 6;
const OFF_DECEL = -MAX_SPEED / 2.2;
const OFF_LIMIT = MAX_SPEED / 3.4;
const CENTRIFUGAL = 0.34;
const PLAYER_Z = CAM_H * CAM_DEPTH;
const SPRITE_SCALE = 0.3 / 220;
const PLAYER_W = 260 * SPRITE_SCALE;
const START_TIME = 75;
const CHECK_BONUS = 24;

const COLORS = {
  light: { road: '#8d8f94', grass: '#e6c98a', rumble: '#e03a26', lane: '#fff8e6', sea: '#1487b0' },
  dark: { road: '#85878d', grass: '#dfc07d', rumble: '#fff8e6', lane: null, sea: '#117ea6' },
  start: { road: '#fff8e6', grass: '#e6c98a', rumble: '#14213a', lane: null, sea: '#1487b0' },
};

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const interp = (a, b, p) => a + (b - a) * p;
const easeIn = (a, b, p) => a + (b - a) * p * p;
const easeInOut = (a, b, p) => a + (b - a) * (1 - Math.cos(p * Math.PI)) / 2;
const rand = (a, b) => a + Math.random() * (b - a);

function increase(start, inc, max) {
  let r = start + inc;
  while (r >= max) r -= max;
  while (r < 0) r += max;
  return r;
}
function overlap(x1, w1, x2, w2, pct) {
  const h1 = w1 * (pct || 1) / 2, h2 = w2 * (pct || 1) / 2;
  return !((x1 + h1 < x2 - h2) || (x1 - h1 > x2 + h2));
}

/* ---------- procedural sprites ---------- */

function sprite(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return { c, w, h };
}

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function palm(rim) {
  return sprite(180, 400, (g, w, h) => {
    const bx = w * 0.5, top = h * 0.30;
    g.beginPath();
    g.moveTo(bx - w * 0.055, h);
    g.quadraticCurveTo(bx - w * 0.005, h * 0.62, bx - w * 0.032, top);
    g.lineTo(bx + w * 0.034, top);
    g.quadraticCurveTo(bx + w * 0.062, h * 0.62, bx + w * 0.082, h);
    g.closePath();
    g.fillStyle = '#8a5a34'; g.fill();
    g.strokeStyle = rim; g.lineWidth = w * 0.014; g.globalAlpha = 0.55; g.stroke();
    g.globalAlpha = 1;
    for (let i = 0; i <= 8; i++) {
      const a = -2.92 + (i / 8) * 2.68;
      const len = w * (0.44 + 0.13 * Math.sin(i * 2.3));
      const tx = bx + Math.cos(a) * len;
      const ty = top + Math.sin(a) * len * 0.52 + h * 0.055;
      const mx = bx + Math.cos(a) * len * 0.5;
      const my = top + Math.sin(a) * len * 0.62 - h * 0.012;
      g.beginPath();
      g.moveTo(bx, top);
      g.quadraticCurveTo(mx, my, tx, ty);
      g.quadraticCurveTo(mx + w * 0.01, my + h * 0.05, bx, top + h * 0.028);
      g.closePath();
      g.fillStyle = '#2f7d5b'; g.fill();
      g.strokeStyle = rim; g.lineWidth = w * 0.011; g.globalAlpha = 0.5; g.stroke();
      g.globalAlpha = 1;
    }
    g.fillStyle = rim; g.globalAlpha = 0.55;
    g.beginPath();
    g.arc(bx - w * 0.03, top + h * 0.018, w * 0.022, 0, 7);
    g.arc(bx + w * 0.036, top + h * 0.024, w * 0.019, 0, 7);
    g.fill(); g.globalAlpha = 1;
  });
}

function board(text, accent) {
  return sprite(300, 210, (g, w, h) => {
    g.fillStyle = '#14213a';
    g.fillRect(w * 0.44, h * 0.42, w * 0.06, h * 0.58);
    g.fillStyle = '#fff8e6';
    rrect(g, w * 0.04, h * 0.04, w * 0.92, h * 0.46, 8); g.fill();
    g.strokeStyle = accent; g.lineWidth = 5;
    rrect(g, w * 0.04, h * 0.04, w * 0.92, h * 0.46, 8); g.stroke();
    g.strokeStyle = 'rgba(20,33,58,.35)'; g.lineWidth = 2;
    rrect(g, w * 0.075, h * 0.075, w * 0.85, h * 0.39, 5); g.stroke();
    g.fillStyle = accent;
    g.font = '700 36px "Barlow Condensed", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    
    g.fillText(text, w / 2, h * 0.27);
    g.shadowBlur = 0;
  });
}

function pylon(accent) {
  return sprite(90, 220, (g, w, h) => {
    g.fillStyle = '#fff8e6';
    g.fillRect(w * 0.36, h * 0.10, w * 0.28, h * 0.90);
    g.fillStyle = accent; g.globalAlpha = 0.9;
    g.fillRect(w * 0.30, h * 0.02, w * 0.40, h * 0.10);
    g.globalAlpha = 0.35;
    for (let i = 1; i < 6; i++) g.fillRect(w * 0.34, h * (0.14 + i * 0.14), w * 0.32, 4);
    g.globalAlpha = 1;
  });
}

function sailboat() {
  return sprite(160, 190, (g, w, h) => {
    g.fillStyle = '#fff8e6'; g.beginPath(); g.moveTo(w * .52, h * .06); g.quadraticCurveTo(w * .98, h * .5, w * .86, h * .78); g.lineTo(w * .52, h * .78); g.fill();
    g.fillStyle = '#f7b733'; g.beginPath(); g.moveTo(w * .46, h * .16); g.quadraticCurveTo(w * .2, h * .5, w * .14, h * .78); g.lineTo(w * .46, h * .78); g.fill();
    g.fillStyle = '#e03a26'; g.beginPath(); g.moveTo(w * .06, h * .83); g.lineTo(w * .96, h * .83); g.quadraticCurveTo(w * .86, h * .97, w * .7, h * .97); g.lineTo(w * .26, h * .97); g.closePath(); g.fill();
  });
}

function carSprite(body, glass, lamp, wide) {
  const W = wide ? 220 : 180, H = 130;
  return sprite(W, H, (g, w, h) => {
    g.fillStyle = lamp; g.globalAlpha = 0.30;
    g.beginPath(); g.ellipse(w / 2, h * 0.92, w * 0.44, h * 0.10, 0, 0, 7); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = '#1b1c22';
    rrect(g, w * 0.06, h * 0.55, w * 0.16, h * 0.34, 5); g.fill();
    rrect(g, w * 0.78, h * 0.55, w * 0.16, h * 0.34, 5); g.fill();
    const grd = g.createLinearGradient(0, h * 0.30, 0, h * 0.88);
    grd.addColorStop(0, body[0]); grd.addColorStop(0.55, body[1]); grd.addColorStop(1, body[2]);
    g.fillStyle = grd;
    rrect(g, w * 0.09, h * 0.40, w * 0.82, h * 0.44, h * 0.10); g.fill();
    g.fillStyle = '#14213a';
    rrect(g, w * 0.20, h * 0.16, w * 0.60, h * 0.30, h * 0.09); g.fill();
    const gl = g.createLinearGradient(0, h * 0.18, 0, h * 0.44);
    gl.addColorStop(0, glass); gl.addColorStop(1, 'rgba(20,33,58,.9)');
    g.fillStyle = gl;
    rrect(g, w * 0.235, h * 0.20, w * 0.53, h * 0.22, h * 0.06); g.fill();
    g.fillStyle = lamp; g.shadowColor = lamp; g.shadowBlur = 22;
    rrect(g, w * 0.135, h * 0.52, w * 0.20, h * 0.09, 3); g.fill();
    rrect(g, w * 0.665, h * 0.52, w * 0.20, h * 0.09, 3); g.fill();
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillRect(w * 0.11, h * 0.415, w * 0.78, 2);
    g.globalAlpha = 0.5; g.fillStyle = lamp;
    g.fillRect(w * 0.14, h * 0.845, w * 0.72, 3);
    g.globalAlpha = 1;
  });
}

function playerSprite(lean) {
  const W = 260, H = 150;
  return sprite(W, H, (g, w, h) => {
    g.save();
    g.translate(w / 2, h);
    g.transform(1, 0, lean * 0.10, 1, 0, 0);
    g.translate(-w / 2, -h);
    g.fillStyle = '#14213a'; g.globalAlpha = 0.3;
    g.beginPath(); g.ellipse(w / 2, h * 0.95, w * 0.46, h * 0.09, 0, 0, 7); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = '#1b1c22';
    rrect(g, w * 0.03, h * 0.52, w * 0.19, h * 0.38, 6); g.fill();
    rrect(g, w * 0.78, h * 0.52, w * 0.19, h * 0.38, 6); g.fill();
    g.fillStyle = 'rgba(255,255,255,.12)';
    rrect(g, w * 0.055, h * 0.60, w * 0.14, h * 0.16, 4); g.fill();
    rrect(g, w * 0.805, h * 0.60, w * 0.14, h * 0.16, 4); g.fill();
    const body = g.createLinearGradient(0, h * 0.26, 0, h * 0.88);
    body.addColorStop(0, '#ff8a6e');
    body.addColorStop(0.28, '#ee4a33');
    body.addColorStop(0.5, '#e03a26');
    body.addColorStop(0.72, '#b52a1a');
    body.addColorStop(1, '#7d1a12');
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(w * 0.09, h * 0.86);
    g.lineTo(w * 0.055, h * 0.52);
    g.quadraticCurveTo(w * 0.5, h * 0.40, w * 0.945, h * 0.52);
    g.lineTo(w * 0.91, h * 0.86);
    g.closePath(); g.fill();
    g.fillStyle = '#14213a';
    g.beginPath();
    g.moveTo(w * 0.20, h * 0.46);
    g.lineTo(w * 0.27, h * 0.16);
    g.lineTo(w * 0.73, h * 0.16);
    g.lineTo(w * 0.80, h * 0.46);
    g.closePath(); g.fill();
    const glass = g.createLinearGradient(0, h * 0.18, 0, h * 0.44);
    glass.addColorStop(0, 'rgba(190,232,240,.9)');
    glass.addColorStop(1, 'rgba(60,110,140,.9)');
    g.fillStyle = glass;
    g.beginPath();
    g.moveTo(w * 0.245, h * 0.44);
    g.lineTo(w * 0.295, h * 0.20);
    g.lineTo(w * 0.705, h * 0.20);
    g.lineTo(w * 0.755, h * 0.44);
    g.closePath(); g.fill();
    g.fillStyle = '#ffd34d';
    rrect(g, w * 0.115, h * 0.575, w * 0.22, h * 0.075, 3); g.fill();
    rrect(g, w * 0.665, h * 0.575, w * 0.22, h * 0.075, 3); g.fill();
    g.shadowBlur = 0;
    g.fillStyle = '#fff8e6'; g.globalAlpha = 0.9;
    g.fillRect(w * 0.10, h * 0.875, w * 0.80, 4);
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillRect(w * 0.07, h * 0.505, w * 0.86, 2);
    g.restore();
  });
}

/* ---------- track ---------- */

function buildTrack() {
  const segments = [];
  const lastY = () => segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;

  function add(curve, y) {
    const n = segments.length;
    segments.push({
      index: n,
      p1: { world: { y: lastY(), z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      curve,
      sprites: [], cars: [], clip: 0, looped: false,
      color: Math.floor(n / RUMBLE) % 2 ? COLORS.dark : COLORS.light,
    });
  }
  function road(enter, hold, leave, curve, height) {
    const startY = lastY(), endY = startY + height * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) add(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) add(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) add(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
  const S = 25, M = 50, L = 100;

  road(M, M, M, 0, 0);
  road(M, M, M, 0, 30);
  road(S, M, S, 3.2, 0);
  road(M, M, M, 0, -25);
  road(M, L, M, -4.4, 22);
  road(S, S, S, 5.6, 0);
  road(M, M, M, 0, -34);
  road(M, M, M, -2.6, 18);
  road(S, M, S, 4.8, -18);
  road(M, L, M, 0, 0);
  road(S, S, S, -6.2, 26);
  road(M, M, M, 2.2, -30);
  road(M, L, M, -3.4, 0);
  road(S, M, S, 6.0, 14);
  road(M, M, M, 0, -14);
  road(M, M, M, -5.0, -20);
  road(S, S, S, 3.0, 24);
  road(L, L, L, 0, 0);

  while (segments.length % RUMBLE !== 0) add(0, lastY());

  /* start / finish banding */
  for (let n = 0; n < RUMBLE; n++) segments[n].color = COLORS.start;
  for (let n = 1; n <= RUMBLE; n++) segments[segments.length - n].color = COLORS.start;

  return segments;
}

/* ---------- the machine ---------- */

export function createRace() {
  const canvas = document.getElementById('road');
  if (!canvas) return { update() {}, setVisible() {}, onSpeed: null };
  const ctx = canvas.getContext('2d', { alpha: false });

  const segments = buildTrack();
  const trackLength = segments.length * SEG_LEN;
  const CHECK_EVERY = trackLength / 5;
  const findSeg = (z) => segments[Math.floor(z / SEG_LEN) % segments.length];

  /* sprites */
  const SP = {
    palmC: palm('#226247'),
    palmM: palm('#4f9a63'),
    pylon: pylon('#e03a26'),
    boards: [board('CORNICHE', '#0f6f94'), board('KM 7', '#e03a26'), board('BUVETTE', '#226247')],
    boat: sailboat(),
    player: [playerSprite(-1), playerSprite(0), playerSprite(1)],
    traffic: [
      carSprite(['#ffe9a8', '#f7b733', '#b87a12'], 'rgba(190,232,240,.8)', '#e03a26', false),
      carSprite(['#cdeef2', '#3fa7b5', '#1c6573'], 'rgba(190,232,240,.8)', '#e03a26', true),
      carSprite(['#d7ecd0', '#4f9a63', '#235a3a'], 'rgba(190,232,240,.8)', '#e03a26', false),
      carSprite(['#ffffff', '#efe6d0', '#a79c80'], 'rgba(190,232,240,.8)', '#e03a26', true),
    ],
  };

  /* decorate */
  for (let n = 12; n < segments.length; n += 4) {
    const side = (n % 8 < 4) ? -1 : 1;
    if (side < 0) { if (n % 24 < 4) segments[n].sprites.push({ sprite: SP.boat, offset: -rand(3.4, 9) }); continue; }
    segments[n].sprites.push({ sprite: (n % 3) ? SP.palmC : SP.palmM, offset: rand(1.35, 2.9) });
  }
  for (let n = 30; n < segments.length; n += 17) {
    segments[n].sprites.push({ sprite: SP.pylon, offset: (n % 2 ? -1 : 1) * 1.1 });
  }
  for (let n = 80; n < segments.length; n += 210) {
    segments[n].sprites.push({ sprite: SP.boards[(n / 210 | 0) % 3], offset: (n % 3 === 0) ? -1.9 : 1.4 });
  }

  /* traffic */
  const cars = [];
  for (let i = 0; i < 22; i++) {
    const s = SP.traffic[i % SP.traffic.length];
    const car = {
      offset: rand(-0.75, 0.75),
      z: Math.floor(Math.random() * segments.length) * SEG_LEN,
      sprite: s,
      speed: MAX_SPEED / rand(3.4, 1.9),
      percent: 0,
      wob: Math.random() * 6.283,
    };
    findSeg(car.z).cars.push(car);
    cars.push(car);
  }

  /* state */
  const S = {
    mode: 'attract',      // attract | play | over
    position: 0,
    speed: 0,
    playerX: 0,
    camLagX: 0,
    roll: 0,
    time: START_TIME,
    score: 0,
    hitT: 0,
    shake: 0,
    sinceCheck: 0,
    checks: 0,
    banner: '',
    bannerT: 0,
    aiPhase: Math.random() * 6.283,
  };
  const keys = { left: false, right: false, gas: false, brake: false };

  /* canvas sizing — the CSS size is captured from ResizeObserver entries
     (already computed after layout) instead of being polled every animation
     frame via clientWidth/clientHeight, which would force a synchronous
     layout on every one of the 60 frames a second this loop runs. */
  let W = 0, H = 0, DPR = 1, res = 1;
  let cssW = canvas.clientWidth || 640, cssH = canvas.clientHeight || 360, sizeDirty = true;
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver((entries) => {
      const e = entries[entries.length - 1];
      const box = e.contentBoxSize && e.contentBoxSize[0];
      cssW = box ? box.inlineSize : e.contentRect.width;
      cssH = box ? box.blockSize : e.contentRect.height;
      sizeDirty = true;
    });
    ro.observe(canvas);
  } else {
    addEventListener('resize', () => { sizeDirty = true; }, { passive: true });
  }

  function resize() {
    if (!sizeDirty) return;
    sizeDirty = false;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const cw = cssW || 640, ch = cssH || 360;
    let w = Math.round(cw * DPR), h = Math.round(ch * DPR);
    const capped = Math.min(w, 1440);
    if (capped !== w) { h = Math.round(h * capped / w); w = capped; }
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    res = H / 720;
    buildBackdrop();
  }

  /* ---------- backdrop layers ---------- */
  let skyC = null, farC = null, nearC = null, sunC = null;

  function ridgeY(x, L, seeds, amp, base) {
    let s = 0;
    for (let i = 0; i < seeds.length; i++) {
      const [f, a, p] = seeds[i];
      s += a * (1 - Math.abs(Math.sin(Math.PI * f * x / L + p)));
    }
    return base - s * amp;
  }

  function makeRidge(w, h, seeds, amp, fill, rim) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const A = h * amp, base = h * 0.98;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 3) g.lineTo(x, ridgeY(x, w, seeds, A, base));
    g.lineTo(w, h); g.closePath();
    g.fillStyle = fill; g.fill();
    g.strokeStyle = rim; g.lineWidth = Math.max(1.5, h * 0.016);
    
    g.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const y = ridgeY(x, w, seeds, A, base);
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    return c;
  }

  function buildBackdrop() {
    skyC = document.createElement('canvas');
    skyC.width = 8; skyC.height = H;
    const sg = skyC.getContext('2d');
    const grd = sg.createLinearGradient(0, 0, 0, H * 0.62);
    grd.addColorStop(0, '#2f9fc6');
    grd.addColorStop(0.45, '#7cc9d6');
    grd.addColorStop(0.82, '#f6e3ac');
    grd.addColorStop(1, '#fbd58a');
    sg.fillStyle = grd; sg.fillRect(0, 0, 8, H);

    const rw = Math.max(64, W * 2);
    farC = makeRidge(rw, Math.round(H * 0.34),
      [[3, 0.55, 0.4], [7, 0.30, 2.1], [13, 0.16, 4.4], [23, 0.08, 1.2]], 0.86, '#8fa9c4', '#a9bed2');
    nearC = makeRidge(rw, Math.round(H * 0.36),
      [[2, 0.62, 1.7], [5, 0.28, 3.3], [11, 0.14, 0.6]], 0.80, '#3f8f6a', '#63ab7c');

    const R = Math.max(40, Math.round(H * 0.275));
    sunC = document.createElement('canvas');
    sunC.width = R * 2; sunC.height = R * 2;
    const g = sunC.getContext('2d');
    const halo = g.createRadialGradient(R, R, R * 0.6, R, R, R);
    halo.addColorStop(0, 'rgba(255,246,205,.9)');
    halo.addColorStop(1, 'rgba(255,246,205,0)');
    g.fillStyle = halo; g.fillRect(0, 0, R * 2, R * 2);
    g.save();
    g.beginPath(); g.arc(R, R, R * 0.98, 0, 7); g.clip();
    const sgr = g.createLinearGradient(0, 0, 0, R * 2);
    sgr.addColorStop(0, '#fffbe6');
    sgr.addColorStop(0.38, '#fff3c4');
    sgr.addColorStop(0.74, '#ffeaa0');
    sgr.addColorStop(1, '#ffe48c');
    g.fillStyle = sgr; g.fillRect(0, 0, R * 2, R * 2);
    g.restore();
  }

  /* ---------- projection ---------- */

  function project(p, camX, camY, camZ) {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = (p.world.y || 0) - camY;
    p.camera.z = (p.world.z || 0) - camZ;
    p.screen.scale = CAM_DEPTH / p.camera.z;
    p.screen.x = Math.round((W / 2) + (p.screen.scale * p.camera.x * W / 2));
    p.screen.y = Math.round((H / 2) - (p.screen.scale * p.camera.y * H / 2));
    p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
  }

  function poly(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath(); ctx.fill();
  }

  function drawSegment(x1, y1, w1, x2, y2, w2, color) {
    const r1 = w1 / Math.max(6, 2 * LANES), r2 = w2 / Math.max(6, 2 * LANES);
    const l1 = w1 / Math.max(32, 8 * LANES), l2 = w2 / Math.max(32, 8 * LANES);
    ctx.fillStyle = color.grass;
    ctx.fillRect(0, y2, W, y1 - y2);
    // the coast: sea on the left, held back by a whitewashed wall
    poly(-W, y1 + 1, x1 - w1 * 1.35, y1 + 1, x2 - w2 * 1.35, y2, -W, y2, color.sea);
    poly(x1 - w1 * 1.48, y1 + 1, x1 - w1 * 1.34, y1 + 1, x2 - w2 * 1.34, y2, x2 - w2 * 1.48, y2, '#fff8e6');
    poly(x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, color.rumble);
    poly(x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, color.rumble);
    poly(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, color.road);
    if (color.lane) {
      const lw1 = w1 * 2 / LANES, lw2 = w2 * 2 / LANES;
      let lx1 = x1 - w1 + lw1, lx2 = x2 - w2 + lw2;
      for (let lane = 1; lane < LANES; lane++) {
        poly(lx1 - l1, y1, lx1 + l1, y1, lx2 + l2, y2, lx2 - l2, y2, color.lane);
        lx1 += lw1; lx2 += lw2;
      }
    }
  }

  function drawSprite(sp, scale, dx, dy, ox, oy, clipY) {
    const dw = sp.w * scale * W / 2 * SPRITE_SCALE * ROAD_W;
    const dh = sp.h * scale * W / 2 * SPRITE_SCALE * ROAD_W;
    const x = dx + dw * (ox || 0);
    const y = dy + dh * (oy || 0);
    const clipH = clipY ? Math.max(0, y + dh - clipY) : 0;
    if (clipH >= dh) return;
    if (x > W || x + dw < 0 || dw < 0.6) return;
    ctx.drawImage(sp.c, 0, 0, sp.w, sp.h - (sp.h * clipH / dh), x, y, dw, dh - clipH);
  }

  /* ---------- render ---------- */

  const gridOffsets = [-6.4, -4.6, -3.2, -2.1, -1.32, 1.32, 2.1, 3.2, 4.6, 6.4];
  let bgCurve = 0, bgHill = 0;

  function render() {
    const base = findSeg(S.position);
    const basePct = (S.position % SEG_LEN) / SEG_LEN;
    const pSeg = findSeg(S.position + PLAYER_Z);
    const pPct = ((S.position + PLAYER_Z) % SEG_LEN) / SEG_LEN;
    const playerY = interp(pSeg.p1.world.y, pSeg.p2.world.y, pPct);
    const speedPct = S.speed / MAX_SPEED;

    let maxy = H;
    let x = 0, dx = -(base.curve * basePct);
    const camX = S.camLagX * ROAD_W;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#7cc9d6';
    ctx.fillRect(0, 0, W, H);

    /* --- camera roll & shake: everything in the world rolls together --- */
    const shakeX = S.shake ? (Math.random() - 0.5) * S.shake * 26 * res : 0;
    const shakeY = S.shake ? (Math.random() - 0.5) * S.shake * 14 * res : 0;
    ctx.save();
    ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
    ctx.rotate(S.roll);
    ctx.scale(1.07, 1.07);
    ctx.translate(-W / 2, -H / 2);

    /* --- backdrop --- */
    ctx.drawImage(skyC, 0, 0, 8, H, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1);

    const horizon = H * 0.5 + bgHill;
    const sunR = sunC.width / 2;
    ctx.drawImage(sunC, W / 2 - bgCurve * 0.20 - sunR, horizon - sunR * 1.52);

    const rw = farC.width;
    const fo = -((bgCurve * 0.40) % rw + rw) % rw - W * 0.05;
    ctx.drawImage(farC, fo, horizon - farC.height + H * 0.05);
    ctx.drawImage(farC, fo + rw, horizon - farC.height + H * 0.05);
    const no = -((bgCurve * 0.76) % rw + rw) % rw - W * 0.05;
    ctx.drawImage(nearC, no, horizon - nearC.height + H * 0.07);
    ctx.drawImage(nearC, no + rw, horizon - nearC.height + H * 0.07);

    /* --- road --- */
    const grid = new Path2D();
    for (let n = 0; n < DRAW_DIST; n++) {
      const seg = segments[(base.index + n) % segments.length];
      seg.looped = seg.index < base.index;
      seg.clip = maxy;
      const camZ = S.position - (seg.looped ? trackLength : 0);
      project(seg.p1, camX - x, playerY + CAM_H, camZ);
      project(seg.p2, camX - x - dx, playerY + CAM_H, camZ);
      x += dx; dx += seg.curve;

      if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy) continue;

      drawSegment(seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w,
        seg.p2.screen.x, seg.p2.screen.y, seg.p2.screen.w, seg.color);

      if (n < 150) {
        const a = seg.p1.screen, b = seg.p2.screen;
        for (let i = 0; i < gridOffsets.length; i++) {
          const j = gridOffsets[i];
          grid.moveTo(a.x + j * a.w, a.y);
          grid.lineTo(b.x + j * b.w, b.y);
        }
      }
      maxy = seg.p2.screen.y;
    }


    /* distance haze */
    const hz = ctx.createLinearGradient(0, maxy - H * 0.02, 0, maxy + H * 0.30);
    hz.addColorStop(0, 'rgba(251,222,160,.9)');
    hz.addColorStop(0.45, 'rgba(246,227,172,.35)');
    hz.addColorStop(1, 'rgba(246,227,172,0)');
    ctx.fillStyle = hz;
    ctx.fillRect(0, maxy - H * 0.02, W, H * 0.32);

    /* --- sprites, far to near --- */
    for (let n = DRAW_DIST - 1; n > 0; n--) {
      const seg = segments[(base.index + n) % segments.length];
      for (let i = seg.cars.length - 1; i >= 0; i--) {
        const car = seg.cars[i];
        const sc = interp(seg.p1.screen.scale, seg.p2.screen.scale, car.percent);
        const sx = interp(seg.p1.screen.x, seg.p2.screen.x, car.percent) + sc * car.offset * ROAD_W * W / 2;
        const sy = interp(seg.p1.screen.y, seg.p2.screen.y, car.percent);
        drawSprite(car.sprite, sc, sx, sy, -0.5, -1, seg.clip);
      }
      for (let i = 0; i < seg.sprites.length; i++) {
        const s = seg.sprites[i];
        const sc = seg.p1.screen.scale;
        const sx = seg.p1.screen.x + sc * s.offset * ROAD_W * W / 2;
        drawSprite(s.sprite, sc, sx, seg.p1.screen.y, (s.offset < 0 ? -1 : 0), -1, seg.clip);
      }
    }
    drawPlayer(speedPct, pSeg, pPct, camX);

    ctx.restore();

    /* banner */
    if (S.bannerT > 0) {
      const a = Math.min(1, S.bannerT * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(H * 0.11)}px "Barlow Condensed", sans-serif`;
      ctx.fillStyle = '#fff8e6';
      ctx.strokeStyle = '#14213a'; ctx.lineWidth = H * 0.018; ctx.lineJoin = 'round'; ctx.strokeText(S.banner, W / 2, H * 0.34 - (1 - a) * H * 0.04);
      ctx.fillText(S.banner, W / 2, H * 0.34 - (1 - a) * H * 0.04);
      ctx.restore();
    }
  }

  function drawPlayer(speedPct, pSeg, pPct, camX) {
    const steer = keys.left ? -1 : keys.right ? 1 : 0;
    const sp = SP.player[steer + 1];
    const scale = CAM_DEPTH / PLAYER_Z;
    const bounce = (1.8 * Math.random() * speedPct * res) * (Math.random() > 0.5 ? 1 : -1);
    const camY = interp(pSeg.p1.camera.y || -CAM_H, pSeg.p2.camera.y || -CAM_H, pPct);
    const px = W / 2 + (S.playerX * ROAD_W - camX) * scale * W / 2;
    const py = H / 2 - (scale * camY * H / 2) + bounce;
    drawSprite(sp, scale * 0.92, px, py, -0.5, -1, 0);
  }

  /* ---------- physics ---------- */

  let frameId = 0;

  function step(dt) {
    const speedPct = S.speed / MAX_SPEED;
    const startPos = S.position;
    S.position = increase(S.position, dt * S.speed, trackLength);

    const pSeg = findSeg(S.position + PLAYER_Z);
    const dxUnit = dt * 2.1 * speedPct;

    let steer = 0;
    if (S.mode === 'play') {
      if (keys.left) steer = -1;
      else if (keys.right) steer = 1;
    } else {
      /* attract mode drives itself, leaning into the curve */
      const want = clamp(-pSeg.curve * 0.14, -0.72, 0.72) + Math.sin(S.aiPhase + S.position / 5200) * 0.22;
      const d = want - S.playerX;
      steer = clamp(d * 3.2, -1, 1);
      keys.left = steer < -0.25; keys.right = steer > 0.25;
    }
    S.playerX += dxUnit * steer;
    S.playerX -= dxUnit * speedPct * pSeg.curve * CENTRIFUGAL;

    if (S.mode === 'play') {
      /* the throttle is always on — this is an arcade cabinet, not a simulator */
      if (keys.brake) S.speed += BRAKING * dt;
      else S.speed += ACCEL * dt * (keys.gas ? 1.45 : 1);
      if (!keys.brake && S.speed > MAX_SPEED * 0.995) S.speed += DECEL * dt * 0.2;
    } else {
      S.speed += (MAX_SPEED * 0.72 - S.speed) * Math.min(1, dt * 0.7);
    }

    if ((S.playerX < -1 || S.playerX > 1) && S.speed > OFF_LIMIT) S.speed += OFF_DECEL * dt;

    /* roadside collisions */
    for (let i = 0; i < pSeg.sprites.length; i++) {
      const s = pSeg.sprites[i];
      const sw = s.sprite.w * SPRITE_SCALE;
      if (overlap(S.playerX, PLAYER_W, s.offset + sw / 2 * (s.offset < 0 ? -1 : 1), sw, 1)) {
        S.speed = MAX_SPEED / 6;
        S.position = increase(pSeg.p1.world.z, -PLAYER_Z, trackLength);
        hit(0.7);
        break;
      }
    }

    /* traffic collisions */
    for (let i = 0; i < pSeg.cars.length; i++) {
      const car = pSeg.cars[i];
      const cw = car.sprite.w * SPRITE_SCALE;
      if (S.speed > car.speed && overlap(S.playerX, PLAYER_W, car.offset, cw, 0.82)) {
        S.speed = car.speed * 0.55;
        S.position = increase(car.z, -PLAYER_Z, trackLength);
        hit(1);
        break;
      }
    }

    S.playerX = clamp(S.playerX, -2.6, 2.6);
    S.speed = clamp(S.speed, 0, MAX_SPEED);

    /* the g-force: camera lags the car, then leans */
    const lagK = Math.min(1, dt * (2.4 + speedPct * 1.8));
    S.camLagX += (S.playerX - S.camLagX) * lagK;
    const lead = clamp((S.playerX - S.camLagX), -0.9, 0.9);
    const targetRoll = lead * 0.055 + clamp(pSeg.curve * speedPct * 0.012, -0.05, 0.05);
    S.roll += (targetRoll - S.roll) * Math.min(1, dt * 5);

    /* background parallax follows accumulated curve + hill */
    bgCurve += pSeg.curve * speedPct * dt * 95;
    const targetHill = -(interp(pSeg.p1.world.y, pSeg.p2.world.y, 0.5)) * 0.014;
    bgHill += (clamp(targetHill, -H * 0.09, H * 0.09) - bgHill) * Math.min(1, dt * 2);

    updateCars(dt, pSeg);

    if (S.hitT > 0) S.hitT = Math.max(0, S.hitT - dt);
    S.shake = S.hitT > 0 ? S.hitT * 1.4 : 0;
    if (S.bannerT > 0) S.bannerT -= dt;

    if (S.mode === 'play') {
      const travelled = increase(S.position - startPos, 0, trackLength);
      S.score += travelled / SEG_LEN * 5;
      S.time -= dt;
      S.sinceCheck += travelled;
      if (S.sinceCheck >= CHECK_EVERY) { S.sinceCheck -= CHECK_EVERY; checkpoint(); }
      if (S.time <= 0) { S.time = 0; gameOver(); }
    }
  }

  function checkpoint() {
    S.checks++;
    S.time += CHECK_BONUS;
    S.score += 500;
    S.banner = 'CHECKPOINT +' + CHECK_BONUS;
    S.bannerT = 1.7;
  }

  function hit(power) {
    S.hitT = Math.max(S.hitT, 0.42 * power);
    if (S.mode === 'play' && flash) {
      flash.classList.add('is-hit');
      clearTimeout(hit._t);
      hit._t = setTimeout(() => flash.classList.remove('is-hit'), 90);
    }
  }

  function updateCars(dt, pSeg) {
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const oldSeg = findSeg(car.z);
      car.wob += dt * 0.7;
      let drift = Math.sin(car.wob) * 0.12 * dt;
      if (oldSeg.index > pSeg.index && oldSeg.index - pSeg.index < 22) {
        if (S.playerX > car.offset) drift -= dt * 0.55;
        else drift += dt * 0.55;
      }
      car.offset = clamp(car.offset + drift, -0.85, 0.85);
      car.z = increase(car.z, dt * car.speed, trackLength);
      car.percent = (car.z % SEG_LEN) / SEG_LEN;
      const newSeg = findSeg(car.z);
      if (oldSeg !== newSeg) {
        const k = oldSeg.cars.indexOf(car);
        if (k >= 0) oldSeg.cars.splice(k, 1);
        newSeg.cars.push(car);
      }
    }
  }

  /* ---------- HUD, overlay, board ---------- */

  const elSpeed = document.getElementById('h-speed');
  const elTime = document.getElementById('h-time');
  const elScore = document.getElementById('h-score');
  const elTimeCell = elTime ? elTime.parentElement : null;
  const overlay = document.getElementById('overlay');
  const ovKicker = document.getElementById('ov-kicker');
  const ovTitle = document.getElementById('ov-title');
  const ovSub = document.getElementById('ov-sub');
  const ovBtn = document.getElementById('ov-btn');
  const flash = document.getElementById('flash');
  const boardEl = document.getElementById('board');

  const KEY = 'outrun.nhgp.v1';
  const SEED = [
    { n: 'VLA', s: 18420 }, { n: 'KES', s: 15980 }, { n: 'TRX', s: 12240 },
    { n: 'ONO', s: 9105 }, { n: 'AMR', s: 6740 },
  ];
  function loadBoard() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const v = JSON.parse(raw);
        if (Array.isArray(v) && v.length) return v;
      }
    } catch (err) { /* private mode — fall through to the house scores */ }
    return SEED.slice();
  }
  function saveBoard(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (err) { /* nothing to do */ }
  }
  let scores = loadBoard();
  let newestIndex = -1;

  function paintBoard() {
    if (!boardEl) return;
    boardEl.innerHTML = '';
    scores.slice(0, 5).forEach((row, i) => {
      const li = document.createElement('li');
      if (i === newestIndex) li.className = 'is-new';
      const rank = document.createElement('span');
      rank.textContent = String(i + 1).padStart(2, '0');
      const nm = document.createElement('b');
      nm.textContent = row.n;
      const sc = document.createElement('em');
      sc.textContent = String(Math.round(row.s)).padStart(6, '0');
      li.append(rank, nm, sc);
      boardEl.appendChild(li);
    });
  }
  paintBoard();

  function setOverlay(kicker, title, sub, btn) {
    if (!overlay) return;
    ovKicker.textContent = kicker;
    ovTitle.innerHTML = title;
    ovSub.innerHTML = sub;
    ovBtn.textContent = btn;
    overlay.classList.remove('is-hidden');
  }

  function startRun() {
    if (S.mode === 'play') return;
    S.mode = 'play';
    S.time = START_TIME;
    S.score = 0;
    S.checks = 0;
    S.speed = Math.max(S.speed, MAX_SPEED * 0.30);
    S.sinceCheck = 0;
    S.banner = 'GO'; S.bannerT = 1.2;
    newestIndex = -1;
    paintBoard();
    if (overlay) overlay.classList.add('is-hidden');
    canvas.focus({ preventScroll: true });
  }

  function gameOver() {
    S.mode = 'over';
    keys.gas = false; keys.brake = false; keys.left = false; keys.right = false;
    const final = Math.round(S.score);
    const qualifies = scores.length < 5 || final > scores[scores.length - 1].s;
    setOverlay(
      'Flag',
      'Score ' + String(final).padStart(6, '0'),
      qualifies ? 'You made the board. Three letters, driver.' : 'The clock won. Try the outside line.',
      'Run it again'
    );
    if (qualifies) {
      const form = document.createElement('form');
      form.className = 'ov-form';
      const input = document.createElement('input');
      input.maxLength = 3; input.value = 'AAA'; input.setAttribute('aria-label', 'Your initials');
      input.autocomplete = 'off'; input.spellcheck = false;
      const ok = document.createElement('button');
      ok.type = 'submit'; ok.className = 'ov-btn'; ok.style.marginTop = '0'; ok.textContent = 'Enter';
      form.append(input, ok);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const nm = (input.value || 'AAA').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3).padEnd(3, 'A');
        scores.push({ n: nm, s: final });
        scores.sort((a, b) => b.s - a.s);
        scores = scores.slice(0, 5);
        newestIndex = scores.findIndex((r) => r.n === nm && r.s === final);
        saveBoard(scores);
        paintBoard();
        form.remove();
        ovSub.textContent = 'Logged. Press Enter to run it again.';
      });
      ovBtn.before(form);
      setTimeout(() => { try { input.focus({ preventScroll: true }); input.select(); } catch (err) { /* ignore */ } }, 30);
    }
  }

  function toAttract() {
    S.mode = 'attract';
    setOverlay('Corniche Grand Prix', 'Press&nbsp;Enter to drive',
      '&larr; &rarr; steer &middot; &uarr; throttle &middot; &darr; brake', 'Start engine');
  }

  /* ---------- input ---------- */

  let inView = true;
  const CODES = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'gas', KeyW: 'gas',
    ArrowDown: 'brake', KeyS: 'brake',
  };

  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Enter' && inView) {
      if (S.mode !== 'play') { e.preventDefault(); startRun(); }
      return;
    }
    const k = CODES[e.code];
    if (!k) return;
    if (S.mode === 'play') { e.preventDefault(); keys[k] = true; }
  }, { passive: false });

  addEventListener('keyup', (e) => {
    const k = CODES[e.code];
    if (k && S.mode === 'play') keys[k] = false;
  });

  if (ovBtn) ovBtn.addEventListener('click', () => {
    if (S.mode === 'over') { toAttract(); startRun(); } else startRun();
  });
  canvas.addEventListener('pointerdown', () => { if (S.mode === 'attract') startRun(); });

  const tl = document.getElementById('t-left'), tr = document.getElementById('t-right');
  function bindPad(el, k) {
    if (!el) return;
    const on = (e) => { e.preventDefault(); if (S.mode === 'attract') startRun(); keys[k] = true; keys.gas = true; };
    const off = () => { keys[k] = false; };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
  }
  bindPad(tl, 'left'); bindPad(tr, 'right');

  /* ---------- loop entry ---------- */

  let hudAcc = 0;
  const api = {
    onSpeed: null,
    setVisible(v) { inView = v; },
    update(t, dt) {
      resize();
      if (!inView || !skyC) return;
      frameId++;
      const fixed = Math.min(dt, 1 / 30);
      if (REDUCED && S.mode === 'attract') {
        if (frameId === 1) render();
      } else {
        step(fixed);
        render();
      }
      hudAcc += dt;
      if (hudAcc > 0.06) {
        hudAcc = 0;
        if (elSpeed) elSpeed.textContent = String(Math.round(S.speed / MAX_SPEED * 322)).padStart(3, '0');
        if (elTime) elTime.textContent = S.time.toFixed(1);
        if (elScore) elScore.textContent = String(Math.round(S.score)).padStart(6, '0');
        if (elTimeCell) elTimeCell.classList.toggle('is-low', S.mode === 'play' && S.time < 10);
      }
      if (api.onSpeed) api.onSpeed(S.speed / MAX_SPEED, S.mode === 'play');
    },
  };

  toAttract();
  return api;
}
