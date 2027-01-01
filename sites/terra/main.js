// Terra. One seed bakes one height field on the GPU; the globe, the paper gores,
// the section and the place names all read from that same field.
import { Rng, hashString, randomSeedToken } from './prng.js';

const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DPR = Math.min(2, devicePixelRatio || 1);

// Tints: three for water (deep to shelf), five for land (shore to summit).
const KINDS = {
  temperate: { sea: ['#7fa9b6', '#a5c6cb', '#cbdfdc'], land: ['#b9c79a', '#d6d3a0', '#e3c285', '#c98f5e', '#f6f0e4'], ink: '#22303a', level: [-.04, .1], words: ['a wet, well-forested world', 'Temperate'], deg: [2, 24] },
  desert:    { sea: ['#8fb0a4', '#b3cabb', '#d7ddc8'], land: ['#f0d9a6', '#eabf82', '#dd9a62', '#bd6b45', '#f3dfc6'], ink: '#3a2a22', level: [-.3, -.16], words: ['a dry world with a few shallow seas', 'Desert'], deg: [28, 61] },
  frozen:    { sea: ['#8ea3c4', '#b4c3da', '#d6deea'], land: ['#e4e6ea', '#f3f1ec', '#dcd6e2', '#b3a9c4', '#fffdf8'], ink: '#2a2f45', level: [-.08, .08], words: ['a frozen world, its coasts locked in ice', 'Frozen'], deg: [-71, -18] },
  volcanic:  { sea: ['#8d8a86', '#aaa59d', '#c7c0b3'], land: ['#d98a5f', '#c9b7a0', '#a8988a', '#7b6e69', '#e5482b'], ink: '#2b2220', level: [-.14, .02], words: ['a young world that has not finished erupting', 'Volcanic'], deg: [74, 210] },
  violet:    { sea: ['#6fb0a2', '#9ccdbd', '#cbe5d6'], land: ['#e9c4cf', '#d9a3bd', '#b788b4', '#856a9f', '#fbeee6'], ink: '#2c2544', level: [-.02, .12], words: ['a mild world whose plants are not green', 'Violet'], deg: [9, 33] },
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------- WebGL --------------------------------------------------------
const NOISE = `
vec3 hash3(vec3 p){ uvec3 q=uvec3(ivec3(p)+ivec3(40000)); q=q*uvec3(1597334673u,3812015801u,2798796415u); uint n=(q.x^q.y^q.z); uvec3 r=n*uvec3(1597334673u,3812015801u,2798796415u); return vec3(r)*(2./4294967295.)-1.; }
float gn(vec3 p){ vec3 i=floor(p), f=p-i, u=f*f*f*(f*(f*6.-15.)+10.);
  #define C(o) dot(hash3(i+o), f-o)
  return mix(mix(mix(C(vec3(0,0,0)),C(vec3(1,0,0)),u.x),mix(C(vec3(0,1,0)),C(vec3(1,1,0)),u.x),u.y),
             mix(mix(C(vec3(0,0,1)),C(vec3(1,0,1)),u.x),mix(C(vec3(0,1,1)),C(vec3(1,1,1)),u.x),u.y),u.z); }
const mat3 R=mat3(.00,.80,.60,-.80,.36,-.48,-.60,-.48,.64);
float fbm(vec3 p,int n){ float a=.5,s=0.; for(int i=0;i<n;i++){ s+=a*gn(p); p=R*p*2.03+7.1; a*=.5; } return s; }
float ridge(vec3 p,int n){ float a=.5,s=0.,w=1.; for(int i=0;i<n;i++){ float r=1.-abs(gn(p)*1.6); r*=r; s+=a*r*w; w=clamp(r*1.4,0.,1.); p=R*p*2.1+3.7; a*=.5; } return s; }
`;
const VS = `#version 300 es
in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;
const BAKE = `#version 300 es
precision highp float; precision highp int; in vec2 v; out vec4 o; uniform vec3 uOff; uniform float uLevel,uScale,uRough; ${NOISE}
void main(){ float lon=v.x*3.14159265, lat=v.y*1.57079633; vec3 p=vec3(cos(lat)*sin(lon),sin(lat),cos(lat)*cos(lon));
  vec3 q=p*uScale+uOff; vec3 w=vec3(fbm(q+3.1,4),fbm(q+11.7,4),fbm(q+23.3,4));
  float c=fbm(q+w*1.1,9)*2.1-uLevel;
  float belts=smoothstep(-.05,.5,fbm(q*1.3+40.,3)*2.+.25);
  float m=ridge(q*2.1+w*1.6+60.,8);
  float land=smoothstep(0.,.3,c);
  float h=c>0.? c*.42+land*belts*m*uRough : c*.95;
  o=vec4(h,0.,0.,1.); }`;
// shared surface look: tint, relief, contours, coast, all drawn with one ink
const LOOK = `
uniform sampler2D uH; uniform vec3 uSea[3]; uniform vec3 uLand[5]; uniform vec3 uInk; uniform float uLat;
float H(vec2 ll){ return textureLod(uH, vec2(ll.x/6.2831853+.5, ll.y/3.14159265+.5), 0.).r; }
vec3 tint(float h){ if(h<0.){ float d=-h; return d>.34?uSea[0]:d>.13?uSea[1]:uSea[2]; }
  return h<.09?uLand[0]:h<.2?uLand[1]:h<.34?uLand[2]:h<.52?uLand[3]:uLand[4]; }
float lineAt(float x,float w){ float f=max(fwidth(x),1e-5); return 1.-smoothstep(w-.6,w+.6,abs(x)/f); }
vec4 surface(vec2 ll,out vec2 grad){ float e=.0035, cl=max(cos(ll.y),.06); float h=H(ll);
  grad=vec2((H(ll+vec2(e/cl,0.))-H(ll-vec2(e/cl,0.))),(H(ll+vec2(0.,e))-H(ll-vec2(0.,e))))/(2.*e);
  return vec4(tint(h),h); }
float contours(float h){ float k=h>0.?.05:.085; float x=h/k; float d=abs(fract(x-.5)-.5); float f=max(fwidth(x),1e-4); return (1.-smoothstep(.35,1.25,d/f))*(1.-smoothstep(.25,.6,f)); }
`;
const GLOBE = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform mat3 uRot; uniform float uZoom,uPx; ${LOOK}
void main(){ vec2 p=v*1.045/uZoom; float r2=dot(p,p); float lim=1./uZoom; 
  float disc=length(v)*1.045; if(disc>1.03){ o=vec4(0.); return; }
  float rim=uZoom>1.001?disc:sqrt(r2);
  float aa=uPx*1.2; 
  if(rim>1.){ float k=1.-smoothstep(1.0,1.0+aa*1.6,rim); o=vec4(uInk*k,k); return; }
  vec3 n=vec3(p,sqrt(max(0.,1.-r2))); vec3 q=uRot*n; vec2 ll=vec2(atan(q.x,q.z),asin(clamp(q.y,-1.,1.)));
  vec2 g; vec4 s=surface(ll,g); float h=s.a; vec3 c=s.rgb;
  // relief: tilt the normal by the slope, light it from the upper left
  vec3 N=vec3(-sin(ll.y)*sin(ll.x),cos(ll.y),-sin(ll.y)*cos(ll.x)), E=vec3(cos(ll.x),0.,-sin(ll.x));
  vec3 nn=normalize(q-(h>0.?.30:.07)*(E*g.x+N*g.y)); vec3 view=transpose(uRot)*nn;
  vec3 L=normalize(vec3(-.62,.62,.62)); float rel=dot(view,L)-dot(n,L);
  c*=1.+clamp(rel,-.42,.30)*1.05;
  c=mix(c,uInk,contours(h)*(h>0.?.30:.20));
  float shore=lineAt(h,1.15); 
  // graticule every fifteen degrees
  vec2 gr=ll*57.29578/15.; vec2 gf=max(fwidth(gr),vec2(1e-4)); gf.x=min(gf.x,.2); vec2 gd=abs(fract(gr-.5)-.5)/gf;
  float gl=max((1.-smoothstep(.2,1.,gd.x))*step(abs(ll.y),1.40),1.-smoothstep(.2,1.,gd.y)); c=mix(c,uInk,gl*.24);
  // engraved shade: lines that swell as the ball turns from the light
  float sh=smoothstep(.62,-.32,dot(normalize(mix(n,view,.45)),normalize(vec3(-.55,.5,.66))));
  float ly=asin(clamp(n.y*.94+n.z*.12-n.x*.30,-1.,1.))*(62.*sqrt(uZoom)); float w=abs(fract(ly)-.5)*2.; float fw=fwidth(ly)*2.2;
  float eng=smoothstep(1.-sh*.92-fw,1.-sh*.92+fw,w)*step(.02,sh); c=mix(c,uInk,eng*.72);
  c=mix(c,uInk,shore);
  float sec=lineAt(ll.y-uLat,1.5); c=mix(c,vec3(.69,.27,.165),sec);
  c=mix(c,uInk,smoothstep(1.-aa*2.6,1.-aa*.8,rim)); o=vec4(c,1.); }`;
const GORES = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform float uN,uRows,uPx; ${LOOK}
void main(){ float pad=.975; vec2 p=v/vec2(.998,pad); 
  float row=0.; float y=p.y; if(uRows>1.5){ row=p.y>0.?0.:1.; y=(fract(p.y*.5+.5-.0001+ (p.y>0.?-.5:0.))*2.-.5)*2.; y/=.96; }
  float per=uN/uRows; float gx=(p.x*.5+.5)*per; float k=floor(gx); float fx=(fract(gx)-.5)*2.;
  if(abs(y)>1.){ o=vec4(0.); return; }
  float lat=y*1.5707963, c0=cos(lat); float halfw=c0; float e=per*2.*uPx*1.1; float d=abs(fx)-halfw;
  if(d>e*1.2||abs(p.x)>1.){ o=vec4(0.); return; }
  float lon=((k+row*per+.5+fx/max(c0,.02)*.5)/uN*2.-1.)*3.14159265; vec2 ll=vec2(lon,lat);
  vec2 g; vec4 s=surface(ll,g); float h=s.a; vec3 c=s.rgb; float rel=(-g.x+g.y)*(h>0.?-.16:-.04); rel=(g.x-g.y)*(h>0.?.20:.05);
  c*=1.+clamp(rel,-.42,.28); c=mix(c,uInk,contours(h)*.28); c=mix(c,uInk,lineAt(h,1.));
  float gy=lat*57.29578/15.; float gd=abs(fract(gy-.5)-.5)/fwidth(gy); c=mix(c,uInk,(1.-smoothstep(.2,1.,gd))*.28); c=mix(c,uInk,(1.-smoothstep(.3,1.,abs(fx)/e))*.2);
  c=mix(c,vec3(.69,.27,.165),lineAt(lat-uLat,1.3));
  float edge=smoothstep(-e*1.6,-e*.6,d); c=mix(c,uInk,edge); o=vec4(c,1.)*(1.-smoothstep(0.,e*1.2,d)); }`;

const src = document.createElement('canvas');            // one context, blitted to both visible canvases
const gl = src.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
const MW = innerWidth < 700 ? 2048 : 4096, MH = MW / 2;
let P = {}, tex, fbo, world = null;

function program(fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[a] = gl.getUniformLocation(p, a); }
  return { p, u };
}
function initGL() {
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
  P = { bake: program(BAKE), globe: program(GLOBE), gores: program(GORES) };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, MW, MH, 0, gl.RGBA, gl.HALF_FLOAT, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
}

// ---------- names --------------------------------------------------------
const ON = ['V', 'Sel', 'Or', 'Mar', 'Th', 'Kes', 'Il', 'Br', 'Cal', 'Hes', 'N', 'Tar', 'Aur', 'Ost', 'L', 'Pell', 'Ren', 'Ys', 'D', 'Gal'];
const MID = ['a', 'e', 'o', 'ia', 'ei', 'u', 'au'];
const END = ['ra', 'nth', 'dis', 'mere', 'lan', 'sk', 'rion', 'va', 'ne', 'th', 'lla', 'ndor', 'ris', 'mond', 'ssa'];
const word = (r) => r.pick(ON) + r.pick(MID) + r.pick(END);

// ---------- a world ------------------------------------------------------
const view = { lon: .6, lat: .25, vlon: 0, vlat: 0, zoom: 1, tz: 1, goal: null };
function bake(w) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, MW, MH); gl.disable(gl.BLEND); gl.useProgram(P.bake.p);
  gl.uniform3fv(P.bake.u.uOff, w.off); gl.uniform1f(P.bake.u.uLevel, w.level); gl.uniform1f(P.bake.u.uScale, w.scale); gl.uniform1f(P.bake.u.uRough, w.rough);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  // a coarse copy for finding places: one row in sixteen
  const GW = 256, GH = 128, g = new Float32Array(GW * GH), row = new Float32Array(MW * 4), sy = MH / GH, sx = MW / GW;
  for (let y = 0; y < GH; y++) { gl.readPixels(0, Math.floor((y + .5) * sy), MW, 1, gl.RGBA, gl.FLOAT, row); for (let x = 0; x < GW; x++) g[y * GW + x] = row[Math.floor((x + .5) * sx) * 4]; }
  return { g, GW, GH };
}
function places(w, { g, GW, GH }) {
  const r = w.rng, out = [], lon = (x) => ((x + .5) / GW * 2 - 1) * Math.PI, lat = (y) => ((y + .5) / GH - .5) * Math.PI;
  const far = (a) => out.every((b) => Math.sin(a.lat) * Math.sin(b.lat) + Math.cos(a.lat) * Math.cos(b.lat) * Math.cos(a.lon - b.lon) < .86);
  const seen = new Uint8Array(GW * GH); const blobs = { land: [], sea: [] }; let wet = 0, tot = 0;
  for (let i = 0; i < g.length; i++) { const c = Math.cos(lat(Math.floor(i / GW))); tot += c; if (g[i] < 0) wet += c; }
  for (let i = 0; i < g.length; i++) {
    if (seen[i]) continue; const s = g[i] > 0, q = [i]; seen[i] = 1; let A = 0, vx = 0, vy = 0, vz = 0, ext = i;
    for (let k = 0; k < q.length; k++) {
      const c = q[k], x = c % GW, y = (c / GW) | 0, lo = lon(x), la = lat(y), cw = Math.cos(la); A += cw;
      vx += cw * cw * Math.sin(lo); vy += cw * Math.sin(la); vz += cw * cw * Math.cos(lo);
      if (s ? g[c] > g[ext] : g[c] < g[ext]) ext = c;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ny = y + dy; if (ny < 0 || ny >= GH) continue; const n = ny * GW + (x + dx + GW) % GW; if (!seen[n] && (g[n] > 0) === s) { seen[n] = 1; q.push(n); } }
    }
    blobs[s ? 'land' : 'sea'].push({ A, ext, lon: Math.atan2(vx, vz), lat: Math.atan2(vy, Math.hypot(vx, vz)), h: g[ext] });
  }
  const at = (e) => ({ lon: lon(e % GW), lat: lat((e / GW) | 0) });
  const metres = (h) => Math.round(Math.abs(h) * w.relief / 10) * 10;
  const add = (p, name, note) => { if (Math.abs(p.lat) < 1.2 && far(p)) out.push({ ...p, name, note }); };
  for (const b of blobs.land.sort((a, b) => b.A - a.A).slice(0, 3)) add(at(b.ext), `Mount ${word(r)}`, `${metres(b.h).toLocaleString('en')} m`);
  for (const b of blobs.sea.sort((a, b) => b.A - a.A).slice(0, 2)) add(at(b.ext), b.A / tot > .15 ? `${word(r)} Ocean` : `Sea of ${word(r)}`, `${metres(b.h).toLocaleString('en')} m deep`);
  for (const b of blobs.land.slice(0, 2)) add(b, word(r), 'landmass');
  // isolated lows and highs fill out the list
  for (let t = 0; t < 400 && out.length < 6; t++) { const i = r.int(0, g.length - 1); if (Math.abs(g[i]) > .22) add(at(i), g[i] > 0 ? `${word(r)} Range` : `${word(r)} Deep`, `${metres(g[i]).toLocaleString('en')} m${g[i] > 0 ? '' : ' deep'}`); }
  return { out: out.slice(0, 6), wet: wet / tot, top: Math.max(...g) };
}
function build(token) {
  const rng = new Rng(hashString(token)); const kinds = Object.keys(KINDS);
  const kind = rng.weighted(kinds, [4, 2, 2, 2, 2]), K = KINDS[kind];
  const w = { token, rng, K, off: [rng.range(-90, 90), rng.range(-90, 90), rng.range(-90, 90)], level: rng.range(...K.level), scale: rng.range(1.25, 2.1), rough: rng.range(.55, .95), relief: rng.range(9000, 15000), lon: 0 };
  w.name = word(rng);
  const f = places(w, bake(w)); w.places = f.out; world = w;
  const R = Math.round(rng.range(3200, 9800) / 10) * 10, day = rng.range(9, 61), year = Math.round(rng.range(80, 900)), deg = Math.round(rng.range(...K.deg)), moons = rng.int(0, 4);
  $('name').textContent = w.name; $('kind').textContent = K.words[1] + ' world, ' + Math.round(f.wet * 100) + '% water';
  $('survey').textContent = `${w.name} is ${K.words[0]}. A day there lasts ${day.toFixed(0)} hours; a year, ${year} days. ${moons ? ['', 'One moon', 'Two moons', 'Three moons', 'Four moons'][moons] + ' keep' + (moons === 1 ? 's' : '') + ' the tides.' : 'It has no moon, and so no tides.'}`;
  $('facts').innerHTML = [['Radius', R.toLocaleString('en') + ' km'], ['Gravity', (.3 + R / 6371 * .72).toFixed(2) + ' g'], ['Mean temperature', (deg > 0 ? '+' : '') + deg + ' °C'], ['Moons', moons]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  const m = (h) => (Math.round(h * w.relief / 100) * 100).toLocaleString('en');
  $('legend').innerHTML = [[K.land[4], `above ${m(.52)} m`], [K.land[3], `to ${m(.52)} m`], [K.land[2], `to ${m(.34)} m`], [K.land[1], `to ${m(.2)} m`], [K.land[0], `to ${m(.09)} m`], [K.sea[2], 'shelf'], [K.sea[1], `below ${m(.13)} m`], [K.sea[0], `below ${m(.34)} m`]].map(([c, t]) => `<li><i style="background:${c}"></i>${t}</li>`).join('');
  $('features').innerHTML = ''; w.places.forEach((p) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${p.name}<span>${p.note}</span>`; b.onclick = () => { view.goal = p; view.tz = Math.max(view.tz, 1.6); wake(); if (innerWidth < 1020) $('globe').scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' }); }; li.append(b); $('features').append(li); });
  $('leaders').innerHTML = w.places.map((p) => `<g><line/><circle r="3.2"/><text>${p.name}</text></g>`).join('');
  const first = w.places[0]; if (first) { view.lon = first.lon - .5; view.lat = clamp(first.lat - .2, -.7, .7); } view.zoom = view.tz = 1; view.goal = null;
  $('seed').value = token; const u = new URL(location.href); u.searchParams.set('seed', token); history.replaceState(null, '', u);
  drawGores(); profile(); dirty = true;
}

// ---------- drawing ------------------------------------------------------
function look(pr) {
  const K = world.K, u = pr.u; gl.uniform1i(u.uH, 0); gl.uniform3fv(u.uSea, K.sea.flatMap(rgb)); gl.uniform3fv(u.uLand, K.land.flatMap(rgb)); gl.uniform3fv(u.uInk, rgb(K.ink)); gl.uniform1f(u.uLat, +$('lat').value * Math.PI / 180);
}
function paint(pr, canvas, set) {
  const b = canvas.getBoundingClientRect(), W = Math.round(b.width * DPR), H = Math.round(b.height * DPR); if (!W || !H) return;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  if (src.width < W || src.height < H) { src.width = Math.max(src.width, W); src.height = Math.max(src.height, H); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, src.height - H, W, H); gl.useProgram(pr.p); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); look(pr); set(pr.u, W, H);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const c = canvas.getContext('2d'); c.clearRect(0, 0, W, H); c.drawImage(src, 0, 0, W, H, 0, 0, W, H);
}
const rot = () => { const a = view.lon, b = view.lat, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return [ca, 0, -sa, -sb * sa, cb, -sb * ca, cb * sa, sb, cb * ca]; };
function drawGlobe() {
  const R = rot(); paint(P.globe, $('globe'), (u, W) => { gl.uniformMatrix3fv(u.uRot, false, R); gl.uniform1f(u.uZoom, view.zoom); gl.uniform1f(u.uPx, 2.09 / W); });
  const box = $('globe').getBoundingClientRect(), c = box.width / 2, k = c / 1.045 * view.zoom, G = $('leaders').children;
  world.places.forEach((p, i) => {
    const q = [Math.cos(p.lat) * Math.sin(p.lon), Math.sin(p.lat), Math.cos(p.lat) * Math.cos(p.lon)];
    const x = R[0] * q[0] + R[1] * q[1] + R[2] * q[2], y = R[3] * q[0] + R[4] * q[1] + R[5] * q[2], z = R[6] * q[0] + R[7] * q[1] + R[8] * q[2];
    const X = c + x * k, Y = c - y * k, on = z > .18 && Math.hypot(X - c, Y - c) < c * .9, g = G[i]; g.style.display = on ? '' : 'none'; if (!on) return;
    const s = (x < 0 ? -1 : 1) * (Math.abs(X - c) > c * .5 ? -1 : 1),   // near the rim, labels lean inward
       tx = X + s * 26, ty = Y - 20;
    g.children[0].setAttribute('x1', X); g.children[0].setAttribute('y1', Y); g.children[0].setAttribute('x2', tx); g.children[0].setAttribute('y2', ty);
    g.children[1].setAttribute('cx', X); g.children[1].setAttribute('cy', Y);
    g.children[2].setAttribute('x', tx + s * 4); g.children[2].setAttribute('y', ty + 4); g.children[2].setAttribute('text-anchor', s < 0 ? 'end' : 'start');
  });
}
const drawGores = () => paint(P.gores, $('gores'), (u, W, H) => { gl.uniform1f(u.uN, 12); gl.uniform1f(u.uRows, W / H < 1.4 ? 2 : 1); gl.uniform1f(u.uPx, 1 / W); });
function profile() {
  const d = +$('lat').value; $('latout').textContent = d === 0 ? 'the equator' : `${Math.abs(d)}° ${d > 0 ? 'north' : 'south'}`;
  const row = new Float32Array(MW * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.readPixels(0, clamp(Math.round((d / 180 + .5) * MH), 0, MH - 1), MW, 1, gl.RGBA, gl.FLOAT, row);
  const N = 600, sea = 108, y = (h) => sea - clamp(h, -.75, .95) * (h > 0 ? 108 : 100); let p = '';
  for (let i = 0; i <= N; i++) p += `${i ? 'L' : 'M'}${i * 2} ${y(row[Math.min(MW - 1, Math.floor(i / N * (MW - 1))) * 4]).toFixed(1)}`;
  const K = world.K;
  $('profile').innerHTML = `<rect y="${sea}" width="1200" height="${190 - sea}" fill="${K.sea[1]}"/><path d="${p}L1200 190L0 190Z" fill="${K.land[2]}"/><path d="${p}" fill="none" stroke="${K.ink}" stroke-width="1.4" vector-effect="non-scaling-stroke"/><path d="M0 ${sea}H1200" stroke="${K.ink}" stroke-width="1" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" opacity=".6"/><path d="M0 190H1200" stroke="${K.ink}" vector-effect="non-scaling-stroke"/>`;
}

// ---------- loop & controls ----------------------------------------------
let dirty = true, grab = null, idle = 0, onscreen = true, last = performance.now();
const wake = () => { dirty = true; idle = 0; };
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; requestAnimationFrame(frame);
  if (!world || !onscreen || document.hidden) return; idle += dt;
  if (view.goal) {
    const g = view.goal; let d = g.lon - view.lon; d = Math.atan2(Math.sin(d), Math.cos(d)); const e = reduced ? 1 : 1 - Math.exp(-dt * 4);
    view.lon += d * e; view.lat += (g.lat - view.lat) * e; dirty = true; if (Math.abs(d) < .002) view.goal = null;
  } else if (!grab) {
    if (Math.abs(view.vlon) + Math.abs(view.vlat) > .0005) { view.lon += view.vlon; view.lat = clamp(view.lat + view.vlat, -1.35, 1.35); view.vlon *= .94; view.vlat *= .94; dirty = true; }
    if (!reduced && idle > 2.5 && view.tz === 1) { view.lon -= dt * .05 * Math.min(1, idle - 2.5); dirty = true; }
  }
  if (Math.abs(view.tz - view.zoom) > .002) { view.zoom += (view.tz - view.zoom) * (reduced ? 1 : .14); dirty = true; }
  if (dirty) { dirty = false; drawGlobe(); }
}
const G = $('globe');
G.addEventListener('pointerdown', (e) => { grab = { x: e.clientX, y: e.clientY }; G.setPointerCapture(e.pointerId); view.goal = null; view.vlon = view.vlat = 0; });
G.addEventListener('pointermove', (e) => { if (!grab) return; const k = 2.1 / (G.clientWidth * view.zoom); const dx = (e.clientX - grab.x) * k, dy = (e.clientY - grab.y) * k; grab = { x: e.clientX, y: e.clientY }; view.lon -= dx; view.lat = clamp(view.lat + dy, -1.35, 1.35); view.vlon = -dx; view.vlat = dy; wake(); });
for (const t of ['pointerup', 'pointercancel']) G.addEventListener(t, () => { grab = null; });
G.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key]; if (!d) return; e.preventDefault(); view.goal = null; view.lon += d[0]; view.lat = clamp(view.lat + d[1], -1.35, 1.35); wake(); });
$('zin').onclick = () => { view.tz = clamp(view.tz * 1.5, 1, 5); wake(); };
$('zout').onclick = () => { view.tz = clamp(view.tz / 1.5, 1, 5); wake(); };
$('lat').oninput = () => { profile(); drawGores(); wake(); };
function survey(t) { if (reduced) return build(t); document.body.classList.add('turning'); setTimeout(() => { build(t); requestAnimationFrame(() => document.body.classList.remove('turning')); }, 360); }
$('next').onclick = () => survey(randomSeedToken());
$('controls').onsubmit = (e) => { e.preventDefault(); const v = $('seed').value.trim().toUpperCase(); if (v) survey(v); };
$('share').onclick = async () => { const b = $('share'), t = b.textContent; try { await navigator.clipboard.writeText(location.href); b.textContent = 'Link copied'; } catch { b.textContent = 'Copy it from the address bar'; } setTimeout(() => { b.textContent = t; }, 1800); };
new IntersectionObserver(([e]) => { onscreen = e.isIntersecting; }).observe(G);
let rz = 0; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (world) { drawGores(); wake(); } }); });

if (gl) {
  initGL(); build((new URLSearchParams(location.search).get('seed') || '').toUpperCase() || randomSeedToken()); requestAnimationFrame(frame);
  src.addEventListener('webglcontextlost', (e) => e.preventDefault()); src.addEventListener('webglcontextrestored', () => { initGL(); build(world.token); });
} else { $('survey').textContent = 'This atlas is engraved with WebGL 2, which this browser does not offer.'; }
