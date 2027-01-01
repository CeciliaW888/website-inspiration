import { MODELS, sequence, at, flat, plan, pose, sheet, carry } from './fold.js';

const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------- papers: [ground, figure, pattern] ------------------------------
const PAPERS = { hero: ['#263c8f', '#f4f0e6', 0], dog: ['#e0852b', '#fff0cf', 1], cup: ['#fff3e2', '#d7263d', 2], kabuto: ['#c8202f', '#ffd45c', 3], yours: ['#ff5d4d', '#ffe9c9', 0] };
const YOURS = [['#ff5d4d', '#ffe9c9', 0], ['#ffc933', '#1c2455', 1], ['#9fd8c3', '#123c34', 2], ['#f7a1c4', '#c8202f', 3]];

// ---------- a very small renderer ------------------------------------------
const canvas = $('#paper'), gl = canvas.getContext('webgl2', { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true });
const VS = `#version 300 es
in vec3 a; in vec2 uv; in vec3 n; in vec2 m; uniform mat3 R; uniform vec4 P; uniform vec3 J; out vec2 u; out vec3 N; out vec2 M;
void main(){ vec3 p=R*a; N=R*n; u=uv; M=m; if(J.z>0.){ p.xy+=J.xy; }
  float w=1.-p.z*.16; gl_Position=vec4((p.xy*P.z/w)*vec2(1.,P.w)+P.xy, -p.z*.2, 1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 u; in vec3 N; in vec2 M; out vec4 o; uniform vec3 A,B,K; uniform int pat; uniform float mode;
float ln(float d,float w){ float f=fwidth(d); return 1.-smoothstep(w-f,w+f,abs(d)); }
float waves(vec2 p){ p*=4.; float best=0.; for(int k=2;k>=0;k--){ float y=floor(p.y*2.)+float(k); } 
  float r=0.; for(int k=-1;k<=2;k++){ float row=floor(p.y*2.)-float(k)+1.; vec2 c=vec2(floor(p.x+ (mod(row,2.)>.5?.5:0.))+(mod(row,2.)>.5?0.:.5), row*.5-.5); float d=length(p-c); if(d<.5){ float f=fwidth(d); r=0.; for(int j=1;j<=3;j++) r=max(r,1.-smoothstep(.028-f,.028+f,abs(d-.16*float(j)))); } } return r; }
float hemp(vec2 p){ p=p*3.4; p=vec2(p.x+p.y*.0,p.y); const vec2 s=vec2(1.,1.7320508); vec2 a=mod(p,s)-s*.5, b=mod(p-s*.5,s)-s*.5; vec2 g=dot(a,a)<dot(b,b)?a:b; float an=atan(g.y,g.x), r=length(g); float q=mod(an+.5235988,1.0471976)-.5235988; vec2 h=vec2(cos(q),abs(sin(q)))*r;
  float d=min(abs(h.y),min(abs(h.x-.5),abs(dot(h-vec2(.3333,0.),vec2(-.8660,.5))))); d=min(d,abs(dot(h,vec2(.5,-.8660)))); return ln(d,.014); }
float dots(vec2 p){ p*=5.; vec2 c=fract(p+vec2(floor(p.y)*.5,0.))-.5; float d=length(c),f=fwidth(p.x); return 1.-smoothstep(.24-f,.24+f,d); }
float scales(vec2 p){ p*=4.; vec2 c=fract(p); float x=c.y-abs(c.x-.5)*2.; float f=fwidth(x); return smoothstep(-f,f,-x+0.0)*1.; }
void main(){ if(mode>.5){ o=vec4(K*mode,1.)*0.; o=vec4(0.,0.,0.,mode-1.); return; }
  bool front=M.x>.5; float g=pat==0?waves(u):pat==1?hemp(u):pat==2?dots(u):scales(u);
  vec3 c=front?mix(A,B,g):vec3(.985,.965,.925); if(M.x>1.5) c=vec3(.11,.09,.12); else if(!front) c=mix(c,A,.035);
  vec3 n=normalize(N); if(n.z<0.) n=-n; float l=dot(n,normalize(vec3(-.45,.6,.9))); c*=mix(.58,1.04,smoothstep(.0,.92,l)); c*=1.-M.y*.05;
  o=vec4(c,1.); }`;
