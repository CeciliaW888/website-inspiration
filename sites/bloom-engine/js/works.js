// works.js — the permanent collection. Eight seeds, each a genuinely
// different reading of the same four hundred lines of engine.

export const HERO = {
  name: 'Overture',
  seed: 0x2c7f91a4,
  params: {
    recipe: 'analogous-spark', baseHue: 268, fieldScale: 2.05, turbulence: 0.42,
    particles: 6400, life: 340, stepLen: 0.0022, weight: 1.9, alpha: 0.058,
    blend: 'lighter', spawn: 'uniform', swirl: 0.35, colorScale: 1.3, sparkChance: 0.08,
  },
};

export const WORKS = [
  {
    name: 'Silk Storm',
    seed: 0x5a1d0c7e,
    label: 'Ten thousand filaments pulled through one storm cell. The field turns twice and the ink never lifts.',
    params: {
      recipe: 'analogous-spark', baseHue: 232, fieldScale: 2.3, turbulence: 0.34,
      particles: 6200, life: 340, stepLen: 0.0022, weight: 1.9, alpha: 0.06,
      blend: 'lighter', spawn: 'uniform', swirl: 0.2, colorScale: 1.4, sparkChance: 0.07,
    },
  },
  {
    name: 'Kelp Cathedral',
    seed: 0x11b3e4d2,
    label: 'A low field weighted upward, read as a nave. Growth is only advection with an opinion about gravity.',
    params: {
      recipe: 'monochrome-ember', baseHue: 158, fieldScale: 1.35, turbulence: 0.3,
      particles: 5200, life: 480, stepLen: 0.0026, weight: 2.4, alpha: 0.05,
      blend: 'lighter', spawn: 'edge', drift: [0, -1.1], swirl: 0, colorScale: 1.1, sparkChance: 0.05,
    },
  },
  {
    name: 'Ember Field',
    seed: 0x7f42a019,
    label: 'Particles released along the lower edge and given buoyancy. Additive ink: every crossing burns a little brighter.',
    params: {
      recipe: 'monochrome-ember', baseHue: 52, fieldScale: 3.4, turbulence: 0.72,
      particles: 6200, life: 420, stepLen: 0.0028, weight: 1.5, alpha: 0.042,
      blend: 'lighter', spawn: 'edge', drift: [0, -1.35], swirl: 0.15, colorScale: 2.1, sparkChance: 0.14,
    },
  },
  {
    name: 'Glass Meridian',
    seed: 0x3d9c2b60,
    label: 'One meridian at very low turbulence. The strokes are nearly parallel, which is why the small deviations read as glass.',
    params: {
      recipe: 'complementary-muted', baseHue: 214, fieldScale: 0.95, turbulence: 0.12,
      particles: 5600, life: 400, stepLen: 0.0024, weight: 1.7, alpha: 0.055,
      blend: 'lighter', spawn: 'column', drift: [0, 0.7], swirl: 0, colorScale: 0.9, sparkChance: 0.06,
    },
  },
  {
    name: 'Moth Garden',
    seed: 0x68e5177b,
    label: 'Short lives, wide scatter, a muted complement. The field is soft enough that no two strokes ever agree on a direction.',
    params: {
      recipe: 'complementary-muted', baseHue: 322, fieldScale: 4.8, turbulence: 0.82,
      particles: 8200, life: 145, stepLen: 0.0022, weight: 2.6, alpha: 0.058,
      blend: 'lighter', spawn: 'uniform', swirl: 0, colorScale: 2.6, sparkChance: 0.1,
    },
  },
  {
    name: 'Salt Wind',
    seed: 0x0a6d33f5,
    label: 'Vellum ground, dark ink, no additive blending. Density here is subtractive — the paper is spent, not lit.',
    params: {
      recipe: 'duotone-vellum', baseHue: 206, fieldScale: 1.9, turbulence: 0.44,
      particles: 6000, life: 330, stepLen: 0.0023, weight: 1.6, alpha: 0.045,
      blend: 'source-over', spawn: 'uniform', drift: [1.1, 0], swirl: 0, colorScale: 1.5, sparkChance: 0.07,
    },
  },
  {
    name: 'Iron Lily',
    seed: 0x9c0f5ae3,
    label: 'A radial release against a swirl term. The curl fights the rotation and loses slowly, from the outside in.',
    params: {
      recipe: 'triad-ash', baseHue: 28, fieldScale: 2.9, turbulence: 0.48,
      particles: 6400, life: 310, stepLen: 0.0021, weight: 1.8, alpha: 0.055,
      blend: 'lighter', spawn: 'ring', swirl: 1.5, colorScale: 1.6, sparkChance: 0.09,
    },
  },
  {
    name: 'Vellum Tide',
    seed: 0x4e21c8d7,
    label: 'A horizontal band let go into a long, wide field. Read left to right it is a tide; read as ink it is a stain.',
    params: {
      recipe: 'duotone-vellum', baseHue: 96, fieldScale: 1.15, turbulence: 0.22,
      particles: 5400, life: 430, stepLen: 0.0025, weight: 1.5, alpha: 0.04,
      blend: 'source-over', spawn: 'band', drift: [1.5, 0], swirl: 0, colorScale: 1.0, sparkChance: 0.06,
    },
  },
];
