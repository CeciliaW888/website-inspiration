/* ============================================================
   NEON DISTRICT — city builder + camera rig
   Every structure below becomes real DOM. Open the inspector.
   ============================================================ */

const scene = document.getElementById('world');
const stage = document.getElementById('stage');
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduce = motionQuery.matches;

/* ---------- tiny DOM helper ---------- */
function el(tag, cls, style){
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (style) n.setAttribute('style', style);
  return n;
}

/* ---------- window skin for a wall ---------- */
function addWindows(face, w, h, accent){
  const win = el('div', 'windows');
  win.style.setProperty('--wcol', (6 + Math.floor(w / 26)) + 'px');
  win.style.setProperty('--wrow', (10 + Math.floor(h / 22)) + 'px');
  face.appendChild(win);
  // scatter a few living, switching windows
  const cols = Math.max(2, Math.floor(w / 26));
  const rows = Math.max(2, Math.floor(h / 30));
  const lit = Math.min(14, Math.round(cols * rows * 0.14));
  for (let i = 0; i < lit; i++){
    const c = 1 + Math.floor(Math.random() * (cols - 1));
    const r = 1 + Math.floor(Math.random() * (rows - 1));
    const win2 = el('div', 'win');
    win2.style.left = (10 + (c / cols) * 80) + '%';
    win2.style.top  = (8 + (r / rows) * 82) + '%';
    win2.style.setProperty('--wc', Math.random() < 0.72 ? 'var(--amber)' : accent);
    win2.style.setProperty('--wt', (5 + Math.random() * 7).toFixed(2) + 's');
    win2.style.setProperty('--wd', (-Math.random() * 8).toFixed(2) + 's');
    face.appendChild(win2);
  }
}

/* ---------- one cuboid building ---------- */
function makeBuilding(b){
  const node = el('div', 'building');
  node.style.setProperty('--x', b.x + 'px');
  node.style.setProperty('--y', b.y + 'px');
  node.style.setProperty('--w', b.w + 'px');
  node.style.setProperty('--d', b.d + 'px');
  node.style.setProperty('--h', b.h + 'px');
  const accent = b.accent || 'var(--cyan)';
  node.style.setProperty('--accent', accent);

  // faces: [class, width, height, shade]
  const faces = [
    ['f-top roof', b.w, b.d, 0],
    ['f-n wall',   b.w, b.h, 0.00],
    ['f-s wall',   b.w, b.h, 0.16],
    ['f-e wall',   b.d, b.h, 0.30],
    ['f-w wall',   b.d, b.h, 0.10],
  ];
  const faceMap = {};
  for (const [cls, fw, fh, shade] of faces){
    const f = el('div', 'face ' + cls);
    f.style.width = fw + 'px';
    f.style.height = fh + 'px';
    if (shade) f.style.setProperty('--shade', shade);
    if (cls.includes('wall')) addWindows(f, fw, fh, accent);
    node.appendChild(f);
    faceMap[cls.split(' ')[0]] = f;
  }

  // neon signage laid onto named faces
  (b.signs || []).forEach(s => {
    const face = faceMap[s.face] || faceMap['f-n'];
    const g = el('div', 'sign ' + (s.cls || 'cy'));
    g.textContent = s.t;
    if ((s.cls || '').includes('jp')) g.lang = 'ja'; // signage set in Japanese script reads correctly to screen readers
    g.style.left = s.left; g.style.top = s.top;
    if (s.size) g.style.fontSize = s.size;
    if (s.ft) g.style.setProperty('--ft', s.ft);
    g.style.setProperty('--fd', (-Math.random() * 5).toFixed(2) + 's');
    face.appendChild(g);
  });

  // mounted illuminated signboards — a boxed neon plate carrying a JP shop
  // name over a Latin subtitle, both scripts glowing, flickering as one
  (b.boards || []).forEach(s => {
    const face = faceMap[s.face] || faceMap['f-n'];
    const bd = el('div', 'signboard ' + (s.cls || 'cy'));
    bd.style.left = s.left; bd.style.top = s.top;
    if (s.w) bd.style.width = s.w;
    if (s.sz) bd.style.setProperty('--sz', s.sz);
    if (s.ft) bd.style.setProperty('--ft', s.ft);
    bd.style.setProperty('--fd', (-Math.random() * 5).toFixed(2) + 's');
    const jp = el('span', 'jp'); jp.lang = 'ja'; jp.textContent = s.jp;
    const lat = el('span', 'lat'); lat.textContent = s.lat;
    bd.appendChild(jp); bd.appendChild(lat);
    face.appendChild(bd);
  });

  // optional neon outline box
  (b.tubes || []).forEach(t => {
    const face = faceMap[t.face] || faceMap['f-n'];
    const tube = el('div', 'tube ' + (t.cls || ''));
    tube.style.cssText += `left:${t.left};top:${t.top};width:${t.w};height:${t.h};`;
    // gated on t.gc (the value actually being written), not t.cls (an
    // unrelated modifier class with no matching CSS rule for tubes) — the
    // old condition happened to work only because every CITY entry pairs
    // them, but it would silently drop the glow colour for any future tube
    // that supplied gc without cls.
    if (t.gc) tube.style.setProperty('--gc', t.gc);
    face.appendChild(tube);
  });

  // billboard content panel
  if (b.billboard){
    const face = faceMap[b.billboard.face] || faceMap['f-n'];
    const bb = el('div', 'billboard face-content');
    bb.style.cssText = `position:absolute;left:${b.billboard.left};top:${b.billboard.top};width:${b.billboard.w};height:${b.billboard.h};`;
    bb.style.setProperty('--gc', b.billboard.gc || 'var(--cyan)');
    bb.innerHTML = b.billboard.html;
    face.appendChild(bb);
  }

  // rooftop warning beacon on the tallest towers
  if (b.h >= 400){
    const beacon = el('div', 'beacon');
    beacon.style.setProperty('--bd', (-Math.random() * 3.2).toFixed(2) + 's');
    node.appendChild(beacon);
  }

  // hover stall card (billboards toward camera) — also reachable by
  // keyboard focus and by tap on touch devices, see the click handler below
  if (b.stall){
    const card = el('div', 'stall');
    card.innerHTML =
      `<div class="no">Stall ${b.stall.no}</div>` +
      `<div class="nm" lang="ja">${b.stall.nm}</div>` +
      `<div class="dish">${b.stall.dish}</div>` +
      `<div class="meta"><span>${b.stall.price}</span><span>${b.stall.hours}</span></div>`;
    node.appendChild(card);
    node.tabIndex = 0;
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', `${b.stall.nm} — ${b.stall.dish}`);
    node.classList.add('has-stall');
  }

  return node;
}