let pr, U = {}, buf;
function glInit() {
  pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(h)); gl.attachShader(pr, h); }
  ['a', 'uv', 'n', 'm'].forEach((x, i) => gl.bindAttribLocation(pr, i, x)); gl.linkProgram(pr); gl.useProgram(pr);
  for (const k of ['R', 'P', 'J', 'A', 'B', 'K', 'pat', 'mode']) U[k] = gl.getUniformLocation(pr, k);
  buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); [[3, 0], [2, 12], [3, 20], [2, 32]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); });
}
const DPR = Math.min(2, devicePixelRatio || 1);
function resize() { canvas.width = Math.round(canvas.clientWidth * DPR); canvas.height = Math.round(canvas.clientHeight * DPR); }

function draw(faces, rect, paper, o = {}) {
  const W = canvas.clientWidth, H = canvas.clientHeight, sc = Math.min(rect.width, rect.height) * (o.scale || .33), tx = o.tiltX ?? -.34, tz = o.turn || 0, ty = o.tiltY || 0;
  const cz = Math.cos(tz), sz = Math.sin(tz), cx = Math.cos(tx), sx = Math.sin(tx), cy = Math.cos(ty), sy = Math.sin(ty);
  // Rx * Ry * Rz, column-major
  const r = [[cy * cz, -cy * sz, sy], [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy], [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]];
  gl.uniformMatrix3fv(U.R, false, [r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]]);
  const c = o.center || [0, 0]; const mid = [r[0][0] * c[0] + r[0][1] * c[1], r[1][0] * c[0] + r[1][1] * c[1]], k = 2 * sc / W;
  gl.uniform4f(U.P, (rect.left + rect.width / 2) / W * 2 - 1 - mid[0] * k, 1 - (rect.top + rect.height / 2) / H * 2 - mid[1] * k * W / H, k, W / H);
  gl.uniform3fv(U.A, hex(paper[0])); gl.uniform3fv(U.B, hex(paper[1])); gl.uniform1i(U.pat, paper[2]);
  const F = faces.map((f) => ({ f, z: f.q.reduce((s, p) => s + p[2], 0) / f.q.length })).sort((a, b) => a.z - b.z), zm = F.length, data = [], runs = [];
  for (const [i, { f }] of F.entries()) {
    const q = f.q, e1 = q[1].map((v, j) => v - q[0][j]), e2 = q[2].map((v, j) => v - q[0][j]); let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
    // which side faces the viewer: start from 'up', flip once the leaf has turned past the edge-on
    const nz = r[2][0] * n[0] + r[2][1] * n[1] + r[2][2] * n[2], w = Math.sign((f.p[1][0] - f.p[0][0]) * (f.p[2][1] - f.p[0][1]) - (f.p[1][1] - f.p[0][1]) * (f.p[2][0] - f.p[0][0])) || 1;
    const front = (nz * w > 0) === f.up, s0 = data.length / 10, sh = 1 - i / zm;
    for (let j = 1; j < q.length - 1; j++) for (const v of [0, j, j + 1]) data.push(...q[v], ...f.uv[v], ...n, f.ink ? 2 : front ? 1 : 0, sh);
    runs.push([s0, data.length / 10 - s0]);
  }
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
  // table shadow: soft because it is drawn from many slightly different lamps
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const lamps = 32; for (let i = 0; i < lamps; i++) { const a = i * 2.4, d = .036 * Math.sqrt(i); gl.clear(gl.STENCIL_BUFFER_BIT); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.uniform1f(U.mode, 1.0125); gl.uniform3f(U.J, .07 + Math.cos(a) * d, -.10 + Math.sin(a) * d, 1); gl.drawArrays(gl.TRIANGLES, 0, data.length / 10); }
  gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
  for (const [s, n] of runs) {
    // each layer drops a narrow shadow on the ones beneath before it is drawn itself
    gl.depthMask(false); gl.uniform1f(U.mode, 1.045); for (let i = 0; i < 6; i++) { const a = i * 1.047; gl.uniform3f(U.J, .012 + Math.cos(a) * .014, -.018 + Math.sin(a) * .014, 1); gl.drawArrays(gl.TRIANGLES, s, n); }
    gl.depthMask(true); gl.uniform1f(U.mode, 0); gl.uniform3f(U.J, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, s, n);
  }
}
const bounds = (faces) => { let a = 9, b = -9, c = 9, d = -9; for (const f of faces) for (const p of f.p) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); } return [(a + b) / 2, (c + d) / 2, Math.max(b - a, d - c)]; };

