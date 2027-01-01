/* ============================================================
   THE SOLAR ALMANAC — main.js
   All figures are plotted from first-principle solar geometry.
   One rAF loop; paused on hidden / offscreen; reduced-motion aware.
   ============================================================ */

const RAD = Math.PI / 180, DEG = 180 / Math.PI;
const AXIAL = 23.44;                    // Earth's axial tilt, degrees
const SVGNS = "http://www.w3.org/2000/svg";
const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- solar mathematics ---------- */
// Solar declination for day-of-year N (1..365), degrees.
function declination(N) {
  return -AXIAL * Math.cos((360 / 365) * (N + 10) * RAD);
}
// Equation of time, minutes (approximation good to ~30s).
function equationOfTime(N) {
  const B = (360 / 365) * (N - 81) * RAD;
  return 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
}
// Solar altitude, degrees, given latitude, declination, hour angle (all degrees).
function altitude(lat, dec, H) {
  const p = lat * RAD, d = dec * RAD, h = H * RAD;
  return Math.asin(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(h)) * DEG;
}
// Solar azimuth from North, clockwise, degrees.
function azimuth(lat, dec, H, alt) {
  const p = lat * RAD, d = dec * RAD, h = H * RAD, a = alt * RAD;
  const sinA = -Math.cos(d) * Math.sin(h) / Math.cos(a);
  const cosA = (Math.sin(d) - Math.sin(p) * Math.sin(a)) / (Math.cos(p) * Math.cos(a));
  let az = Math.atan2(sinA, cosA) * DEG;
  return (az + 360) % 360;
}
// Half-day hour angle (degrees) at which the sun reaches altitude `thr`.
// Returns {kind:'up'|'down'|'partial', H}. H is 0..180.
function hourAngleAt(lat, dec, thr) {
  const p = lat * RAD, d = dec * RAD, t = thr * RAD;
  const c = (Math.sin(t) - Math.sin(p) * Math.sin(d)) / (Math.cos(p) * Math.cos(d));
  if (c <= -1) return { kind: "up", H: 180 };      // always above threshold
  if (c >= 1) return { kind: "down", H: 0 };        // never above threshold
  return { kind: "partial", H: Math.acos(c) * DEG };
}
function dayLengthHours(lat, dec) { return hourAngleAt(lat, dec, 0).H / 15 * 2; }
function noonAltitude(lat, dec) { return altitude(lat, dec, 0); }