/* ---------- the district plan ----------
   x,y are street-grid offsets; the train loop occupies the centre. */
const CITY = [
  { x:-250, y:-250, w:150, d:150, h:430, accent:'var(--pink)',
    signs:[
      { t:'新宿', face:'f-e', cls:'jp pk vert', left:'12%', top:'8%', size:'40px' },
      { t:'ELECTRIC', face:'f-e', cls:'cy', left:'48%', top:'20%', size:'15px' },
      { t:'GARDEN', face:'f-e', cls:'cy', left:'48%', top:'30%', size:'15px' },
    ],
    boards:[ { face:'f-n', cls:'am', jp:'串焼', lat:'Yakitori', left:'14%', top:'42%', sz:'26px', ft:'4.5s' } ],
    stall:{ no:'01', nm:'電気庭 · Electric Garden', dish:'Charcoal yakitori & yuzu highballs under the tracks.', price:'¥1,200', hours:'18–04' } },

  { x:-70, y:-280, w:120, d:120, h:300, accent:'var(--cyan)',
    signs:[
      { t:'寿司', face:'f-s', cls:'jp cy', left:'20%', top:'12%', size:'34px' },
      { t:'24H', face:'f-s', cls:'am', left:'30%', top:'44%', size:'22px', ft:'3.5s' },
    ],
    tubes:[ { face:'f-s', cls:'cy', gc:'var(--cyan)', left:'16%', top:'8%', w:'64%', h:'56%' } ],
    stall:{ no:'02', nm:'回転 寿司 光', dish:'Conveyor sushi, 39 plates, cheapest at dawn.', price:'¥110/皿', hours:'00–24' } },

  { x:120, y:-250, w:140, d:140, h:520, accent:'var(--amber)',
    signs:[
      { t:'KIRIN', face:'f-w', cls:'am', left:'22%', top:'14%', size:'30px' },
      { t:'月', face:'f-w', cls:'jp pk', left:'38%', top:'34%', size:'48px' },
    ],
    boards:[ { face:'f-s', cls:'am', jp:'麦酒', lat:'Beer Hall', left:'18%', top:'20%', sz:'28px', ft:'5.5s' } ],
    billboard:{ face:'f-w', left:'12%', top:'55%', w:'76%', h:'34%', gc:'var(--amber)',
      html:`<div class="kicker"><span lang="ja">夜市案内</span> · NIGHT MARKET</div>
            <h3>The 4am<br>Guide</h3>
            <p>Fourteen stalls, one raised loop line, and a district that only wakes after the last train that <span class="em">isn’t</span> ours.</p>` } },

  { x:280, y:-70, w:120, d:120, h:360, accent:'var(--pink)',
    signs:[
      { t:'ラーメン', face:'f-w', cls:'jp pk vert', left:'14%', top:'6%', size:'30px' },
      { t:'味噌', face:'f-w', cls:'jp am vert', left:'58%', top:'10%', size:'26px' },
    ],
    stall:{ no:'05', nm:'味噌 ラーメン 轟', dish:'Twelve-hour tonkotsu-miso. Extra back-fat is free after 2am.', price:'¥980', hours:'19–05' } },

  { x:250, y:150, w:150, d:150, h:280, accent:'var(--cyan)',
    signs:[
      { t:'カラオケ', face:'f-n', cls:'jp cy', left:'12%', top:'16%', size:'26px' },
      { t:'BOX', face:'f-n', cls:'pk', left:'40%', top:'42%', size:'30px' },
    ],
    tubes:[ { face:'f-n', cls:'pk', gc:'var(--pink)', left:'8%', top:'10%', w:'80%', h:'62%' } ],
    boards:[ { face:'f-e', cls:'cy', jp:'歌声', lat:'All Night', left:'16%', top:'30%', sz:'26px', ft:'4.8s' } ],
    stall:{ no:'08', nm:'カラオケ BOX 星', dish:'Soundproof rooms, ¥300 nomihodai, curfew optional.', price:'¥300/30m', hours:'17–05' } },

  { x:60, y:280, w:130, d:130, h:410, accent:'var(--amber)',
    signs:[
      { t:'横丁', face:'f-n', cls:'jp am', left:'22%', top:'10%', size:'40px' },
      { t:'ALLEY', face:'f-n', cls:'cy', left:'26%', top:'46%', size:'18px' },
    ],
    billboard:{ face:'f-n', left:'12%', top:'58%', w:'76%', h:'32%', gc:'var(--pink)',
      html:`<div class="kicker"><span lang="ja">屋台横丁</span> · STALL ALLEY</div>
            <h3>Follow the<br>amber</h3>
            <p>If a lantern is <span class="em">lit</span>, there’s a seat. If it flickers, there’s a story.</p>` } },

  { x:-140, y:250, w:120, d:120, h:330, accent:'var(--pink)',
    signs:[
      { t:'BAR', face:'f-e', cls:'pk', left:'26%', top:'20%', size:'34px' },
      { t:'深夜', face:'f-e', cls:'jp cy', left:'22%', top:'52%', size:'26px' },
    ],
    boards:[ { face:'f-n', cls:'pk', jp:'酒場', lat:'Late Bar', left:'18%', top:'34%', sz:'26px', ft:'6s' } ],
    stall:{ no:'11', nm:'深夜 BAR 溶', dish:'Six seats, one bartender, a menu he refuses to write down.', price:'¥1,500', hours:'21–06' } },

  { x:-290, y:60, w:130, d:130, h:470, accent:'var(--cyan)',
    signs:[
      { t:'銀行', face:'f-s', cls:'jp cy vert', left:'16%', top:'6%', size:'28px' },
      { t:'TOWER', face:'f-s', cls:'am', left:'44%', top:'16%', size:'16px' },
    ],
    boards:[ { face:'f-e', cls:'cy', jp:'展望', lat:'Sky Deck', left:'16%', top:'30%', sz:'26px', ft:'5.2s' } ],
    stall:{ no:'13', nm:'タワー 展望', dish:'Rooftop vending machines with a view of the whole loop.', price:'¥160', hours:'24h' } },

  /* smaller infill blocks — no cards, just texture */
  { x:-140, y:-90, w:90, d:90, h:180, accent:'var(--cyan)',
    signs:[ { t:'湯', face:'f-e', cls:'jp pk', left:'28%', top:'26%', size:'30px', ft:'4s' } ] },
  { x:150, y:40, w:100, d:100, h:210, accent:'var(--amber)',
    /* a money-changer's LED strip, not a gas tube — it holds steady while
       every neon sign around it stutters, the one light in the block that
       doesn't flicker */
    signs:[ { t:'両替', face:'f-w', cls:'jp am steady', left:'20%', top:'30%', size:'22px' } ] },
  { x:-40, y:120, w:90, d:90, h:150, accent:'var(--pink)',
    signs:[ { t:'煙草', face:'f-n', cls:'jp cy', left:'20%', top:'32%', size:'20px' } ] },
  { x:40, y:-110, w:80, d:80, h:170, accent:'var(--cyan)' },
];