// ---------- scrolled models ------------------------------------------------
const seqs = Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, sequence(m.folds)]));
const makes = $$('.make').map((el) => {
  const key = el.querySelector('.slot').dataset.model, folds = MODELS[key].folds; el.style.setProperty('--n', folds.length);
  const ol = el.querySelector('.steps'); ol.innerHTML = folds.map((f) => `<li>${f.say}</li>`).join('');
  return { el, key, slot: el.querySelector('.slot'), li: [...ol.children], n: folds.length, x: 0, cam: null };
});
const heroSlot = $('.hero .slot'); let heroT = reduced ? 99 : -.6;

function camera(m, faces, k) { const b = bounds(faces), s = clamp(1.16 / Math.max(b[2], 1.2), .34, .58); if (!m.cam) m.cam = [b[0], b[1], s]; m.cam = m.cam.map((v, i) => v + ([b[0], b[1], s][i] - v) * k); return { center: [m.cam[0], m.cam[1]], scale: m.cam[2] }; }

// the finished dog opens its eyes
function eyes(f, k) { for (const s of [-1, 1]) { const q = Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 6.2832; return [s * .27 + Math.cos(a) * .062, -.44 + Math.sin(a) * .075 * k]; }); f.push({ p: q, uv: q, up: true, ink: true, z: 99, q: q.map((p) => [p[0], p[1], .09]) }); } }

// ---------- your own sheet -------------------------------------------------
const pad = $('#pad'), mine = { stack: [sheet(false)], anim: null, drag: null, turn: 0, paper: 0, cam: null };
const top = () => mine.stack[mine.stack.length - 1];
function toSheet(e) { const r = pad.getBoundingClientRect(), c = mine.cam, sc = Math.min(r.width, r.height) * c[2]; const x = (e.clientX - r.left - r.width / 2) / sc, y = -(e.clientY - r.top - r.height / 2) / sc / Math.cos(.12); return [x + c[0], y + c[1]]; }
function inside(p) { return top().some((f) => { let s = 0; for (let i = 0; i < f.p.length; i++) { const a = f.p[i], b = f.p[(i + 1) % f.p.length], d = Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])); if (!d) continue; if (s && d !== s) return false; s = d; } return true; }); }
// if you grab near a corner, you meant the corner
function snap(p, r = .16) { let best = null, d = r; for (const f of top()) for (const q of f.p) { const k = Math.hypot(q[0] - p[0], q[1] - p[1]); if (k < d) { d = k; best = q; } } return best || p; }
function label() { const n = mine.stack.length - 1, l = Math.max(...top().map((f) => f.z)) + 1; $('#count').textContent = n ? `${n} fold${n > 1 ? 's' : ''}, ${l} layers thick.` : 'A fresh sheet.'; $('#undo').disabled = !n; }
function commit(a, b, from = 0) { if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .06 || mine.stack.length > 12) return; const pl = plan(top(), { line: carry(a, b), toward: a }); if (pl.empty) return; mine.anim = { pl, t: from, to: 1 }; }
pad.addEventListener('pointerdown', (e) => { if (mine.anim) return; const p = toSheet(e); if (!inside(p)) return; pad.setPointerCapture(e.pointerId); mine.drag = { a: snap(p), b: p, k: 0 }; });
pad.addEventListener('pointermove', (e) => { if (mine.drag) mine.drag.b = toSheet(e); });
pad.addEventListener('pointerup', () => { const d = mine.drag; mine.drag = null; if (d) commit(d.a, snap(d.b, .12), d.k); });
pad.addEventListener('pointercancel', () => { mine.drag = null; });
pad.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'f' && !mine.anim) { const b = bounds(top()); let w = 0, h = 0; for (const f of top()) for (const p of f.p) { w = Math.max(w, p[0] - b[0]); h = Math.max(h, p[1] - b[1]); } commit(w > h ? [b[0] + w, b[1]] : [b[0], b[1] + h], w > h ? [b[0] - w, b[1]] : [b[0], b[1] - h]); } });
$('#undo').onclick = () => { if (mine.stack.length < 2 || mine.anim) return; const pl = mine.plans?.[mine.stack.length - 2]; mine.stack.pop(); if (pl) mine.anim = { pl, t: 1, to: 0 }; label(); };
$('#flip').onclick = () => { if (mine.anim) return; const z = Math.max(...top().map((f) => f.z)); mine.stack = mine.stack.map((s) => { const m = Math.max(...s.map((f) => f.z)); return s.map((f) => ({ ...f, p: f.p.map(([x, y]) => [-x, y]), up: !f.up, z: m - f.z })); }); mine.plans = []; mine.spin = Math.PI; void z; };
$('#fresh').onclick = () => { mine.paper = (mine.paper + 1) % YOURS.length; mine.stack = [sheet(false)]; mine.plans = []; mine.anim = null; label(); };
mine.plans = []; label();