const SOLSTICE_S = 172, SOLSTICE_W = 355, EQUINOX = 80; // day-of-year markers
const fmtHM = (h) => {
  if (h >= 23.999) return "24 h 00 m";
  if (h <= 0.001) return "0 h 00 m";
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`;
};
const dateLabel = (N) => {
  const d = new Date(2025, 0, 1); d.setDate(N);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
};

/* ---------- season → temperature colour ramp ---------- */
// steel-blue (winter) → gold (equinox) → vermillion (summer solstice)
const RAMP = [
  [0.0, [68, 90, 120]],   // deep steel
  [0.32, [110, 136, 168]], // steel
  [0.5, [217, 164, 65]],  // gold (equinox)
  [0.72, [207, 110, 60]],
  [1.0, [207, 79, 46]],    // vermillion
];
function tempColor(dec) {
  const t = clamp((dec + AXIAL) / (2 * AXIAL), 0, 1); // 0 winter .. 1 summer
  for (let i = 1; i < RAMP.length; i++) {
    if (t <= RAMP[i][0]) {
      const [ta, ca] = RAMP[i - 1], [tb, cb] = RAMP[i];
      const k = (t - ta) / (tb - ta);
      return `rgb(${Math.round(lerp(ca[0], cb[0], k))},${Math.round(lerp(ca[1], cb[1], k))},${Math.round(lerp(ca[2], cb[2], k))})`;
    }
  }
  return "rgb(207,79,46)";
}

/* ---------- shared chart frame (fractions of the box) ---------- */
const F = { L: 0.085, R: 0.05, T: 0.10, B: 0.145 };
const fx = (hour, w) => (F.L + (hour / 24) * (1 - F.L - F.R)) * w;
const fy = (alt, h) => ((1 - F.B) - (clamp(alt, -3, 90) / 90) * (1 - F.T - F.B)) * h;

// Day order by declination (winter→summer) is latitude-independent — compute
// once, not on every drawFan() call (drag/tween can call it 60×/sec).
const DAY_ORDER = (() => {
  const order = [];
  for (let N = 1; N <= 365; N++) order.push(N);
  order.sort((a, b) => declination(a) - declination(b));
  return order;
})();

/* ============================================================
   STATE  +  central animation loop
   ============================================================ */
const state = {
  lat: 51.5,
  targetLat: 51.5,
  place: "London",
  reveal: 0,            // 0..1 fan draw-on
  revealing: false,
  tweening: false,
  analemma: null,       // {progress, active, pathLen}
  needsFan: true,
};
const subscribers = [];  // section diagrams re-derive on lat settle

let looping = false;
function requestLoop() { if (!looping) { looping = true; requestAnimationFrame(loop); } }
let last = 0;
function loop(t) {
  const dt = Math.min(48, t - last || 16); last = t;
  let busy = false;

  if (document.hidden) { looping = false; return; }

  // fan reveal
  if (state.revealing) {
    state.reveal = Math.min(1, state.reveal + dt / 1500);
    drawFan();
    if (state.reveal >= 1) state.revealing = false;
    busy = true;
  }
  // latitude tween (city clicks)
  if (state.tweening) {
    const d = state.targetLat - state.lat;
    state.lat += d * Math.min(1, dt / 190);
    if (Math.abs(d) < 0.02) { state.lat = state.targetLat; state.tweening = false; settleLat(); }
    updateReadout(false); drawFan();
    busy = true;
  }
  // manual fan redraw request (slider drag)
  if (state.needsFan && !state.revealing && !state.tweening) {
    drawFan(); state.needsFan = false;
  }
  // analemma pen
  const A = state.analemma;
  if (A && A.active) {
    A.progress = Math.min(1, A.progress + dt / 3200);
    drawAnalemmaPen(A.progress);
    if (A.progress >= 1) { A.active = false; anaRevealed = true; }
    busy = true;
  }

  if (busy) requestAnimationFrame(loop); else looping = false;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { last = performance.now(); requestLoop(); } });

/* ============================================================
   PLATE I — THE ATLAS OF ARCS  (canvas fan + svg grid/overlay)
   ============================================================ */
const canvas = document.getElementById("fan-canvas");
const ctx = canvas.getContext("2d");
const gridSvg = document.getElementById("fan-grid");
const overSvg = document.getElementById("fan-over");
const tip = document.getElementById("fan-tip");
let cw = 0, ch = 0, dpr = 1;

function sizeCanvas() {
  const r = canvas.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cw = Math.round(r.width); ch = Math.round(r.height);
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawFan() {
  if (!cw) return;
  ctx.clearRect(0, 0, cw, ch);
  const lat = state.lat;
  const plotL = F.L * cw, plotR = (1 - F.R) * cw;
  const revealX = plotL + (plotR - plotL) * (REDUCE ? 1 : state.reveal);

  ctx.save();
  ctx.beginPath();
  ctx.rect(plotL - 1, 0, revealX - plotL + 1, ch);
  ctx.clip();
  ctx.lineWidth = 0.9; ctx.lineJoin = "round"; ctx.lineCap = "round";

  // draw arcs winter→summer so warm arcs sit on top
  for (const N of DAY_ORDER) {
    const dec = declination(N);
    const dl = dayLengthHours(lat, dec);
    if (dl <= 0.001) continue; // polar night: nothing above horizon
    // sample the daylit portion of the arc
    const half = hourAngleAt(lat, dec, 0).H;         // degrees; 180 if midnight sun
    const midnightSun = half >= 179.99;
    const hStart = midnightSun ? -180 : -half;
    const hEnd = midnightSun ? 180 : half;
    ctx.strokeStyle = tempColor(dec);
    ctx.globalAlpha = midnightSun ? 0.92 : 0.66;
    ctx.beginPath();
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const H = lerp(hStart, hEnd, i / steps);
      const hour = 12 + H / 15;
      const alt = altitude(lat, dec, H);
      const X = fx(hour, cw), Y = fy(Math.max(0, alt), ch);
      i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
    }
    ctx.stroke();
  }

  // emphasise the four hinge days over the fan — kept inside the same clip
  // region as the 365 arcs above, so they sweep in with the reveal instead
  // of popping in at full width the instant the sweep begins.
  ctx.globalAlpha = 1;
  for (const [N, wgt] of [[SOLSTICE_W, 1.6], [EQUINOX, 1.6], [SOLSTICE_S, 2.1]]) {
    const dec = declination(N);
    if (dayLengthHours(lat, dec) <= 0.001) continue;
    const half = hourAngleAt(lat, dec, 0).H;
    const ms = half >= 179.99;
    const a = ms ? -180 : -half, b = ms ? 180 : half;
    ctx.strokeStyle = tempColor(dec); ctx.lineWidth = wgt;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const H = lerp(a, b, i / 60), hour = 12 + H / 15;
      const X = fx(hour, cw), Y = fy(Math.max(0, altitude(lat, dec, H)), ch);
      i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/* static hairline grid + numerals (built once; independent of latitude) */
function buildGrid() {
  gridSvg.innerHTML = "";
  const W = 1000, H = 620;
  const frag = document.createDocumentFragment();
  const line = (x1, y1, x2, y2, cls) => {
    const l = document.createElementNS(SVGNS, "line");
    l.setAttribute("x1", x1); l.setAttribute("y1", y1); l.setAttribute("x2", x2); l.setAttribute("y2", y2);
    l.setAttribute("class", cls); frag.appendChild(l);
  };
  const text = (x, y, str, cls, anchor) => {
    const t = document.createElementNS(SVGNS, "text");
    t.setAttribute("x", x); t.setAttribute("y", y); t.setAttribute("class", cls);
    if (anchor) t.setAttribute("text-anchor", anchor);
    t.textContent = str; frag.appendChild(t);
  };
  // altitude gridlines
  for (const alt of [15, 30, 45, 60, 75, 90]) {
    const y = fy(alt, H);
    line(fx(0, W), y, fx(24, W), y, "hairline");
    text(fx(0, W) - 8, y + 4, alt + "°", "axis-num", "end");
  }
  // horizon (heavier)
  line(fx(0, W), fy(0, H), fx(24, W), fy(0, H), "axis-line");
  // hour gridlines + labels
  for (const hr of [0, 3, 6, 9, 12, 15, 18, 21, 24]) {
    const x = fx(hr, W);
    line(x, fy(90, H), x, fy(0, H), hr % 12 === 0 ? "axis-line" : "hairline");
    const lbl = hr === 0 ? "00" : hr === 24 ? "24" : String(hr).padStart(2, "0");
    text(x, fy(0, H) + 22, lbl, "axis-num", "middle");
  }
  text(fx(12, W), H - 8, "SOLAR TIME — HOURS", "axis-cap", "middle");
  // rotate altitude caption
  const cap = document.createElementNS(SVGNS, "text");
  cap.setAttribute("class", "axis-cap"); cap.setAttribute("text-anchor", "middle");
  cap.setAttribute("transform", `translate(${fx(0, W) - 34} ${fy(45, H)}) rotate(-90)`);
  cap.textContent = "SUN ALTITUDE"; frag.appendChild(cap);
  gridSvg.appendChild(frag);
}

/* hover: find nearest day-arc to the pointer */
overSvg.parentElement.addEventListener("pointermove", onHover, { passive: true });
overSvg.parentElement.addEventListener("pointerleave", () => { tip.classList.remove("on"); overSvg.innerHTML = ""; });
function onHover(e) {
  const r = canvas.getBoundingClientRect();
  const px = e.clientX - r.left, py = e.clientY - r.top;
  if (px < F.L * cw - 4 || px > (1 - F.R) * cw + 4) { tip.classList.remove("on"); overSvg.innerHTML = ""; return; }
  // pointer → solar hour, then find the day whose altitude at that hour is closest
  const hour = clamp(((px / cw) - F.L) / (1 - F.L - F.R) * 24, 0, 24);
  const H = (hour - 12) * 15;
  // altitude at pointer y
  const altPtr = clamp((1 - F.B - (py / ch)) / (1 - F.T - F.B) * 90, -3, 90);
  let best = -1, bestErr = 1e9;
  for (let N = 1; N <= 365; N++) {
    const dec = declination(N);
    if (dayLengthHours(state.lat, dec) <= 0.001) continue;
    const alt = altitude(state.lat, dec, H);
    if (alt < -1) continue;
    const err = Math.abs(alt - altPtr);
    if (err < bestErr) { bestErr = err; best = N; }
  }
  if (best < 0 || bestErr > 12) { tip.classList.remove("on"); overSvg.innerHTML = ""; return; }
  drawHighlight(best);
  const dec = declination(best);
  const dl = dayLengthHours(state.lat, dec);
  tip.innerHTML = `<b>${dateLabel(best)}</b>Day length <span>${fmtHM(dl)}</span><br>Noon sun ${noonAltitude(state.lat, dec).toFixed(1)}°`;
  tip.classList.add("on");
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let tx = px + 16, ty = py - th - 8;
  if (tx + tw > cw) tx = px - tw - 16;
  if (ty < 0) ty = py + 16;
  tip.style.transform = `translate(${tx}px, ${ty}px)`;
}
function drawHighlight(N) {
  const W = 1000, H = 620, dec = declination(N);
  const half = hourAngleAt(state.lat, dec, 0).H;
  const ms = half >= 179.99;
  const a = ms ? -180 : -half, b = ms ? 180 : half;
  let d = "";
  for (let i = 0; i <= 60; i++) {
    const hn = lerp(a, b, i / 60), hour = 12 + hn / 15;
    const X = fx(hour, W), Y = fy(Math.max(0, altitude(state.lat, dec, hn)), H);
    d += (i ? "L" : "M") + X.toFixed(1) + " " + Y.toFixed(1);
  }
  overSvg.innerHTML =
    `<path d="${d}" fill="none" stroke="${tempColor(dec)}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="#2b2620" stroke-width="0.7" stroke-dasharray="2 3" opacity="0.55"/>`;
}

