// fold.js: flat folding, done honestly.
// A sheet is a stack of convex faces. Each face knows where it is now (p), where
// it was on the uncreased square (uv), which side is up, and its layer. A fold
// splits faces along a line, then turns everything on one side about that line.

export const S = Math.SQRT2;                      // half-diagonal of the unit square, held as a diamond
const EPS = 0.0055;                               // paper thickness

export const sheet = (diamond = true) => {
  const c = diamond ? [[0, -S], [S, 0], [0, S], [-S, 0]] : [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const uv = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return [{ p: c, uv, up: !diamond, z: 0, tag: 'base' }];   // models start pattern side down
};
// the crease that carries point a onto point b
export const carry = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = [b[0] - a[0], b[1] - a[1]]; return [m, [m[0] - d[1], m[1] + d[0]]]; };

const side = ([a, b], p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const mirror = ([a, b], p) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy); return [2 * (a[0] + t * dx) - p[0], 2 * (a[1] + t * dy) - p[1]]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;

function split(f, line) {
  const out = [[], []], n = f.p.length, k = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) * 1e-6, d = f.p.map((p) => { const s = side(line, p); return Math.abs(s) < k ? 0 : s; });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (d[i] >= 0) out[0].push([f.p[i], f.uv[i]]); if (d[i] <= 0) out[1].push([f.p[i], f.uv[i]]);
    if (d[i] * d[j] < 0) { const t = d[i] / (d[i] - d[j]), v = [mix(f.p[i], f.p[j], t), mix(f.uv[i], f.uv[j], t)]; out[0].push(v); out[1].push(v); }
  }
  return out.map((v) => { const g = { ...f, p: v.map((x) => x[0]), uv: v.map((x) => x[1]) }; return v.length > 2 && area(g.p) > 1e-6 ? g : null; });
}

// fold = { line, toward: a point on the moving side, only: [tags], tag, back }
// returns everything needed to draw any moment of it, plus the finished stack
export function plan(faces, fold) {
  const s = Math.sign(side(fold.line, fold.toward)), still = [], move = [];
  for (const f of faces) {
    if (fold.only && !fold.only.includes(f.tag)) { still.push(f); continue; }
    const [a, b] = split(f, fold.line); const [m, k] = s > 0 ? [a, b] : [b, a];
    if (m) move.push(m); if (k) still.push(k);
  }
  const zs = faces.map((f) => f.z), mz = move.map((f) => f.z), hi = Math.max(...zs), lo = Math.min(...zs), mh = Math.max(...mz), ml = Math.min(...mz);
  const pivot = fold.back ? (lo - 1 + ml) / 2 : (hi + 1 + mh) / 2;
  let after = [...still, ...move.map((f) => ({ ...f, p: f.p.map((q) => mirror(fold.line, q)), up: !f.up, z: 2 * pivot - f.z, tag: fold.tag || f.tag }))];
  const order = [...new Set(after.map((f) => f.z))].sort((a, b) => a - b); after = after.map((f) => ({ ...f, z: order.indexOf(f.z) }));
  const shift = order.indexOf(still.length ? still[0].z : 0) - (still.length ? still[0].z : 0);
  return { still, move, pivot, line: fold.line, s, back: !!fold.back, after, shift, empty: !move.length };
}

// faces in 3D at fold progress t (0..1). Valley folds rise toward the viewer.
export function pose(pl, t) {
  const out = pl.still.map((f) => ({ ...f, q: f.p.map((p) => [p[0], p[1], f.z * EPS]) }));
  const [a, b] = pl.line, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, th = Math.PI * t, c = Math.cos(th), sn = Math.sin(th), pz = pl.pivot * EPS;
  for (const f of pl.move) out.push({ ...f, moving: true, q: f.p.map((p) => {
    const rx = p[0] - a[0], ry = p[1] - a[1], al = rx * ux + ry * uy, px = rx - al * ux, py = ry - al * uy, d = Math.hypot(px, py), h = f.z * EPS - pz, e = pl.back ? -1 : 1;
    const nx = d ? px / d : 0, ny = d ? py / d : 0; const D = d * c + e * h * sn * -1, Z = e * d * sn + h * c;
    return [a[0] + al * ux + nx * D, a[1] + al * uy + ny * D, pz + Z];
  }) });
  return out;
}
export const flat = (faces) => faces.map((f) => ({ ...f, q: f.p.map((p) => [p[0], p[1], f.z * EPS]) }));

