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
  scribble(x, y, n = 5, s = 12, c = [30, 30, 30], w = 2) { for (let i = 0; i < n; i++) { const X = x + i * s * 0.9; this.line(X, y, X, y + s, w, c); this.line(X, y, X + s * 0.5, y + s * 0.5, w, c); } }
  // the softness of a scan or a small picture blown up
  blur(n = 1) { const W = this.width, H = this.height, d = this.data; for (let k = 0; k < n; k++) { const o = new Uint8ClampedArray(d); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v += o[((y + b) * W + x + a) * 4 + c]; d[(y * W + x) * 4 + c] = v / 9; } } return this; }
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
const MARGIN = 130, GREY = [127, 127, 127], GLASS = [90, 140, 220], FILL = [120, 150, 205];
// What plan sellers add to a rendered plan: tiled floors, a bed, a sofa, a table, a lawn with plants and a red plot boundary.
// Fills go only on bare paper, so walls, doors and windows stay as drawn. Fits the test house (12 x 8 m).
function furnish(s, X, ppm, house, greyBed) {
  const box = (x0, y0, x1, y1, f, over) => { const [a, b] = X([x0, y0]), [c, d] = X([x1, y1]); for (let y = Math.round(b); y < d; y++) for (let x = Math.round(a); x < c; x++) { const i = (y * s.width + x) * 4; if (over || (s.data[i] === 250 && s.data[i + 2] === 248)) s.data.set(f(x, y), i); } };
  const rect = (x0, y0, x1, y1, w = 2, c = [20, 20, 20]) => { const [a, b] = X([x0, y0]), [e, d] = X([x1, y1]); s.line(a, b, e, b, w, c); s.line(e, b, e, d, w, c); s.line(e, d, a, d, w, c); s.line(a, d, a, b, w, c); };
  const disc = (x, y, r, c) => { const [cx, cy] = X([x, y]), R = r * ppm; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) if (u * u + v * v <= R * R) s.dot(cx + u, cy + v, c); };
  // a tiled floor in the top-left room, a lawn below the bottom-left room
  box(0.12, 0.12, 4.88, 4.48, (x, y) => (x - MARGIN) % (0.6 * ppm) < 1 || (y - MARGIN) % (0.6 * ppm) < 1 ? [140, 180, 215, 255] : [205, 228, 245, 255]);
  box(0.12, 8.12, 4.9, 9.4, () => [200, 232, 200, 255]);
  // a bed, shaded grey, with a dark spread and two pillows. greyBed: its head against the top wall and its turned-back sheet shaded down
  // its left side, from dark grey through the walls' own grey to white, as some sellers draw it
  if (greyBed) { const x0 = X([9.7, 0])[0]; box(9.7, 0.1, 11.8, 2.3, x => { const v = Math.min(240, 95 + (x - x0) * 1.6); return [v, v, v, 255]; }); box(10.2, 1.0, 11.7, 2.2, (x, y) => x % 9 < 2 && y % 9 < 2 ? [240, 240, 240, 255] : [60, 70, 110, 255], true); rect(9.7, 0.1, 11.8, 2.3, 3); for (const x of [10.25, 11.0]) { box(x, 0.25, x + 0.7, 0.7, () => [215, 215, 218, 255], true); rect(x, 0.25, x + 0.7, 0.7); } } else {
  box(9.4, 0.25, 11.6, 2.4, (x, y) => [150 + (x % 25), 152 + (x % 25), 158 + (x % 25), 255]); box(9.5, 1.1, 11.5, 2.3, (x, y) => x % 9 < 2 && y % 9 < 2 ? [240, 240, 240, 255] : [60, 70, 110, 255], true); rect(9.4, 0.25, 11.6, 2.4, 3);
  for (const x of [9.6, 10.6]) { box(x, 0.4, x + 0.8, 0.85, () => [215, 215, 218, 255]); rect(x, 0.4, x + 0.8, 0.85); } }
  // a sofa with three cushions, and a table with six chairs
  box(0.5, 7.0, 3.5, 7.7, () => [205, 205, 205, 255]); rect(0.5, 7.0, 3.5, 7.7, 3); for (const x of [1.5, 2.5]) s.line(...X([x, 7.0]), ...X([x, 7.7]), 2, [20, 20, 20]);
  box(7.4, 5.6, 9.2, 6.5, (x, y) => [185 + (y % 20), 210 + (y % 20) / 2, 240, 255]); rect(7.4, 5.6, 9.2, 6.5, 6);
  for (const x of [7.6, 8.1, 8.6]) for (const y of [5.05, 6.6]) { box(x, y, x + 0.45, y + 0.45, () => [215, 215, 215, 255]); rect(x, y, x + 0.45, y + 0.45); }
  // a hedge along the lawn: leafy green, with red and yellow flowers
  for (let x = 0.3; x < 4.75; x += 0.3) { disc(x, 9.2, 0.2, [60, 160, 60, 255]); disc(x + 0.06, 9.15, 0.06, x % 0.6 < 0.3 ? [225, 60, 60, 255] : [240, 200, 40, 255]); }
  // the plot boundary round the front yard, thick and red, running into the house at both corners
  const B = [[0, house.h], [0, house.h + 1.45], [house.w, house.h + 1.45], [house.w, house.h]].map(X); for (let i = 0; i < 3; i++) s.line(...B[i], ...B[i + 1], 7, [225, 95, 95, 255]);
}
// leaves: false draws each door as many sellers' plans do, as a gap with one line across it along a face of the wall.
// glass: 'face' draws each window as one glass line along the outer face, as some architects do.
// An opening of kind 'G' is a garage door, drawn as a line along each face of the wall ('G1': the outer face only); the truth calls it 'g'.
// style 'blueprint': white on blue, hollow walls with a pale fill, thinner inside than out, door leaves drawn like little walls, thick soft pen lines.
function house(style, { ppm = 80, house = HOUSE, extras = true, outer = 0.2, leaves = true, glass = 'panes', greyBed = false } = {}) {
  const bp = style === 'blueprint', W = house.w * ppm + MARGIN * 2, H = house.h * ppm + MARGIN * 2, blue = style === 'blue' || bp, s = new Sheet(W, H, blue ? [28, 66, 140] : undefined);
  const ink = blue ? [232, 240, 250] : [20, 20, 20], X = p => [MARGIN + p[0] * ppm, MARGIN + p[1] * ppm], th = 0.2 * ppm, sketch = style === 'sketch', rendered = style === 'rendered', pen = bp ? 3 : 2;
  const L = (a, b, w, c = ink) => sketch ? s.rough(a[0], a[1], b[0], b[1], 3) : s.line(a[0], a[1], b[0], b[1], w, c), bg = blue ? [28, 66, 140] : [250, 250, 248];
  const isRim = q => (q.a[0] === q.b[0] && (q.a[0] === 0 || q.a[0] === house.w)) || (q.a[1] === q.b[1] && (q.a[1] === 0 || q.a[1] === house.h)), wallW = q => bp ? (isRim(q) ? 15 : 9) : isRim(q) ? th * outer / 0.2 : th;
  const truth = [];
  // double-line walls: solid first, then hollowed out, so the junctions stay open as on real plans. Rendered plans fill them grey instead.
  const passes = style === 'double' ? [[th, ink], [th - 4, bg]] : rendered ? [[th, ink], [th - 4, GREY]] : bp ? [[th, ink], [th - 4, FILL]] : [[th, ink]];
  for (const [w, c] of passes) for (const q of house.walls) {
    const a = X(q.a), b = X(q.b), len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], at = d => [a[0] + u[0] * d, a[1] + u[1] * d];
    let cur = 0; const stops = [...q.ops.map(o => [o[0] * ppm, o[1] * ppm]), [len, len]], inset = c === bg || c === GREY || c === FILL ? 2 : 0, ww = bp ? wallW(q) - (c === FILL ? 4 : 0) : w;
    stops.forEach(([p, e], i) => { const lo = cur === 0 ? (sketch ? 0 : -ww / 2) : cur + inset, hi = p === len ? len + (sketch ? 0 : ww / 2) : p - inset; if (hi - lo > 1) L(at(lo), at(hi), bp ? ww : isRim(q) ? w * outer / 0.2 : w, c); cur = e; });
  }
  for (const q of house.walls) {
    const a = X(q.a), b = X(q.b), len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-u[1], u[0]], at = (d, o = 0) => [a[0] + u[0] * d + n[0] * o, a[1] + u[1] * d + n[1] * o];
    truth.push({ a, b, ops: q.ops.filter(o => o[2] !== 'x').map(o => ({ s: o[0] * ppm, e: o[1] * ppm, k: o[2][0] === 'G' ? 'g' : o[2], ...(o[2] === 'd' ? { hinge: o[3] || 0, side: o[4] === undefined ? 1 : o[4] } : {}) })) });
    for (const [p0, p1, k, hinge = 0, side = 1, open = 90] of q.ops) { // open: how far a door stands open, in degrees
      const p = p0 * ppm, e = p1 * ppm, g = e - p;
      if (k === 'w' && glass === 'face') { const rim = (q.a[0] === q.b[0] && (q.a[0] === 0 || q.a[0] === house.w)) || (q.a[1] === q.b[1] && (q.a[1] === 0 || q.a[1] === house.h)), f = (rim ? th * outer / 0.2 : th) / 2 - 1; L(at(p, -f), at(e, -f), 2); continue; }
      if (k === 'w') { const f = sketch ? 7 : bp ? wallW(q) / 2 - 1 : th / 2 - 1; for (const o of sketch ? [-f, f] : [-f, 0, f]) L(at(p, o), at(e, o), bp ? 2 : 2, rendered ? GLASS : ink); if (sketch) { L(at(p, -f), at(p, f), 2); L(at(e, -f), at(e, f), 2); } }
      if (k[0] === 'G') { const f = bp ? wallW(q) / 2 - 1 : (isRim(q) ? th * outer / 0.2 : th) / 2 - 1; for (const o of k === 'G1' ? [-f] : [-f, f]) L(at(p, o), at(e, o), 2); continue; } // a garage door: a line along each face of the wall (G1: the outer one only), nothing between
      if (k === 'x') { for (const o of [-1, 1]) L(at(p, o * (th / 2 - 1)), at(e, o * (th / 2 - 1)), 2); continue; } // a sliver left by the drafting, not an opening
      if (k === 'd' && !leaves) { const rim = (q.a[0] === q.b[0] && (q.a[0] === 0 || q.a[0] === house.w)) || (q.a[1] === q.b[1] && (q.a[1] === 0 || q.a[1] === house.h)), f = (rim ? th * outer / 0.2 : th) / 2 - 1; L(at(p, side * f), at(e, side * f), 2); continue; }
      if (k === 'f') { const tip = at((p + e) / 2, side * g * 0.35); for (const c of [at(p), at(e)]) if (bp) { L(c, tip, 8); L(c, tip, 4, FILL); } else L(c, tip, pen); continue; } // a folding door: two leaves folded part way out, meeting in a point
      if (k === 'd') { const c = at(hinge ? e : p), v = hinge ? -1 : 1, co = open === 90 ? 0 : Math.cos(open * Math.PI / 180), si = open === 90 ? 1 : Math.sin(open * Math.PI / 180), tip = [c[0] + (u[0] * v * co + n[0] * side * si) * g, c[1] + (u[1] * v * co + n[1] * side * si) * g]; if (bp) { L(c, tip, 8); L(c, tip, 4, FILL); } else L(c, tip, pen); /* a blueprint draws the leaf as a little wall */ const other = at(hinge ? p : e), a0 = Math.atan2(other[1] - c[1], other[0] - c[0]); let a1 = Math.atan2(tip[1] - c[1], tip[0] - c[0]); while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI; while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI; s.arc(c[0], c[1], g, a0, a1, pen, sketch ? [70, 70, 75] : ink); }
    }
  }
  if (rendered && extras) furnish(s, X, ppm, house, greyBed);
  if (extras) {
    s.scribble(...X([2, 2.4]), 6, 12, sketch ? [70, 70, 75] : ink, pen); s.scribble(...X([8, 6]), 7, 12, sketch ? [70, 70, 75] : ink, pen);
    const y = MARGIN - 60, a = X([0, 0]), b = X([house.w, 0]), lw = bp ? pen : 1.6; L([a[0], y], [b[0], y], lw); for (const p of [a, b]) L([p[0], y - 9], [p[0], y + 9], lw);
    if (!sketch) { const t = X([9.5, 5.5]); for (const [p, q] of [[[0, 0], [90, 0]], [[90, 0], [90, 60]], [[90, 60], [0, 60]], [[0, 60], [0, 0]]]) L([t[0] + p[0], t[1] + p[1]], [t[0] + q[0], t[1] + q[1]], lw); }
  }
  if (bp) s.blur(2);
  return { sheet: s, truth, ppm, X };
}
module.exports = { Sheet, house, HOUSE, MARGIN };
