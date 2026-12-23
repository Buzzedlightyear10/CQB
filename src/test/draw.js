// Draws plans into plain pixel arrays, so the reader can be tested without a browser.
// Every plan comes with the truth: its walls and openings.
class Sheet {
  constructor(w, h, bg = [250, 250, 248]) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) this.data.set([...bg, 255], i * 4); this.seed = 7; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  dot(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.data.set(c, (y * this.width + x) * 4); }
  line(x1, y1, x2, y2, w = 2, c = [20, 20, 20]) {
    const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L, h = w / 2;
    for (let y = Math.floor(Math.min(y1, y2) - h); y <= Math.max(y1, y2) + h; y++) for (let x = Math.floor(Math.min(x1, x2) - h); x <= Math.max(x1, x2) + h; x++) {
      const t = (x - x1) * ux + (y - y1) * uy, d = Math.abs((x - x1) * uy - (y - y1) * ux); if (t >= -0.01 && t <= L + 0.01 && d <= h) this.dot(x, y, c);
    }
  }
  arc(cx, cy, r, a0, a1, w = 2, c = [20, 20, 20]) { const n = Math.ceil(r * Math.abs(a1 - a0)); for (let i = 0; i < n; i++) { const p = a0 + (a1 - a0) * i / n, q = a0 + (a1 - a0) * (i + 1) / n; this.line(cx + r * Math.cos(p), cy + r * Math.sin(p), cx + r * Math.cos(q), cy + r * Math.sin(q), w, c); this.dot(cx + r * Math.cos(p), cy + r * Math.sin(p), c); } }
  // pencil line: wanders a little, never quite straight
  rough(x1, y1, x2, y2, w = 3, c = [70, 70, 75], amp = 4) {
    const L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(2, Math.round(L / 30)), nx = -(y2 - y1) / L, ny = (x2 - x1) / L, ph = this.rnd() * 6; let px = x1, py = y1;
    for (let i = 1; i <= n; i++) { const k = i / n, o = Math.sin(ph + k * 5) * amp * Math.sin(k * Math.PI) + (this.rnd() - 0.5) * 1.5, x = x1 + (x2 - x1) * k + nx * o, y = y1 + (y2 - y1) * k + ny * o; this.line(px, py, x, y, w, c); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.dot(x + a, y + b, c); px = x; py = y; }
  }
  // stand-in for lettering: small separate strokes
  scribble(x, y, n = 5, s = 12, c = [30, 30, 30]) { for (let i = 0; i < n; i++) { const X = x + i * s * 0.9; this.line(X, y, X, y + s, 2, c); this.line(X, y, X + s * 0.5, y + s * 0.5, 2, c); } }
  // uneven light and paper grain, as in a phone photo
  photo() { const d = this.data; for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) { const k = 0.5 + 0.45 * (x / this.width) - 0.14 * (y / this.height) + (this.rnd() - 0.5) * 0.05, i = (y * this.width + x) * 4; for (let j = 0; j < 3; j++) d[i + j] *= k; } return this; }
}
// The test house, in metres: 12 x 8 with a hall and four rooms.
const HOUSE = {
  w: 12, h: 8,
  walls: [
    { a: [0, 0], b: [12, 0], ops: [[2, 3.6, 'w'], [8, 9.6, 'w']] },
    { a: [12, 0], b: [12, 8], ops: [[5, 6.4, 'w']] },
    { a: [0, 8], b: [12, 8], ops: [[5.5, 6.5, 'd', 0, -1]] },
    { a: [0, 0], b: [0, 8], ops: [[1.5, 2.9, 'w']] },
    { a: [5, 0], b: [5, 8], ops: [[1.5, 2.4, 'd', 0, 1], [5.2, 6.1, 'd', 1, -1]] },
    { a: [5, 4], b: [12, 4], ops: [[2.2, 3.1, 'd', 0, 1]] },
    { a: [0, 4.6], b: [5, 4.6], ops: [] },
  ],
};
const MARGIN = 130;
function house(style, { ppm = 80, house = HOUSE, extras = true, outer = 0.2 } = {}) {
  const W = house.w * ppm + MARGIN * 2, H = house.h * ppm + MARGIN * 2, blue = style === 'blue', s = new Sheet(W, H, blue ? [28, 66, 140] : undefined);
  const ink = blue ? [232, 240, 250] : [20, 20, 20], X = p => [MARGIN + p[0] * ppm, MARGIN + p[1] * ppm], th = 0.2 * ppm, sketch = style === 'sketch';
  const L = (a, b, w, c = ink) => sketch ? s.rough(a[0], a[1], b[0], b[1], 3) : s.line(a[0], a[1], b[0], b[1], w, c), bg = blue ? [28, 66, 140] : [250, 250, 248];
  const truth = [];
  // double-line walls: solid first, then hollowed out, so the junctions stay open as on real plans
  const passes = style === 'double' ? [[th, ink], [th - 4, bg]] : [[th, ink]];
  for (const [w, c] of passes) for (const q of house.walls) {
    const a = X(q.a), b = X(q.b), len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], at = d => [a[0] + u[0] * d, a[1] + u[1] * d];
    let cur = 0; const stops = [...q.ops.map(o => [o[0] * ppm, o[1] * ppm]), [len, len]], inset = c === bg ? 2 : 0;
    stops.forEach(([p, e], i) => { const lo = cur === 0 ? (sketch ? 0 : -w / 2) : cur + inset, hi = p === len ? len + (sketch ? 0 : w / 2) : p - inset, rim = (q.a[0] === q.b[0] && (q.a[0] === 0 || q.a[0] === house.w)) || (q.a[1] === q.b[1] && (q.a[1] === 0 || q.a[1] === house.h)); if (hi - lo > 1) L(at(lo), at(hi), rim ? w * outer / 0.2 : w, c); cur = e; });
  }
  for (const q of house.walls) {
    const a = X(q.a), b = X(q.b), len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-u[1], u[0]], at = (d, o = 0) => [a[0] + u[0] * d + n[0] * o, a[1] + u[1] * d + n[1] * o];
    truth.push({ a, b, ops: q.ops.map(o => ({ s: o[0] * ppm, e: o[1] * ppm, k: o[2] })) });
    for (const [p0, p1, k, hinge = 0, side = 1] of q.ops) {
      const p = p0 * ppm, e = p1 * ppm, g = e - p;
      if (k === 'w') { const f = sketch ? 7 : th / 2 - 1; for (const o of sketch ? [-f, f] : [-f, 0, f]) L(at(p, o), at(e, o), 2); if (sketch) { L(at(p, -f), at(p, f), 2); L(at(e, -f), at(e, f), 2); } }
      if (k === 'd') { const c = at(hinge ? e : p), tip = [c[0] + n[0] * side * g, c[1] + n[1] * side * g]; L(c, tip, 2); const other = at(hinge ? p : e), a0 = Math.atan2(other[1] - c[1], other[0] - c[0]); let a1 = Math.atan2(tip[1] - c[1], tip[0] - c[0]); while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI; while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI; s.arc(c[0], c[1], g, a0, a1, 2, sketch ? [70, 70, 75] : ink); }
    }
  }
  if (extras) {
    s.scribble(...X([2, 2.4]), 6, 12, sketch ? [70, 70, 75] : ink); s.scribble(...X([8, 6]), 7, 12, sketch ? [70, 70, 75] : ink);
    const y = MARGIN - 60, a = X([0, 0]), b = X([house.w, 0]); L([a[0], y], [b[0], y], 1.6); for (const p of [a, b]) L([p[0], y - 9], [p[0], y + 9], 1.6);
    if (!sketch) { const t = X([9.5, 5.5]); for (const [p, q] of [[[0, 0], [90, 0]], [[90, 0], [90, 60]], [[90, 60], [0, 60]], [[0, 60], [0, 0]]]) L([t[0] + p[0], t[1] + p[1]], [t[0] + q[0], t[1] + q[1]], 1.6); }
  }
  return { sheet: s, truth, ppm, X };
}
module.exports = { Sheet, house, HOUSE, MARGIN };