/* readout + stat figures */
const els = {
  latVal: document.getElementById("lat-val"),
  latPlace: document.getElementById("lat-place"),
  station: document.getElementById("mast-station"),
  figLong: document.getElementById("fig-long"),
  figShort: document.getElementById("fig-short"),
  figNoon: document.getElementById("fig-noon"),
  figMid: document.getElementById("fig-mid"),
  longBig: document.getElementById("long-big"),
};
// `full=false` skips the 365-iteration midnight-sun count — that pass is
// only needed once latitude settles, not on every tween frame / slider
// `input` event (this mirrors the "live vs settled" split already used for
// the heavier SVG plates — see settleLat()).
function updateReadout(full = true) {
  const lat = state.lat;
  els.latVal.textContent = lat.toFixed(1);
  els.latPlace.textContent = state.place;
  els.station.innerHTML = `${lat.toFixed(1).replace(".", "°.")}&nbsp;N — ${state.place}`;
  const decS = declination(SOLSTICE_S), decW = declination(SOLSTICE_W);
  const longD = dayLengthHours(lat, decS), shortD = dayLengthHours(lat, decW);
  els.figLong.textContent = fmtHM(longD);
  els.figShort.textContent = fmtHM(shortD);
  els.figNoon.textContent = noonAltitude(lat, decS).toFixed(1) + "°";
  els.longBig.textContent = longD.toFixed(2);
  if (!full) return;
  // midnight-sun band: days where the sun never sets
  let msDays = 0;
  for (let N = 1; N <= 365; N++) if (hourAngleAt(lat, declination(N), 0).kind === "up") msDays++;
  els.figMid.textContent = msDays === 0 ? "none" : `${msDays} days / yr`;
}

