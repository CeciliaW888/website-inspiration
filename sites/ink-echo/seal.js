// seal.js — procedural seal-script (篆刻) chop generator.
// Given up to three initials, we compose a vermillion "yang" seal: a carved
// border frame and, for each character, a pseudo seal-script glyph built from
// stacked horizontal bars and vertical connectors on a 3×3 lattice, seeded by
// the character code so the same initials always carve the same stone.
const mulberry32 = (a) => () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

const RED = '#c8351f';

export function generateSeal(text, px = 280) {
  const chars = [...String(text || '').trim()].filter(c => c.trim()).slice(0, 3);
  if (chars.length === 0) chars.push('墨');

  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d');
  ctx.fillStyle = RED;

  const m = px * 0.085;               // margin
  const inner = px - m * 2;

  drawFrame(ctx, m, m, inner, px);

  const pad = inner * 0.14;
  const cellH = (inner - pad * 2) / chars.length;
  for (let i = 0; i < chars.length; i++) {
    const seed = chars[i].codePointAt(0) * 2654435761 + i * 40503;
    drawGlyph(ctx, m + pad, m + pad + i * cellH, inner - pad * 2, cellH * 0.9, mulberry32(seed >>> 0));
  }

  // carved-stone chipping: bite out speckles so the print looks stamped, not printed
  ctx.globalCompositeOperation = 'destination-out';
  const rng = mulberry32(9173 + chars.length);
  for (let i = 0; i < px * 3; i++) {
    const x = rng() * px, y = rng() * px, r = rng() * 1.8 + 0.3;
    ctx.globalAlpha = 0.35 + rng() * 0.5;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function bar(ctx, x, y, w, h) {
  const r = Math.min(w, h) * 0.32;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.fill();
}

function drawFrame(ctx, x, y, size, px) {
  const t = px * 0.05;               // frame thickness
  bar(ctx, x, y, size, t);           // top
  bar(ctx, x, y + size - t, size, t);// bottom
  bar(ctx, x, y, t, size);           // left
  bar(ctx, x + size - t, y, t, size);// right
}

// A pseudo seal-script glyph on a fixed 3×3 lattice: three horizontal bars
// crossed by three vertical columns, with hooks — the squared, archaic
// density of 篆书. Every character sits on the same grid, the way real
// seal-script glyphs share a module, so characters in the same stamp read
// as one carved system rather than a jumble of unrelated densities.
function drawGlyph(ctx, x, y, w, h, rng) {
  const t = Math.min(w, h) * 0.11;   // stroke thickness
  const rows = 3, cols = 3;
  const gap = (h - t) / (rows - 1);
  const colGap = (w - t) / (cols - 1);

  // horizontal bars on the three lattice rows, some inset to break the rhythm
  for (let i = 0; i < rows; i++) {
    const yy = y + i * gap;
    const inset = rng() < 0.4 ? w * (0.1 + rng() * 0.18) : 0;
    const side = rng() < 0.5 ? 0 : 1;
    const bx = x + inset * side;
    const bw = w - inset;
    bar(ctx, bx, yy, bw, t);
  }
  // vertical connectors on the three lattice columns, each spanning a
  // randomly chosen pair of rows
  for (let cI = 0; cI < cols; cI++) {
    if (rng() < 0.15) continue;                  // occasional skipped column for rhythm
    const cx = x + cI * colGap;
    const a = (rng() * rows) | 0;
    let b = (rng() * rows) | 0;
    if (b === a) b = Math.min(rows - 1, a + 1);
    const y0 = y + Math.min(a, b) * gap;
    const y1 = y + Math.max(a, b) * gap + t;
    bar(ctx, Math.max(x, Math.min(cx, x + w - t)), y0, t, y1 - y0);
  }
  // a small hook flourish
  if (rng() < 0.7) {
    const hx = x + w - t, hy = y + h - t;
    bar(ctx, hx - w * 0.22, hy, w * 0.22 + t, t);
  }
}
