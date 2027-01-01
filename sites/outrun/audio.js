/* audio.js — three synthesised stations.
   Nothing is sampled: every kick, hat, bass note and arp is an oscillator
   or a burst of noise shaped by an envelope, scheduled a beat ahead of
   the clock so the sequencer never stutters. */

const A4 = 440;
const freq = (m) => A4 * Math.pow(2, (m - 69) / 12);

/* chord roots in semitones from the station key, one per bar */
const STATIONS = [
  {
    name: 'Neon Horizon', bpm: 118, key: 33, drive: 1,
    prog: [0, -4, 3, -2],
    bass: [0, null, 0, null, 12, null, 0, null, 0, null, 7, null, 0, null, 12, null],
    arp: [0, 7, 12, 15, 19, 15, 12, 7],
    arpEvery: 2, kick: [0, 4, 8, 12], snare: [4, 12], hat: 2, openHat: [14],
    pad: false, cut: 1500, arpGain: 0.09,
  },
  {
    name: 'Chrome Boulevard', bpm: 92, key: 31, drive: 0.6,
    prog: [0, 5, -3, 2],
    bass: [0, null, null, null, null, null, 7, null, 0, null, null, null, 12, null, null, null],
    arp: [12, 19, 24, 19],
    arpEvery: 4, kick: [0, 8], snare: [8], hat: 4, openHat: [],
    pad: true, cut: 900, arpGain: 0.055,
  },
  {
    name: 'Magnetic Coast', bpm: 138, key: 35, drive: 1.3,
    prog: [0, 0, -5, 3],
    bass: [0, 0, null, 0, 12, null, 0, 0, null, 0, 7, null, 0, 12, null, 7],
    arp: [0, 12, 7, 15, 12, 19, 15, 24],
    arpEvery: 1, kick: [0, 3, 6, 8, 12], snare: [4, 12], hat: 1, openHat: [7, 15],
    pad: false, cut: 2200, arpGain: 0.075,
  },
];