/* slider + cities */
const slider = document.getElementById("lat-slider");
const cityBtns = [...document.querySelectorAll("#cities button")];
slider.addEventListener("input", () => {
  state.tweening = false;
  state.lat = state.targetLat = parseFloat(slider.value);
  state.place = nearestPlaceName(state.lat);
  cityBtns.forEach(b => b.setAttribute("aria-pressed", parseFloat(b.dataset.lat).toFixed(1) === state.lat.toFixed(1) ? "true" : "false"));
  updateReadout(false);
  state.needsFan = true; requestLoop();
});
let settleTimer = 0;
slider.addEventListener("change", () => { clearTimeout(settleTimer); settleTimer = setTimeout(settleLat, 60); });
slider.addEventListener("input", () => { clearTimeout(settleTimer); settleTimer = setTimeout(settleLat, 220); });

function nearestPlaceName(lat) {
  let name = "", best = 1e9;
  for (const b of cityBtns) { const d = Math.abs(parseFloat(b.dataset.lat) - lat); if (d < best) { best = d; name = b.dataset.name; } }
  return best < 1.4 ? name : `${lat.toFixed(1)}° North`;
}
cityBtns.forEach(btn => btn.addEventListener("click", () => {
  state.targetLat = parseFloat(btn.dataset.lat);
  state.place = btn.dataset.name;
  slider.value = state.targetLat;
  cityBtns.forEach(b => b.setAttribute("aria-pressed", b === btn ? "true" : "false"));
  if (REDUCE) { state.lat = state.targetLat; updateReadout(); state.needsFan = true; requestLoop(); settleLat(); }
  else { state.tweening = true; requestLoop(); }
}));

/* when latitude settles, re-derive the section diagrams */
function settleLat() {
  updateReadout();
  subscribers.forEach(fn => fn(state.lat));
}

/* ============================================================
   PLATE II — LENGTH OF DAY THROUGH THE YEAR
   ============================================================ */
