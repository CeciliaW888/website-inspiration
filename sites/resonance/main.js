/* Resonance — a playable generative ambient instrument.
   Everything sounds and looks is synthesized: WebAudio graph for the music,
   a canvas interference-ring field for the picture. They are the same signal. */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ *
 * MOODS — sound + palette move together. Colours are RGB triplets
 * interpolated on switch; scales are pentatonic degree sets.
 * ------------------------------------------------------------------ */
const MOODS = {
  dawn: {
    bg: [250, 248, 243], bg2: [255, 255, 255], ink: [20, 18, 26], inkDim: [84, 80, 92],
    accent: [232, 30, 99], accent2: [0, 116, 217],
    rings: [[0, 158, 224], [255, 214, 0], [236, 28, 106], [255, 122, 0]],
    scale: [0, 2, 4, 7, 9], root: 57,      // A major pentatonic
    beat: 1.15, drift: 0.16, wind: 0.05, accentP: 0.24,
  },
  undertow: {
    bg: [226, 240, 236], bg2: [255, 255, 255], ink: [6, 32, 52], inkDim: [44, 76, 92],
    accent: [0, 92, 168], accent2: [0, 122, 110],
    rings: [[0, 92, 190], [0, 178, 152], [88, 64, 190], [120, 214, 70]],
    scale: [0, 3, 5, 7, 10], root: 50,     // D minor pentatonic
    beat: 0.9, drift: 0.24, wind: 0.09, accentP: 0.2,
  },
  garden: {
    bg: [255, 226, 74], bg2: [255, 246, 190], ink: [24, 20, 12], inkDim: [88, 72, 20],
    accent: [214, 40, 40], accent2: [24, 110, 60],
    rings: [[232, 52, 40], [24, 150, 84], [255, 132, 170], [40, 70, 180]],
    scale: [0, 2, 4, 7, 9], root: 60,      // C major pentatonic, sparse & bright
    beat: 0.72, drift: 0.3, wind: 0.045, accentP: 0.3,
  },
};

/* live, interpolated palette */
const P = JSON.parse(JSON.stringify(MOODS.dawn));
let currentMood = 'dawn';
let targetMood = 'dawn';
let moodMix = 1; // 0..1 progress toward targetMood

const rgb = (a) => `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})`;
const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('');
const lerp = (a, b, t) => a + (b - a) * t;
const lerpArr = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

const themeColorTag = document.getElementById('themeColor');
function applyCSSVars() {
  const s = document.documentElement.style;
  s.setProperty('--bg', rgb(P.bg));
  s.setProperty('--bg-2', rgb(P.bg2));
  s.setProperty('--ink', rgb(P.ink));
  s.setProperty('--ink-dim', rgb(P.inkDim));
  s.setProperty('--accent', rgb(P.accent));
  s.setProperty('--accent-2', rgb(P.accent2));
  // Browser chrome (mobile address bar) follows the same mood palette as
  // the page — the instrument's colour extends past the edge of the canvas.
  if (themeColorTag) themeColorTag.setAttribute('content', hex(P.bg));
}

/* ------------------------------------------------------------------ *
 * CANVAS FIELD
 * ------------------------------------------------------------------ */
const canvas = document.getElementById('field');
const ctx = canvas.getContext('2d', { alpha: false });
// offscreen ring layer + bloom buffers
const ring = document.createElement('canvas');
const rctx = ring.getContext('2d');
const bloom = document.createElement('canvas');
const bctx = bloom.getContext('2d');

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = Math.floor(window.innerWidth);
  H = Math.floor(window.innerHeight);
  canvas.width = ring.width = Math.floor(W * DPR);
  canvas.height = ring.height = Math.floor(H * DPR);
  canvas.style.width = ring.style.width = W + 'px';
  canvas.style.height = ring.style.height = H + 'px';
  bloom.width = Math.max(1, Math.floor(W * DPR / 4));
  bloom.height = Math.max(1, Math.floor(H * DPR / 4));
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  rctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (reduceMotion) drawStatic();
}
// rAF-coalesced: continuous window-resize (live drag on desktop, orientation
// change) can fire many times per second — coalesce to one resize per frame.
let resizeQueued = false;
function scheduleResize() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => { resizeQueued = false; resize(); });
}
window.addEventListener('resize', scheduleResize, { passive: true });

