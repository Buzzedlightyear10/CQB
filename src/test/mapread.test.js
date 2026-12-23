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
  const n = got.walls.flatMap(w => w.ops).length, m = truth.flatMap(t => t.ops).length; assert.ok(n <= m + 1, `${n} openings for ${m}`);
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
// a shadow with a soft edge falling across the page
for (const style of ['sketch', 'solid']) for (const soft of [6, 30, 90]) test(`a shadow with a ${soft} px edge across a ${style} is not a wall`, () => { const h = house(style), s = h.sheet; for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { const q = Math.max(0, Math.min(1, (x * 0.5 + y - 520) / soft)), k = 0.42 + 0.58 * q; for (let c = 0; c < 3; c++) s.data[(y * s.width + x) * 4 + c] *= k; } check(R.read(s), h.truth, s.width); });
// a stub of wall, then the door: rooms often open right beside a corner
const CORNER = { w: 12, h: 8, walls: [{ a: [0, 0], b: [12, 0], ops: [[2, 3.6, 'w']] }, { a: [12, 0], b: [12, 8], ops: [] }, { a: [0, 8], b: [12, 8], ops: [[5.6, 6.6, 'd', 0, -1]] }, { a: [0, 0], b: [0, 8], ops: [] }, { a: [5, 0], b: [5, 8], ops: [[0.45, 1.35, 'd', 0, 1], [4.4, 5.3, 'd', 0, 1]] }, { a: [0, 4], b: [12, 4], ops: [[7.3, 8.2, 'd', 0, 1]] }] };
for (const [style, outer] of [['solid', 0.2], ['solid', 0.4], ['blue', 0.2], ['double', 0.2]]) test(`finds doors right beside a corner on a ${style} plan with ${outer} m outer walls`, () => { const h = house(style, { house: CORNER, outer }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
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
// a busy desk: wood grain, a pot, a laptop corner, a pen, and a soft shadow falling across the sheet
function onDesk(sheet, pts, W, H, shade = true) {
  const o = onTable(sheet, pts, W, H, [120, 78, 40]), Q = R.invert3(R.quad([[0, 0], [sheet.width, 0], [sheet.width, sheet.height], [0, sheet.height]], pts)), d = o.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, [u, v] = R.apply3(Q, x, y), on = u >= 0 && v >= 0 && u < sheet.width - 1 && v < sheet.height - 1; if (!on) { const g = 0.75 + 0.3 * Math.sin(y * 0.09 + Math.sin(x * 0.006) * 5) * Math.sin(y * 0.023 + 1) + 0.12 * Math.sin(y * 0.5 + x * 0.01); for (let c = 0; c < 3; c++) d[i + c] *= g; if (Math.hypot(x - 20, y - 260) < 95) { d[i] = 206; d[i + 1] = 204; d[i + 2] = 200; } if (x - W + 330 > y * 2.2) { d[i] = 52; d[i + 1] = 55; d[i + 2] = 60; } }
    if (shade) { const s = (x * 0.55 + y - 330) / 34, k = s < -1 ? 0.5 : s > 1 ? 1 : 0.75 + 0.25 * s; for (let c = 0; c < 3; c++) d[i + c] *= k; } }
  return o;
}
for (const style of ['sketch', 'solid']) for (const shade of [false, true]) test(`cuts a ${style} sheet off a busy desk${shade ? ' with a shadow across it' : ''}`, () => {
  const h = house(style), flat = R.flatten(onDesk(h.sheet, [[165, 210], [1190, 95], [1380, 960], [130, 1060]], 1500, 1130, shade)); assert.ok(flat.squared, 'sheet found');
  const got = R.read(flat.img), xs = got.walls.flatMap(w => [w.a[0], w.b[0]]), ys = got.walls.flatMap(w => [w.a[1], w.b[1]]), k = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
  assert.ok(Math.abs(got.walls.length - 7) <= 1, `${got.walls.length} walls`); assert.equal(got.walls.flatMap(w => w.ops).filter(o => o.k === 'd').length, 4); assert.ok(Math.abs(k / 1.5 - 1) < 0.12, `shape ${k}`);
});
test('coloured rooms on a white page are not a sheet on a table', () => { const h = house('solid'), s = h.sheet, d = s.data; for (let y = Math.round(s.height * 0.2); y < s.height * 0.8; y++) for (let x = Math.round(s.width * 0.2); x < s.width * 0.8; x++) { const i = (y * s.width + x) * 4; if (d[i] > 200) { d[i] = 236; d[i + 1] = 214; d[i + 2] = 180; } } assert.equal(R.flatten(s).changed, false); });
test('leaves a clean scan alone', () => { for (const s of ['solid', 'blue', 'double']) assert.equal(R.flatten(house(s).sheet).changed, false); });
test('paints out a table that shows on one side only', () => {
  const h = house('sketch'), s = h.sheet, o = new Sheet(s.width + 160, s.height, [110, 84, 60]); for (let y = 0; y < s.height; y++) o.data.set(s.data.subarray(y * s.width * 4, (y + 1) * s.width * 4), y * o.width * 4);
  check(R.read(R.flatten(o).img), h.truth, s.width);
});
test('a tight crop with dark walls at the edge is not a table', () => { const h = house('solid', { extras: false }), s = h.sheet, m = 122, o = new Sheet(s.width - m * 2, s.height - m * 2); for (let y = 0; y < o.height; y++) o.data.set(s.data.subarray(((y + m) * s.width + m) * 4, ((y + m) * s.width + m + o.width) * 4), y * o.width * 4); assert.equal(R.flatten(o).changed, false); });
// two houses side by side on one framed sheet
function pair() { const a = house('solid').sheet, b = house('solid').sheet, s = new Sheet(a.width + b.width + 80, a.height + 80); for (const [p, X] of [[a, 40], [b, a.width + 40]]) for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) { const j = (y * p.width + x) * 4; if (p.data[j] < 200) s.dot(X + x, y + 40, [p.data[j], p.data[j + 1], p.data[j + 2]]); } const W = s.width, H = s.height; for (const l of [[8, 8, W - 8, 8], [8, H - 8, W - 8, H - 8], [8, 8, 8, H - 8], [W - 8, 8, W - 8, H - 8]]) s.line(...l, 3); return s; }
test('a sheet with two plans is seen as two drawings, one plan as one', () => { const s = pair(), D = R.drawings(R.inkOf(s), s.width, s.height); assert.equal(D.length, 2); assert.ok(D[0].x1 <= D[1].x0 + 2); for (const k of ['solid', 'double', 'blue', 'sketch']) { const h = house(k).sheet; assert.deepEqual(R.drawings(R.inkOf(h), h.width, h.height), [], k); } });
test('titles say which drawings are floors and in what order', () => { const B = [{ x0: 0, y0: 0, x1: 400, y1: 300 }, { x0: 500, y0: 0, x1: 900, y1: 300 }, { x0: 0, y0: 500, x1: 400, y1: 800 }], w = (text, x, y) => ({ text, x0: x, y0: y, x1: x + 60, y1: y + 14 }), t = R.titles(B, [w('SECOND', 100, 320), w('FLOOR', 170, 320), w('PLAN', 240, 320), w('FIRST', 600, 320), w('FLOOR', 670, 320), w('PLAN', 740, 320), w('FRONT', 100, 820), w('ELEVATION', 180, 820)], 1000); assert.deepEqual(t.map(q => q.level), [2, 1, null]); });
test('a side view is told from a floor plan by its heights', () => { const w = (v, y) => ({ text: v, x0: 10, x1: 60, y0: y, y1: y + 12 }); assert.ok(R.sideView([w('32,650', 100), w('30,000', 285), w('27,600', 455), w('25,500', 600), w('22,500', 810), w('19,500', 1020), w('16,500', 1230)])); assert.ok(!R.sideView([w('3,300', 50), w('3,300', 120), w('4,300', 190), w('4,000', 260), w('4,000', 330), w('4,300', 400), w('3,300', 470), w('29,800', 260)])); });
// windows as many house plans draw them: faint glass lines in the wall and a thin sill, turned in at its ends, just outside
function sills(kind, sill) {
  const s = new Sheet(1000, 800), K = [70, 70, 70], F = [205, 205, 205], G = [150, 150, 150], T = 8, wall = (a, b, c, d) => s.line(a, b, c, d, T, K), gaps = [[260, 296], [420, 455], [640, 665]];
  wall(100, 100, 100, 700); wall(900, 100, 900, 700); wall(100, 700, 900, 700); let x = 100; for (const [p, q] of gaps) { wall(x, 100, p, 100); x = q; } wall(x, 100, 900, 100); wall(500, 100, 500, 420); wall(500, 456, 500, 700);
  for (const [p, q] of gaps) if (kind === 'window') { for (const y of [97, 100, 103]) s.line(p, y, q, y, 1, F); { const y = 100 - sill, w = 2.5; s.line(p - 3, y, q + 3, y, w, G); s.line(p - 3, y, p - 3, y + 5, 1.5, G); s.line(q + 3, y, q + 3, y + 5, 1.5, G); } } else { const r = (q - p) / 2; s.line(p, 104, p, 104 + r, 1.5, G); s.line(q, 104, q, 104 + r, 1.5, G); s.arc(p, 104, r, 0, Math.PI / 2, 1.5, G); s.arc(q, 104, r, Math.PI / 2, Math.PI, 1.5, G); }
  s.line(500, 456, 536, 456, 1.5, G); s.arc(500, 456, 36, -Math.PI / 2, 0, 1.5, G);
  return R.read(s).walls.filter(w => Math.abs(w.a[1] - 100) < 6 && Math.abs(w.b[1] - 100) < 6).flatMap(w => w.ops.map(o => o.k)).join('');
}
test('a window with a sill outside the wall is not a pair of doors', () => { for (const d of [9, 10, 11, 12]) assert.equal(sills('window', d), 'www', `sill ${d} px out`); });
test('small double doors are still doors', () => assert.equal(sills('door'), 'ddd'));

// Hollow walls drawn as two faces: the outer ones about twice as thick as the inner ones, as on a printed plan.
function hollow(walls) {
  const K = 80, M = 100, face = 2, s = new Sheet(10 * K + M * 2, 7 * K + M * 2), bg = [250, 250, 248], ink = [20, 20, 20];
  const frame = ([x1, y1, x2, y2]) => { const L = Math.hypot(x2 - x1, y2 - y1), u = [(x2 - x1) / L, (y2 - y1) / L]; return { L, u, at: d => [M + (x1 + u[0] * d) * K, M + (y1 + u[1] * d) * K] }; };
  for (const pass of [0, 1]) for (const w of walls) {
    const { L, u, at } = frame(w), out = w[4], t = out ? 19 : 9, ops = w[5] || []; let cur = 0;
    for (const [a, b] of [...ops, [L, L]]) { const e0 = (pass ? face : 0) - (cur || !out ? 0 : t / 2), e1 = a < L ? (pass ? -face : 0) : (out ? t / 2 : 0) - (pass ? face : 0), p = at(cur), q = at(a); s.line(p[0] + u[0] * e0, p[1] + u[1] * e0, q[0] + u[0] * e1, q[1] + u[1] * e1, t - (pass ? face * 2 : 0), pass ? bg : ink); cur = b; }
  }
  for (const w of walls) for (const [a, b, side] of w[5] || []) { const { u, at } = frame(w), h = at(a), r = (b - a) * K, n = [-u[1] * side, u[0] * side], a0 = Math.atan2(u[1], u[0]); let d = Math.atan2(n[1], n[0]) - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; s.line(h[0], h[1], h[0] + n[0] * r, h[1] + n[1] * r, 2, ink); s.arc(h[0], h[1], r, a0, a0 + d, 2, ink); }
  return R.read(s).walls.flatMap(w => w.ops.map(o => { const k = (o.s + o.e) / 2 / len(w); return { k: o.k, x: (w.a[0] + (w.b[0] - w.a[0]) * k - M) / K, y: (w.a[1] + (w.b[1] - w.a[1]) * k - M) / K }; }));
}
const RIM = [[0, 0, 10, 0, 1], [10, 0, 10, 7, 1], [0, 7, 10, 7, 1, [[2, 3, -1]]], [0, 0, 0, 7, 1]];
const opAt = (ops, x, y) => ops.filter(o => Math.hypot(o.x - x, o.y - y) < 0.4).map(o => o.k).join('');
test('a solid stretch of a thinner hollow wall is not a window', () => { const ops = hollow([...RIM, [4, 0, 4, 7, 0, [[1.5, 2.4, 1], [3.6, 4.5, 1]]]]); assert.equal(ops.filter(o => Math.abs(o.x - 4) < 0.2 && o.k === 'w').length, 0, JSON.stringify(ops)); assert.equal(opAt(ops, 4, 1.95), 'd'); assert.equal(opAt(ops, 4, 4.05), 'd'); });
test('a door close to a corner of a hollow wall is found', () => { const ops = hollow([...RIM, [4, 0, 4, 7, 0, [[1.2, 2.1, 1], [5.6, 6.5, 1]]], [4, 3.5, 10, 3.5, 0, [[0.6, 1.6, -1], [4, 4.9, -1]]]]); assert.equal(opAt(ops, 4, 6.05), 'd', JSON.stringify(ops)); });
