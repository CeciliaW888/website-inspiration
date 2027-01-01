/* =========================================================================
   ABYSS — the descent engine
   One consolidated rAF loop renders an ocean whose colour, light and
   inhabitants are all interpolated from a single scalar: depth.
   depth = scrollProgress * 4000 metres.
   ========================================================================= */
(() => {
  'use strict';

  const canvas = document.getElementById('ocean');
  const ctx = canvas.getContext('2d', { alpha: false });
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const MAX_DEPTH = 4000;
  let maxScroll = 16000;               // real scrollable range; recomputed on layout

  // Position each log entry so that, when it sits at viewport centre, the HUD
  // depth reads exactly its stamped depth — and so the descent reaches 4000m
  // precisely at the bottom of the page.
  const entries = Array.from(document.querySelectorAll('.entry[data-depth]'));
  function layout() {
    maxScroll = Math.max(1, (document.documentElement.scrollHeight || 0) - window.innerHeight);
    const h2 = window.innerHeight / 2;
    for (const en of entries) {
      const d = parseFloat(en.dataset.depth) || 0;
      en._top = (d / MAX_DEPTH) * maxScroll + h2;   // page-space centre
      en.style.top = en._top + 'px';
    }
  }

  // Read-zone spotlight: a log entry is brightest when it sits at the centre
  // of the viewport and fades as it rises toward the surface or sinks past.
  // Emerging from and dissolving into the dark — and it keeps text off the HUD.
  const heroEl = document.querySelector('.hero');
  // The title obeys the same rule: gone before it can rise into the HUD.
  function fadeHero(sc) {
    const vh = window.innerHeight;
    heroEl.style.opacity = (1 - clamp((sc - vh * 0.04) / (vh * 0.16), 0, 1)).toFixed(3);
  }
  function updateEntries(sc) {
    const vh = window.innerHeight;
    for (const en of entries) {
      const cy = en._top - sc;                       // centre, in viewport space
      const lo = clamp((cy - vh * 0.30) / (vh * 0.14), 0, 1);
      const hi = clamp((vh * 0.98 - cy) / (vh * 0.24), 0, 1);
      let op = Math.min(lo, hi);
      op = op * op * (3 - 2 * op);
      en.style.opacity = op.toFixed(3);
    }
  }

  // ---- viewport state ----------------------------------------------------
  let W = 0, H = 0, dpr = 1;
  const railEl = document.querySelector('.rail');
  let railH = 0;   // the bug's travel is a pixel offset along this, not a % of its own 18px box
  function measureRail() { railH = railEl ? railEl.clientHeight : 0; }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    measureRail();
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---- colour helpers ----------------------------------------------------
  const hex = (h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const C = {
    teal: hex('#7fd4d0'), blue: hex('#1a5f7a'), deep: hex('#0b2740'),
    void: hex('#020408'), bio: hex('#58f6e4'), lure: hex('#ffd489'),
    sun: hex('#bdeeea')
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, t) => [lerp(a[0],b[0],t), lerp(a[1],b[1],t), lerp(a[2],b[2],t)];
  const rgb = (c, a) => a === undefined
    ? `rgb(${c[0]|0},${c[1]|0},${c[2]|0})`
    : `rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
  // Every colour on scene stays a derivative of the master palette — even
  // the anglerfish's illicium, mixed from her own lure light and the void
  // rather than an unrelated stray hex.
  const illicium = mix(C.lure, C.void, 0.85);

  // Water base colour as a function of depth (metres).
  const waterStops = [
    [0, C.teal], [200, C.blue], [700, C.deep], [1200, C.void]
  ];
  function waterAt(depth) {
    for (let i = 0; i < waterStops.length - 1; i++) {
      const [d0, c0] = waterStops[i], [d1, c1] = waterStops[i + 1];
      if (depth <= d1) {
        const t = clamp((depth - d0) / (d1 - d0), 0, 1);
        // ease so the twilight lingers
        return mix(c0, c1, t * t * (3 - 2 * t));
      }
    }
    return C.void.slice();
  }
  // Ambient daylight, 1 at surface, ~0 by 1000m.
  const lightAt = (depth) => Math.exp(-depth / 185);

  // Smooth 0..1 window centred on a depth band.
  function band(depth, lo, hi, feather) {
    const a = clamp((depth - (lo - feather)) / feather, 0, 1);
    const b = clamp(((hi + feather) - depth) / feather, 0, 1);
    return Math.min(a, b);
  }

  // ---- soft sprites (cheap depth-of-field glow) --------------------------
  let snowSprite, glowSprite, warmSprite;
  function makeSprite(color, soft) {
    const s = 64, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    const g = cv.getContext('2d');
    const grd = g.createRadialGradient(s/2, s/2, 0, s/2, s/2, s/2);
    grd.addColorStop(0, rgb(color, 1));
    grd.addColorStop(soft, rgb(color, 0.35));
    grd.addColorStop(1, rgb(color, 0));
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    return cv;
  }
  function buildSprites() {
    snowSprite = makeSprite([228, 240, 240], 0.28);
    glowSprite = makeSprite(C.bio, 0.18);
    warmSprite = makeSprite(C.lure, 0.16);
    pinkSprite = makeSprite([255, 92, 128], 0.28);
  }

  // ---- state -------------------------------------------------------------
  const state = {
    scroll: 0, depth: 0, ds: 0, mx: W/2, my: H/2, t: 0,
    lastScroll: 0, hasPointer: false
  };

  // ---- marine snow -------------------------------------------------------
  const SNOW = [];
  function initSnow() {
    SNOW.length = 0;
    const n = reduce ? 90 : 170;
    for (let i = 0; i < n; i++) {
      const layer = i % 3; // 0 far, 1 mid, 2 near
      SNOW.push({
        x: Math.random() * W, y: Math.random() * H,
        r: [0.7, 1.5, 3.2][layer] * (0.6 + Math.random()),
        layer,
        vy: [4, 8, 15][layer] * (0.5 + Math.random()) / 60,
        drift: (Math.random() - 0.5) * 0.3,
        ph: Math.random() * 6.28
      });
    }
  }

  // ---- jellies (epipelagic → mesopelagic) --------------------------------
  const JELLIES = [];
  function initJellies() {
    JELLIES.length = 0;
    const n = 5;
    for (let i = 0; i < n; i++) {
      JELLIES.push({
        x: Math.random() * W, y: Math.random() * H,
        R: 26 + Math.random() * 34,
        pulse: Math.random() * 6.28, rate: 0.7 + Math.random() * 0.5,
        lobes: 7 + (i % 3), drift: (Math.random() - 0.5) * 0.18,
        home: 60 + Math.random() * 380
      });
    }
  }

  // ---- hatchetfish school (boids, mesopelagic) ---------------------------
  const FISH = [];
  function initFish() {
    FISH.length = 0;
    const n = reduce ? 14 : 30;
    const cx = W * 0.5, cy = H * 0.5;
    for (let i = 0; i < n; i++) {
      FISH.push({
        x: cx + (Math.random() - 0.5) * 300,
        y: cy + (Math.random() - 0.5) * 200,
        vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 20,
        ph: Math.random() * 6.28
      });
    }
  }

  // ---- anglerfish (bathypelagic) -----------------------------------------
  const angler = {
    x: W * 0.62, y: H * 0.5, bob: Math.random() * 6.28, dir: -1, reveal: 0
  };

  // ---- plankton wake + autonomous deep sparks ----------------------------
  const WAKE = [];
  const WAKE_MAX = 150;
  function spawnWake(x, y, n, spread, autoglow) {
    for (let i = 0; i < n; i++) {
      if (WAKE.length >= WAKE_MAX) WAKE.shift();
      const a = Math.random() * 6.28, sp = Math.random() * spread;
      WAKE.push({
        x: x + (Math.random()-0.5)*10, y: y + (Math.random()-0.5)*10,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4,
        life: 1, decay: 0.006 + Math.random() * 0.01,
        r: 1.2 + Math.random() * 2.4, auto: autoglow || false
      });
    }
  }
  // Sparse self-luminous plankton so the dark is inhabited, not empty.
  const DRIFT = [];
  function initDrift() {
    DRIFT.length = 0;
    const n = reduce ? 10 : 18;
    for (let i = 0; i < n; i++) {
      DRIFT.push({
        x: Math.random()*W, y: Math.random()*H,
        r: 0.8 + Math.random()*1.6, ph: Math.random()*6.28,
        rate: 0.3 + Math.random()*0.7, drift:(Math.random()-0.5)*0.15
      });
    }
  }

  // ---- sonar rings -------------------------------------------------------
  const RINGS = [];
  const RINGS_MAX = 5;   // bounded: click-spam shouldn't stack unbounded draw passes
  function ping(x, y) {
    if (RINGS.length >= RINGS_MAX) RINGS.shift();
    RINGS.push({ x, y, r: 0, max: Math.hypot(W, H) * 0.9, life: 1 });
  }

  // ---- whale pass (the wow moment at ~400m) ------------------------------
  const whale = { active: false, t: 0, armed: true, dir: 1, prevDepth: 0 };
  function updateWhale(dt) {
    // Arm/disarm as we cross the 300–500m band. Native scroll isn't rAF-
    // throttled — a scrollbar drag, an End-key jump, or a hard fling can move
    // `state.depth` clean across the whole band between two frames, so this
    // checks the *swept range* since the last frame, not just where depth
    // happens to land now. Otherwise the one-shot wow moment could be
    // scrolled straight past and simply never fire.
    // Cap how far the landing point may be from the band: a normal fast
    // scroll that overshoots into the 500–700m fringe still counts (the
    // sighting is still plausible nearby), but a hard jump straight to the
    // trench floor must not spawn the whale rendering, nonsensically, in
    // total blackness a kilometre away from where the story places her.
    const lo = Math.min(whale.prevDepth, state.depth);
    const hi = Math.max(whale.prevDepth, state.depth);
    const inBand = hi > 300 && lo < 500 && state.depth < 700;
    if (inBand) {
      if (whale.armed && !whale.active) {
        whale.active = true; whale.t = 0;
        whale.dir = Math.random() < 0.5 ? 1 : -1;
        whale.armed = false;
      }
    } else {
      whale.armed = true;
    }
    whale.prevDepth = state.depth;
    if (whale.active) {
      whale.t += dt / 6.5;           // ~6.5s traverse, slow and enormous
      if (whale.t >= 1) whale.active = false;
    }
  }

  // ---- drawing =============================================================
  function drawBackground(depth, L) {
    const base = waterAt(depth);
    const top = mix(base, C.sun, L * 0.85);
    const bottom = mix(base, C.void, 0.35 + 0.25 * (1 - L));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(top));
    g.addColorStop(0.45, rgb(base));
    g.addColorStop(1, rgb(bottom));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawGodRays(L) {
    if (L < 0.03) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const n = 6;
    for (let i = 0; i < n; i++) {
      const base = (i + 0.5) / n * W;
      const sway = Math.sin(state.t * 0.18 + i * 1.7) * W * 0.05;
      const x = base + sway;
      const w = W * (0.05 + 0.03 * Math.sin(i * 2.1));
      const grd = ctx.createLinearGradient(0, 0, 0, H * 0.85);
      grd.addColorStop(0, rgb(C.sun, L * 0.22));
      grd.addColorStop(1, rgb(C.sun, 0));
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.4, 0);
      ctx.lineTo(x + w * 0.4, 0);
      ctx.lineTo(x + w * 1.5, H * 0.85);
      ctx.lineTo(x - w * 1.5, H * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSnow(layerFilter, L, depth) {
    const glow = depth > 900; // deep snow catches its own faint light
    ctx.save();
    if (glow) ctx.globalCompositeOperation = 'lighter';
    for (const s of SNOW) {
      if ((layerFilter === 'far') !== (s.layer === 0)) continue;
      const size = s.r * (glow ? 2.2 : 2.6);
      let alpha = glow
        ? 0.10 + 0.06 * s.layer
        : (0.10 + 0.20 * L) * (0.5 + 0.25 * s.layer);
      alpha *= 0.7 + 0.3 * Math.sin(state.t * 1.5 + s.ph);
      ctx.globalAlpha = clamp(alpha, 0, 0.5);
      const sp = glow ? glowSprite : snowSprite;
      ctx.drawImage(sp, s.x - size, s.y - size, size * 2, size * 2);
    }
    ctx.restore();
  }

  function updateSnow(dt) {
    for (const s of SNOW) {
      const par = [0.16, 0.34, 0.6][s.layer];
      s.y += s.vy * dt * 60;
      s.y -= state.ds * par;                 // stream upward as we descend
      s.x += (s.drift + Math.sin(state.t * 0.3 + s.ph) * 0.15) * dt * 30;
      if (s.y > H + 20) { s.y = -20; s.x = Math.random() * W; }
      if (s.y < -20) { s.y = H + 20; s.x = Math.random() * W; }
      if (s.x > W + 20) s.x = -20; if (s.x < -20) s.x = W + 20;
    }
  }

  function drawJelly(j, alpha) {
    const R = j.R * (1 + 0.12 * Math.sin(j.pulse));
    const x = j.x, y = j.y;
    ctx.save();
    ctx.translate(x, y);
    // bell — wavy dome
    ctx.beginPath();
    const seg = 40;
    for (let i = 0; i <= seg; i++) {
      const a = Math.PI + (i / seg) * Math.PI;         // dome across the top
      const wob = 1 + 0.06 * Math.sin(j.lobes * a + j.pulse * 1.2);
      const rx = R * wob, ry = R * 0.82 * wob;
      const px = Math.cos(a) * rx, py = Math.sin(a) * ry;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    // close along the fluted rim
    const rimN = 8;
    for (let i = 0; i <= rimN; i++) {
      const px = R - (i / rimN) * 2 * R;
      const py = Math.sin((i / rimN) * Math.PI) * R * 0.16;
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    const grd = ctx.createRadialGradient(0, -R*0.3, 2, 0, 0, R*1.3);
    grd.addColorStop(0, rgb(C.teal, 0.5 * alpha));
    grd.addColorStop(0.6, rgb(C.bio, 0.16 * alpha));
    grd.addColorStop(1, rgb(C.bio, 0));
    ctx.fillStyle = grd;
    ctx.fill();
    ctx.strokeStyle = rgb(C.bio, 0.5 * alpha);
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // tentacles
    ctx.strokeStyle = rgb(C.teal, 0.3 * alpha);
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * R * 0.3;
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      for (let k = 1; k <= 6; k++) {
        const ty = k * R * 0.42;
        const tx = ox + Math.sin(state.t * 1.5 + k * 0.7 + i) * (4 + k);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function updateJellies(dt) {
    for (const j of JELLIES) {
      j.pulse += j.rate * dt;
      j.y -= state.ds * 0.42;
      j.y += Math.sin(state.t * 0.5 + j.pulse) * 0.2 - 0.15 * dt * 30;
      j.x += j.drift * dt * 30;
      if (j.y < -j.R * 3) j.y = H + j.R * 2;
      if (j.y > H + j.R * 3) j.y = -j.R * 2;
      if (j.x < -j.R * 2) j.x = W + j.R; if (j.x > W + j.R * 2) j.x = -j.R;
    }
  }

  function drawFish(alpha, revealBoost) {
    ctx.save();
    for (const f of FISH) {
      const shimmer = 0.4 + 0.6 * Math.abs(Math.sin(state.t * 4 + f.ph));
      const a = clamp(alpha * (0.35 + 0.65 * shimmer) + revealBoost, 0, 1);
      if (a <= 0.01) continue;
      const ang = Math.atan2(f.vy, f.vx);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(ang);
      // little hatchet body
      ctx.fillStyle = rgb([200, 224, 226], a * 0.85);
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-3, -2.4);
      ctx.lineTo(-5, 3.6);
      ctx.lineTo(-2, 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function updateFish(dt) {
    const cx = W * 0.5, cy = H * 0.55;
    // gentle flocking toward a slowly wandering centroid
    let ax = 0, ay = 0;
    for (const f of FISH) { ax += f.x; ay += f.y; }
    ax /= FISH.length; ay /= FISH.length;
    const wanderX = cx + Math.cos(state.t * 0.25) * W * 0.28;
    const wanderY = cy + Math.sin(state.t * 0.35) * H * 0.14;
    for (const f of FISH) {
      // cohesion to centroid, steer to wander target
      f.vx += (ax - f.x) * 0.004 + (wanderX - f.x) * 0.02;
      f.vy += (ay - f.y) * 0.004 + (wanderY - f.y) * 0.02;
      // separation
      for (const g of FISH) {
        if (g === f) continue;
        const dx = f.x - g.x, dy = f.y - g.y, d2 = dx*dx + dy*dy;
        if (d2 < 320 && d2 > 0.01) { const inv = 1 / d2; f.vx += dx * inv * 30; f.vy += dy * inv * 30; }
      }
      // clamp speed
      const sp = Math.hypot(f.vx, f.vy), mxs = 70;
      if (sp > mxs) { f.vx = f.vx / sp * mxs; f.vy = f.vy / sp * mxs; }
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.y -= state.ds * 0.4;
    }
  }

  function drawAngler(depth, alpha) {
    const a = alpha;
    if (a <= 0.01) return;
    const bx = angler.x, by = angler.y + Math.sin(angler.bob) * 10;
    const s = angler.dir;
    // lure position: end of the illicium arcing forward over the head
    const Z = Math.min(2.6, Math.min(W, H * 1.4) / 400);
    const lx = bx + s * 78 * Z, ly = by + (-34 + Math.sin(angler.bob * 1.3) * 4) * Z;
    // body silhouette — only faintly darker than the black, plus a reveal rim
    const bodyA = clamp(0.95 * a + angler.reveal * 0.9, 0, 1);
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(s * Z, Z);
    { // tail and fins, behind the body
      ctx.fillStyle = rgb([26, 20, 18], bodyA); ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(-74, -18 + Math.sin(angler.bob * 2) * 5); ctx.lineTo(-66, 2); ctx.lineTo(-74, 20 + Math.sin(angler.bob * 2) * 5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-18, -26); ctx.lineTo(-36, -42); ctx.lineTo(-38, -20); ctx.closePath(); ctx.fill(); }
    ctx.beginPath();
    ctx.moveTo(-46, 4);
    ctx.quadraticCurveTo(-30, -34, 6, -22);
    ctx.quadraticCurveTo(34, -14, 44, 6);           // blunt snout
    ctx.quadraticCurveTo(30, 30, -6, 26);
    ctx.quadraticCurveTo(-40, 24, -46, 4);
    ctx.closePath();
    // lit from the front by her own lamp
    { const g = ctx.createRadialGradient(62, -26, 4, 40, -10, 104); g.addColorStop(0, rgb([172, 112, 58], bodyA)); g.addColorStop(0.45, rgb([74, 44, 30], bodyA)); g.addColorStop(1, rgb([12, 12, 16], bodyA)); ctx.fillStyle = g; }
    ctx.fill();
    ctx.strokeStyle = rgb(C.lure, 0.25 * a); ctx.lineWidth = 0.6; ctx.stroke();
    // the jaw, which is most of her
    ctx.beginPath(); ctx.moveTo(44, 3); ctx.quadraticCurveTo(24, 2, 6, 9); ctx.quadraticCurveTo(22, 24, 42, 12); ctx.closePath(); ctx.fillStyle = rgb([8, 3, 5], bodyA); ctx.fill();
    ctx.fillStyle = rgb([244, 232, 206], bodyA);
    for (let i = 0; i < 7; i++) { const tx = 11 + i * 4.6, up = 2.6 + Math.abs(i - 3) * 0.2; ctx.beginPath(); ctx.moveTo(tx, up + 1.6); ctx.lineTo(tx + 1.1, up + 9); ctx.lineTo(tx + 2.2, up + 1.4); ctx.fill(); ctx.beginPath(); ctx.moveTo(tx + 1, 17); ctx.lineTo(tx + 2.2, 8.5); ctx.lineTo(tx + 3.4, 16.6); ctx.fill(); }
    if (angler.reveal > 0.02) {
      ctx.strokeStyle = rgb(C.bio, angler.reveal * 0.6);
      ctx.lineWidth = 1; ctx.stroke();
      // jaw of needle teeth
      ctx.strokeStyle = rgb([210, 230, 232], angler.reveal * 0.7);
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 6; i++) {
        const tx = 20 + i * 3.4;
        ctx.beginPath(); ctx.moveTo(tx, 8); ctx.lineTo(tx + 1, 14); ctx.stroke();
      }
    }
    // eye catches the lure light
    ctx.fillStyle = rgb(C.lure, (0.3 + 0.4 * a));
    ctx.beginPath(); ctx.arc(14, -6, 1.8, 0, 6.28); ctx.fill();
    // illicium (the stalk)
    ctx.strokeStyle = rgb(illicium, bodyA + 0.15);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(6, -18);
    ctx.quadraticCurveTo(40, -50, 78, -34 + (Math.sin(angler.bob*1.3)*4));
    ctx.stroke();
    ctx.restore();
    // the lure — a warm lamp glowing alone in the black
    const pulse = 0.7 + 0.3 * Math.sin(state.t * 2.2);
    const size = (26 + pulse * 10) * Z;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    ctx.drawImage(warmSprite, lx - size, ly - size, size * 2, size * 2);
    ctx.globalAlpha = a * pulse;
    ctx.drawImage(warmSprite, lx - size*0.4, ly - size*0.4, size*0.8, size*0.8);
    ctx.restore();
  }

  let pinkSprite;
  // ---- the deep residents ------------------------------------------------
  // Each has a home depth and hangs there; you fall past it. px per metre is
  // slower than the page, so they sit behind the log rather than on it.
  const lamp = { x: 0.62, y: 0.45, tx: 0.62, ty: 0.45 };
  window.addEventListener('pointermove', (e) => { lamp.tx = e.clientX / innerWidth; lamp.ty = e.clientY / innerHeight; }, { passive: true });
  const passY = (depth, home, k = 1.15) => H * 0.5 - (depth - home) * k;

  // The submersible's lamp: the only steady light below a thousand metres.
  function drawLamp(depth) {
    const a = clamp((depth - 850) / 350, 0, 1); if (a <= 0) return;
    lamp.x += (lamp.tx - lamp.x) * 0.05; lamp.y += (lamp.ty - lamp.y) * 0.05;
    const x = lamp.x * W, y = lamp.y * H, R = Math.min(W, H) * 0.72;
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, rgb([38, 96, 116], 0.42 * a)); g.addColorStop(0.35, rgb([18, 58, 78], 0.26 * a)); g.addColorStop(1, rgb([4, 14, 22], 0));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  const glowAt = (x, y, r, a, sprite) => { ctx.globalAlpha = clamp(a, 0, 1); ctx.drawImage(sprite || glowSprite, x - r, y - r, r * 2, r * 2); };

  // Siphonophore: forty metres of cooperating animals, strung like lamps.
  function drawSiphonophore(depth) {
    const a = band(depth, 1180, 1640, 200); if (a <= 0.01) return;
    const y0 = passY(depth, 1400, 0.8), n = 120, s = Math.min(W, 1500) / 1500, pts = [];
    for (let i = 0; i < n; i++) { const t = i / n, turn = t * 7.4 + state.t * 0.10, R = (250 - t * 150) * s * (W < 700 ? 1.3 : 1); pts.push([W * (0.60 - t * 0.02) + Math.cos(turn) * R * 1.55 + Math.sin(state.t * 0.4 + t * 9) * 9, y0 + Math.sin(turn) * R * 0.62 + (t - 0.5) * 190]); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 1; i < n; i++) {
      const [x, y] = pts[i], [px, py] = pts[i - 1], wave = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.16 - state.t * 2.1), 3);
      ctx.globalAlpha = a * 0.7; ctx.strokeStyle = rgb([150, 236, 240], 0.8); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
      if (i % 3 === 0) { // one zooid and its fishing line
        const l = 34 + 26 * Math.sin(i * 1.7), sw = Math.sin(state.t * 0.9 + i * 0.3) * 9; ctx.globalAlpha = a * 0.34; ctx.lineWidth = 0.9; ctx.strokeStyle = rgb([255, 176, 190], 0.9); ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + sw, y + l * 0.5, x - sw, y + l); ctx.stroke();
        ctx.globalAlpha = a * 0.75; ctx.fillStyle = rgb([255, 150, 166], 0.6); ctx.beginPath(); ctx.ellipse(x, y + 4, 4, 7, sw * 0.03, 0, 6.28); ctx.fill();
        glowAt(x, y, 15 + wave * 17, a * wave * 0.85);
      }
    }
    for (let k = 0; k < 9; k++) { const [x, y] = pts[k]; ctx.globalAlpha = a * 0.5; ctx.strokeStyle = rgb([210, 250, 250], 0.8); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, y, 12 - k * 0.5, 18 - k, state.t * 0.1 + k, 0, 6.28); ctx.stroke(); }
    ctx.restore();
  }

  // Gulper eel: mostly mouth, then a whip with a lamp at the end of it.
  function drawGulper(depth) {
    const a = band(depth, 2080, 2540, 160); if (a <= 0.01) return;
    const s = Math.min(W, 1500) / 1000 * (W < 700 ? 1.5 : 1), x = W * (W < 700 ? 0.44 : 0.36), y = passY(depth, 2310), gape = Math.pow(0.5 + 0.5 * Math.sin(state.t * 0.5), 2), up = -0.12 - gape * 0.20, dn = 0.24 + gape * 0.42, J = 190;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = a;
    const tail = []; for (let i = 0; i <= 44; i++) { const t = i / 44; tail.push([-20 - t * 470 * 0.9, Math.sin(t * 7 - state.t * 1.3) * 64 * t, 30 * Math.pow(1 - t, 1.5) + 1.2]); }
    const body = ctx.createLinearGradient(J, 0, -430, 0); body.addColorStop(0, rgb([46, 62, 82], 1)); body.addColorStop(0.35, rgb([24, 36, 52], 1)); body.addColorStop(1, rgb([8, 16, 26], 1));
    ctx.beginPath(); ctx.moveTo(0, -30); for (const [tx, ty, w] of tail) ctx.lineTo(tx, ty - w); for (const [tx, ty, w] of [...tail].reverse()) ctx.lineTo(tx, ty + w); ctx.closePath(); ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = rgb([122, 190, 204], 0.42); ctx.lineWidth = 1.3; ctx.stroke();
    const U = [Math.cos(up) * J, Math.sin(up) * J], D = [Math.cos(dn) * J, Math.sin(dn) * J];
    const th = ctx.createRadialGradient(20, 6, 4, 50, 14, J); th.addColorStop(0, rgb([92, 30, 42], 1)); th.addColorStop(0.7, rgb([38, 20, 34], 1)); th.addColorStop(1, rgb([24, 30, 46], 0.9));
    ctx.beginPath(); ctx.moveTo(-8, -22); ctx.quadraticCurveTo(J * 0.5, U[1] * 0.7 - 24, U[0], U[1]); ctx.quadraticCurveTo(J * 0.86, (U[1] + D[1]) * 0.5, D[0], D[1]); ctx.bezierCurveTo(J * 0.66, D[1] + 74 * (0.4 + gape), 6, D[1] + 62 * (0.4 + gape), -16, 24); ctx.closePath(); ctx.fillStyle = th; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-8, -26); ctx.quadraticCurveTo(J * 0.5, U[1] * 0.7 - 30, U[0], U[1]); ctx.quadraticCurveTo(J * 0.5, U[1] * 0.6 - 6, 4, -10); ctx.closePath(); ctx.fillStyle = rgb([40, 56, 76], 1); ctx.fill(); ctx.stroke();
    for (let i = 1; i < 12; i++) { const t = i / 12; ctx.strokeStyle = rgb([220, 236, 236], 0.55); ctx.lineWidth = 1; ctx.beginPath(); const q = [U[0] * t, U[1] * t * t * 0.8 - 6 * (1 - t)]; ctx.moveTo(...q); ctx.lineTo(q[0] - 1, q[1] + 7); ctx.stroke(); }
    ctx.fillStyle = rgb([236, 248, 240], 0.95); ctx.beginPath(); ctx.arc(U[0] * 0.80, U[1] * 0.82 - 9, 3.4, 0, 6.28); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; const e = tail[44], pulse = 0.55 + 0.45 * Math.sin(state.t * 3.1); glowAt(e[0], e[1], 44, a * pulse, pinkSprite); glowAt(e[0], e[1], 15, a, pinkSprite); ctx.restore();
  }

  // Dumbo octopus: rows its ears, and is in no hurry.
  function drawDumbo(depth) {
    const a = band(depth, 3080, 3540, 160); if (a <= 0.01) return;
    const s = Math.min(W, H * 1.3) / 780, beat = Math.sin(state.t * 1.7), x = W * (W < 700 ? 0.56 : 0.64) + Math.sin(state.t * 0.23) * 40, y = passY(depth, 3310) - beat * 12 * s;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(Math.sin(state.t * 0.31) * 0.10 - 0.08); ctx.globalAlpha = a;
    const skin = ctx.createRadialGradient(-26, -62, 10, 0, 0, 190); skin.addColorStop(0, rgb([255, 190, 160], 1)); skin.addColorStop(0.5, rgb([214, 104, 104], 1)); skin.addColorStop(1, rgb([92, 34, 62], 1));
    for (const d of [-1, 1]) { ctx.save(); ctx.translate(d * 66, -52); ctx.rotate(d * (-0.45 + beat * 0.62)); ctx.beginPath(); ctx.moveTo(0, -16); ctx.bezierCurveTo(d * 50, -52, d * 104, -30, d * 96, 4); ctx.bezierCurveTo(d * 86, 32, d * 36, 24, 0, 16); ctx.closePath(); ctx.fillStyle = skin; ctx.fill(); ctx.strokeStyle = rgb([255, 214, 190], 0.5); ctx.lineWidth = 1.3; ctx.stroke(); ctx.restore(); }
    // arms and the web between them
    const arms = 8, open = 0.72 + beat * 0.18, tips = []; for (let i = 0; i < arms; i++) { const u = i / (arms - 1) * 2 - 1, cx = u * 118 * open; tips.push([cx + Math.sin(state.t * 1.2 + i) * 6, 148 - Math.abs(u) * 40 + beat * 14]); }
    ctx.beginPath(); ctx.moveTo(-72, 4); ctx.quadraticCurveTo(-96, 60, ...tips[0]); for (let i = 1; i < arms; i++) ctx.quadraticCurveTo((tips[i][0] + tips[i - 1][0]) / 2, Math.min(tips[i][1], tips[i - 1][1]) - 32, ...tips[i]); ctx.quadraticCurveTo(96, 60, 72, 4); ctx.closePath(); ctx.fillStyle = skin; ctx.fill(); ctx.stroke();
    for (let i = 0; i < arms; i++) { ctx.strokeStyle = rgb([255, 200, 176], 0.34); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo((i / 7 * 2 - 1) * 46, 20); ctx.quadraticCurveTo(tips[i][0] * 0.8, 80, ...tips[i]); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-78, 12); ctx.bezierCurveTo(-96, -96, -46, -138, 0, -138); ctx.bezierCurveTo(46, -138, 96, -96, 78, 12); ctx.quadraticCurveTo(0, 42, -78, 12); ctx.closePath(); ctx.fillStyle = skin; ctx.fill();
    for (const d of [-1, 1]) { ctx.fillStyle = rgb([24, 10, 20], 1); ctx.beginPath(); ctx.ellipse(d * 50, -14, 13, 15, 0, 0, 6.28); ctx.fill(); ctx.fillStyle = rgb([255, 240, 224], 0.95); ctx.beginPath(); ctx.arc(d * 50 - 4, -20, 4, 0, 6.28); ctx.fill(); }
    ctx.restore();
  }

  // Whale fall: the one that passed you at four hundred metres, or one like it.
  function drawWhaleFall(depth) {
    const a = band(depth, 3620, 3860, 90); if (a <= 0.01) return;
    const s = Math.min(W, 1600) / 1300 * (W < 700 ? 1.6 : 1), x = W * 0.5, y = H * 0.84 - (depth - 3745) * 1.5;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = a; ctx.lineCap = 'round';
    const silt = ctx.createLinearGradient(0, -6, 0, 190); silt.addColorStop(0, rgb([44, 58, 62], 0.9)); silt.addColorStop(1, rgb([6, 12, 16], 0)); ctx.fillStyle = silt; ctx.beginPath(); ctx.moveTo(-900, 24); for (let i = -900; i <= 900; i += 60) ctx.lineTo(i, Math.sin(i * 0.011) * 12); ctx.lineTo(900, 260); ctx.lineTo(-900, 260); ctx.fill();
    for (let i = 0; i < 15; i++) { const px = -230 + i * 32, h = 150 * Math.sin((i + 2) / 18 * Math.PI) + 16; for (const [o, c] of [[14, 0.34], [0, 0.85]]) { ctx.strokeStyle = rgb([206, 214, 196], c); ctx.lineWidth = 7 - i * 0.2; ctx.beginPath(); ctx.moveTo(px + o, 8); ctx.quadraticCurveTo(px - 40 + o, -h * 0.9, px + 24 + o, -h); ctx.stroke(); } }
    for (let i = 0; i < 22; i++) { ctx.fillStyle = rgb([190, 200, 184], 0.85); ctx.beginPath(); ctx.ellipse(276 + i * 15, 4 + Math.sin(i * 0.5) * 4, 7 - i * 0.2, 9 - i * 0.3, 0.2, 0, 6.28); ctx.fill(); }
    ctx.fillStyle = rgb([200, 208, 190], 0.92); ctx.beginPath(); ctx.moveTo(-262, -46); ctx.bezierCurveTo(-330, -70, -430, -10, -520, 14); ctx.bezierCurveTo(-430, 20, -330, 22, -262, 14); ctx.closePath(); ctx.fill(); ctx.fillStyle = rgb([10, 20, 24], 0.9); ctx.beginPath(); ctx.ellipse(-300, -16, 13, 9, 0.3, 0, 6.28); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 26; i++) { const bx = -480 + i * 41, by = -6 - (i * 37 % 60); glowAt(bx, by, 9 + (i % 4) * 5, a * (0.3 + 0.5 * Math.abs(Math.sin(state.t * 0.8 + i)))); } ctx.restore();
  }
  function drawResidents(depth) { drawLamp(depth); drawSiphonophore(depth); drawGulper(depth); drawDumbo(depth); drawWhaleFall(depth); }

  function updateAngler(dt, depth) {
    angler.bob += dt * 0.9;
    angler.y -= state.ds * 0.45;
    angler.x += angler.dir * dt * 5;
    // keep her roaming across the frame
    angler.x = clamp(angler.x, W * 0.28, W * 0.62);
    if (angler.x < W * 0.3) angler.dir = 1;
    if (angler.x > W * 0.6) angler.dir = -1;
    if (angler.y < H * 0.25) angler.y = H * 0.75;
    if (angler.y > H * 0.8) angler.y = H * 0.3;
    angler.reveal = Math.max(0, angler.reveal - dt * 0.7);
  }

  function drawWhale(L) {
    if (!whale.active) return;
    const p = whale.t;                    // 0..1
    const fade = Math.sin(p * Math.PI);   // ease in and out
    const dir = whale.dir;
    const x = dir > 0 ? lerp(-W * 0.5, W * 1.5, p) : lerp(W * 1.5, -W * 0.5, p);
    const y = H * 0.52 + Math.sin(p * Math.PI) * -H * 0.06;
    const scale = H / 620;                // screen-height creature
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir * scale, scale);
    ctx.globalAlpha = fade;
    // massive sperm-whale silhouette, darker than the water
    ctx.beginPath();
    ctx.moveTo(-320, -40);
    ctx.bezierCurveTo(-260, -150, -60, -190, 120, -150);   // broad head + back
    ctx.bezierCurveTo(240, -120, 300, -70, 360, -30);
    ctx.bezierCurveTo(410, 0, 470, -70, 500, -30);          // fluke upper
    ctx.bezierCurveTo(475, 6, 470, 26, 500, 60);
    ctx.bezierCurveTo(470, 46, 420, 34, 360, 40);           // fluke lower
    ctx.bezierCurveTo(280, 70, 120, 150, -80, 150);         // long jaw underside
    ctx.bezierCurveTo(-240, 150, -320, 90, -360, 20);
    ctx.closePath();
    const grd = ctx.createLinearGradient(0, -190, 0, 150);
    grd.addColorStop(0, rgb(mix(C.deep, C.void, 0.3), 0.9));  // rim of light on the back
    grd.addColorStop(0.2, rgb([4, 12, 18], 0.96));
    grd.addColorStop(1, rgb([1, 3, 6], 1));
    ctx.fillStyle = grd;
    ctx.fill();
    // faint dorsal light-catch
    ctx.globalAlpha = fade * L * 0.5;
    ctx.strokeStyle = rgb(C.teal, 0.4);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-260, -140);
    ctx.bezierCurveTo(-60, -180, 120, -145, 300, -78);
    ctx.stroke();
    // eye
    ctx.globalAlpha = fade;
    ctx.fillStyle = rgb([2, 6, 10], 1);
    ctx.beginPath(); ctx.arc(-150, -30, 8, 0, 6.28); ctx.fill();
    ctx.restore();
  }

  function drawWake() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of WAKE) {
      const a = p.life * (p.auto ? 0.5 : 0.9);
      const size = p.r * (2 + (1 - p.life) * 3);
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.drawImage(glowSprite, p.x - size, p.y - size, size * 2, size * 2);
    }
    ctx.restore();
  }
  function updateWake(dt) {
    for (let i = WAKE.length - 1; i >= 0; i--) {
      const p = WAKE[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy = p.vy * 0.94 + 2 * dt;
      p.y -= state.ds * 0.5;
      p.life -= p.decay * (1 + dt * 30);
      if (p.life <= 0) WAKE.splice(i, 1);
    }
  }

  function updateDrift(dt, depth) {
    for (const d of DRIFT) {
      d.ph += d.rate * dt;
      d.y -= state.ds * 0.3;
      d.x += (d.drift + Math.sin(state.t * 0.2 + d.ph) * 0.08) * dt * 20;
      if (d.y < -10) d.y = H + 10; if (d.y > H + 10) d.y = -10;
      if (d.x < -10) d.x = W + 10; if (d.x > W + 10) d.x = -10;
    }
  }
  function drawDrift(alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of DRIFT) {
      const tw = 0.15 + 0.85 * Math.pow(Math.abs(Math.sin(d.ph)), 3); // slow blinks
      const size = d.r * (2 + tw * 2);
      ctx.globalAlpha = clamp(alpha * tw * 0.7, 0, 0.8);
      ctx.drawImage(glowSprite, d.x - size, d.y - size, size * 2, size * 2);
    }
    ctx.restore();
  }

  function drawRings() {
    ctx.save();
    for (const r of RINGS) {
      const prog = r.r / r.max;
      const a = (1 - prog) * 0.8;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgb(C.bio, a);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 6.28); ctx.stroke();
      ctx.globalAlpha = a * 0.5;
      ctx.strokeStyle = rgb(C.bio, a * 0.4);
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 6.28); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  function updateRings(dt) {
    for (let i = RINGS.length - 1; i >= 0; i--) {
      const r = RINGS[i];
      r.r += r.max * dt * 0.62;
      // reveal the angler if the ring front sweeps over her
      const d = Math.hypot(angler.x - r.x, angler.y - r.y);
      if (Math.abs(d - r.r) < 60) angler.reveal = Math.min(1, angler.reveal + 0.25);
      if (r.r >= r.max) RINGS.splice(i, 1);
    }
  }

  function drawVent(depth) {
    const a = band(depth, 3860, 4000, 90);
    if (a <= 0.01) return;
    // rising column of warm mineral particles + shimmer near the trench floor
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cx = W * 0.5, baseY = H + 20;
    // warm plume base — the vent mouth glowing on the trench floor
    const grd = ctx.createRadialGradient(cx, H, 4, cx, H, H * 0.62);
    grd.addColorStop(0, rgb(C.lure, a * 0.5));
    grd.addColorStop(0.35, rgb([150, 74, 34], a * 0.16));
    grd.addColorStop(1, rgb(C.lure, 0));
    ctx.fillStyle = grd;
    ctx.fillRect(0, H * 0.32, W, H * 0.68);
    // rising column of hot mineral particles, shimmering as they climb
    for (let i = 0; i < 40; i++) {
      const life = ((state.t * 0.34 + i * 0.137) % 1);
      const yy = baseY - life * H * 0.95;
      const sway = Math.sin(life * 6.2 + i * 1.3) * (14 + life * 46);
      const size = (5 + life * 24) * (1 - life * 0.25);
      ctx.globalAlpha = a * (1 - life) * (1 - life) * 0.75;
      const sp = i % 3 === 0 ? warmSprite : (i % 3 === 1 ? glowSprite : warmSprite);
      ctx.drawImage(sp, cx + sway - size, yy - size, size * 2, size * 2);
    }
    // a couple of hot embers close to the mouth
    for (let i = 0; i < 6; i++) {
      const life = ((state.t * 0.7 + i * 0.31) % 1);
      const yy = H - life * H * 0.28;
      const size = 10 * (1 - life);
      ctx.globalAlpha = a * (1 - life) * 0.9;
      ctx.drawImage(warmSprite, cx + Math.sin(life * 9 + i) * 26 - size, yy - size, size * 2, size * 2);
    }
    ctx.restore();
  }

  function drawVignette(depth, L) {
    const strength = 0.35 + 0.4 * (1 - L);
    const grd = ctx.createRadialGradient(W/2, H*0.42, H*0.2, W/2, H*0.5, H*0.95);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, `rgba(0,0,0,${strength})`);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);
  }

  // ---- HUD ---------------------------------------------------------------
  const el = {
    depth: document.getElementById('rd-depth'),
    press: document.getElementById('rd-press'),
    temp: document.getElementById('rd-temp'),
    light: document.getElementById('rd-light'),
    zone: document.getElementById('rd-zone'),
    dot: document.getElementById('rd-dot'),
    bug: document.getElementById('rail-bug')
  };
  const tempStops = [[0,21],[100,15],[300,8],[700,4.5],[1000,3.6],[2000,2.4],[3000,1.9],[4000,1.6]];
  function tempAt(depth) {
    for (let i = 0; i < tempStops.length - 1; i++) {
      const [d0,t0] = tempStops[i], [d1,t1] = tempStops[i+1];
      if (depth <= d1) return lerp(t0, t1, clamp((depth-d0)/(d1-d0),0,1));
    }
    return 1.6;
  }
  const zones = [
    [200, 'Sunlight · Epipelagic', C.teal],
    [1000, 'Twilight · Mesopelagic', C.blue],
    [3980, 'Midnight · Bathypelagic', C.bio],
    [4001, 'Hadal · Trench Floor', C.lure]
  ];
  let lastDepthShown = -1, lastZone = '';
  function updateHUD(depth, L) {
    // The shade behind the instruments is only for sunlit water: it leaves with the light.
    document.documentElement.style.setProperty('--shade', clamp(L * 2.5, 0, 1).toFixed(3));
    const dp = Math.round(depth);
    if (dp !== lastDepthShown) {
      lastDepthShown = dp;
      el.depth.textContent = String(dp).padStart(4, '0');
      el.press.textContent = (1 + depth * 0.09985).toFixed(depth > 100 ? 0 : 1);
      el.temp.textContent = tempAt(depth).toFixed(1);
      el.light.textContent = (L * 100 < 1 && L > 0 ? (L*100).toFixed(1) : Math.round(L * 100));
    }
    let z = zones[zones.length - 1];
    for (const zz of zones) { if (depth < zz[0]) { z = zz; break; } }
    if (z[1] !== lastZone) {
      lastZone = z[1];
      el.zone.textContent = z[1];
      el.dot.style.background = rgb(z[2]);
    }
    // NB: translateY(%) on this element would resolve against its own 18px
    // box, not the rail — the bug would barely creep off "0". Use a measured
    // pixel offset along the rail's real height instead.
    el.bug.style.transform = `translateY(${(depth / MAX_DEPTH) * railH}px)`;
  }

  // ---- deep-mode body class (text becomes a light source below 2000m) ----
  let deepOn = false;
  function updateDeepClass(depth) {
    const on = depth > 2000;
    if (on !== deepOn) { deepOn = on; document.body.classList.toggle('deep', on); }
  }

  // ---- main loop =========================================================
  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.05) dt = 0.05;          // clamp after tab-away
    state.t += dt;

    // scroll → depth
    const sc = window.scrollY || window.pageYOffset || 0;
    state.ds = clamp(sc - state.lastScroll, -80, 80);
    state.lastScroll = sc;
    state.scroll = sc;
    state.depth = clamp(sc / maxScroll * MAX_DEPTH, 0, MAX_DEPTH);
    const depth = state.depth;
    const L = lightAt(depth);

    // updates
    updateWhale(dt);
    updateSnow(dt);
    updateJellies(dt);
    updateFish(dt);
    updateAngler(dt, depth);
    updateWake(dt);
    updateDrift(dt, depth);
    updateRings(dt);
    // ambient deep sparks occasionally self-ignite
    if (depth > 1000 && Math.random() < 0.04) {
      const d = DRIFT[(Math.random() * DRIFT.length) | 0];
      if (d) spawnWake(d.x, d.y, 1, 6, true);
    }

    // draw
    drawBackground(depth, L);
    drawGodRays(L);
    drawSnow('far', L, depth);

    const jellyA = band(depth, 60, 520, 160);
    if (jellyA > 0.01) for (const j of JELLIES) drawJelly(j, jellyA);

    drawWhale(L);
    drawResidents(depth);

    const fishA = band(depth, 560, 980, 160);
    if (fishA > 0.01) drawFish(fishA, 0);

    const anglerA = band(depth, 2680, 2960, 150);
    drawAngler(depth, anglerA);

    const driftA = band(depth, 1000, 4000, 250);
    drawDrift(driftA);
    drawWake();
    drawRings();
    drawVent(depth);
    drawSnow('near', L, depth);
    drawVignette(depth, L);

    updateHUD(depth, L);
    updateDeepClass(depth);
    fadeHero(sc);
    updateEntries(sc);

    if (running) rafId = requestAnimationFrame(frame);
  }

  // ---- reduced-motion static render --------------------------------------
  function renderStatic() {
    const sc = window.scrollY || 0;
    state.depth = clamp(sc / maxScroll * MAX_DEPTH, 0, MAX_DEPTH);
    const depth = state.depth, L = lightAt(depth);
    state.t = 2;
    fadeHero(sc);
    drawBackground(depth, L);
    drawGodRays(L);
    drawSnow('far', L, depth);
    const jellyA = band(depth, 60, 520, 160);
    if (jellyA > 0.01) for (const j of JELLIES) drawJelly(j, jellyA);
    drawResidents(depth);
    drawAngler(depth, band(depth, 2680, 2960, 150));
    drawDrift(band(depth, 1000, 4000, 250));
    drawVent(depth);
    drawSnow('near', L, depth);
    drawVignette(depth, L);
    updateHUD(depth, L);
    updateDeepClass(depth);
    // Reduced motion: leave the read-zone spotlight off entirely and let the
    // stylesheet's `.entry{opacity:1}` rule stand — every log entry simply
    // reads plainly as you pass it, with no scroll-driven fade to fight.
  }

  // ---- lifecycle ---------------------------------------------------------
  let running = false, rafId = 0;
  function start() {
    if (running || reduce) return;
    running = true; last = performance.now();
    rafId = requestAnimationFrame(frame);
  }
  function stop() { running = false; if (rafId) cancelAnimationFrame(rafId); }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!reduce) start();
  });

  // ---- input -------------------------------------------------------------
  window.addEventListener('pointermove', (e) => {
    state.mx = e.clientX; state.my = e.clientY;
    state.hasPointer = true;
    if (reduce) return;
    // richer wake in the dark; a light stir up top
    const n = state.depth > 1000 ? 3 : 1;
    spawnWake(e.clientX, e.clientY, n, state.depth > 1000 ? 22 : 12);
  }, { passive: true });

  window.addEventListener('pointerdown', (e) => {
    if (state.depth > 1000) ping(e.clientX, e.clientY);
    else spawnWake(e.clientX, e.clientY, 12, 40);
  }, { passive: true });

  // Coalesce rapid resize events (e.g. a dragged window edge) to one
  // relayout per animation frame instead of one per native event.
  let resizePending = false;
  window.addEventListener('resize', () => {
    if (resizePending) return;
    resizePending = true;
    requestAnimationFrame(() => {
      resizePending = false;
      resize();
      layout();
      if (reduce) renderStatic();
    });
  }, { passive: true });

  // reveal-on-scroll for the hero copy (entries are driven by the read-zone)
  const io = new IntersectionObserver((ents) => {
    for (const en of ents) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach(n => io.observe(n));

  // ---- boot --------------------------------------------------------------
  resize();
  buildSprites();     // colour-only sprites; built once, independent of viewport size
  layout();
  initSnow(); initJellies(); initFish(); initDrift();
  // fonts can change footer/scroll height; re-measure once they settle
  window.addEventListener('load', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  if (reduce) { renderStatic(); window.addEventListener('scroll', renderStatic, { passive: true }); }
  else start();
})();
