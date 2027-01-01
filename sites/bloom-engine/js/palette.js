// palette.js — procedural OKLCH harmonies with a fixed lightness spine.
//
// The constraint that makes randomness look deliberate: hue and chroma are
// free to wander, lightness is not. Every palette is built on the same
// ladder of L values, and chroma is capped by how much a given lightness can
// physically carry before the colour leaves sRGB. Random becomes curated.

const CBRT = Math.cbrt;

export function oklchToRgb(L, C, H) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const inGamut = (rgb) => rgb.every((c) => c >= -0.0008 && c <= 1.0008);

/** Reduce chroma until the colour is representable, then encode to sRGB hex. */
export function oklchToHex(L, C, H) {
  let c = C;
  let rgb = oklchToRgb(L, c, H);
  for (let i = 0; i < 28 && !inGamut(rgb); i++) {
    c *= 0.93;
    rgb = oklchToRgb(L, c, H);
  }
  return (
    '#' +
    rgb
      .map((v) => {
        const n = Math.round(Math.min(1, Math.max(0, enc(v))) * 255);
        return n.toString(16).padStart(2, '0');
      })
      .join('')
  );
}

/** Peak chroma sRGB can hold at a given lightness — a smooth approximation. */
export function chromaCap(L) {
  return 0.32 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, L))), 1.05);
}

const SPINE_DARK = [0.34, 0.47, 0.60, 0.73, 0.85];
const SPINE_LIGHT = [0.26, 0.34, 0.43, 0.52, 0.62];

export const RECIPES = {
  'analogous-spark': {
    label: 'Analogous · Spark',
    note: 'Four neighbours and one dissenter.',
    ground: 'dark',
    hues: [-27, -13, 0, 15, 163],
    chroma: [0.07, 0.11, 0.15, 0.12, 0.20],
    spine: SPINE_DARK,
  },
  'complementary-muted': {
    label: 'Complementary · Muted',
    note: 'Two poles, both talking quietly.',
    ground: 'dark',
    hues: [0, 9, 178, 189, 172],
    chroma: [0.05, 0.075, 0.06, 0.09, 0.13],
    spine: [0.31, 0.44, 0.57, 0.70, 0.84],
  },
  'monochrome-ember': {
    label: 'Monochrome · Ember',
    note: 'One hue, climbing into heat.',
    ground: 'dark',
    hues: [-6, -2, 2, 6, 10],
    chroma: [0.035, 0.085, 0.135, 0.185, 0.215],
    spine: [0.26, 0.40, 0.55, 0.71, 0.87],
  },
  'triad-ash': {
    label: 'Triad · Ash',
    note: 'Three directions, dust on all of them.',
    ground: 'dark',
    hues: [0, 117, 236, 8, 128],
    chroma: [0.045, 0.055, 0.05, 0.085, 0.145],
    spine: SPINE_DARK,
  },
  'duotone-vellum': {
    label: 'Duotone · Vellum',
    note: 'Dark ink spent on pale paper.',
    ground: 'light',
    hues: [0, 4, 152, 158, 146],
    chroma: [0.055, 0.085, 0.09, 0.065, 0.115],
    spine: SPINE_LIGHT,
  },
};

export const RECIPE_KEYS = Object.keys(RECIPES);

/**
 * Build a five-colour harmony. `rand` is the artwork's seeded PRNG, so the
 * palette is as reproducible as the geometry it colours.
 */
export function makePalette(key, rand, baseHueIn) {
  const r = RECIPES[key] ? key : 'analogous-spark';
  const rec = RECIPES[r];
  const baseHue = baseHueIn == null ? rand() * 360 : baseHueIn;
  const jL = () => (rand() - 0.5) * 0.035;
  const jH = () => (rand() - 0.5) * 11;

  const colors = rec.hues.map((dh, i) => {
    const L = Math.min(0.95, Math.max(0.14, rec.spine[i] + jL()));
    const H = (baseHue + dh + jH() + 360) % 360;
    const C = Math.min(rec.chroma[i] * (0.86 + rand() * 0.3), chromaCap(L));
    return { L, C, H, hex: oklchToHex(L, C, H) };
  });

  const light = rec.ground === 'light';
  const bgL = light ? 0.935 + (rand() - 0.5) * 0.02 : 0.128 + (rand() - 0.5) * 0.02;
  const bgC = light ? 0.014 : 0.019;
  const bgH = (baseHue + (light ? 34 : 12)) % 360;

  return {
    key: r,
    label: rec.label,
    note: rec.note,
    baseHue,
    light,
    bg: { L: bgL, C: bgC, H: bgH, hex: oklchToHex(bgL, bgC, bgH) },
    colors,
    spark: colors[colors.length - 1],
  };
}