// ---------- frame ----------------------------------------------------------
let last = performance.now(), bg = '', wob = 0, mx = 0; addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; }, { passive: true });
const sections = $$('[data-bg]').filter((e) => e.dataset.ink);
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) return; const dt = Math.min(.05, (now - last) / 1000); last = now; wob += (mx * .22 - wob) * (reduced ? 0 : .06);
  const vh = innerHeight, cur = sections.find((s) => { const r = s.getBoundingClientRect(); return r.top <= vh * .5 && r.bottom > vh * .5; }) || sections[0];
  if (cur.dataset.bg !== bg) { bg = cur.dataset.bg; document.body.style.setProperty('--bg', bg); document.body.style.setProperty('--ink', cur.dataset.ink); $('meta[name=theme-color]').content = bg; }
  gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const vis = (r) => r.bottom > -vh * .2 && r.top < vh * 1.2;
  let r = heroSlot.getBoundingClientRect(); if (vis(r)) { heroT += dt * .95; const s = seqs.kabuto; if (heroT > s.plans.length + 6) heroT = -.6; const f = at(s, clamp(heroT, 0, s.plans.length)); draw(f, r, PAPERS.hero, { ...camera(heroSlot, f, .05), tiltY: wob + .1 }); }
  for (const m of makes) {
    r = m.slot.getBoundingClientRect(); if (!vis(r)) continue; const b = m.el.getBoundingClientRect(), goal = clamp((-b.top - vh * .12) / (b.height - vh * 1.25)) * m.n; m.x += (goal - m.x) * (reduced ? 1 : .16); if (Math.abs(goal - m.x) < .002) m.x = goal;
    const f = at(seqs[m.key], m.x); if (m.key === 'dog' && m.x > m.n - .35) eyes(f, clamp((m.x - m.n + .35) * 3.4)); draw(f, r, PAPERS[m.key], { ...camera(m, f, .08), tiltY: wob });
    const i = m.x >= m.n - .02 ? m.n : Math.floor(m.x + .02); if (i !== m.i) { m.i = i; m.li.forEach((l, j) => { l.className = j < i && !(i === m.n && j === m.n - 1) ? 'done' : j === Math.min(i, m.n - 1) ? 'on' : ''; }); }
  }
  r = pad.getBoundingClientRect(); if (vis(r)) {
    let f; const A = mine.anim, D = mine.drag;
    if (A) { A.t += Math.sign(A.to - A.t) * dt * (reduced ? 99 : 2.1); if ((A.to && A.t >= 1) || (!A.to && A.t <= 0)) { if (A.to) { mine.plans[mine.stack.length - 1] = A.pl; mine.stack.push(A.pl.after); label(); } mine.anim = null; f = flat(top()); } else f = pose(A.pl, A.t * A.t * (3 - 2 * A.t)); }
    else if (D && Math.hypot(D.a[0] - D.b[0], D.a[1] - D.b[1]) > .05) { const pl = plan(top(), { line: carry(D.a, D.b), toward: D.a }); D.k += (.80 - D.k) * .2; f = pl.empty ? flat(top()) : pose(pl, D.k * D.k * (3 - 2 * D.k)); }
    else f = flat(top());
    if (!mine.cam) mine.cam = [0, 0, .36]; if (!D && !A) { const b = bounds(top()); [b[0], b[1], clamp(.74 / Math.max(b[2], .5), .36, .62)].forEach((v, i) => { mine.cam[i] += (v - mine.cam[i]) * .09; }); }
    mine.spin = (mine.spin || 0) * (reduced ? 0 : .88); draw(f, r, YOURS[mine.paper], { center: [mine.cam[0], mine.cam[1]], scale: mine.cam[2], tiltX: -.12, tiltY: mine.spin });
  }
}
if (gl) { glInit(); resize(); addEventListener('resize', resize); canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { glInit(); resize(); }); requestAnimationFrame(frame); }