/* ---------- build the block ---------- */
const frag = document.createDocumentFragment();
CITY.forEach(b => frag.appendChild(makeBuilding(b)));

// rail loop + train
const rail = el('div', 'rail');
frag.appendChild(rail);

// support pylons standing at the loop corners, street to track
[[-300,-300],[300,-300],[300,300],[-300,300]].forEach(([px,py]) => {
  const pylon = el('div', 'pylon');
  pylon.style.setProperty('--px', px + 'px');
  pylon.style.setProperty('--py', py + 'px');
  pylon.appendChild(el('div', 'i'));
  pylon.appendChild(el('div', 'i cross'));
  frag.appendChild(pylon);
});

const train = el('div', 'train');
const CARS = 4;
for (let i = 0; i < CARS; i++){
  const car = el('div', 'car' + (i === 0 ? ' head' : ''));
  car.style.transform = `translateX(${(i - (CARS - 1) / 2) * 104}px)`;
  const parts = [
    ['cf c-top', 96, 34], ['cf c-n', 96, 30], ['cf c-s', 96, 30],
    ['cf c-e', 34, 30], ['cf c-w', 34, 30],
  ];
  parts.forEach(([cls, cw, ch]) => {
    const p = el('div', cls);
    p.style.width = cw + 'px'; p.style.height = ch + 'px';
    car.appendChild(p);
  });
  train.appendChild(car);
}
frag.appendChild(train);
scene.appendChild(frag);