export function sequence(folds, diamond = true) {
  const plans = []; let f = sheet(diamond);
  for (const fo of folds) { const list = (fo.both || [fo]).map((x) => { const pl = plan(f, x); f = pl.after; return pl; }); plans.push(list); }
  return { plans, end: f };
}
// several folds can share one step; they overlap slightly so both hands look busy
export function at(seq, x) {
  const n = seq.plans.length; if (x >= n) return flat(seq.end);
  const i = Math.max(0, Math.floor(x)), list = seq.plans[i], t = x - i, k = t * list.length, j = Math.min(list.length - 1, Math.floor(k)), e = k - j;
  return pose(list[j], e < .5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2);
}

// ---------- the models -----------------------------------------------------
const L = [-S, 0], R = [S, 0], T = [0, S], B = [0, -S], t = 2 * S / (2 + S);
const mx = ([x, y]) => [-x, y], pair = (f) => ({ both: [f, { ...f, line: f.line.map(mx), toward: mx(f.toward) }] });
export const MODELS = {
  dog: { folds: [
    { say: 'Fold the top corner down to the bottom.', line: [L, R], toward: T, tag: 'front' },
    { say: 'Fold both side corners down for the ears.', ...pair({ line: [[-.22 * S, 0], [-.679 * S, -.321 * S]], toward: L, tag: 'ear' }) },
    { say: 'Turn up the tip of the front layer. That is the nose.', line: [[-1, -.76 * S], [1, -.76 * S]], toward: B, only: ['front'], tag: 'nose' },
    { say: 'Tuck the nose over once more.', line: [[-1, -.66 * S], [1, -.66 * S]], toward: B, only: ['nose', 'front'], tag: 'nose' },
    { say: 'Fold the back layer behind for the chin.', line: [[-1, -.70 * S], [1, -.70 * S]], toward: B, only: ['base'], back: true },
  ] },
  cup: { folds: [
    { say: 'Fold the bottom corner up to the top.', line: [L, R], toward: B, tag: 'front' },
    { say: 'Carry the left corner across to the far edge.', line: carry(L, [S - t, t]), toward: L, tag: 'side' },
    { say: 'And the right corner back over it.', line: carry(R, [t - S, t]), toward: R, tag: 'side' },
    { say: 'Fold the front flap down into the pocket.', line: [[-1, t], [1, t]], toward: T, only: ['front'], tag: 'lip' },
    { say: 'Fold the other flap behind. Fill and drink.', line: [[-1, t], [1, t]], toward: T, only: ['base'], back: true },
  ] },
  kabuto: { folds: [
    { say: 'Fold the top corner down to the bottom.', line: [L, R], toward: T, tag: 'front' },
    { say: 'Bring both side corners down to the point.', ...pair({ line: [[0, 0], [-1, -1]], toward: L, tag: 'flap' }) },
    { say: 'Fold those two points up to the peak.', line: [[-1, -S / 2], [1, -S / 2]], toward: B, only: ['flap'], tag: 'flap' },
    { say: 'Turn the tips outward. These are the horns.', both: [-1, 1].map((k) => ({ line: [[0, -S / 2], [k * .1735 * S, -.1735 * S]], toward: [k * .01, -.05], only: [k < 0 ? 'flap' : 'flap'], tag: 'horn', half: k })) },
    { say: 'Fold the front point up, over the horns.', line: [[-1, -.61 * S], [1, -.61 * S]], toward: B, only: ['front'], tag: 'brim' },
    { say: 'Roll it once more to make the brim.', line: [[-1, -.5 * S], [1, -.5 * S]], toward: B, only: ['front', 'brim'], tag: 'brim' },
    { say: 'Fold the last point away behind. Put it on.', line: [[-1, -.5 * S], [1, -.5 * S]], toward: B, only: ['base'], back: true },
  ] },
};
// the two flaps must turn independently, so give each side its own tag
MODELS.kabuto.folds[1].both = MODELS.kabuto.folds[1].both.map((f, i) => ({ ...f, tag: 'flap' + i }));
MODELS.kabuto.folds[2].only = ['flap0', 'flap1']; delete MODELS.kabuto.folds[2].tag;
MODELS.kabuto.folds[3].both.forEach((f, i) => { f.only = ['flap' + i]; f.tag = 'horn'; });