const daylenSvg = document.getElementById("daylen-svg");
function buildDaylen(lat) {
  const W = 720, H = 440, pL = 64, pR = 24, pT = 34, pB = 52;
  const x = (N) => pL + (N - 1) / 364 * (W - pL - pR);
  const y = (h) => (H - pB) - (h / 24) * (H - pT - pB);
  let s = `<line x1="${pL}" y1="${y(0)}" x2="${W - pR}" y2="${y(0)}" class="axis-line"/>`;
  for (const h of [0, 6, 12, 18, 24]) {
    s += `<line x1="${pL}" y1="${y(h)}" x2="${W - pR}" y2="${y(h)}" class="hairline"/>`;
    s += `<text x="${pL - 8}" y="${y(h) + 4}" class="axis-num" text-anchor="end">${h}</text>`;
  }
  // month hinges
  const marks = [[EQUINOX, "Mar"], [SOLSTICE_S, "Jun"], [255, "Sep"], [SOLSTICE_W, "Dec"]];
  for (const [N, m] of marks) {
    s += `<line x1="${x(N)}" y1="${pT}" x2="${x(N)}" y2="${H - pB}" class="hairline"/>`;
    s += `<text x="${x(N)}" y="${H - pB + 20}" class="axis-num" text-anchor="middle">${m}</text>`;
  }
  // 24h / 0h ceiling & floor guides
  s += `<line x1="${pL}" y1="${y(24)}" x2="${W - pR}" y2="${y(24)}" class="hairline"/>`;
  // the curve
  let d = "";
  for (let N = 1; N <= 365; N++) {
    const h = dayLengthHours(lat, declination(N));
    d += (N === 1 ? "M" : "L") + x(N).toFixed(1) + " " + y(h).toFixed(1);
  }
  s += `<path d="${d}" class="draw" pathLength="1" fill="none" stroke="var(--vermillion)" stroke-width="2.4" stroke-linejoin="round"/>`;
  // solstice callout dots
  for (const N of [SOLSTICE_S, SOLSTICE_W]) {
    const h = dayLengthHours(lat, declination(N));
    s += `<circle cx="${x(N)}" cy="${y(h)}" r="3.5" fill="var(--ink)" class="fade"/>`;
    s += `<text x="${x(N)}" y="${y(h) - 10}" class="plot-serif fade" text-anchor="middle" font-size="15" font-style="italic">${fmtHM(h)}</text>`;
  }
  const dcMid = (pT + (H - pB)) / 2;
  s += `<text x="${pL - 44}" y="${dcMid}" class="axis-cap" text-anchor="middle" transform="rotate(-90 ${pL - 44} ${dcMid})">Hours of daylight</text>`;
  s += `<text x="${W - pR}" y="${pT - 12}" class="axis-cap" text-anchor="end">Length of day · one year</text>`;
  daylenSvg.innerHTML = s;
  // once the plate has had its scripted first reveal, later re-derivations
  // (latitude drags) should show fully drawn immediately, not silently
  // regenerate hidden — see the matching IntersectionObserver hook below.
  if (daylenSvg.dataset.revealed === "1") daylenSvg.querySelectorAll(".draw,.fade").forEach(p => p.classList.add("in"));
}

/* ============================================================
   PLATE III — TWILIGHT RIBBON (year × time-of-day, filled bands)
   ============================================================ */