/* ============================================================
   CAMERA RIG — drag to orbit, scroll to zoom, gentle auto-drift
   All state funnels into ONE rAF loop.
   ============================================================ */
const state = {
  orbit: 32,      // current degrees
  target: 32,     // drag target
  vel: 0,         // inertia
  dragging: false,
  lastX: 0,
  moved: 0,
  auto: 0.045,    // idle drift speed (deg/frame)
  zoom: 1,
  pan: 0,
  pitch: 54,      // camera tilt: 54deg rooftop overview -> 83deg street level
  running: true,
};

/* the CSS side of prefers-reduced-motion (the @media block in style.css)
   already re-evaluates live, so tube flicker/train/rain/etc. stop the
   instant the OS setting flips. But `reduce` above is only read once at
   load, and it alone decides whether the idle orbit auto-drifts — so
   without this listener, toggling the preference mid-session (routine
   during QA) would calm every CSS effect but leave the camera quietly
   drifting. Zeroing state.auto live closes that gap for the direction
   that actually matters for accessibility: turning motion off.  */
motionQuery.addEventListener('change', (e) => {
  if (e.matches) state.auto = 0;
});

/* drag to orbit */
function onDown(e){
  state.dragging = true;
  state.vel = 0;
  state.moved = 0;
  state.lastX = (e.touches ? e.touches[0].clientX : e.clientX);
  stage.classList.add('dragging');
}
function onMove(e){
  if (!state.dragging) return;
  const x = (e.touches ? e.touches[0].clientX : e.clientX);
  const dx = x - state.lastX;
  state.lastX = x;
  state.moved += Math.abs(dx);
  state.target += dx * 0.28;
  state.vel = dx * 0.28;
}
function onUp(){
  state.dragging = false;
  stage.classList.remove('dragging');
}
/* Pointer Events already fire for touch input on every current browser, so
   binding both pointer* and touch* listeners double-processes every drag —
   two onMove calls per physical move (harmless-looking since the second
   dx collapses to 0, but it's duplicated work every event and a real
   footgun the moment either handler grows more logic). Touch listeners
   are only a fallback for the rare engine with no PointerEvent support. */
stage.addEventListener('pointerdown', onDown, { passive: true });
window.addEventListener('pointermove', onMove, { passive: true });
window.addEventListener('pointerup', onUp, { passive: true });
if (!window.PointerEvent){
  stage.addEventListener('touchstart', onDown, { passive: true });
  window.addEventListener('touchmove', onMove, { passive: true });
  window.addEventListener('touchend', onUp, { passive: true });
}

/* tap a tower to reveal its stall on touch devices (hover doesn't exist
   there); guarded by drag distance so orbiting the block doesn't also
   flip a stall card open when the drag ends over a building */
