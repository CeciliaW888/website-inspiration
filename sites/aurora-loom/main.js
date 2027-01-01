/* ============================================================
   AURORA LOOM — main.js
   One rAF loop drives: WebGL2 aurora shader, canvas starfield,
   scroll-linked intensity, mouse bend, solar-wind throttle,
   SVG dials, and reveal-on-scroll.
   ============================================================ */

// `let`, not `const` — a change handler further down keeps this in sync if
// the user flips the OS-level setting mid-session, instead of freezing
// whatever was true at the instant the script first parsed.
let reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Touch/pen surfaces report no hover capability. The brief's mouse-bend
// interaction otherwise never fires for these visitors — a hover-only
// effect with no touch equivalent. Below, idle time on such devices drives
// the same uniform with a slow autonomous drift instead.
const noHover = window.matchMedia('(hover: none)').matches;
const DPR_CAP = 2;

/* ---------- shared animation state (uniforms) ---------- */
const state = {
  time: 0,
  mouseX: 0.5,        // target
  mouseY: 0.55,
  mx: 0.5,            // eased
  my: 0.55,
  wind: 0.46,         // 0..1 solar-wind throttle (slider default / 100)
  windEased: 0.46,
  intensity: 0.5,     // scroll-linked; eased
  intensityTarget: 0.5,
};

/* ============================================================
   1. AURORA — raw WebGL2 fragment shader
   ============================================================ */
