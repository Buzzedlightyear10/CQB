const test = require('node:test'), assert = require('node:assert');
const { Sheet, house, HOUSE } = require('./draw.js'), R = require('../mapread.js');

const distToLine = (p, w) => { const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy); return Math.abs((p[0] - w.a[0]) * dy - (p[1] - w.a[1]) * dx) / L; };
const along = (p, w) => { const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy); return ((p[0] - w.a[0]) * dx + (p[1] - w.a[1]) * dy) / L; };
const len = w => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
// share of a true wall that the found walls cover
function cover(t, found, tol) { let n = 0; const N = 60; for (let i = 0; i <= N; i++) { const p = [t.a[0] + (t.b[0] - t.a[0]) * i / N, t.a[1] + (t.b[1] - t.a[1]) * i / N]; if (found.some(w => distToLine(p, w) < tol && along(p, w) > -tol && along(p, w) < len(w) + tol)) n++; } return n / (N + 1); }
function check(got, truth, size, { tol = 0.015, extra = 2 } = {}) {
  const T = size * tol;
  for (const t of truth) assert.ok(cover(t, got.walls, T) > 0.95, `wall ${t.a} to ${t.b} covered ${cover(t, got.walls, T).toFixed(2)}\n${JSON.stringify(got.walls.map(w => [w.a.map(Math.round), w.b.map(Math.round)]))}`);
  const odd = got.walls.filter(w => cover(w, truth, T) < 0.8); assert.ok(odd.length <= extra, `extra walls: ${JSON.stringify(odd.map(w => [w.a.map(Math.round), w.b.map(Math.round)]))}`);
}
function checkOps(got, truth, size, kinds = 'dw') {
  const T = size * 0.025;
  for (const t of truth) for (const o of t.ops) {
    if (!kinds.includes(o.k)) continue;
    const mid = (o.s + o.e) / 2 / len(t), p = [t.a[0] + (t.b[0] - t.a[0]) * mid, t.a[1] + (t.b[1] - t.a[1]) * mid];
    const hit = got.walls.flatMap(w => distToLine(p, w) < T ? w.ops.map(q => ({ q, d: Math.abs(along(p, w) - (q.s + q.e) / 2) })) : []).filter(h => h.d < T)[0];
    assert.ok(hit, `no opening at ${p.map(Math.round)}: ${JSON.stringify(got.walls.map(w => [w.a.map(Math.round), w.b.map(Math.round), w.ops]))}`); assert.equal(hit.q.k, o.k, `kind at ${p.map(Math.round)}`);
    assert.ok(Math.abs((hit.q.e - hit.q.s) - (o.e - o.s)) < size * 0.025, `width at ${p.map(Math.round)}: ${hit.q.e - hit.q.s} for ${o.e - o.s}`);
  }
  const n = got.walls.flatMap(w => w.ops).filter(o => o.k !== 'g').length, m = truth.flatMap(t => t.ops).length; assert.ok(n <= m + 1, `${n} openings for ${m}`);
}
for (const style of ['solid', 'double', 'blue', 'sketch']) test(`reads a ${style} plan`, () => {
  const h = house(style), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width);
});
test('reads a phone photo of a sketch in uneven light', () => { const h = house('sketch'); h.sheet.photo(); const got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width, 'd'); });
test('reads a photo of a solid plan in uneven light', () => { const h = house('solid'); h.sheet.photo(); const got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
for (const style of ['solid', 'sketch']) test(`reads diagonal walls (${style})`, () => {
  const h = house(style, { extras: false, house: { w: 10, h: 8, walls: [{ a: [0, 0], b: [7, 0], ops: [] }, { a: [7, 0], b: [10, 3], ops: [] }, { a: [10, 3], b: [10, 8], ops: [] }, { a: [0, 8], b: [10, 8], ops: [[4, 5, 'd', 0, -1]] }, { a: [0, 0], b: [0, 8], ops: [] }] } });
  check(R.read(h.sheet), h.truth, h.sheet.width);
});
test('ignores a sheet border', () => { const h = house('solid'), s = h.sheet; for (const [a, b, c, d] of [[20, 20, s.width - 20, 20], [20, s.height - 20, s.width - 20, s.height - 20], [20, 20, 20, s.height - 20], [s.width - 20, 20, s.width - 20, s.height - 20]]) s.line(a, b, c, d, 2); check(R.read(s), h.truth, s.width, { extra: 0 }); });
test('a blank page has no walls', () => assert.deepEqual(R.read(new Sheet(600, 400)).walls, []));
test('noise has few walls and does not crash', () => { const s = new Sheet(500, 400); for (let i = 0; i < 500 * 400; i++) { const v = s.rnd() * 255; s.data.set([v, v, v], i * 4); } assert.ok(R.read(s).walls.length < 12); });
test('a very small picture does not crash', () => assert.deepEqual(R.read(new Sheet(5, 4)).walls, []));
// the sheet lying on a table, turned and seen at an angle
function onTable(sheet, pts, W, H, col) {
  const o = new Sheet(W, H, col), Q = R.quad([[0, 0], [sheet.width, 0], [sheet.width, sheet.height], [0, sheet.height]], pts), inv = R.invert3(Q);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [u, v] = R.apply3(inv, x, y); if (u >= 0 && v >= 0 && u < sheet.width - 1 && v < sheet.height - 1) { const i = ((v | 0) * sheet.width + (u | 0)) * 4; o.data.set(sheet.data.subarray(i, i + 4), (y * W + x) * 4); } else { const k = 0.9 + o.rnd() * 0.2, j = (y * W + x) * 4; for (let c = 0; c < 3; c++) o.data[j + c] *= k; } }
  return o;
}
for (const [style, col] of [['sketch', [120, 92, 66]], ['solid', [60, 62, 66]], ['blue', [205, 190, 160]]]) test(`cuts a ${style} sheet off the table and straightens it`, () => {
  const h = house(style), flat = R.flatten(onTable(h.sheet, [[150, 90], [1330, 150], [1270, 1050], [70, 940]], 1420, 1130, col)); assert.ok(flat.changed);
  const got = R.read(flat.img), xs = got.walls.flatMap(w => [w.a[0], w.b[0]]), ys = got.walls.flatMap(w => [w.a[1], w.b[1]]), k = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
  assert.ok(Math.abs(got.walls.length - 7) <= 1, `${got.walls.length} walls`); assert.equal(got.walls.flatMap(w => w.ops).filter(o => o.k === 'd').length, 4); assert.ok(Math.abs(k / 1.5 - 1) < 0.06, `shape ${k}`);
});
test('leaves a clean scan alone', () => { for (const s of ['solid', 'blue', 'double']) assert.equal(R.flatten(house(s).sheet).changed, false); });
test('paints out a table that shows on one side only', () => {
  const h = house('sketch'), s = h.sheet, o = new Sheet(s.width + 160, s.height, [110, 84, 60]); for (let y = 0; y < s.height; y++) o.data.set(s.data.subarray(y * s.width * 4, (y + 1) * s.width * 4), y * o.width * 4);
  check(R.read(R.flatten(o).img), h.truth, s.width);
});
test('a tight crop with dark walls at the edge is not a table', () => { const h = house('solid', { extras: false }), s = h.sheet, m = 122, o = new Sheet(s.width - m * 2, s.height - m * 2); for (let y = 0; y < o.height; y++) o.data.set(s.data.subarray(((y + m) * s.width + m) * 4, ((y + m) * s.width + m + o.width) * 4), y * o.width * 4); assert.equal(R.flatten(o).changed, false); });
