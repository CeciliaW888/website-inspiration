// noise.js — seeded PRNG, gradient noise, and a baked curl-noise flow field.
// The field is evaluated once into a grid; particles then advect by bilinear
// lookup, which is what makes tens of thousands of strokes affordable.

export function mulberry32(a) {
  let s = a >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seedToHex(n) {
  return '0x' + (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

const GRAD = new Float32Array(16);
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2;
  GRAD[i * 2] = Math.cos(a);
  GRAD[i * 2 + 1] = Math.sin(a);
}

/** Classic 2D gradient noise with a seeded permutation table. */
export function makeNoise2D(rand) {
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  return function noise2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);

    const g00 = (perm[X + perm[Y]] & 7) * 2;
    const g10 = (perm[X + 1 + perm[Y]] & 7) * 2;
    const g01 = (perm[X + perm[Y + 1]] & 7) * 2;
    const g11 = (perm[X + 1 + perm[Y + 1]] & 7) * 2;

    const n00 = GRAD[g00] * xf + GRAD[g00 + 1] * yf;
    const n10 = GRAD[g10] * (xf - 1) + GRAD[g10 + 1] * yf;
    const n01 = GRAD[g01] * xf + GRAD[g01 + 1] * (yf - 1);
    const n11 = GRAD[g11] * (xf - 1) + GRAD[g11 + 1] * (yf - 1);

    const a = n00 + u * (n10 - n00);
    const b = n01 + u * (n11 - n01);
    return a + v * (b - a);
  };
}

export function fbm(noise2, x, y, octaves, gain, lac) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, y * freq);
    norm += amp;
    amp *= gain;
    freq *= lac;
  }
  return sum / norm;
}

/**
 * Bake a divergence-free curl field.
 * A scalar potential psi is sampled on a grid; the velocity is its
 * perpendicular gradient (dpsi/dy, -dpsi/dx), so flow never converges to
 * a point — which is precisely why the strokes read as fibre, not spray.
 */
export function buildFlowField(opts) {
  const {
    res = 192, rand, fieldScale = 2.2, turbulence = 0.5,
    drift = [0, 0], swirl = 0, aspect = 1,
  } = opts;

  const noise2 = makeNoise2D(rand);
  const octaves = 2 + Math.round(turbulence * 3);
  const gain = 0.42 + turbulence * 0.24;
  const ox = rand() * 500, oy = rand() * 500;

  const psi = new Float32Array(res * res);
  for (let j = 0; j < res; j++) {
    const ny = (j / (res - 1)) * fieldScale + oy;
    for (let i = 0; i < res; i++) {
      const nx = (i / (res - 1)) * fieldScale * aspect + ox;
      psi[j * res + i] = fbm(noise2, nx, ny, octaves, gain, 2.03);
    }
  }

  const vx = new Float32Array(res * res);
  const vy = new Float32Array(res * res);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const i0 = i > 0 ? i - 1 : i, i1 = i < res - 1 ? i + 1 : i;
      const j0 = j > 0 ? j - 1 : j, j1 = j < res - 1 ? j + 1 : j;
      let dx = psi[j * res + i1] - psi[j * res + i0];
      let dy = psi[j1 * res + i] - psi[j0 * res + i];
      let ux = dy, uy = -dx;                       // curl
      const cx = i / (res - 1) - 0.5, cy = j / (res - 1) - 0.5;
      ux += -cy * swirl * 0.06;
      uy += cx * swirl * 0.06;
      ux += drift[0] * 0.045;
      uy += drift[1] * 0.045;
      const m = Math.hypot(ux, uy) || 1;
      vx[j * res + i] = ux / m;
      vy[j * res + i] = uy / m;
    }
  }

  return {
    res, vx, vy,
    /** Bilinear sample in normalised [0,1] space; writes into out[0], out[1]. */
    sample(u, v, out) {
      let gx = u * (res - 1), gy = v * (res - 1);
      if (gx < 0) gx = 0; else if (gx > res - 1.001) gx = res - 1.001;
      if (gy < 0) gy = 0; else if (gy > res - 1.001) gy = res - 1.001;
      const i = gx | 0, j = gy | 0;
      const fx = gx - i, fy = gy - j;
      const a = j * res + i, b = a + 1, c = a + res, d = c + 1;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      out[0] = vx[a] * w0 + vx[b] * w1 + vx[c] * w2 + vx[d] * w3;
      out[1] = vy[a] * w0 + vy[b] * w1 + vy[c] * w2 + vy[d] * w3;
    },
  };
}
