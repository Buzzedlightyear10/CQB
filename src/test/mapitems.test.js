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
// a bathroom: tub on the right wall, toilet on the top wall, basin on the wall below
const { HOUSE } = require('./draw.js');
const oval = (h, x, y, w, d, c = [90, 90, 90]) => { const o = h.X([x, y]), a = w * h.ppm / 2, b = d * h.ppm / 2; for (let i = 0; i < 60; i++) { const p = i / 30 * Math.PI, q = (i + 1) / 30 * Math.PI; h.sheet.line(o[0] + a * Math.cos(p), o[1] + b * Math.sin(p), o[0] + a * Math.cos(q), o[1] + b * Math.sin(q), 2, c); } };
const box = (h, x, y, w, d) => { const a = h.X([x, y]), b = h.X([x + w, y + d]), s = h.sheet, c = [90, 90, 90]; s.line(a[0], a[1], b[0], a[1], 2, c); s.line(b[0], a[1], b[0], b[1], 2, c); s.line(b[0], b[1], a[0], b[1], 2, c); s.line(a[0], b[1], a[0], a[1], 2, c); };
const washroom = (o = {}) => { const h = house('solid', { extras: false, ...o }); oval(h, 11.5, 2, 0.65, 1.4); box(h, 11.05, 1.1, 0.85, 1.8); oval(h, 10.4, 0.5, 0.34, 0.46); box(h, 10.2, 0.1, 0.4, 0.17); oval(h, 9.4, 3.68, 0.38, 0.27); return h; };
test('a bath, a toilet and a basin are recognised, each facing away from its wall', () => {
  const { list } = found(washroom()), of = k => list.filter(q => q.kind === k); assert.deepEqual(['bath', 'toilet', 'basin'].map(k => of(k).length), [1, 1, 1], JSON.stringify(list)); assert.deepEqual(['bath', 'toilet', 'basin'].map(k => of(k)[0].face), ['w', 's', 'n']);
  assert.ok(!list.some(q => !['bath', 'toilet', 'basin'].includes(q.kind)), JSON.stringify(list));
});
test('one round chair by a wall is not a basin', () => { const h = house('solid', { extras: false }); oval(h, 9.4, 3.68, 0.38, 0.27); assert.deepEqual(found(h).list.filter(q => q.kind === 'basin'), []); });
test('curves beside an opening do not turn it into a door', () => {
  const walls = HOUSE.walls.map(w => w.b[0] === 5 && w.a[0] === 0 ? { ...w, ops: [[3, 3.9, 'g']] } : w), h = washroom({ house: { ...HOUSE, walls } }); oval(h, 3.45, 5.05, 0.66, 0.8); oval(h, 3.45, 4.25, 0.6, 0.4);
  { const o = h.X([3, 4.6]); h.sheet.arc(o[0], o[1], 0.9 * h.ppm, 0.1, 1.17, 2, [90, 90, 90]); } // most of a door's swing, but no leaf
  const { walls: W } = found(h), n = W.flatMap(w => w.ops).filter(o => o.k === 'd').length; assert.equal(n, 4);
});
test('stair treads across a gap do not make a door', () => {
  const walls = HOUSE.walls.map(w => w.b[0] === 5 && w.a[0] === 0 ? { ...w, ops: [[3, 4, 'g']] } : w), h = house('solid', { extras: false, house: { ...HOUSE, walls } }); for (let i = 0; i < 8; i++) { const a = h.X([3, 4.8 + i * 0.25]), b = h.X([4, 4.8 + i * 0.25]); h.sheet.line(a[0], a[1], b[0], b[1], 2, [70, 70, 70]); }
  assert.equal(found(h).walls.flatMap(w => w.ops).filter(o => o.k === 'd').length, 4);
});
test('lettering as thick as the walls is left out once it has been read', () => {
  const h = house('solid', { extras: false }), s = h.sheet, a = h.X([8, 6]), t = 15, L = [[0, 0, 0, 60], [0, 30, 45, 30], [45, 0, 45, 60], [70, 0, 70, 60], [70, 0, 110, 60], [110, 0, 110, 60]]; for (const [p, q, r, v] of L) s.line(a[0] + p, a[1] + q, a[0] + r, a[1] + v, t); s.line(a[0], a[1] + 30, a[0] + 110, a[1] + 30, t);
  const words = [{ text: 'HN', x0: a[0] - 9, y0: a[1] - 9, x1: a[0] + 119, y1: a[1] + 69 }], inside = g => g.walls.filter(w => [w.a, w.b].every(p => p[0] > a[0] - 12 && p[0] < a[0] + 122 && p[1] > a[1] - 12 && p[1] < a[1] + 72)).length; assert.equal(inside(R.read(s, { words })), 0); assert.equal(R.read(s, { words }).walls.length, 7);
});

