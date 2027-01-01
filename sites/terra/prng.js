// prng.js — deterministic seeded randomness + world naming.
// mulberry32 is fast, well-distributed, and reproducible across machines,
// which is what makes a world shareable by ?seed=.

export function hashString(str) {
  // FNV-1a 32-bit — turns any designation string into a stable uint32 seed.
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A small Rng wrapper with the conveniences a generator wants.
export class Rng {
  constructor(seed) {
    this.next = mulberry32(seed >>> 0);
  }
  float() { return this.next(); }
  range(min, max) { return min + (max - min) * this.next(); }
  int(min, max) { return Math.floor(this.range(min, max + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  // Weighted pick: weights parallel to items.
  weighted(items, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }
}

// Pronounceable designations. Survey worlds get a catalogue name that
// feels charted, not random: a prefix glyph, a syllabic root, a suffix index.
const PREFIXES = ['KEP', 'GLI', 'HD', 'TRAPP', 'PROX', 'WOLF', 'ROSS', 'LALN', 'TAU', 'VELA', 'CYG', 'ERID'];
const ROOTS = ['aris', 'oria', 'esse', 'undi', 'alba', 'omea', 'ythe', 'oros', 'aden', 'ivos', 'ulca', 'enna'];
const SUFFIX = ['b', 'c', 'd', 'e', 'f', 'g', 'h'];

export function designationFromSeed(seed) {
  const r = new Rng(seed);
  const prefix = r.pick(PREFIXES);
  const num = r.int(100, 9999);
  const root = r.pick(ROOTS);
  const suffix = r.pick(SUFFIX);
  // Non-breaking space keeps the suffix letter glued to the root so the
  // designation never orphans a lone character on its own line.
  return `${prefix}-${num}${root} ${suffix}`.toUpperCase();
}

// Fresh random seed for RESURVEY — a base-36 token that reads like a log ID.
export function randomSeedToken() {
  const n = (Math.random() * 0xffffffff) >>> 0;
  return n.toString(36).toUpperCase().padStart(6, '0');
}
