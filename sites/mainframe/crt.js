// WebGL CRT post-processor.
//
// Pipeline (per frame):
//   1. Upload the DOM-free terminal canvas (crisp phosphor text on black) to a
//      GL texture.
//   2. ACCUMULATE pass -> ping-pong FBO. out = max(emissive, prev * decay).
//      This is the phosphor-persistence feedback loop: bright pixels smear and
//      fade over several frames — the "trails" wow-moment.
//   3. PRESENT pass -> screen. Samples the accumulation buffer through a
//      barrel-distorted UV, adds scanlines, chromatic bleed, a cheap bloom,
//      vignette, interlace flicker and a decaying degauss wobble on boot.

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main(){
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

// --- accumulation ---
const FRAG_ACC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_src;    // this frame's terminal text
uniform sampler2D u_prev;   // last accumulation
uniform float u_decay;      // persistence
void main(){
  vec3 emit = texture2D(u_src, v_uv).rgb;
  vec3 prev = texture2D(u_prev, v_uv).rgb * u_decay;
  // max keeps things from blowing out while letting bright trails linger
  gl_FragColor = vec4(max(emit, prev), 1.0);
}`;

// --- present ---
const FRAG_PRES = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;    // accumulation buffer
uniform vec2  u_res;        // output resolution (px)
uniform vec2  u_texres;     // source resolution (px)
uniform float u_time;
uniform float u_degauss;    // 0..1, decays after boot / crash
uniform float u_flickerAmt;
uniform float u_tint;       // color-fringe intensity (blue phosphor gets less)

// barrel distortion — pincushion the flat image onto a virtual tube
vec2 barrel(vec2 uv, float k){
  vec2 c = uv * 2.0 - 1.0;
  float r2 = dot(c, c);
  c *= 1.0 + k * r2;
  return c * 0.5 + 0.5;
}

float scanline(float y, float t){
  // two-frequency scanlines + slow vertical roll
  float s = sin(y * u_texres.y * 3.14159 + t * 0.6);
  return 0.86 + 0.14 * s * s;
}

void main(){
  // slight overscan so barreled corners stay inside the tube
  vec2 uv = (v_uv - 0.5) * 1.045 + 0.5;

  // degauss: a decaying, swirling magnetic wobble
  float dg = u_degauss;
  if(dg > 0.001){
    float w = dg * dg;
    uv.x += sin(uv.y * 11.0 + u_time * 24.0) * 0.010 * w;
    uv.y += cos(uv.x * 9.0  + u_time * 19.0) * 0.008 * w;
    uv += (vec2(sin(u_time*40.0), cos(u_time*37.0))) * 0.004 * w;
  }

  vec2 duv = barrel(uv, 0.10);

  // outside the tube -> black bezel gap
  if(duv.x < 0.0 || duv.x > 1.0 || duv.y < 0.0 || duv.y > 1.0){
    gl_FragColor = vec4(0.0,0.0,0.0,1.0);
    return;
  }

  // chromatic aberration grows toward the edges
  vec2 dir = duv - 0.5;
  float edge = dot(dir, dir);
  float ca = (0.0016 + 0.004 * edge) * (0.4 + 0.6 * u_tint);
  float r = texture2D(u_tex, duv + dir * ca).r;
  float g = texture2D(u_tex, duv).g;
  float b = texture2D(u_tex, duv - dir * ca).b;
  vec3 col = vec3(r, g, b);

  // cheap bloom: a few weighted taps
  vec2 px = 1.0 / u_texres;
  vec3 bloom = vec3(0.0);
  bloom += texture2D(u_tex, duv + px*vec2( 1.5, 0.0)).rgb;
  bloom += texture2D(u_tex, duv + px*vec2(-1.5, 0.0)).rgb;
  bloom += texture2D(u_tex, duv + px*vec2( 0.0, 1.5)).rgb;
  bloom += texture2D(u_tex, duv + px*vec2( 0.0,-1.5)).rgb;
  bloom += texture2D(u_tex, duv + px*vec2( 2.7, 2.7)).rgb;
  bloom += texture2D(u_tex, duv + px*vec2(-2.7, 2.7)).rgb;
  bloom += texture2D(u_tex, duv + px*vec2( 2.7,-2.7)).rgb;
  bloom += texture2D(u_tex, duv + px*vec2(-2.7,-2.7)).rgb;
  col += bloom * 0.085;

  // scanlines + subtle aperture-grille (vertical) mask
  col *= scanline(duv.y, u_time);
  float grille = 0.94 + 0.06 * sin(duv.x * u_res.x * 3.14159);
  col *= grille;

  // vignette
  float vig = smoothstep(0.9, 0.28, edge * 2.0);
  col *= 0.32 + 0.68 * vig;

  // interlace flicker + degauss brightness "fwoomp"
  float fl = 1.0 - u_flickerAmt * 0.5 * (0.5 + 0.5 * sin(u_time * 63.0));
  col *= fl;
  col *= 1.0 + dg * 0.9 * (0.4 + 0.6 * sin(u_time * 30.0));

  // gentle phosphor lift so black isn't dead — warm dark
  col += vec3(0.010, 0.014, 0.011);

  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl, type, src){
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
    throw new Error('shader: ' + gl.getShaderInfoLog(s));
  }
  return s;
}
function program(gl, vs, fs){
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'a_pos');
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p, gl.LINK_STATUS)){
    throw new Error('link: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

export class CRT {
  constructor(canvas, srcCanvas){
    this.canvas = canvas;
    this.src = srcCanvas;
    const gl = canvas.getContext('webgl', {
      alpha:false, antialias:false, depth:false, stencil:false,
      preserveDrawingBuffer:false, powerPreference:'high-performance'
    });
    if(!gl) throw new Error('no webgl');
    this.gl = gl;

    this.pAcc = program(gl, VERT, FRAG_ACC);
    this.pPres = program(gl, VERT, FRAG_PRES);

    // fullscreen triangle-pair
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1,-1,  1,-1,  -1,1,   -1,1,  1,-1,  1,1
    ]), gl.STATIC_DRAW);

    // source texture (uploaded from the 2D terminal canvas each dirty frame)
    this.texSrc = this._tex();

    // ping-pong accumulation targets at source resolution
    const w = srcCanvas.width, h = srcCanvas.height;
    this.accW = w; this.accH = h;
    this.fbo = [this._target(w,h), this._target(w,h)];
    this.cur = 0;

    this.degauss = 0;
    this.decay = 0.72;
    this.flicker = 0.10;
    this.tint = 1.0;
    this._loc = {};
  }

  _tex(){
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }
  _target(w,h){
    const gl = this.gl;
    const tex = this._tex();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb };
  }

  resize(cssW, cssH, dpr){
    const w = Math.max(2, Math.round(cssW * dpr));
    const h = Math.max(2, Math.round(cssH * dpr));
    if(this.canvas.width !== w || this.canvas.height !== h){
      this.canvas.width = w; this.canvas.height = h;
    }
  }

  triggerDegauss(amount=1.0){ this.degauss = amount; }
  setDecay(v){ this.decay = v; }
  setTint(v){ this.tint = v; }

  _bindQuad(prog){
    const gl = this.gl;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  // dt in seconds, time in seconds. `srcDirty` -> re-upload text texture.
  render(time, dt, srcDirty){
    const gl = this.gl;

    if(srcDirty){
      gl.bindTexture(gl.TEXTURE_2D, this.texSrc);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }

    // ACCUMULATE -> fbo[next]
    const prev = this.fbo[this.cur];
    const next = this.fbo[this.cur ^ 1];
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb);
    gl.viewport(0, 0, this.accW, this.accH);
    this._bindQuad(this.pAcc);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texSrc);
    gl.uniform1i(gl.getUniformLocation(this.pAcc, 'u_src'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, prev.tex);
    gl.uniform1i(gl.getUniformLocation(this.pAcc, 'u_prev'), 1);
    gl.uniform1f(gl.getUniformLocation(this.pAcc, 'u_decay'), this.decay);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.cur ^= 1;

    // PRESENT -> screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this._bindQuad(this.pPres);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, next.tex);
    const P = this.pPres;
    gl.uniform1i(gl.getUniformLocation(P, 'u_tex'), 0);
    gl.uniform2f(gl.getUniformLocation(P, 'u_res'), this.canvas.width, this.canvas.height);
    gl.uniform2f(gl.getUniformLocation(P, 'u_texres'), this.accW, this.accH);
    gl.uniform1f(gl.getUniformLocation(P, 'u_time'), time);
    gl.uniform1f(gl.getUniformLocation(P, 'u_degauss'), this.degauss);
    gl.uniform1f(gl.getUniformLocation(P, 'u_flickerAmt'), this.flicker);
    gl.uniform1f(gl.getUniformLocation(P, 'u_tint'), this.tint);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // decay degauss
    if(this.degauss > 0){
      this.degauss -= dt * 0.7;
      if(this.degauss < 0) this.degauss = 0;
    }
  }
}