test('filled tables and paired pillows on a shaded plan survive the stair check', () => {
  const h = house('rendered', { extras: false }), s = h.sheet;
  const fill = (x, y, w, d) => {
    const a = h.X([x, y]), b = h.X([x + w, y + d]);
    for (let j = a[1]; j <= b[1]; j++) s.line(a[0], j, b[0], j, 1, [30, 30, 40]);
  };
  for (const y of [5.6, 6.38]) fill(7, y, 1.5, 0.12);
  for (const x of [7, 8.38]) fill(x, 5.6, 0.12, 0.9);
  const bed = [0.12, 1.5, 1.6, 1.6];
  for (const [x, y, w, d] of [[0, 0, 1.6, .04], [0, 1.56, 1.6, .04], [0, 0, .04, 1.6], [1.56, 0, .04, 1.6], [.08, .1, .3, .55], [.08, .95, .3, .55]]) fill(bed[0] + x, bed[1] + y, w, d);
  const { list } = found(h);
  const at = (kind, x, y) => list.find(q => q.kind === kind && Math.hypot(q.x - h.X([x, y])[0], q.y - h.X([x, y])[1]) < 12);
  assert.ok(at('table', 7, 5.6), JSON.stringify(list));
  assert.equal(at('bed', bed[0], bed[1])?.face, 'e', JSON.stringify(list));
});

test('five regularly spaced treads identify a short flight', () => {
  const h = house('solid', { extras: false }), s = h.sheet;
  for (let i = 0; i < 5; i++) {
    const a = h.X([7 + i * 0.3, 5.6]), b = h.X([7 + i * 0.3, 6.7]);
    s.line(...a, ...b, 1.5, [60, 60, 60]);
  }
  const o = { ...R.read(s), ppm: h.ppm, width: s.width, height: s.height };
  assert.equal(R.stairs(o).length, 1);
});

test('three adjacent shaded cushions face away from their backing wall', () => {
  const h = house('rendered', { extras: false }), s = h.sheet;
  for (let i = 0; i < 3; i++) {
    const a = h.X([8 + i * 0.45, 0.15]), b = h.X([8.41 + i * 0.45, 0.46]);
    const c = [30, 30, 40];
    s.line(...a, b[0], a[1], 2, c);
    s.line(...a, a[0], b[1], 2, c);
    s.line(...b, b[0], a[1], 2, c);
    s.line(...b, a[0], b[1], 2, c);
  }
  assert.equal(found(h).list.find(p => p.kind === 'sofa')?.face, 's');
});

test('four round burners distinguish a worktop from a cupboard', () => {
  const h = furnished('solid', [[8.2, 0.12, 2, 0.76]]);
  for (const x of [9, 9.4]) for (const y of [0.32, 0.69]) oval(h, x, y, 0.22, 0.22);
  const { list } = found(h);
  assert.equal(list.find(p => p.kind === 'worktop')?.face, 's', JSON.stringify(list));
});

test('a dark sash channel inside a thick blueprint wall is glazing', () => {
  const h = house('blue', { extras: false }), s = h.sheet;
  s.line(...h.X([4.3, 0]), ...h.X([5.8, 0]), 4, [28, 66, 140]);
  const x = h.X([5, 0])[0];
  const top = R.read(s).walls.filter(w => Math.abs(w.a[1] - h.X([5, 0])[1]) < 4);
  assert.ok(top.some(w => w.ops.some(o => o.k === 'w' && Math.abs(w.a[0] - x) > o.s && Math.abs(w.a[0] - x) < o.e)));
});

test('a shaded counter needs fittings on both legs of its inside corner', () => {
  const h = house('rendered', { extras: false }), s = h.sheet;
  const stroke = (a,b,n) => s.line(...h.X(a), ...h.X(b), n, [30,30,30]);
  stroke([9,0.6],[11.4,0.6],2);
  stroke([11.4,0.6],[11.4,3],2);
  stroke([9.8,0.3],[10.2,0.3],14);
  assert.equal(found(h).list.filter(p => p.kind === 'worktop').length, 0);
  stroke([11.7,1.4],[11.7,1.8],14);
  const items = found(h).list;
  assert.deepEqual(items.filter(p => p.kind === 'worktop').map(p => p.face).sort(), ['s','w'], JSON.stringify(items));
});

test('rounded outlines on a patio do not create a bathroom', () => {
  const { sheet, ppm } = washroom(), { width, height } = sheet;
  const plan = { ...R.read(sheet), width, height, ppm };
  const roomHints = new Uint8Array(width * height);
  const count = () => R.furnish({ ...plan, roomHints }).items.filter(q =>
    ['bath', 'toilet', 'basin'].includes(q.kind)).length;
  roomHints.fill(6);
  assert.equal(count(), 3);
  roomHints.fill(1);
  assert.equal(count(), 0);
  roomHints.fill(3);
  assert.equal(count(), 1);
});

test('a doubtful cupboard centred in a wall is omitted without losing nearby furniture', () => {
  const h = furnished('solid'), { width, height } = h.sheet;
  const plan = { ...R.read(h.sheet), width, height, ppm: h.ppm };
  const roomHints = new Uint8Array(width * height).fill(5);
  const items = () => R.furnish({ ...plan, roomHints }).items;
  const cupboard = items().find(q => q.kind === 'cupboard');
  assert.ok(cupboard?.doubt);
  for (let y = cupboard.y; y < cupboard.y + cupboard.h; y++)
    roomHints.fill(2, y * width + cupboard.x, y * width + cupboard.x + cupboard.w);
  assert.deepEqual(items().map(q => q.kind).sort(), ['bed', 'sofa', 'table']);
});
