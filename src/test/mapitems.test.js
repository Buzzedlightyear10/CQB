const test = require('node:test'), assert = require('node:assert');
const { house } = require('./draw.js'), R = require('../mapread.js'), G = require('../mapgeo.js');
// beds and tables drawn as outlines in the test house, in metres: [x, y, w, h]
const PUT = [[0.12, 0.3, 2.0, 1.5], [7, 5.6, 1.5, 0.9], [8.2, 0.12, 2.0, 0.6], [11.0, 6.0, 0.86, 1.8]];
function furnished(style, list = PUT) { const h = house(style, { extras: false }), s = h.sheet, c = style === 'blue' ? [232, 240, 250] : [60, 60, 60]; for (const [x, y, w, d] of list) { const a = h.X([x, y]), b = h.X([x + w, y + d]); for (const [p, q] of [[a, [b[0], a[1]]], [[b[0], a[1]], b], [b, [a[0], b[1]]], [[a[0], b[1]], a]]) style === 'sketch' ? s.rough(p[0], p[1], q[0], q[1], 3, c, 1.5) : s.line(p[0], p[1], q[0], q[1], 1.6, c); } return h; }
const found = h => { const got = R.read(h.sheet), f = R.furnish({ ...got, ppm: h.ppm, width: h.sheet.width, height: h.sheet.height }); return { got, list: f.items, walls: f.walls }; };
for (const style of ['solid', 'blue', 'double', 'sketch']) test(`finds furniture on a ${style} plan`, () => {
  const h = furnished(style), { list, walls } = found(h); assert.ok(walls.length <= 8, `${walls.length} walls`); for (const [x, y, w, d] of PUT) { const c = h.X([x + w / 2, y + d / 2]), q = list.find(i => Math.hypot(i.x + i.w / 2 - c[0], i.y + i.h / 2 - c[1]) < 0.2 * h.ppm); assert.ok(q, `nothing at ${x},${y}: ${JSON.stringify(list)}`); assert.ok(Math.abs(q.w - w * h.ppm) < 0.3 * h.ppm && Math.abs(q.h - d * h.ppm) < 0.3 * h.ppm); }
  assert.ok(list.length <= PUT.length + 1, JSON.stringify(list));
});
test('guesses what each piece is from its size and the wall behind it', () => { const h = furnished('solid'), { list } = found(h), at = (x, y) => { const c = h.X([x, y]); return list.find(i => c[0] > i.x && c[0] < i.x + i.w && c[1] > i.y && c[1] < i.y + i.h); }; assert.equal(at(1, 1).kind, 'bed'); assert.equal(at(7.7, 6).kind, 'table'); assert.equal(at(9, 0.4).kind, 'cupboard'); assert.equal(at(9, 0.4).face, 's'); assert.equal(at(11.4, 7).kind, 'sofa'); assert.equal(at(11.4, 7).face, 'w'); });
test('doors, windows and lettering are not furniture', () => { for (const s of ['solid', 'blue', 'double', 'sketch']) { const h = house(s), { list } = found(h); assert.ok(list.length <= 1, s + JSON.stringify(list)); } });
test('nothing is put in front of a door', () => { const h = furnished('solid', [[5.6, 6.7, 1.0, 1.0]]), { list } = found(h); assert.deepEqual(list, []); });
test('furniture stops the player and stands on its own floor', () => {
  const f = { ppm: 100, th: 15, w: 900, h: 900, walls: [{ a: [100, 100], b: [700, 100], ops: [] }, { a: [700, 100], b: [700, 600], ops: [] }, { a: [700, 600], b: [100, 600], ops: [] }, { a: [100, 600], b: [100, 100], ops: [] }], stairs: [], items: [{ x: 300, y: 300, w: 200, h: 150, kind: 'table', face: 's' }] };
  const W = G.world({ wallH: 2.4, floors: [f] }); assert.equal(W.items.length, 1); const q = W.items[0], p = { x: q.x, z: q.z + 1.6, y: 0 }; G.move(W, p, 0, -3); assert.ok(p.z > q.z + q.d / 2 + 0.2, `${p.z}`);
});
test('a sketch without furniture keeps every wall', () => { const h = house('sketch', { extras: false }), { got, walls } = found(h); assert.equal(walls.length, got.walls.length); });
test('finds a flight of stairs by its treads and which way it climbs', () => {
  const h = house('solid', { extras: false }), s = h.sheet; for (let i = 0; i <= 10; i++) { const a = h.X([7, 5.6 + i * 0.25]), b = h.X([8, 5.6 + i * 0.25]); s.line(a[0], a[1], b[0], b[1], 1.5, [60, 60, 60]); }
  const got = R.read(s), c = h.X([7.5, 8.4]), o = { ...got, ppm: h.ppm, width: s.width, height: s.height, words: [{ text: 'UP', x0: c[0] - 8, x1: c[0] + 8, y0: c[1] - 6, y1: c[1] + 6 }] }, L = R.stairs(o); assert.equal(L.length, 1, JSON.stringify(L)); assert.ok(Math.abs(L[0].h - 2.5 * h.ppm) < 0.3 * h.ppm && Math.abs(L[0].w - h.ppm) < 0.2 * h.ppm); assert.equal(L[0].up, 'n'); assert.deepEqual(R.furnish({ ...o, stairs: L }).items, []);
  for (const k of ['solid', 'double', 'blue', 'sketch']) { const q = house(k); assert.deepEqual(R.stairs({ ...R.read(q.sheet), ppm: q.ppm, width: q.sheet.width, height: q.sheet.height }), [], k); }
});