const twiSvg = document.getElementById("twilight-svg");
function buildTwilight(lat) {
  const W = 1000, H = 480, pL = 44, pR = 16, pT = 22, pB = 40;
  const x = (N) => pL + (N - 1) / 364 * (W - pL - pR);
  const y = (h) => pT + (h / 24) * (H - pT - pB);   // 0h top, 24h bottom
  // widest band first so the narrower ones layer cleanly on top (nested reveal)
  const thresholds = [
    { alt: -18, col: "var(--steel-deep)" }, // astronomical (widest)
    { alt: -12, col: "var(--steel)" },      // nautical
    { alt: -6, col: "var(--gold)" },        // civil
    { alt: 0, col: "var(--paper-lit)" },    // daylight (narrowest, on top)
  ];
  // background = night
  let s = `<rect x="${pL}" y="${pT}" width="${W - pL - pR}" height="${H - pT - pB}" fill="var(--ink)"/>`;
  // For each threshold, fill the region between sunrise-side and sunset-side of that band.
  for (const th of thresholds) {
    let top = "";
    for (let N = 1; N <= 365; N++) {
      const r = hourAngleAt(lat, declination(N), th.alt);
      let rise;
      if (r.kind === "up") rise = 0.001;                          // whole day above
      else if (r.kind === "down") rise = 12;                      // never above (degenerate)
      else rise = 12 - r.H / 15;
      top += (N === 1 ? "M" : "L") + x(N).toFixed(1) + " " + y(rise).toFixed(2);
    }
    // build bottom edge (sunset side) reversed
    let botPath = "";
    for (let N = 365; N >= 1; N--) {
      const r = hourAngleAt(lat, declination(N), th.alt);
      let set;
      if (r.kind === "up") set = 23.999;
      else if (r.kind === "down") set = 12;
      else set = 12 + r.H / 15;
      botPath += "L" + x(N).toFixed(1) + " " + y(set).toFixed(2);
    }
    s += `<path d="${top}${botPath}Z" fill="${th.col}" class="ribbon-band" opacity="1"/>`;
  }
  // hour gridlines
  for (const h of [0, 4, 8, 12, 16, 20, 24]) {
    s += `<line x1="${pL}" y1="${y(h)}" x2="${W - pR}" y2="${y(h)}" stroke="rgba(245,239,226,.14)" stroke-width="1"/>`;
    s += `<text x="${pL - 7}" y="${y(h) + 4}" class="axis-num" fill="var(--hair-soft)" text-anchor="end">${String(h).padStart(2, "0")}</text>`;
  }
  // month ticks
  for (const [N, m] of [[EQUINOX, "Mar"], [SOLSTICE_S, "Jun"], [255, "Sep"], [SOLSTICE_W, "Dec"]]) {
    s += `<text x="${x(N)}" y="${H - pB + 22}" class="axis-num" fill="var(--hair-soft)" text-anchor="middle">${m}</text>`;
  }
  s += `<text x="${pL}" y="${pT - 7}" class="axis-cap" fill="var(--hair-soft)">Midnight → Noon → Midnight, across the year</text>`;
  twiSvg.innerHTML = s;
}

/* ============================================================
   PLATE IV — SHADOW LENGTH / GOLDEN HOUR (summer solstice)
   ============================================================ */
const shadowSvg = document.getElementById("shadow-svg");
const goldenNote = document.getElementById("golden-note");
function buildShadow(lat) {
  const W = 720, H = 460, pL = 60, pR = 24, pT = 34, pB = 52;
  const dec = declination(SOLSTICE_S);
  const half = hourAngleAt(lat, dec, 0).H;           // daylight half-angle
  const ms = half >= 179.99;
  const hA = ms ? 0 : 12 - half / 15, hB = ms ? 24 : 12 + half / 15;
  const CAP = 8;                                       // clamp shadow ratio
  const x = (hour) => pL + (hour - hA) / (hB - hA) * (W - pL - pR);
  const y = (L) => (H - pB) - (Math.min(L, CAP) / CAP) * (H - pT - pB);
  let s = "";
  // golden-hour amber band: altitude in (0,6]. Labels live in a fixed legend
  // beneath the plate (not inline) so they never collide with the curve at
  // low latitudes, where the band sits hard against the top-left corner.
  //
  // hourAngleAt's kind is relative to the threshold: "down" means the sun
  // never climbs above it (always golden or darker); "up" means the sun
  // never sinks to it (always brighter than golden). At the summer
  // solstice the sun's own altitude never drops to zero north of the
  // Arctic Circle, so as latitude climbs still further the midnight
  // minimum eventually rises back past six degrees — the golden hour
  // does not stretch to fill the day, it disappears.
  const gh = hourAngleAt(lat, dec, 6);
  if (gh.kind === "partial") {
    const gA = 12 - gh.H / 15, gB = 12 + gh.H / 15;
    // morning amber (hA..gA) and evening amber (gB..hB)
    s += `<rect x="${x(hA)}" y="${pT}" width="${x(gA) - x(hA)}" height="${H - pB - pT}" fill="var(--gold)" opacity="0.16"/>`;
    s += `<rect x="${x(gB)}" y="${pT}" width="${x(hB) - x(gB)}" height="${H - pB - pT}" fill="var(--gold)" opacity="0.16"/>`;
    goldenNote.textContent = "Golden hour — the two windows, morning and evening, when the sun rides at or below 6°.";
  } else if (gh.kind === "down") {
    // the sun never climbs above 6° all day: genuinely a golden day
    s += `<rect x="${pL}" y="${pT}" width="${W - pL - pR}" height="${H - pB - pT}" fill="var(--gold)" opacity="0.16"/>`;
    goldenNote.textContent = "A golden day — the sun never climbs past 6°, so gold lasts from rise to set.";
  } else {
    // the sun never sinks to 6°: past the golden-hour latitudes, no amber at all
    goldenNote.textContent = "No golden hour today — this far north the solstice sun never dips that low; it simply wheels overhead, always bright.";
  }
  // grid
  s += `<line x1="${pL}" y1="${H - pB}" x2="${W - pR}" y2="${H - pB}" class="axis-line"/>`;
  for (const L of [1, 2, 4, 8]) {
    s += `<line x1="${pL}" y1="${y(L)}" x2="${W - pR}" y2="${y(L)}" class="hairline"/>`;
    s += `<text x="${pL - 8}" y="${y(L) + 4}" class="axis-num" text-anchor="end">${L}×</text>`;
  }
  for (const hr of [6, 9, 12, 15, 18].filter(h => h >= hA - 0.5 && h <= hB + 0.5)) {
    s += `<line x1="${x(hr)}" y1="${pT}" x2="${x(hr)}" y2="${H - pB}" class="hairline"/>`;
    s += `<text x="${x(hr)}" y="${H - pB + 20}" class="axis-num" text-anchor="middle">${String(hr).padStart(2, "0")}</text>`;
  }
  // shadow curve L = cot(alt)
  let d = "";
  const N = 200;
  for (let i = 0; i <= N; i++) {
    const hour = lerp(hA + 0.001, hB - 0.001, i / N);
    const H2 = (hour - 12) * 15;
    const alt = altitude(lat, dec, H2);
    if (alt <= 0.05) continue;
    const L = 1 / Math.tan(alt * RAD);
    const X = x(hour), Y = y(L);
    d += (d ? "L" : "M") + X.toFixed(1) + " " + Y.toFixed(1);
  }
  s += `<path d="${d}" class="draw" pathLength="1" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round"/>`;
  // noon shadow readout
  const noonL = 1 / Math.tan(noonAltitude(lat, dec) * RAD);
  s += `<circle cx="${x(12)}" cy="${y(noonL)}" r="3.5" fill="var(--vermillion)" class="fade"/>`;
  s += `<text x="${x(12)}" y="${y(noonL) - 10}" class="plot-serif fade" text-anchor="middle" font-size="14" font-style="italic">noon ${noonL < CAP ? noonL.toFixed(2) + "×" : "—"}</text>`;
  const shMid = (pT + (H - pB)) / 2;
  s += `<text x="${pL - 42}" y="${shMid}" class="axis-cap" text-anchor="middle" transform="rotate(-90 ${pL - 42} ${shMid})">Shadow ÷ height</text>`;
  s += `<text x="${W - pR}" y="${pT - 12}" class="axis-cap" text-anchor="end">Summer solstice · shadow of a standing figure</text>`;
  shadowSvg.innerHTML = s;
  // see buildDaylen — keep the plate visible across re-derivations after its first reveal
  if (shadowSvg.dataset.revealed === "1") shadowSvg.querySelectorAll(".draw,.fade").forEach(p => p.classList.add("in"));
}