scene.addEventListener('click', (e) => {
  if (state.moved > 6) return;
  const b = e.target.closest('.has-stall');
  if (!b) return;
  const wasActive = b.classList.contains('active');
  scene.querySelectorAll('.building.active').forEach(n => n.classList.remove('active'));
  if (!wasActive) b.classList.add('active');
});

/* scroll to zoom between rooftop overview and street level.
   Where the browser supports it, --zoom/--pan are handed to a native
   animation-timeline: scroll() (see style.css .camera.scroll-driven) so the
   plunge tracks the scrollbar with zero JS on the compositor; the rAF lerp
   below then only needs to keep --zoom/--pan in sync for the reveal at the
   very end of the track (the colophon) and remains the sole driver anywhere
   the feature is unsupported. */
const camera = document.querySelector('.camera');
const nativeScrollCamera = !reduce && typeof CSS !== 'undefined' &&
  CSS.supports && CSS.supports('animation-timeline', 'scroll()');
if (nativeScrollCamera) camera.classList.add('scroll-driven');

/* the scroll bound (document height minus viewport height) only changes on
   resize/orientation change, never on scroll itself — so it's computed once
   and cached, and the scroll handler that runs on every wheel/touch tick
   stays a cheap arithmetic read instead of forcing a layout every time. */
let maxScroll = 0;
function computeMaxScroll(){
  maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}
let scrollN = 0;
function readScroll(){
  scrollN = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
}
computeMaxScroll();
readScroll();
window.addEventListener('scroll', readScroll, { passive: true });

let resizeQueued = false;
window.addEventListener('resize', () => {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    computeMaxScroll();
    readScroll();
  });
}, { passive: true });

/* pause when the stage scrolls fully offscreen */
let visible = true;
if ('IntersectionObserver' in window){
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
  }, { threshold: 0.01 }).observe(stage);
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

function frame(){
  if (!state.running) return;
  if (!document.hidden && visible){
    // orbit: idle drift, drag target, inertial glide
    if (state.dragging){
      state.orbit = lerp(state.orbit, state.target, 0.18);
    } else {
      state.target += state.vel;
      state.vel *= 0.94;                 // friction
      if (Math.abs(state.vel) < 0.02) state.vel = 0;
      state.target += state.auto;        // never fully still
      state.orbit = lerp(state.orbit, state.target, 0.12);
    }

    const root = document.documentElement.style;
    root.setProperty('--orbit', state.orbit.toFixed(2) + 'deg');

    if (!nativeScrollCamera){
      // scroll 0 (rooftop overview, side faces already lit) -> 1 (street-level
      // plunge: camera tilts toward the horizontal so the towers loom and
      // their rooftops ride up overhead)
      const pitch = lerp(54, 83, easeInOut(scrollN));
      const z = lerp(0.72, 1.5, easeInOut(scrollN));
      const pan = lerp(30, 160, scrollN);
      state.pitch = lerp(state.pitch, pitch, 0.1);
      state.zoom = lerp(state.zoom, z, 0.1);
      state.pan = lerp(state.pan, pan, 0.1);
      root.setProperty('--pitch', state.pitch.toFixed(2) + 'deg');
      root.setProperty('--zoom', state.zoom.toFixed(3));
      root.setProperty('--pan', state.pan.toFixed(1) + 'px');
    }
  }
  requestAnimationFrame(frame);
}
function easeInOut(t){ return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

if (reduce){
  // considered calm fallback: a fixed, well-composed vantage — pitched to
  // show lit side faces, not a top-down slab view — with no drift or plunge
  document.documentElement.style.setProperty('--orbit', '30deg');
  document.documentElement.style.setProperty('--pitch', '58deg');
  document.documentElement.style.setProperty('--zoom', '0.74');
  document.documentElement.style.setProperty('--pan', '20px');
  // still allow drag orbit (user-initiated), but no auto loop
  state.auto = 0;
  (function calmFrame(){
    if (!document.hidden && visible && (state.dragging || Math.abs(state.vel) > 0.02)){
      state.target += state.vel; state.vel *= 0.9;
      state.orbit = lerp(state.orbit, state.target, 0.2);
      document.documentElement.style.setProperty('--orbit', state.orbit.toFixed(2) + 'deg');
    }
    requestAnimationFrame(calmFrame);
  })();
} else {
  requestAnimationFrame(frame);
}

/* live building count for the badge */
const countEl = document.getElementById('domcount');
if (countEl){
  const n = document.querySelectorAll('#world *').length;
  countEl.textContent = n.toLocaleString();
}