/* Each seeded note becomes a wave-packet of expanding crests. */
const waves = [];
const MAX_WAVES = 40;
function emitWave(x, y, colorIdx, strength) {
  waves.push({ x, y, t0: performance.now(), color: colorIdx, strength, born: performance.now() });
  if (waves.length > MAX_WAVES) waves.splice(0, waves.length - MAX_WAVES);
}

const SPEED = 74;        // px / second an outer crest travels
const LIFE = 6.5;        // seconds a wave lives
const WAVELEN = 26;      // px between crests
const CRESTS = 4;

let energy = 0;          // 0..1 drives bloom; from analyser when audible, else waves

/* A note is a disc of transparent ink with grooves cut into it. Inks multiply
   where they overlap, so a chord is a colour nobody mixed. */
function inkDisc(c, w, age) {
  const R = age * SPEED, k = age / LIFE, col = P.rings[w.color % P.rings.length];
  const a = Math.min(1, age * 5) * Math.pow(1 - k, 0.8) * (0.62 + 0.38 * w.strength);
  c.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${a.toFixed(3)})`;
  // grooves: rings alternate ink and bare paper, and the pattern travels outward with the sound
  const pitch = WAVELEN + w.color * 9; let r = R;
  c.beginPath();
  for (let n = 0; n < 9 && r > 0; n++) {
    const band = pitch * (0.80 - n * 0.055), inner = Math.max(0, r - band);
    c.moveTo(w.x + r, w.y); c.arc(w.x, w.y, r, 0, Math.PI * 2); if (inner > 0) { c.moveTo(w.x + inner, w.y); c.arc(w.x, w.y, inner, 0, Math.PI * 2, true); }
    r -= pitch;
  }
  c.fill();
  return a;
}
function renderField(now) {
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = rgb(P.bg); ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'multiply'; let sum = 0;
  for (let i = waves.length - 1; i >= 0; i--) { const age = (now - waves[i].t0) / 1000; if (age > LIFE) { waves.splice(i, 1); continue; } sum += inkDisc(ctx, waves[i], age); }
  ctx.globalCompositeOperation = 'source-over';
  energy += ((audioLive ? analyserEnergy() : Math.min(1, sum / 14)) - energy) * 0.08;
}
function drawStatic() { // reduced motion: one still print
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = rgb(P.bg); ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'multiply';
  [[0.62, 0.42, 0, 2.6], [0.78, 0.62, 2, 2.1], [0.86, 0.3, 1, 1.7], [0.55, 0.78, 3, 1.3]].forEach(([x, y, color, age]) => inkDisc(ctx, { x: x * W, y: y * H, color, strength: 1 }, age));
  ctx.globalCompositeOperation = 'source-over';
}

/* ------------------------------------------------------------------ *
 * WEBAUDIO — synthesis graph (built lazily on first play gesture)
 * ------------------------------------------------------------------ */
let AC = null;
let master, analyser, padBus, globalLP, reverbIn;
let windGain, windLFO;
let analyserData;
let audioLive = false;
let cutoff = 6000;        // Hz, swept by drag

function buildAudio() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  AC = new Ctor();

  master = AC.createGain();
  master.gain.value = 0.0;

  analyser = AC.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.82;
  analyserData = new Uint8Array(analyser.frequencyBinCount);

  master.connect(analyser);
  analyser.connect(AC.destination);

  // global lowpass shared by the whole pad — this is what drag sweeps
  globalLP = AC.createBiquadFilter();
  globalLP.type = 'lowpass';
  globalLP.frequency.value = cutoff;
  globalLP.Q.value = 0.7;
  globalLP.connect(master);

  padBus = AC.createGain();
  padBus.gain.value = 0.9;
  padBus.connect(globalLP);

  // ---- Feedback-delay-network faux reverb ----
  reverbIn = AC.createGain();
  reverbIn.gain.value = 0.5;
  const reverbOut = AC.createGain();
  reverbOut.gain.value = 0.62;
  reverbOut.connect(master);
  const times = [0.113, 0.127, 0.149, 0.167];
  for (const t of times) {
    const d = AC.createDelay(1.0);
    d.delayTime.value = t;
    const fb = AC.createGain();
    fb.gain.value = 0.74;
    const damp = AC.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 3200;
    reverbIn.connect(d);
    d.connect(damp);
    damp.connect(fb);
    fb.connect(d);          // regenerating loop
    d.connect(reverbOut);
  }
  padBus.connect(reverbIn); // pad feeds the tail

  // ---- Wind: filtered noise ----
  const noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const noise = AC.createBufferSource();
  noise.buffer = noiseBuf;
  noise.loop = true;
  const windBP = AC.createBiquadFilter();
  windBP.type = 'bandpass';
  windBP.frequency.value = 520;
  windBP.Q.value = 0.6;
  windGain = AC.createGain();
  windGain.gain.value = MOODS[currentMood].wind;
  noise.connect(windBP);
  windBP.connect(windGain);
  windGain.connect(reverbIn);
  windGain.connect(master);
  windLFO = AC.createOscillator();
  windLFO.type = 'sine';
  windLFO.frequency.value = 0.05;
  const windLFODepth = AC.createGain();
  windLFODepth.gain.value = 320;
  windLFO.connect(windLFODepth);
  windLFODepth.connect(windBP.frequency);
  noise.start();
  windLFO.start();
}

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

/* Play a single pad note: detuned oscillators, slow bell-like envelope. */
function playNote(midi, timbre, velocity) {
  if (!AC) return;
  const t = AC.currentTime;
  const freq = midiToFreq(midi);
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  const peak = 0.09 * velocity;
  const atk = 0.6 + Math.random() * 0.5;
  const rel = 3.4 + Math.random() * 2.6;
  g.gain.exponentialRampToValueAtTime(peak, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + atk + rel);

  // per-note tone shaping from timbre (0 dark .. 1 bright)
  const tone = AC.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 500 + timbre * 5200;
  tone.Q.value = 0.5;
  g.connect(tone);
  tone.connect(padBus);

  const types = ['sine', 'triangle'];
  const detunes = [-6, 6, 0];
  const partials = timbre > 0.6 ? 3 : 2;
  const dur = atk + rel + 0.1;
  for (let i = 0; i < partials; i++) {
    const o = AC.createOscillator();
    o.type = types[i % types.length];
    o.frequency.value = freq * (i === 2 ? 2 : 1); // faint octave on bright notes
    o.detune.value = detunes[i];
    o.connect(g);
    o.start(t);
    o.stop(t + dur);
  }
  // Oscillators auto-release once stopped, but the gain/filter pair stays
  // wired into the live graph (padBus → globalLP → master are permanent)
  // until explicitly disconnected. Left running Eno-style for an hour, an
  // untended session fires thousands of notes — without this the node graph
  // grows without bound. Sweep each note's nodes out once its envelope ends.
  setTimeout(() => { g.disconnect(); tone.disconnect(); }, dur * 1000 + 50);
}

function analyserEnergy() {
  if (!analyser) return 0;
  analyser.getByteFrequencyData(analyserData);
  let s = 0;
  for (let i = 0; i < analyserData.length; i++) s += analyserData[i];
  return Math.min(1, (s / analyserData.length) / 120);
}

/* ------------------------------------------------------------------ *
 * SEQUENCER — weighted random walk on pentatonic degrees. Runs
 * visually at all times; produces sound only once audio is live.
 * ------------------------------------------------------------------ */
let degIdx = 6;               // index into an expanded scale ladder
let nextBeat = 0;
let started = performance.now();

function scaleLadder(mood) {
  // three octaves of the pentatonic set as absolute MIDI notes
  const out = [];
  for (let oct = -1; oct <= 2; oct++)
    for (const d of mood.scale) out.push(mood.root + oct * 12 + d);
  return out.sort((a, b) => a - b);
}
let ladder = scaleLadder(MOODS.dawn);

function stepWalk(mood) {
  // small steps favoured; occasional leap; gentle pull toward centre
  const r = Math.random();
  let step;
  if (r < 0.34) step = 0;
  else if (r < 0.7) step = Math.random() < 0.5 ? 1 : -1;
  else if (r < 0.9) step = Math.random() < 0.5 ? 2 : -2;
  else step = Math.random() < 0.5 ? 3 : -3;
  degIdx += step;
  const centre = ladder.length / 2;
  degIdx += (centre - degIdx) * 0.05;
  degIdx = Math.max(0, Math.min(ladder.length - 1, Math.round(degIdx)));
  return ladder[degIdx];
}

function sequencerTick(now) {
  if (now < nextBeat) return;
  const mood = MOODS[targetMood];
  const midi = stepWalk(mood);
  const isAccent = Math.random() < mood.accentP;

  // map note → field position: pitch → x, register/timbre → y
  const pitchN = (degIdx / (ladder.length - 1));      // 0..1 low→high
  const x = W * (0.12 + pitchN * 0.76);
  const timbre = isAccent ? 0.85 : 0.35 + Math.random() * 0.4;
  const y = H * (0.16 + (1 - timbre) * 0.68);
  const colorIdx = isAccent ? 2 + (Math.random() < 0.5 ? 0 : 1) : (Math.random() < 0.5 ? 0 : 1);
  const strength = isAccent ? 1.0 : 0.62 + Math.random() * 0.28;

  emitWave(x, y, colorIdx, strength);
  if (audioLive) playNote(midi, timbre, isAccent ? 1.0 : 0.75);

  // tempo with organic drift
  const drift = 1 + (Math.random() - 0.5) * 2 * mood.drift;
  nextBeat = now + mood.beat * 1000 * drift;
}

/* ------------------------------------------------------------------ *
 * MOOD MORPH
 * ------------------------------------------------------------------ */
function setMood(name) {
  if (!MOODS[name] || name === targetMood) return;
  currentMood = targetMood;   // snapshot start = current live P
  targetMood = name;
  moodMix = 0;
  ladder = scaleLadder(MOODS[name]);
  if (AC && windGain) {
    windGain.gain.setTargetAtTime(MOODS[name].wind, AC.currentTime, 1.2);
  }
  document.querySelectorAll('.mood').forEach((b) => {
    const active = b.dataset.mood === name;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  });
}

function morphPalette() {
  if (moodMix >= 1) return;
  moodMix = Math.min(1, moodMix + 0.012);
  const t = moodMix < 0.5 ? 2 * moodMix * moodMix : 1 - Math.pow(-2 * moodMix + 2, 2) / 2;
  const a = MOODS[currentMood], b = MOODS[targetMood];
  P.bg = lerpArr(a.bg, b.bg, t);
  P.bg2 = lerpArr(a.bg2, b.bg2, t);
  P.ink = lerpArr(a.ink, b.ink, t);
  P.inkDim = lerpArr(a.inkDim, b.inkDim, t);
  P.accent = lerpArr(a.accent, b.accent, t);
  P.accent2 = lerpArr(a.accent2, b.accent2, t);
  for (let i = 0; i < P.rings.length; i++) P.rings[i] = lerpArr(a.rings[i], b.rings[i], t);
  applyCSSVars();
  document.body.style.background = rgb(P.bg);
}

/* ------------------------------------------------------------------ *
 * MAIN LOOP — one rAF, paused when hidden
 * ------------------------------------------------------------------ */
let raf = 0;
let running = false;
function frame() {
  const now = performance.now();
  morphPalette();
  sequencerTick(now);
  renderField(now);
  raf = requestAnimationFrame(frame);
}
function start() {
  if (running || reduceMotion) return;
  running = true;
  started = performance.now();
  nextBeat = performance.now() + 400;
  raf = requestAnimationFrame(frame);
}
function stop() { running = false; cancelAnimationFrame(raf); }

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
  else if (!reduceMotion) start();
});

/* ------------------------------------------------------------------ *
 * INTERACTION
 * ------------------------------------------------------------------ */
const veil = document.getElementById('veil');
const playBtn = document.getElementById('play');
const hud = document.getElementById('hud');
const hint = document.getElementById('hint');
const cutoffRead = document.getElementById('cutoffRead');
const stateTag = document.getElementById('stateTag');

function go() {
  if (!AC) {
    buildAudio();
  }
  if (AC.state === 'suspended') AC.resume().catch(() => {});
  master.gain.cancelScheduledValues(AC.currentTime);
  master.gain.setTargetAtTime(0.5, AC.currentTime, 1.4);
  audioLive = true;
  veil.classList.add('is-hidden');
  // Swap which panel is reachable by keyboard/AT: the veil fades out but a
  // focus-visible Play button left tabbable would strand keyboard users on
  // an invisible control. `inert` removes both focusability and hit-testing;
  // aria-hidden backs it up for browsers that don't yet support inert.
  veil.setAttribute('inert', '');
  veil.setAttribute('aria-hidden', 'true');
  hud.removeAttribute('inert');
  hud.setAttribute('aria-hidden', 'false');
  hud.classList.add('is-live');
  stateTag.textContent = 'sounding';
}
playBtn.addEventListener('click', go);

// x → pitch, y → timbre mapping for taps
function seedAt(px, py) {
  const pitchN = Math.max(0, Math.min(1, (px / W - 0.12) / 0.76));
  const idx = Math.round(pitchN * (ladder.length - 1));
  degIdx = idx;
  const midi = ladder[idx];
  const timbre = Math.max(0, Math.min(1, 1 - (py / H - 0.16) / 0.68));
  const colorIdx = timbre > 0.6 ? 2 : (Math.random() < 0.5 ? 0 : 1);
  emitWave(px, py, colorIdx, 0.95);
  if (audioLive) playNote(midi, timbre, 0.95);
}

let lastReadoutWrite = 0;
function setCutoff(norm) {
  // norm 0(top)→1(bottom) maps to bright→dark, exponential
  const c = 260 * Math.pow(9000 / 260, 1 - norm);
  cutoff = c;
  if (globalLP) globalLP.frequency.setTargetAtTime(c, AC.currentTime, 0.05);
  // High-frequency pointer hardware (touch digitizers, 120Hz+ trackpads) can
  // fire pointermove far faster than the eye reads text — throttle the DOM
  // write to ~20fps so a fast sweep doesn't hammer layout/paint with text
  // updates. The audio param above still updates every event for feel.
  const now = performance.now();
  if (now - lastReadoutWrite < 50) return;
  lastReadoutWrite = now;
  cutoffRead.textContent = 'cutoff ' + (c >= 1000 ? (c / 1000).toFixed(1) + 'k' : Math.round(c));
}

let down = false, moved = false, startX = 0, startY = 0;
function pointerXY(e) {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
canvas.addEventListener('pointerdown', (e) => {
  down = true; moved = false;
  [startX, startY] = pointerXY(e);
  canvas.setPointerCapture?.(e.pointerId);
}, { passive: true });
canvas.addEventListener('pointermove', (e) => {
  if (!down) return;
  const [x, y] = pointerXY(e);
  if (Math.hypot(x - startX, y - startY) > 12) {
    moved = true;
    if (hint) hint.textContent = 'sweeping filter';
    setCutoff(Math.max(0, Math.min(1, y / H)));
  }
}, { passive: true });
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  down = false;
  const [x, y] = pointerXY(e);
  if (!moved) seedAt(x, y);
  else if (hint) hint.textContent = 'tap to seed · drag to sweep the filter';
}, { passive: true });
canvas.addEventListener('pointercancel', () => { down = false; }, { passive: true });

document.querySelectorAll('.mood').forEach((b) =>
  b.addEventListener('click', () => setMood(b.dataset.mood)));

// keyboard: space seeds a centred note once live (accessibility nicety)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement === document.body) {
    e.preventDefault();
    seedAt(W * (0.3 + Math.random() * 0.4), H * (0.3 + Math.random() * 0.4));
  }
});

/* ------------------------------------------------------------------ *
 * BOOT
 * ------------------------------------------------------------------ */
resize();
applyCSSVars();
document.body.style.background = rgb(P.bg);

if (reduceMotion) {
  // resize() already painted the calm still above; the reduced-motion path
  // just needs Play to still work (audio only, no loop, no auto-generation).
} else {
  // seed a gentle opening gesture so the field is alive before Play —
  // kept clear of the headline's safe zone (left ~55% of the field) so
  // the first rings never land squarely on top of the type.
  for (let i = 0; i < 5; i++) {
    setTimeout(() => emitWave(
      W * (0.52 + Math.random() * 0.4),
      H * (0.2 + Math.random() * 0.6),
      i % P.rings.length, 0.6 + Math.random() * 0.3), i * 520);
  }
  start();
}