/* ============================================================
   PLATE V — THE ANALEMMA (self-tracing pen path)
   ============================================================ */
const anaSvg = document.getElementById("analemma-svg");
let anaPath = null, anaPen = null, anaLen = 0;
// tracks whether the pen has already finished its trace — a debounced
// window resize rebuilds the figure's geometry (buildAnalemma) at a new
// size, and without this the rebuild would reset the path to its
// undrawn state with nothing left to re-trigger the reveal (the
// IntersectionObserver already unobserved the plate after its first fire).
let anaRevealed = false;
function buildAnalemma() {
  const W = 560, H = 620, cx = W / 2, pT = 40, pB = 64;
  const lat = 40; // reference observer for the classic figure (fixed, aesthetic)
  const pts = [];
  for (let N = 1; N <= 365; N += 1) {
    const dec = declination(N);
    const eot = equationOfTime(N);            // minutes
    const H = eot / 4;                         // degrees of hour angle at clock-noon
    const alt = altitude(lat, dec, H);
    const az = azimuth(lat, dec, H, alt);      // ~180 ± small
    pts.push({ az, alt });
  }
  const azs = pts.map(p => p.az), alts = pts.map(p => p.alt);
  const aMin = Math.min(...azs), aMax = Math.max(...azs);
  const eMin = Math.min(...alts), eMax = Math.max(...alts);
  const spanA = (aMax - aMin) || 1;
  const x = (az) => cx + (az - (aMin + aMax) / 2) / spanA * (W * 0.5);
  const y = (alt) => (H - pB) - (alt - eMin) / ((eMax - eMin) || 1) * (H - pT - pB);
  let d = "";
  pts.forEach((p, i) => { d += (i ? "L" : "M") + x(p.az).toFixed(1) + " " + y(p.alt).toFixed(1); });
  d += "Z";
  // guide crosshair (mean sun)
  let s = `<line x1="${cx}" y1="${pT}" x2="${cx}" y2="${H - pB}" class="hairline"/>`;
  // month ticks along the figure
  const monthN = [1, 32, 60, 91, 121, 152, 172, 213, 244, 274, 305, 335];
  const monthAbbr = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  monthN.forEach((N, i) => {
    const dec = declination(N), eot = equationOfTime(N), H = eot / 4;
    const alt = altitude(lat, dec, H), az = azimuth(lat, dec, H, alt);
    const px = x(az), py = y(alt);
    const side = az > (aMin + aMax) / 2 ? 1 : -1;
    s += `<circle cx="${px}" cy="${py}" r="2.4" fill="var(--ink)"/>`;
    s += `<text x="${px + side * 9}" y="${py + 4}" class="axis-num" text-anchor="${side > 0 ? "start" : "end"}">${monthAbbr[i]}</text>`;
  });
  s += `<path id="ana-line" d="${d}" fill="none" stroke="var(--vermillion)" stroke-width="2" stroke-linejoin="round"/>`;
  s += `<circle id="ana-pen" r="4" fill="var(--ink)" stroke="var(--paper-lit)" stroke-width="1.5" opacity="0"/>`;
  s += `<text x="${cx}" y="${H - 10}" class="axis-cap" text-anchor="middle">Sun at clock-noon · declination × equation of time</text>`;
  s += `<text x="${cx}" y="${pT - 16}" class="plot-serif" text-anchor="middle" font-style="italic" font-size="15" fill="var(--ink-70)">June</text>`;
  s += `<text x="${cx}" y="${H - pB + 18}" class="plot-serif" text-anchor="middle" font-style="italic" font-size="15" fill="var(--ink-70)">December</text>`;
  anaSvg.innerHTML = s;
  anaPath = anaSvg.querySelector("#ana-line");
  anaPen = anaSvg.querySelector("#ana-pen");
  anaLen = anaPath.getTotalLength();
  anaPath.style.strokeDasharray = anaLen;
  anaPath.style.strokeDashoffset = (REDUCE || anaRevealed) ? 0 : anaLen;
  if (REDUCE || anaRevealed) { anaPen.setAttribute("opacity", "0"); }
}
function drawAnalemmaPen(p) {
  if (!anaPath) return;
  anaPath.style.strokeDashoffset = anaLen * (1 - p);
  const pt = anaPath.getPointAtLength(anaLen * p);
  anaPen.setAttribute("cx", pt.x); anaPen.setAttribute("cy", pt.y);
  anaPen.setAttribute("opacity", p >= 1 ? 0 : 1);
}