const AuroraFX = (() => {
  const canvas = document.getElementById('aurora');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: false });
  let ok = !!gl;
  let contextLost = false;
  let program, vao, uniforms = {}, renderScale = 0.75;

  const VERT = `#version 300 es
  in vec2 a_pos;
  void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }`;

  const FRAG = `#version 300 es
  precision highp float;
  out vec4 fragColor;
  uniform vec2  u_res;
  uniform float u_time;
  uniform vec2  u_mouse;
  uniform float u_wind;
  uniform float u_intensity;

  // --- value noise + fbm ---
  float hash(vec2 p){
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f*f*(3.0-2.0*f);
    float a = hash(i);
    float b = hash(i + vec2(1.0,0.0));
    float c = hash(i + vec2(0.0,1.0));
    float d = hash(i + vec2(1.0,1.0));
    return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, amp = 0.5;
    mat2 m = mat2(1.6,1.2,-1.2,1.6);
    for(int i=0;i<5;i++){
      v += amp * noise(p);
      p = m * p;
      amp *= 0.5;
    }
    return v;
  }

  vec3 auroraColor(float h, float wind){
    vec3 green = vec3(0.24, 0.95, 0.58);
    vec3 teal  = vec3(0.30, 0.86, 0.86);
    vec3 viol  = vec3(0.62, 0.47, 1.00);
    // past half throttle the oxygen green gives way: violet feet, magenta body, crimson crown
    float storm = smoothstep(0.50, 0.96, wind);
    green = mix(green, vec3(0.50, 0.30, 1.00), storm);
    teal  = mix(teal,  vec3(0.95, 0.24, 0.86), storm);
    viol  = mix(viol,  vec3(1.00, 0.16, 0.36), storm);
    vec3 c = mix(green, teal, smoothstep(0.15, 0.55, h));
    c = mix(c, viol, smoothstep(0.5, 0.98, h) * (0.45 + 0.55*wind));
    return c;
  }

  void main(){
    vec2 uv = gl_FragCoord.xy / u_res;   // 0..1, y up
    float aspect = u_res.x / u_res.y;
    float t = u_time * 0.055;
    float wind = u_wind;

    // mouse bend: horizontal push that grows with height (curtains sway)
    float bend = (u_mouse.x - 0.5) * 0.28;

    // vertical presence of sky (aurora sits above the ridgeline)
    float sky = smoothstep(0.16, 0.42, uv.y);

    vec3 col = vec3(0.0);
    const int LAYERS = 4;
    for(int i=0;i<LAYERS;i++){
      float fi = float(i);
      float depth = fi / float(LAYERS - 1);   // 0..1 near->far

      // horizontal coordinate for this curtain, drifting + bending
      float drift = t * (0.10 + 0.05*fi);
      float x = uv.x * aspect + drift + bend * (0.5 + depth) * (uv.y);

      // base height of the curtain foot, undulating
      float base = 0.34 + 0.16*depth
                 + 0.13 * fbm(vec2(x*1.4, t*0.6 + fi*3.0));
      base += (fbm(vec2(x*3.2 + t*1.4, t*0.5)) - 0.5) * (0.06 + 0.16*wind);

      float h = uv.y;
      // curtain vertical envelope: bright at foot, fading toward crown
      float top = base + 0.30 + 0.28*wind + 0.05*depth;
      float band = smoothstep(base - 0.03, base + 0.02, h)
                 * (1.0 - smoothstep(base + 0.04, top, h));

      // vertical ray striations — sharper with wind
      float rayFreq = 26.0 + 70.0*wind + 10.0*depth;
      float rays = fbm(vec2(x*rayFreq, h*2.6 - t*(2.2 + 3.0*wind)));
      rays = 0.35 + 0.9*rays;
      band *= rays;

      // slow luminous flicker along the curtain
      band *= 0.5 + 0.7*fbm(vec2(x*2.2 - t*1.1, fi*5.0 + t*0.3));
      band = max(band, 0.0);
      band = pow(band, 1.35);

      // colour: local height within the curtain shifts hue up the ribbon,
      // plus a slow temporal breath so the whole sky cycles green->teal->violet
      float localH = clamp((h - base) / max(top - base, 0.001), 0.0, 1.0);
      float hueDrift = 0.11 * sin(t*0.12 + fi*1.3 + x*0.15);
      vec3 lc = auroraColor(clamp(localH*0.7 + depth*0.25 + hueDrift, 0.0, 1.0), wind);

      col += lc * band * (1.05 - 0.35*depth);
    }

    col *= sky;

    // faint diffuse ground-glow near the horizon
    float glow = exp(-abs(uv.y - 0.30) * 7.0) * 0.10;
    col += auroraColor(0.1, wind) * glow * sky;

    // scroll intensity + base brightness
    col *= (0.5 + u_intensity * 1.05) * (1.0 + 0.9 * smoothstep(0.5, 1.0, wind));

    // gentle tonemap to keep highlights silky, not clipped
    col = col / (col + vec3(0.85));
    col = pow(col, vec3(0.92));

    // luminance for screen-blend alpha
    float a = clamp(max(col.r, max(col.g, col.b)) * 1.1, 0.0, 1.0);
    fragColor = vec4(col, a);
  }`;

  function compile(type, src){
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
      console.warn('shader:', gl.getShaderInfoLog(s)); ok = false;
    }
    return s;
  }

  function init(){
    if(!ok) return;
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(program, 0, 'a_pos');
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program, gl.LINK_STATUS)){ ok = false; return; }

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    for(const n of ['u_res','u_time','u_mouse','u_wind','u_intensity']){
      uniforms[n] = gl.getUniformLocation(program, n);
    }
    gl.disable(gl.DEPTH_TEST);
  }

  function resize(){
    if(!ok) return;
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    const w = Math.max(1, Math.floor(window.innerWidth  * dpr * renderScale));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr * renderScale));
    if(canvas.width !== w || canvas.height !== h){
      canvas.width = w; canvas.height = h;
    }
  }

  function render(){
    if(!ok || contextLost) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniform2f(uniforms.u_res, canvas.width, canvas.height);
    gl.uniform1f(uniforms.u_time, state.time);
    gl.uniform2f(uniforms.u_mouse, state.mx, state.my);
    gl.uniform1f(uniforms.u_wind, state.windEased);
    gl.uniform1f(uniforms.u_intensity, state.intensity);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // WebGL contexts can be dropped without warning (mobile GPU pressure, tab
  // backgrounding). Without an explicit listener that calls preventDefault(),
  // browsers will NOT auto-restore the context — the sky would go dark
  // permanently until a full page reload. Handle both ends of that cycle.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    ok = !!gl;
    init();
    resize();
  }, false);

  init(); resize();
  return { get ok(){ return ok && !contextLost; }, resize, render, canvas };
})();

/* ============================================================
   2. STARFIELD — canvas 2D, parallax + shooting stars
   ============================================================ */