export function createRadio() {
  const powerBtn = document.getElementById('power');
  const knob = document.getElementById('knob-rot');
  const vu = document.getElementById('vu');
  const stnBtns = Array.from(document.querySelectorAll('.stn'));
  const vg = vu ? vu.getContext('2d') : null;

  let ctx = null, master = null, analyser = null, bus = null, lp = null, noise = null;
  let on = false, station = 0, step = 0, nextTime = 0, freqData = null;
  let drive = 0, driving = false;

  /* the meter's backing store was fixed at its markup attributes (176x40)
     regardless of device pixel ratio, so it read soft on retina screens —
     size it to the element's real display size, capped like every other
     canvas on the page. Resize only happens on layout change, not per frame. */
  if (vu) {
    const sizeVU = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round((vu.clientWidth || 176) * dpr));
      const h = Math.max(1, Math.round((vu.clientHeight || 40) * dpr));
      if (w !== vu.width || h !== vu.height) { vu.width = w; vu.height = h; paintVU(); }
    };
    if ('ResizeObserver' in window) new ResizeObserver(sizeVU).observe(vu);
    else addEventListener('resize', sizeVU, { passive: true });
    sizeVU();
  }

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.0001;

    lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = STATIONS[station].cut;
    lp.Q.value = 0.6;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;

    analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.72;
    freqData = new Uint8Array(analyser.frequencyBinCount);

    bus = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 60 / STATIONS[station].bpm * 0.75;
    const fb = ctx.createGain(); fb.gain.value = 0.34;
    const wet = ctx.createGain(); wet.gain.value = 0.32;
    delay.connect(fb); fb.connect(delay); delay.connect(wet);

    bus.connect(lp); wet.connect(lp);
    lp.connect(comp); comp.connect(master);
    master.connect(analyser); master.connect(ctx.destination);

    const len = Math.floor(ctx.sampleRate * 0.6);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    build.delay = delay;
    return true;
  }

  function env(node, t, peak, atk, dec) {
    node.gain.cancelScheduledValues(t);
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + atk);
    node.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
  }

  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    env(g, t, 0.85, 0.004, 0.16);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + 0.25);
  }

  function snare(t) {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.9;
    const g = ctx.createGain();
    env(g, t, 0.26, 0.003, 0.13);
    s.connect(bp); bp.connect(g); g.connect(bus);
    s.start(t); s.stop(t + 0.2);
  }

  function hat(t, open) {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 8200;
    const g = ctx.createGain();
    env(g, t, open ? 0.10 : 0.055, 0.002, open ? 0.18 : 0.035);
    s.connect(hp); hp.connect(g); g.connect(bus);
    s.start(t); s.stop(t + 0.3);
  }

  function bassNote(t, m, dur) {
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = 7;
    f.frequency.setValueAtTime(320, t);
    f.frequency.exponentialRampToValueAtTime(950, t + 0.05);
    f.frequency.exponentialRampToValueAtTime(280, t + dur);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq(m);
      o.detune.value = det;
      o.connect(f);
      o.start(t); o.stop(t + dur + 0.05);
    }
    env(g, t, 0.30, 0.008, dur);
    f.connect(g); g.connect(bus);
  }

  function lead(t, m, dur, gain) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq(m);
    env(g, t, gain, 0.006, dur);
    o.connect(g); g.connect(bus); g.connect(build.delay);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function pad(t, root, dur) {
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 850; f.Q.value = 0.7;
    for (const iv of [0, 3, 7, 10]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq(root + iv + 12);
      o.detune.value = (Math.random() - 0.5) * 12;
      o.connect(f);
      o.start(t); o.stop(t + dur + 0.1);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g); g.connect(bus);
  }

  function playStep(i, t) {
    const S = STATIONS[station];
    const bar = (i >> 4) & 3;
    const s16 = i & 15;
    const root = S.key + S.prog[bar];

    if (S.kick.indexOf(s16) >= 0) kick(t);
    if (S.snare.indexOf(s16) >= 0) snare(t);
    if (s16 % S.hat === 0) hat(t, S.openHat.indexOf(s16) >= 0);

    const b = S.bass[s16];
    if (b !== null && b !== undefined) bassNote(t, root + b, 60 / S.bpm / 4 * 1.6);

    if (i % S.arpEvery === 0) {
      const n = S.arp[(i / S.arpEvery | 0) % S.arp.length];
      lead(t, root + n + 12, 60 / S.bpm / 4 * 1.2, S.arpGain);
    }
    if (S.pad && s16 === 0) pad(t, root, 60 / S.bpm * 4 * 0.95);
  }

  function schedule() {
    if (!on || !ctx || ctx.state !== 'running') return;
    const S = STATIONS[station];
    const spb = 60 / S.bpm / 4;
    const now = ctx.currentTime;
    if (nextTime < now) nextTime = now + 0.06;
    while (nextTime < now + 0.16) {
      playStep(step, nextTime);
      nextTime += spb;
      step = (step + 1) & 63;
    }
  }

  /* ---------- meter ---------- */

  function paintVU() {
    if (!vg || !vu.width) return;
    const w = vu.width, h = vu.height;
    vg.clearRect(0, 0, w, h);
    const bars = 14, gap = 2;
    const bw = (w - gap * (bars - 1)) / bars;
    for (let i = 0; i < bars; i++) {
      let v = 0.04;
      if (on && analyser) {
        analyser.getByteFrequencyData(freqData);
        const k = Math.min(freqData.length - 1, 1 + Math.floor(Math.pow(i / bars, 1.7) * (freqData.length - 2)));
        v = Math.max(0.04, freqData[k] / 255);
      }
      const bh = Math.max(2, v * h);
      vg.fillStyle = on
        ? (v > 0.72 ? '#fff8e6' : v > 0.38 ? '#ffd34d' : '#fff8e6')
        : 'rgba(255,248,230,.3)';
      vg.fillRect(i * (bw + gap), h - bh, bw, bh);
    }
  }

  /* ---------- ui ---------- */

  function setStation(i, restart) {
    station = i;
    stnBtns.forEach((b, k) => {
      b.classList.toggle('is-on', k === i);
      b.setAttribute('aria-checked', k === i ? 'true' : 'false');
    });
    if (knob) knob.style.transform = `rotate(${(i - 1) * 42}deg)`;
    if (ctx && on) {
      lp.frequency.setTargetAtTime(STATIONS[i].cut, ctx.currentTime, 0.1);
      build.delay.delayTime.setTargetAtTime(60 / STATIONS[i].bpm * 0.75, ctx.currentTime, 0.2);
      if (restart) { step = 0; nextTime = ctx.currentTime + 0.05; }
    }
  }

  function power(next) {
    if (next && !ctx && !build()) return;
    on = next;
    if (powerBtn) powerBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (!ctx) return;
    if (on) {
      if (ctx.state === 'suspended') ctx.resume();
      step = 0; nextTime = ctx.currentTime + 0.08;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.6);
    } else {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
      master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    }
  }

  if (powerBtn) powerBtn.addEventListener('click', () => power(!on));
  stnBtns.forEach((b) => b.addEventListener('click', () => {
    setStation(Number(b.dataset.stn) || 0, true);
    if (!on) power(true);
  }));

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); }
    else if (on && ctx.state === 'suspended') { ctx.resume(); nextTime = ctx.currentTime + 0.08; }
  });

  setStation(0, false);
  paintVU();

  let vuAcc = 0;
  return {
    setDrive(pct, isDriving) { drive = pct; driving = isDriving; },
    update(t, dt) {
      schedule();
      if (on && ctx) {
        /* the faster you go, the brighter the radio gets */
        const base = STATIONS[station].cut;
        const target = base * (1 + (driving ? drive * 0.85 : 0));
        lp.frequency.setTargetAtTime(Math.min(11000, target), ctx.currentTime, 0.25);
      }
      vuAcc += dt;
      if (vuAcc > 0.05) { vuAcc = 0; paintVU(); }
    },
  };
}