/* ============================================================
   REVEAL CHOREOGRAPHY (IntersectionObserver)
   ============================================================ */
function startFanReveal() {
  if (REDUCE) { state.reveal = 1; drawFan(); return; }
  state.reveal = 0; state.revealing = true; requestLoop();
}
const io = new IntersectionObserver((ents) => {
  for (const e of ents) {
    if (!e.isIntersecting) continue;
    const id = e.target.id;
    if (id === "atlas") { startFanReveal(); io.unobserve(e.target); }
    if (id === "twilight") { twiSvg.classList.add("in"); io.unobserve(e.target); }
    if (id === "longest") { daylenSvg.querySelectorAll(".draw,.fade").forEach(p => p.classList.add("in")); daylenSvg.dataset.revealed = "1"; io.unobserve(e.target); }
    if (id === "golden") { shadowSvg.querySelectorAll(".draw,.fade").forEach(p => p.classList.add("in")); shadowSvg.dataset.revealed = "1"; io.unobserve(e.target); }
    if (id === "analemma") {
      if (!REDUCE) { state.analemma = { progress: 0, active: true }; requestLoop(); }
      io.unobserve(e.target);
    }
  }
}, { threshold: 0.28 });

/* ============================================================
   INIT
   ============================================================ */
function init() {
  sizeCanvas();
  buildGrid();
  updateReadout();
  drawFan();
  buildDaylen(state.lat);
  buildTwilight(state.lat);
  buildShadow(state.lat);
  buildAnalemma();
  subscribers.push(buildDaylen, buildTwilight, buildShadow);

  ["atlas", "twilight", "longest", "golden", "analemma"].forEach(id => {
    const el = document.getElementById(id); if (el) io.observe(el);
  });

  let rz;
  window.addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => { sizeCanvas(); drawFan(); if (anaPath) buildAnalemma(); }, 160);
  }, { passive: true });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
// draw once fonts settle (numerals metrics)
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { sizeCanvas(); drawFan(); buildGrid(); });