const Stars = (() => {
  const canvas = document.getElementById('stars');
  const ctx = canvas.getContext('2d');
  let stars = [], shooting = null, w = 0, h = 0, dpr = 1, scrollY = 0;
  let nextShoot = 3 + Math.random() * 6;
  let lastArea = 0;

  // Star count scales with viewport area with no upper bound — fine on a
  // laptop screen, but a 4K or ultrawide monitor (or a multi-monitor
  // `window.innerWidth` spanning both) can push this into the thousands,
  // each drawn with its own arc()+fill() every frame alongside the WebGL
  // aurora. Cap it so the sim stays bounded on very large or dense displays.
  const MAX_STARS = 900;
  function populate(){
    const count = Math.min(MAX_STARS, Math.round((w * h) / 5200));
    stars = [];
    for(let i=0;i<count;i++){
      const depth = Math.random();           // 0 far .. 1 near
      stars.push({
        x: Math.random() * w,
        y: Math.random() * h * 0.9,
        r: 0.3 + depth * 1.5,
        depth,
        base: 0.25 + Math.random() * 0.6,
        tw: Math.random() * Math.PI * 2,       // twinkle phase
        tws: 0.6 + Math.random() * 1.6,        // twinkle speed
        warm: Math.random() < 0.14,            // occasional sodium-tinted star
      });
    }
    lastArea = w * h;
  }

  function build(){
    dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Mobile browsers fire `resize` for trivial viewport changes (URL bar
    // show/hide while scrolling). Regenerating every star's position and
    // twinkle phase on those events reads as a visible "reshuffle" pop —
    // only repopulate when the viewport has actually changed meaningfully.
    const area = w * h;
    const delta = Math.abs(area - lastArea) / Math.max(area, 1);
    if(stars.length === 0 || delta > 0.12) populate();
  }

  function spawnShoot(){
    const fromLeft = Math.random() < 0.5;
    const y = Math.random() * h * 0.4;
    shooting = {
      x: fromLeft ? -40 : w + 40,
      y,
      vx: (fromLeft ? 1 : -1) * (7 + Math.random()*4),
      vy: 2 + Math.random()*2.2,
      life: 0, max: 42 + Math.random()*22,
    };
  }

  function render(dt){
    ctx.clearRect(0, 0, w, h);
    const t = state.time;
    for(const s of stars){
      // parallax: nearer stars drift more with scroll
      const py = s.y - scrollY * (0.02 + s.depth * 0.06);
      const yy = ((py % (h*1.1)) + h*1.1) % (h*1.1);
      if(yy > h + 4) continue;
      const tw = s.base * (0.55 + 0.45 * Math.sin(t * s.tws + s.tw));
      ctx.globalAlpha = Math.max(0, tw);
      ctx.fillStyle = s.warm ? '#ffcaa0' : '#dfe9ff';
      ctx.beginPath();
      ctx.arc(s.x, yy, s.r, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // shooting star scheduling
    if(!reduceMotion){
      nextShoot -= dt;
      if(!shooting && nextShoot <= 0){ spawnShoot(); nextShoot = 7 + Math.random()*11; }
      if(shooting){
        const sh = shooting;
        sh.life += dt * 60;
        sh.x += sh.vx; sh.y += sh.vy;
        const fade = 1 - sh.life / sh.max;
        if(fade <= 0 || sh.x < -60 || sh.x > w + 60){ shooting = null; }
        else {
          const tailX = sh.x - sh.vx * 6, tailY = sh.y - sh.vy * 6;
          const grad = ctx.createLinearGradient(sh.x, sh.y, tailX, tailY);
          grad.addColorStop(0, `rgba(230,240,255,${0.9*fade})`);
          grad.addColorStop(1, 'rgba(230,240,255,0)');
          ctx.strokeStyle = grad; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(tailX, tailY); ctx.stroke();
        }
      }
    }
  }

  build();
  return {
    render,
    resize: build,
    setScroll: (y) => { scrollY = y; },
  };
})();

/* ============================================================
   3. SVG DIALS — driven by solar-wind throttle
   ============================================================ */
const Dials = (() => {
  // read the palette from the CSS custom properties directly, so the dial's
  // colour thresholds can never silently drift from the values --emerald /
  // --teal / --violet / --violet-hot declare in style.css
  const rootStyle = getComputedStyle(document.documentElement);
  const cssVar = (name, fallback) => (rootStyle.getPropertyValue(name).trim() || fallback);
  const PAL = {
    emerald: cssVar('--emerald', 'oklch(0.82 0.19 165)'),
    teal: cssVar('--teal', '#58d6d0'),
    violet: cssVar('--violet', '#a98bff'),
    violetHot: cssVar('--violet-hot', '#c084ff'),
    ice: cssVar('--ice', '#7fd8ff'),
  };

  const els = {};
  document.querySelectorAll('.dial').forEach(d => {
    const key = d.dataset.dial;
    els[key] = {
      fill: d.querySelector('.dial__fill'),
      needle: d.querySelector('.dial__needle'),
      out: d.querySelector('[data-out]'),
      ticks: d.querySelector('.dial__ticks'),
    };
    // draw ticks (11 marks over a 270° sweep)
    const g = els[key].ticks;
    for(let i=0;i<=10;i++){
      const ang = (-135 + i*27) * Math.PI/180;
      const r1 = 68, r2 = i % 5 === 0 ? 58 : 63;
      const cx = 100, cy = 100;
      const line = document.createElementNS('http://www.w3.org/2000/svg','line');
      line.setAttribute('x1', cx + Math.sin(ang)*r1);
      line.setAttribute('y1', cy - Math.cos(ang)*r1);
      line.setAttribute('x2', cx + Math.sin(ang)*r2);
      line.setAttribute('y2', cy - Math.cos(ang)*r2);
      g.appendChild(line);
    }
  });

  // wind 0..1 -> raw readings, shared by the visual dials and the
  // screen-reader summary so the two can never drift out of sync
  function readings(wind){
    return {
      kp:    1.5 + wind * 7.5,   // 1.5 .. 9
      speed: 330 + wind * 520,   // 330 .. 850 km/s
      bz:    -1 - wind * 16,     // -1 .. -17 nT (southward)
    };
  }

  function update(wind){
    const { kp, speed, bz } = readings(wind);
    set('kp',   kp/9,               kp.toFixed(1),                         kpColor(kp));
    set('wind', (speed-300)/560,    Math.round(speed) + ' <em>km/s</em>',  PAL.ice);
    set('bz',   Math.min(1,-bz/18), bz.toFixed(1) + ' <em>nT</em>',        bzColor(bz));
  }

  // plain-text summary for the aria-live status region (throttle change)
  function describe(wind){
    const { kp, speed, bz } = readings(wind);
    return `Solar wind throttle at ${Math.round(wind * 100)} percent — `
      + `planetary K-index ${kp.toFixed(1)}, wind ${Math.round(speed)} kilometres `
      + `per second, interplanetary field Bz ${bz.toFixed(1)} nanotesla.`;
  }

  // toFixed() renders negatives with a plain ASCII hyphen; the markup this
  // replaces is hand-set with a true minus sign (−), so without this the
  // glyph would visibly change the instant the script takes over on load.
  function typeset(str){ return str.replace('-', '−'); }

  function set(key, frac, text, color){
    const e = els[key]; if(!e) return;
    frac = Math.max(0, Math.min(1, frac));
    // ring: 270° sweep -> dashoffset from 100 (empty) to 25 (full 75% of circle)
    e.fill.style.strokeDashoffset = String(100 - frac * 75);
    e.fill.style.stroke = color;
    e.fill.style.filter = `drop-shadow(0 0 6px ${color})`;
    // needle: -135° .. +135°
    const ang = -135 + frac * 270;
    e.needle.style.transform = `rotate(${ang}deg)`;
    if(e.out) e.out.innerHTML = typeset(text);
  }

  function kpColor(kp){
    if(kp < 4) return PAL.emerald;    // calm
    if(kp < 6) return PAL.teal;       // ice teal
    if(kp < 7.5) return PAL.violet;   // violet
    return PAL.violetHot;             // storm: the hottest violet, still on-palette
  }
  function bzColor(bz){ return bz < -10 ? PAL.violet : PAL.teal; }

  return { update, describe };
})();

/* ============================================================
   4. INTERACTIONS
   ============================================================ */
// mouse / touch bend
// Guarded by reduceMotion so a visitor who asks for reduced motion never
// gets curtains that keep swaying at the whim of wherever the pointer last
// sat — the target simply stops updating and the eased value in frame()
// settles to whatever it already was (0.5 at rest, since it never moved).
let lastPointerAt = -Infinity;
window.addEventListener('pointermove', (e) => {
  if(reduceMotion) return;
  state.mouseX = e.clientX / window.innerWidth;
  state.mouseY = 1 - e.clientY / window.innerHeight;
  lastPointerAt = state.time;
}, { passive: true });

// solar-wind throttle
const slider = document.getElementById('wind-slider');
const throttleLive = document.getElementById('throttle-live');
function applyWind(){
  state.wind = slider.value / 100;
  document.documentElement.style.setProperty('--storm', Math.max(0, (state.wind - 0.5) * 2).toFixed(2));
  Dials.update(state.wind);
}
slider.addEventListener('input', applyWind, { passive: true });
// Announce the reading on `change` (commits on release / after a keyboard
// step), not on every `input` tick — a live region firing on each pixel of
// drag would talk over itself and make the slider unusable with a screen
// reader. This is how sighted users already experience the "wow" moment
// (the whole sky answering the throttle); this is the parity version.
if(throttleLive){
  slider.addEventListener('change', () => {
    throttleLive.textContent = Dials.describe(state.wind);
  }, { passive: true });
}
applyWind();

// scroll-linked intensity: peaks when the observation deck fills the view
const deck = document.getElementById('deck');
function updateIntensity(){
  // Reduced motion: hold the sky at one calm, steady brightness and drop the
  // star parallax offset to zero — both are scroll-position-linked motion,
  // exactly the class of effect prefers-reduced-motion exists to suppress
  // (vestibular discomfort from content that shifts as the page scrolls).
  // This also skips the getBoundingClientRect() layout read entirely below,
  // so the reduced-motion path is strictly cheaper, not just calmer.
  if(reduceMotion){
    state.intensityTarget = 0.6;
    Stars.setScroll(0);
    return;
  }
  const vh = window.innerHeight;
  const rect = deck.getBoundingClientRect();
  // how centred is the deck (1 = centred in viewport)
  const centre = rect.top + rect.height/2;
  const dist = Math.abs(centre - vh/2) / vh;
  const nearDeck = Math.max(0, 1 - dist);         // 0..1
  // also a mild baseline rise as you scroll down the page at all
  const scrolled = Math.min(1, window.scrollY / (vh * 1.2));
  // wider gap between resting sky and the deck's peak so arriving there
  // reads as the sky visibly committing, not a gentle lift
  const eased = nearDeck * nearDeck * (3 - 2 * nearDeck); // smoothstep
  state.intensityTarget = 0.38 + eased * 0.66 + scrolled * 0.08;
  Stars.setScroll(window.scrollY);
}
// rAF-gate the scroll listener: fast trackpad/momentum scrolling can fire
// many 'scroll' events per animation frame, and updateIntensity() forces a
// layout read (getBoundingClientRect). Coalesce to at most once per frame.
let scrollTicking = false;
window.addEventListener('scroll', () => {
  if(scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(() => { updateIntensity(); scrollTicking = false; });
}, { passive: true });
updateIntensity();

/* ============================================================
   5. REVEAL ON SCROLL
   ============================================================ */
const revealables = document.querySelectorAll('.reveal, .reveal-up');
let revealIO = null;
if(reduceMotion){
  revealables.forEach(el => el.classList.add('in'));
} else {
  revealIO = new IntersectionObserver((entries) => {
    for(const en of entries){
      if(en.isIntersecting){ en.target.classList.add('in'); revealIO.unobserve(en.target); }
    }
  }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
  revealables.forEach(el => revealIO.observe(el));
}

// Live-sync with the OS-level setting instead of freezing whatever was true
// the instant this script first parsed — a visitor can turn reduced motion
// on or off mid-session (accessibility panels, OS quick settings) and the
// sky should honour the change immediately, not just on next reload.
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
  reduceMotion = e.matches;
  if(reduceMotion){
    // snap calm immediately rather than easing into it
    state.mouseX = state.mx = 0.5;
    state.mouseY = state.my = 0.55;
    state.intensity = state.intensityTarget = 0.6;
    if(revealIO){ revealIO.disconnect(); revealIO = null; }
    revealables.forEach(el => el.classList.add('in'));
  } else {
    // motion re-enabled mid-session: recompute the scroll-linked target
    // immediately instead of waiting for the next scroll event, so the sky
    // doesn't sit at the flat reduced-motion brightness until the visitor
    // happens to scroll.
    updateIntensity();
  }
});

/* ============================================================
   6. VISIBILITY — pause the whole loop when the tab is hidden
   ============================================================ */
// An earlier draft also watched `.sky` with an IntersectionObserver meant to
// pause rendering once it "scrolled offscreen". But `.sky` is `position:
// fixed; inset:0`, so its bounding rect always fully overlaps the viewport —
// isIntersecting would report true for the entire life of the page no
// matter how far the user scrolls. It looked like a real gate but never
// fired a second time. The one visibility signal that's actually meaningful
// for a fixed, full-bleed sky is Page Visibility: reset the frame clock so
// `dt` doesn't spike (and the aurora doesn't jump) when the tab regains
// focus after being backgrounded — the `frame()` loop below already skips
// all work while `document.hidden` is true.
document.addEventListener('visibilitychange', () => {
  if(!document.hidden){ last = performance.now(); }
});

/* ============================================================
   7. RESIZE (debounced)
   ============================================================ */
let rz;
function onResize(){
  clearTimeout(rz);
  rz = setTimeout(() => {
    AuroraFX.resize();
    Stars.resize();
    updateIntensity();
  }, 150);
}
window.addEventListener('resize', onResize, { passive: true });

// Dragging the window from a standard display to a Retina/HiDPI one (or
// changing OS display scaling) changes window.devicePixelRatio without
// firing a `resize` event — both canvases would silently keep rendering at
// the old backing resolution and look soft until the user happened to
// resize the window. matchMedia's `resolution` feature fires exactly when
// that ratio changes; re-arm it each time since a fired query stays matched
// at its original value.
function watchDPR(){
  const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  mq.addEventListener('change', () => { onResize(); watchDPR(); }, { once: true });
}
watchDPR();

/* ============================================================
   8. THE SINGLE rAF LOOP
   ============================================================ */
let last = performance.now();

function frame(now){
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if(!document.hidden){
    // advance time (reduced-motion: near-frozen, gentle breathing sky)
    state.time += reduceMotion ? dt * 0.05 : dt;

    // ease uniforms toward targets
    const k = 1 - Math.pow(0.001, dt);        // frame-rate independent smoothing

    // Touch equivalent for the mouse-bend interaction: on a no-hover surface
    // there is no ambient pointer position to read, so a visitor who never
    // touches the sky would otherwise never see the curtains bend at all.
    // After 2.5s of no touch activity, drive the same target with a slow
    // autonomous drift; any real touch-drag (pointermove) immediately takes
    // back over via lastPointerAt, so this never fights a deliberate touch.
    if(noHover && !reduceMotion && (state.time - lastPointerAt) > 2.5){
      state.mouseX = 0.5 + Math.sin(state.time * 0.12) * 0.32;
    }

    state.mx += (state.mouseX - state.mx) * k * 0.6;
    state.my += (state.mouseY - state.my) * k * 0.6;
    state.windEased += (state.wind - state.windEased) * k;
    state.intensity += (state.intensityTarget - state.intensity) * k * 0.8;

    if(AuroraFX.ok) AuroraFX.render();
    Stars.render(dt);
  }
  requestAnimationFrame(frame);
}

/* reduced-motion still gets a calm, near-static rendered sky (one pass) */
if(reduceMotion){
  // render a few frames so the sky isn't blank, then idle in the loop at slow time
  state.intensity = state.intensityTarget = 0.6;
}
AuroraFX.resize();
requestAnimationFrame(frame);
