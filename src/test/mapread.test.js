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
// A plan seller's rendered plan: grey walls with dark edges, among shaded furniture, floor tiles, a lawn with plants and a red boundary.
test('reads a rendered plan with furniture, floor tiles, a lawn and a red boundary', () => {
  const h = house('rendered'), got = R.read(h.sheet), xs = got.walls.flatMap(w => [w.a[0], w.b[0]]), ys = got.walls.flatMap(w => [w.a[1], w.b[1]]);
  check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width);
  assert.ok(Math.abs((Math.max(...xs) - Math.min(...xs)) / (12 * h.ppm) - 1) < 0.04 && Math.abs((Math.max(...ys) - Math.min(...ys)) / (8 * h.ppm) - 1) < 0.04, `extent ${Math.max(...xs) - Math.min(...xs)} x ${Math.max(...ys) - Math.min(...ys)}`);
});
for (const style of ['rendered', 'solid']) test(`a door drawn as a bare gap with a line along one face is a door (${style})`, () => { const h = house(style, { leaves: false }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
// inner walls half as thick as the outer ones: a door's line lies on the face of its own wall, however thick walls are elsewhere
for (const style of ['rendered', 'solid']) test(`a bare-gap door in a thin inner wall beside thick outer walls is a door (${style})`, () => { const h = house(style, { leaves: false, outer: 0.4 }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width, 'd'); });
test('on a plan that draws its door swings, one line along a face of a gap is glass', () => { const h = house('solid', { glass: 'face' }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
// a window that fills the wall from one corner to the next wall: nothing of the wall is left there to trace
const CORNERWIN = { ...HOUSE, walls: HOUSE.walls.map(w => w.a[0] === 12 && w.b[0] === 12 ? { ...w, ops: [[0.1, 3.9, 'w'], [5, 6.4, 'w']] } : w) };
for (const style of ['rendered', 'solid', 'blue', 'double']) test(`a window that fills a wall up to the corner is a window in a wall (${style})`, () => { const h = house(style, { house: CORNERWIN }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
// a window and a doorway side by side in one gap, with no wall between them
const WINDOOR = { ...HOUSE, walls: HOUSE.walls.map(w => w.a[1] === 8 && w.b[1] === 8 ? { ...w, ops: [[4.1, 5.5, 'w'], [5.5, 6.5, 'd', 0, -1]] } : w) };
for (const style of ['rendered']) test(`a window and a doorway side by side in one gap are told apart (${style})`, () => { const h = house(style, { house: WINDOOR, leaves: false }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
// one long window whose glazing thins along part of its length is still one window
test('a long window drawn thinner along part of it is one window', () => {
  const H = { ...HOUSE, walls: HOUSE.walls.map(w => w.a[1] === 8 && w.b[1] === 8 ? { ...w, ops: [[1, 4, 'w'], [5.5, 6.5, 'd', 0, -1]] } : w) }, h = house('rendered', { house: H, leaves: false }), s = h.sheet, [x0, y] = h.X([1, 8]), [x1] = h.X([4, 8]);
  for (let x = Math.round(x0) + 1; x < x1; x++) { const thin = x > x0 + (x1 - x0) * 0.55; for (let v = -7; v <= 7; v++) s.dot(x, y + v, Math.abs(v) <= (thin ? 2 : 6) ? [120, 220, 230, 255] : [250, 250, 248, 255]); } // glass drawn as a filled band, narrower along the right part
  const got = R.read(s); check(got, h.truth, s.width); checkOps(got, h.truth, s.width);
});
test('a sliver of a gap no wider than the wall is closed over, not an opening', () => { const H = { ...HOUSE, walls: HOUSE.walls.map(w => w.a[1] === 4.6 ? { ...w, ops: [[2.5, 2.62, 'x']] } : w) }; for (const style of ['rendered', 'solid']) { const h = house(style, { house: H }), got = R.read(h.sheet), p = h.X([2.56, 4.6]); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); assert.ok(!got.walls.some(w => distToLine(p, w) < 8 && w.ops.some(o => Math.abs(along(p, w) - (o.s + o.e) / 2) < 20)), `${style}: opening at the sliver`); } });
// a garage door: a gap wider than any window, drawn with plain lines along the wall's faces and no glass, frame or mullion between
const GARAGE = k => ({ ...HOUSE, walls: HOUSE.walls.map(w => w.a[1] === 8 && w.b[1] === 8 ? { ...w, ops: [[1, 4, k], [5.5, 6.5, 'd', 0, -1]] } : w) });
for (const [style, k] of [['blueprint', 'G'], ['solid', 'G'], ['solid', 'G1'], ['rendered', 'G']]) test(`a garage door drawn as plain lines across a wide gap is an opening, not a window (${style}, ${k === 'G' ? 'a line on each face' : 'one line'})`, () => { const h = house(style, { house: GARAGE(k) }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width, 'dwg'); });
test('a window as wide as a garage door, with its glass between the faces, is still a window (blueprint)', () => { const h = house('blueprint', { house: GARAGE('w') }), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
// a stretch of wall drawn a shade thinner than the rest, too thin to be taken for wall but nearly as thick: the wall goes on there
test('a stretch of wall drawn a little thinner is wall, not a window; a thin line across a gap is still glass', () => {
  const ops = (t1, t2) => { const h = house('blueprint'), s = h.sheet, [xa, y] = h.X([0.1, 4.6]), [xb] = h.X([4.9, 4.6]), [x0] = h.X([2, 4.6]), [x1] = h.X([3.2, 4.6]);
    for (let x = Math.round(xa); x < xb; x++) { const t = x >= x0 && x < x1 ? t2 : t1; for (let v = -9; v <= 9; v++) s.dot(x, y + v, Math.abs(v) <= (t - 1) / 2 ? [232, 240, 250, 255] : [28, 66, 140, 255]); } // the hall wall redrawn t1 px thick, 1.2 m of it t2 px
    s.blur(1); return R.read(s).walls.filter(w => Math.abs(w.a[1] - y) < 6 && Math.abs(w.b[1] - y) < 6).flatMap(w => w.ops.map(o => o.k)).join(''); };
  assert.equal(ops(7, 6), '', '6 px of a 7 px wall'); assert.equal(ops(7, 5), '', '5 px of a 7 px wall'); assert.equal(ops(7, 3), 'w', 'a 3 px line');
});
// Grey walls among dark rendered furniture: six darker shades together outweigh the grey, but none alone does.
// The wall along the lawn is too faint against the green to count as ink, so only the walls' own shade brings it back.
test('the walls\' grey is their commonest thick shade, even where darker furniture outweighs it', () => {
  const s = new Sheet(700, 500), wall = (x1, y1, x2, y2) => { s.line(x1, y1, x2, y2, 14, [20, 20, 20]); s.line(x1, y1, x2, y2, 10, [127, 127, 127]); };
  for (let y = 307; y < 420; y++) for (let x = 60; x < 640; x++) s.data.set([170, 205, 170], (y * 700 + x) * 4);
  wall(60, 60, 640, 60); wall(60, 60, 60, 300); wall(640, 60, 640, 300); wall(60, 300, 640, 300);
  [40, 50, 60, 80, 90, 100].forEach((v, i) => { s.line(110, 90 + i * 33, 590, 90 + i * 33, 12, [v, v, v]); });
  const ink = R.inkOf(s), o = R._.wallInk(s, ink, 700, 500), row = y => { let n = 0; for (let x = 120; x < 580; x++) n += o[y * 700 + x]; return n; };
  assert.ok(row(300) > 440, `wall along the lawn ${row(300)} of 460`); assert.equal(row(90 + 2 * 33), 0, 'a band far darker than the walls is furniture');
});
// Walls that are not: a worktop or a plot line stitched from slivers by long "windows", and furniture outlined in black on a grey-walled plan.
test('on a grey-walled plan a wall that is nearly all window between slivers is dropped, a wall of windows between real piers is kept', () => {
  const s = new Sheet(600, 300), th = 13, seg = (a, b) => ({ a, b }), A = seg([50, 50], [470, 50]), B = seg([50, 150], [470, 150]), C = seg([50, 250], [330, 250]);
  for (const q of [A, B, C]) s.line(...q.a, ...q.b, 10, [127, 127, 127]);
  const ops = new Map([[A, [{ s: 10, e: 410, k: 'w' }]], [B, [{ s: 60, e: 200, k: 'w' }, { s: 260, e: 380, k: 'w' }]], [C, [{ s: 20, e: 260, k: 'g' }]]]);
  assert.deepEqual(R._.unwall([A, B, C], ops, { img: s, W: 600, H: 300, th, shade: 127 }), [B, C]);
  assert.deepEqual(R._.unwall([A, B, C], ops, { img: s, W: 600, H: 300, th, shade: 0 }), [A, B, C], 'black-walled plans draw bay windows and glazed corners so');
});
test('on a grey-walled plan a "wall" with none of the walls\' grey along it is furniture', () => {
  const s = new Sheet(600, 300), seg = (a, b) => ({ a, b }); s.line(50, 60, 550, 60, 14, [20, 20, 20]); s.line(50, 60, 550, 60, 10, [127, 127, 127]); s.line(50, 200, 550, 200, 6, [20, 20, 20]);
  const W = seg([50, 60], [550, 60]), F = seg([50, 200], [550, 200]), ops = new Map([[W, []], [F, []]]);
  assert.deepEqual(R._.unwall([W, F], ops, { img: s, W: 600, H: 300, th: 13, shade: 127 }), [W]);
  assert.deepEqual(R._.unwall([W, F], ops, { img: s, W: 600, H: 300, th: 13, shade: 0 }), [W, F], 'a plan with black walls keeps both');
});
test('on a grey-walled plan a short grey piece standing alone in a room is furniture', () => {
  const s = new Sheet(600, 300), seg = (a, b) => ({ a, b }), Wl = seg([50, 60], [550, 60]), T = seg([300, 60], [300, 100]), F = seg([150, 200], [190, 200]), Fr = seg([350, 200], [500, 200]), P = seg([100, 76], [140, 76]);
  for (const q of [Wl, T, F, Fr, P]) s.line(...q.a, ...q.b, 10, [127, 127, 127]);
  const ops = new Map([Wl, T, F, Fr, P].map(q => [q, []]));
  assert.deepEqual(R._.unwall([Wl, T, F, Fr, P], ops, { img: s, W: 600, H: 300, th: 13, shade: 127 }), [Wl, T, Fr], 'a short piece joined to a wall and a long free-standing wall stay; a sofa back along a wall goes');
});
// Shading drawn through the walls' grey: a wall's grey stops at a step (its outline, or the floor beside it); shading fades on past it
test('on a grey-walled plan grey that fades on past the walls\' shade is shading, grey that stops at a step is a wall', () => {
  const s = new Sheet(600, 300), seg = (a, b) => ({ a, b }), px = (x, y, v) => s.data.set([v, v, v], (y * 600 + x) * 4);
  for (let y = 20; y < 100; y++) for (let x = 40; x < 560; x++) px(x, y, 150); s.line(50, 60, 550, 60, 10, [127, 127, 127]); // a wall straight onto a flat pale grey floor, no outline
  for (let y = 150; y < 260; y++) for (let x = 40; x < 560; x++) px(x, y, Math.max(60, Math.min(240, 127 + (y - 205) * 1.6))); // dark grey to white
  const Wl = seg([50, 60], [550, 60]), B = seg([50, 205], [550, 205]), ops = new Map([[Wl, []], [B, []]]);
  assert.deepEqual(R._.unwall([Wl, B], ops, { img: s, W: 600, H: 300, th: 13, shade: 127 }), [Wl]);
});
// a bed's turned-back sheet shaded from dark grey through the walls' grey to white, its head against a wall: the reader took the shading for a wall
test('on a grey-walled plan a bed shaded through the walls\' grey is not a wall', () => {
  const h = house('rendered', { greyBed: true }), got = R.read(h.sheet), [x0, y0] = h.X([9.7, 0.1]), [x1, y1] = h.X([11.8, 2.3]);
  check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width);
  const bed = got.walls.filter(w => { const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; return m[0] > x0 && m[0] < x1 && m[1] > y0 && m[1] < y1; });
  assert.equal(bed.length, 0, `walls in the bed: ${JSON.stringify(bed.map(w => [w.a.map(Math.round), w.b.map(Math.round)]))}`);
});
// outside the building: a dimension line stitched into a "wall" by one long "window" goes; a shed with a door stays
test('a "wall" outside the building that is nearly all window is a dimension line; a shed with a door stays', () => {
  const seg = (a, b) => ({ a, b }), M = [seg([200, 200], [800, 200]), seg([800, 200], [800, 700]), seg([800, 700], [200, 700]), seg([200, 700], [200, 200])];
  const dim = [seg([120, 690], [120, 350]), seg([120, 690], [120, 697])], shed = [seg([900, 200], [1000, 200]), seg([1000, 200], [1000, 300]), seg([1000, 300], [900, 300]), seg([900, 300], [900, 200])];
  const ops = new Map([...M, ...dim, ...shed].map(s => [s, []])); ops.set(dim[0], [{ s: 9, e: 330, k: 'w' }]); ops.set(shed[2], [{ s: 30, e: 70, k: 'd', hinge: 0, side: 1 }]);
  const out = R._.tidy([...M, ...dim, ...shed], ops, { size: 1100, th: 15, line: false, R0: 12, W: 1100, H: 900 });
  assert.ok(!out.includes(dim[0]), 'the dimension line is dropped'); assert.ok([...M, ...shed].every(s => out.includes(s)), 'the house and the shed stay');
});
// a blueprint: white on blue, hollow walls with a pale fill, inner walls hardly thicker than the soft pen lines
test('reads a blueprint whose inner walls are thin beside its soft pen lines', () => { const h = house('blueprint'), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
// A printed blueprint is darker where two hollow walls' insides meet. Thinned, such a corner or T comes out as a short slanting stroke
// between the two walls: that is no wall, and the walls should meet each other. Every wall end of the test house is a corner or a T.
test('the dark spots where a blueprint\'s hollow walls meet leave no slanting scraps, and the walls still meet', () => {
  const h = house('blueprint'), s = h.sheet; for (const p of new Set(HOUSE.walls.flatMap(w => [w.a, w.b]).map(String))) { const [x, y] = h.X(p.split(',').map(Number)); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) s.dot(x + a, y + b, [60, 90, 160, 255]); }
  s.blur(1); const got = R.read(s), slant = w => { const a = Math.abs(Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180 / Math.PI) % 90; return Math.min(a, 90 - a) > 12; };
  assert.deepEqual(got.walls.filter(w => slant(w)).map(w => [w.a.map(Math.round), w.b.map(Math.round)]), []); check(got, h.truth, s.width, { extra: 0 }); checkOps(got, h.truth, s.width);
  for (const w of got.walls) for (const p of [w.a, w.b]) assert.ok(got.walls.some(v => v !== w && distToLine(p, v) < 2 && along(p, v) > -2 && along(p, v) < len(v) + 2), `the wall end at ${p.map(Math.round)} meets no other wall`);
});
// a "door" hardly wider than the wall is not one: a real door is at least about 0.6 m, several wall thicknesses
for (const style of ['solid', 'blueprint', 'rendered']) test(`no door is reported hardly wider than the wall (${style})`, () => {
  for (const wd of [0.2, 0.3]) { const H = { ...HOUSE, walls: HOUSE.walls.map(w => w.a[1] === 4.6 ? { ...w, ops: [[2, 2 + wd, 'd', 0, 1]] } : w) }, got = R.read(house(style, { house: H }).sheet);
    const tiny = got.walls.flatMap(w => w.ops).filter(o => o.k === 'd' && o.e - o.s < got.th * 1.6); assert.deepEqual(tiny.map(o => Math.round(o.e - o.s)), [], `${wd} m door on th ${got.th}`); }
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
test('the scanner showing round a crooked page is not a wall, and the sketch on the page is still read', () => {
  const h = house('sketch'), s = h.sheet, W = s.width, H = s.height; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (y < 14 + x * 0.004 || x > W - 16 - y * 0.005) s.dot(x, y, [118, 118, 120]);
  check(R.read(s), h.truth, W);
});
test('a blank page has no walls', () => assert.deepEqual(R.read(new Sheet(600, 400)).walls, []));
test('noise has few walls and does not crash', () => { const s = new Sheet(500, 400); for (let i = 0; i < 500 * 400; i++) { const v = s.rnd() * 255; s.data.set([v, v, v], i * 4); } assert.ok(R.read(s).walls.length < 12); });
test('a very small picture does not crash', () => assert.deepEqual(R.read(new Sheet(5, 4)).walls, []));
// a catalogue page: a printed photograph of the house (sky, a shaded roof, clapboard siding with windows, a lawn) beside its plan
function photoOf(s, X0, Y0, w, h) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = s.rnd(), u = x / w, v = y / h, roof = v > 0.22 && v < 0.42 && Math.abs(u - 0.5) < 0.1 + (v - 0.22) * 1.9, wall = v >= 0.42 && v < 0.75 && u > 0.12 && u < 0.88, win = wall && v > 0.5 && v < 0.66 && [0.25, 0.45, 0.65].some(c => u > c && u < c + 0.1);
    let g = 205 + 25 * v + (n - 0.5) * 30; if (roof) g = 70 + (n - 0.5) * 80 + 20 * Math.sin(y * 0.9); if (wall) g = 150 + 50 * Math.sin(y * 0.7) + (n - 0.5) * 40; if (win) g = 45 + (n - 0.5) * 40; if (v >= 0.75) g = 95 + (n - 0.5) * 110 + 30 * Math.sin(x * 0.3 + y * 0.2);
    s.dot(X0 + x, Y0 + y, [g, g, g * 0.97]);
  }
}
test('a photograph of the house beside its plan gets no walls, and the plan is still read', () => {
  const h = house('solid'), a = h.sheet, P = Math.round(a.height * 0.9), X = P + 60, s = new Sheet(a.width + X, a.height); for (let y = 0; y < a.height; y++) s.data.set(a.data.subarray(y * a.width * 4, (y + 1) * a.width * 4), (y * s.width + X) * 4);
  photoOf(s, 20, Math.round(a.height * 0.05), P, P); const got = R.read(s), mv = p => [p[0] + X, p[1]];
  assert.deepEqual(got.walls.filter(w => Math.min(w.a[0], w.b[0]) < P + 30).map(w => [w.a.map(Math.round), w.b.map(Math.round)]), []);
  check(got, h.truth.map(t => ({ ...t, a: mv(t.a), b: mv(t.b) })), a.width);
  const p = new Sheet(P, P); photoOf(p, 0, 0, P, P); assert.deepEqual(R.read(p).walls, []);
});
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
test('read as one sheet, two plans side by side keep their walls apart: none runs on across the paper between them', () => {
  const s = pair(), h = house('solid'), a = h.sheet, got = R.read(s), mid = a.width + 40, mv = dx => t => ({ ...t, a: [t.a[0] + dx, t.a[1] + 40], b: [t.b[0] + dx, t.b[1] + 40] });
  assert.deepEqual(got.walls.filter(w => Math.min(w.a[0], w.b[0]) < mid - 5 && Math.max(w.a[0], w.b[0]) > mid + 5).map(w => [w.a.map(Math.round), w.b.map(Math.round)]), []);
  check(got, [...h.truth.map(mv(40)), ...h.truth.map(mv(mid))], a.width, { extra: 4 });
});
test('titles say which drawings are floors and in what order', () => { const B = [{ x0: 0, y0: 0, x1: 400, y1: 300 }, { x0: 500, y0: 0, x1: 900, y1: 300 }, { x0: 0, y0: 500, x1: 400, y1: 800 }], w = (text, x, y) => ({ text, x0: x, y0: y, x1: x + 60, y1: y + 14 }), t = R.titles(B, [w('SECOND', 100, 320), w('FLOOR', 170, 320), w('PLAN', 240, 320), w('FIRST', 600, 320), w('FLOOR', 670, 320), w('PLAN', 740, 320), w('FRONT', 100, 820), w('ELEVATION', 180, 820)], 1000); assert.deepEqual(t.map(q => q.level), [2, 1, null]); });
test('a side view is told from a floor plan by its heights', () => { const w = (v, y) => ({ text: v, x0: 10, x1: 60, y0: y, y1: y + 12 }); assert.ok(R.sideView([w('32,650', 100), w('30,000', 285), w('27,600', 455), w('25,500', 600), w('22,500', 810), w('19,500', 1020), w('16,500', 1230)])); assert.ok(!R.sideView([w('3,300', 50), w('3,300', 120), w('4,300', 190), w('4,000', 260), w('4,000', 330), w('4,300', 400), w('3,300', 470), w('29,800', 260)])); });
// windows as many house plans draw them: faint glass lines in the wall and a thin sill, turned in at its ends, just outside
function sills(kind, sill, sweep = Math.PI / 2) {
  const s = new Sheet(1000, 800), K = [70, 70, 70], F = [205, 205, 205], G = [150, 150, 150], T = 8, wall = (a, b, c, d) => s.line(a, b, c, d, T, K), gaps = [[260, 296], [420, 455], [640, 665]];
  wall(100, 100, 100, 700); wall(900, 100, 900, 700); wall(100, 700, 900, 700); let x = 100; for (const [p, q] of gaps) { wall(x, 100, p, 100); x = q; } wall(x, 100, 900, 100); wall(500, 100, 500, 420); wall(500, 456, 500, 700);
  for (const [p, q] of gaps) if (kind === 'window') { for (const y of [97, 100, 103]) s.line(p, y, q, y, 1, F); { const y = 100 - sill, w = 2.5; s.line(p - 3, y, q + 3, y, w, G); s.line(p - 3, y, p - 3, y + 5, 1.5, G); s.line(q + 3, y, q + 3, y + 5, 1.5, G); } } else { const r = (q - p) / 2; s.line(p, 104, p, 104 + r, 1.5, G); s.line(q, 104, q, 104 + r, 1.5, G); s.arc(p, 104, r, 0, sweep, 1.5, G); s.arc(q, 104, r, Math.PI - sweep, Math.PI, 1.5, G); }
  s.line(500, 456, 536, 456, 1.5, G); s.arc(500, 456, 36, -Math.PI / 2, 0, 1.5, G);
  return R.read(s).walls.filter(w => Math.abs(w.a[1] - 100) < 6 && Math.abs(w.b[1] - 100) < 6).flatMap(w => w.ops.map(o => o.k)).join('');
}
test('a window with a sill outside the wall is not a pair of doors', () => { for (const d of [9, 10, 11, 12]) assert.equal(sills('window', d), 'www', `sill ${d} px out`); });
test('two short curves that stop well before the leaves do not establish double doors', () => {
  assert.equal(sills('door', 0, 0.8), 'ggg');
});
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

// A blueprint draws door leaves like little walls. A folding door folded part way out, a door standing part open and a bold stroke of
// lettering beside a door's swing must not come out as walls at a slant.
const slanted = got => got.walls.filter(w => { const a = ((Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180 / Math.PI) % 90 + 90) % 90; return a > 3 && a < 87; }).map(w => [w.a.map(Math.round), w.b.map(Math.round)]);
for (const side of [1, -1]) test(`a folding door's two leaves on a blueprint are not walls (folded ${side > 0 ? 'down' : 'up'})`, () => {
  const H = { ...HOUSE, walls: HOUSE.walls.map(w => w.a[1] === 4.6 ? { ...w, ops: [[1.5, 2.6, 'f', 0, side]] } : w) }, h = house('blueprint', { house: H }), got = R.read(h.sheet);
  assert.deepEqual(slanted(got), []); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width);
});
for (const open of [30, 60]) test(`doors standing ${open} degrees open on a blueprint leave no leaf as a wall`, () => {
  const H = { ...HOUSE, walls: HOUSE.walls.map(w => ({ ...w, ops: w.ops.map(o => o[2] === 'd' ? [...o, open] : o) })) }, h = house('blueprint', { house: H }), got = R.read(h.sheet);
  assert.deepEqual(slanted(got), []); check(got, h.truth, h.sheet.width);
});
test('a bold stroke of lettering beside a door\'s swing on a blueprint is not stretched across it as a window', () => {
  const h = house('blueprint'), s = h.sheet, [x, y] = h.X([5, 5.2]), t = 20 * Math.PI / 180, a = [x + 70, y + 9 + 70 * Math.tan(t)]; // its line runs along the swing to the wall
  s.line(a[0], a[1], a[0] + Math.cos(t) * 36, a[1] + Math.sin(t) * 36, 14, [232, 240, 250]); const got = R.read(s);
  assert.deepEqual(slanted(got), []); check(got, h.truth, s.width); checkOps(got, h.truth, s.width);
});
// stairs drawn as thin treads 0.25 m apart between two stringers
const flight = (h, style, xs, y0, y1) => { const s = h.sheet, ink = style === 'blueprint' ? [232, 240, 250] : [20, 20, 20], pen = style === 'blueprint' ? 3 : 2; for (const x of xs) s.line(...h.X([x, y0]), ...h.X([x, y1]), pen, ink); for (const y of [y0, y1]) s.line(...h.X([Math.min(...xs), y]), ...h.X([Math.max(...xs), y]), pen, ink); if (style === 'blueprint') s.blur(1); return s; };
for (const style of ['solid', 'blueprint', 'double']) test(`walls on one line either side of a flight of stairs, a tread running along it, have no window between (${style})`, () => {
  const H = { ...HOUSE, walls: [...HOUSE.walls, { a: [10.5, 0], b: [10.5, 1.2], ops: [] }, { a: [10.5, 2.8], b: [10.5, 4], ops: [] }] }, h = house(style, { house: H, extras: false }), s = flight(h, style, Array.from({ length: 11 }, (_, i) => 9.25 + i * 0.25), 1.25, 2.75), got = R.read(s), x = h.X([10.5, 0])[0];
  check(got, h.truth, s.width); checkOps(got, h.truth, s.width); assert.deepEqual(got.walls.filter(w => Math.abs(w.a[0] - x) < 8 && Math.abs(w.b[0] - x) < 8).flatMap(w => w.ops), []);
});
test('a window at the end of a flight of stairs is still a window', () => { for (const style of ['solid', 'blueprint']) { const h = house(style, { extras: false }), s = flight(h, style, Array.from({ length: 7 }, (_, i) => 12 - (i + 1) * 0.28), 5, 6.4); checkOps(R.read(s), h.truth, s.width); } });

test('a coloured frame across a rendered gap outweighs an adjacent quarter circle', () => {
  const { sheet } = house('rendered', { extras: false });
  // The lower wall has a metre-wide opening with an inward arc.
  for (const y of [764, 770, 776]) sheet.line(570, y, 650, y, 2, [55, 70, 200]);
  const bottom = R.read(sheet).walls.find(w => Math.abs(w.a[1] - 770) < 4 && Math.abs(w.b[1] - 770) < 4);
  assert.deepEqual(bottom.ops.map(o => o.k), ['w']);
});

test('pinholes in scanned wall ink preserve walls and openings', () => {
  const { sheet, truth } = house('solid');
  for (let y = 0; y < sheet.height; y += 7) for (let x = 0; x < sheet.width; x += 9)
    sheet.dot(x, y, [250, 250, 248]);
  const got = R.read(sheet);
  check(got, truth, sheet.width);
  checkOps(got, truth, sheet.width);
});

// A blueprint drawn with a two-pixel pen, as a small sheet is once blown up: thick outer walls, inner walls only twice the pen's width
// that stop a hair short of the walls they meet, door swings in the same pen, and windows in the outer walls whose glass line is as heavy as
// an inner wall. Drawn half a pixel off the grid, so a two-pixel line covers two pixels.
function penBlueprint() {
  const K = 60, M = 120.5, ink = [235, 240, 250], s = new Sheet(HOUSE.w * K + M * 2, HOUSE.h * K + M * 2, [30, 70, 150]), X = p => [M + p[0] * K, M + p[1] * K], truth = [];
  const rim = q => q.a[0] === q.b[0] ? q.a[0] === 0 || q.a[0] === HOUSE.w : q.a[1] === 0 || q.a[1] === HOUSE.h, onRim = p => HOUSE.walls.some(q => rim(q) && (q.a[0] === q.b[0] ? p[0] === q.a[0] : p[1] === q.a[1]));
  for (const q of HOUSE.walls) {
    const a = X(q.a), b = X(q.b), L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]], at = (d, o = 0) => [a[0] + u[0] * d + n[0] * o, a[1] + u[1] * d + n[1] * o], R = rim(q), t = R ? 14 : 4;
    const lo = R ? -t / 2 : onRim(q.a) ? 8 : 3, hi = R ? L + t / 2 : L - (onRim(q.b) ? 8 : 3), ops = q.ops.map(([p, e, k, hinge = 0, side = 1]) => ({ s: p * K, e: e * K, k, hinge, side }));
    let cur = lo; for (const o of [...ops, { s: hi, e: hi }]) { if (o.s - cur > 1) s.line(...at(cur), ...at(o.s), t, ink); cur = o.e; }
    for (const o of ops) { const g = o.e - o.s; if (o.k === 'w') for (const [f, w] of [[-5, 2], [0, 4], [5, 2]]) s.line(...at(o.s, f), ...at(o.e, f), w, ink); else { const c = at(o.hinge ? o.e : o.s), tip = [c[0] + n[0] * o.side * g, c[1] + n[1] * o.side * g], other = at(o.hinge ? o.s : o.e), a0 = Math.atan2(other[1] - c[1], other[0] - c[0]); let a1 = Math.atan2(tip[1] - c[1], tip[0] - c[0]); while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI; while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI; s.line(...c, ...tip, 2, ink); s.arc(c[0], c[1], g, a0, a1, 2, ink); } }
    truth.push({ a, b, ops: ops.map(o => ({ s: o.s, e: o.e, k: o.k })) });
  }
  return { sheet: s, truth };
}
test('inner walls twice as heavy as a two-pixel pen are walls, and the outer walls keep their windows', () => { const h = penBlueprint(), got = R.read(h.sheet); check(got, h.truth, h.sheet.width); checkOps(got, h.truth, h.sheet.width); });
// The same plan with the front elevation of a house beside it, drawn in the same pens: its window frames and trim are as heavy as the
// plan's inner walls, among close rows of siding and shingles.
function withElevation() {
  const h = penBlueprint(), p = h.sheet, ink = [235, 240, 250], bg = [30, 70, 150], s = new Sheet(p.width + 760, p.height, bg); for (let y = 0; y < p.height; y++) s.data.set(p.data.subarray(y * p.width * 4, (y + 1) * p.width * 4), y * s.width * 4);
  const x0 = p.width + 60.5, x1 = x0 + 620, top = 300.5, base = 640.5, box = (a, b, c, d, w) => { s.line(a, b, c, b, w, ink); s.line(c, b, c, d, w, ink); s.line(c, d, a, d, w, ink); s.line(a, d, a, b, w, ink); }, fill = (a, b, c, d) => { for (let y = Math.ceil(b); y <= d; y++) for (let x = Math.ceil(a); x <= c; x++) s.dot(x, y, bg); };
  for (let y = top + 8; y < base; y += 7) s.line(x0, y, x1, y, 2, ink); // siding
  const apex = [(x0 + x1) / 2, top - 200]; for (let y = top - 6; y > apex[1] + 6; y -= 7) { const k = (top - y) / (top - apex[1]) * (x1 - x0 + 80) / 2; s.line(apex[0] - (x1 - x0 + 80) / 2 + k, y, apex[0] + (x1 - x0 + 80) / 2 - k, y, 2, ink); } // shingles
  s.line(x0 - 40, top, ...apex, 4, ink); s.line(...apex, x1 + 40, top, 4, ink); s.line(x0 - 40, top, x1 + 40, top, 4, ink); s.line(x0 - 60, base, x1 + 60, base, 14, ink); s.line(x0, top, x0, base, 4, ink); s.line(x1, top, x1, base, 4, ink);
  for (const wx of [x0 + 60, x0 + 200, x0 + 420, x0 + 520]) { fill(wx, 380, wx + 70, 480); box(wx, 380, wx + 70, 480, 4); s.line(wx + 35, 380, wx + 35, 480, 2, ink); s.line(wx, 430, wx + 70, 430, 2, ink); }
  fill(x0 + 300, 470, x0 + 370, base - 8); box(x0 + 300, 470, x0 + 370, base - 7, 4);
  return { ...h, sheet: s, elev: [x0 - 70, apex[1] - 10, x1 + 70, base + 10] };
}
test('the elevation beside a plan drawn with a two-pixel pen gives no doors, and the plan is read as before', () => {
  const h = withElevation(), got = R.read(h.sheet), [a, b, c, d] = h.elev, inside = p => p[0] > a && p[0] < c && p[1] > b && p[1] < d;
  const doors = got.walls.flatMap(w => w.ops.filter(o => o.k === 'd').map(o => { const L = len(w), t = (o.s + o.e) / 2 / L; return [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t]; })).filter(inside);
  assert.deepEqual(doors.map(p => p.map(Math.round)), []); check({ walls: got.walls.filter(w => !inside(w.a) && !inside(w.b)) }, h.truth, h.sheet.width); checkOps({ walls: got.walls.filter(w => !inside(w.a) && !inside(w.b)) }, h.truth, h.sheet.width);
});

test('aligned wall fragments survive repeated larger scan defects', () => {
  const { sheet, truth } = house('solid');
  for (let y = 0; y < sheet.height; y += 16) for (let x = 0; x < sheet.width; x += 18)
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) sheet.dot(x + i, y + j, [250, 250, 248]);
  const got = R.read(sheet);
  check(got, truth, sheet.width);
  checkOps(got, truth, sheet.width);
});

test('evenly spaced treads inside a swing leave a landing open, a single leader does not', () => {
  for (const count of [1, 4]) {
    const h = house('solid', { extras: false });
    for (let i = 0; i <= count; i++) {
      const y = 8 - i * 0.18;
      h.sheet.line(...h.X([5.5, y]), ...h.X([6.5, y]), 1, [100, 100, 100]);
    }
    const bottom = R.read(h.sheet).walls.find(w => Math.abs(w.a[1] - h.X([0, 8])[1]) < 5 && Math.abs(w.b[1] - w.a[1]) < 5);
    assert.deepEqual(bottom.ops.map(o => o.k), [count === 1 ? 'd' : 'g']);
  }
});

test('crosshatched walls retain the door between their outlines', () => {
  const sheet = new Sheet(720, 520);
  function wall(x, y, length, vertical = false) {
    const stroke = (a, b, c, d, width) => vertical
      ? sheet.line(x + b, y + a, x + d, y + c, width)
      : sheet.line(x + a, y + b, x + c, y + d, width);
    for (const offset of [0, 24]) stroke(0, offset, length, offset, 2);
    for (let i = 0; i + 24 < length; i += 22) {
      stroke(i, 0, i + 24, 24, 7);
      stroke(i, 24, i + 24, 0, 7);
    }
  }
  wall(60, 60, 600);
  wall(60, 436, 260);
  wall(400, 436, 260);
  wall(60, 60, 400, true);
  wall(636, 60, 400, true);
  sheet.line(320, 435, 320, 355, 2);
  sheet.arc(320, 435, 80, -Math.PI / 2, 0);
  const got = R.read(sheet);
  assert.equal(got.walls.length, 4);
  checkOps(got, [{ a: [60, 448], b: [660, 448], ops: [{ s: 260, e: 340, k: 'd' }] }], sheet.width);
});

test('review marks an ambiguous passage but trusts a clean swing', () => {
  const ops = R.read(house('solid', { house: GARAGE('G') }).sheet).walls.flatMap(w => w.ops);
  const gap = ops.find(o => o.k === 'g'), door = ops.find(o => o.k === 'd');
  assert.equal(gap.doubt, true);
  assert.ok(!door.doubt && door.confidence > gap.confidence);
  assert.ok(ops.every(o => o.confidence >= 0 && o.confidence <= 1));
});

test('segmented openings stay on their wall, with uncertain swings flagged', () => {
  const img = new Sheet(400, 300), room = new Uint8Array(400*300), icon = new Uint8Array(room.length);
  for (const [x,y,u,v] of [[40,40,360,40],[40,240,360,240],[40,40,40,240],[360,40,360,240]]) img.line(x,y,u,v,8);
  for (let y = 36; y <= 244; y++) for (let x = 36; x <= 364; x++) {
    const i = y*400+x;
    room[i] = x <= 44 || x >= 356 || y <= 44 || y >= 236 ? 2 : 4;
    if (y <= 44 && x >= 80 && x < 140) icon[i] = 1;
    if (y >= 236 && x >= 200 && x < 245) icon[i] = 2;
    if (icon[i]) room[i] = 0;
  }
  const plain = R.read(img);
  const got = R.read(img, { seg: { room, icon } });
  const ops = got.walls.flatMap(w => w.ops.map(o => {
    assert.ok(o.s >= 0 && o.e <= len(w));
    const x = w.a[0]+(w.b[0]-w.a[0])*(o.s+o.e)/(2*len(w));
    assert.ok(Math.abs(x-(o.k === 'w' ? 110 : 222)) < 3);
    return o;
  }));
  assert.deepEqual(ops.map(o => o.k).sort(), ['d','w']);
  assert.ok(ops.find(o => o.k === 'd').doubt);
  assert.deepEqual(R.read(img, { seg: { room: new Uint8Array(room.length), icon } }).walls, plain.walls);
});

test('a split door label spans one doorway even when the swing crosses it', () => {
  const img = new Sheet(400, 300), room = new Uint8Array(400*300), icon = new Uint8Array(room.length);
  for (const [x,y,u,v] of [[40,40,360,40],[40,240,360,240],[40,40,40,240],[360,40,360,240]]) img.line(x,y,u,v,8);
  for (let y = 36; y <= 244; y++) for (let x = 36; x <= 364; x++) {
    const i = y*400+x;
    room[i] = x <= 44 || x >= 356 || y <= 44 || y >= 236 ? 2 : 4;
    if (y >= 236 && x >= 200 && x < 236 && (x < 215 || x >= 221)) icon[i] = 2;
  }
  const doors = R.read(img, {seg:{room,icon}}).walls.flatMap(w => w.ops.filter(o => o.k === 'd'));
  assert.equal(doors.length, 1);
  assert.ok(doors[0].e-doors[0].s >= 35);
});

test('ambiguous room labels keep ink walls and add a missed pane only on a wall', () => {
  const { sheet, truth } = house('solid'), W = sheet.width;
  const room = new Uint8Array(W*sheet.height).fill(11), icon = new Uint8Array(room.length);
  for (const {a,b} of truth) {
    for (let y = a[1]-8; y <= b[1]+8; y++) room.fill(2, y*W+a[0]-8, y*W+b[0]+9);
  }
  for (let y = 170; y < 250; y++) room.fill(4, y*W+180, y*W+240);
  for (const y0 of [130, 300]) for (let y = y0-6; y <= y0+6; y++) icon.fill(1, y*W+510, y*W+590);
  const before = R.read(sheet), after = R.read(sheet, {seg:{room,icon}});
  const geometry = r => r.walls.map(({a,b}) => [a,b]);
  const windows = r => r.walls.flatMap(w => w.ops.filter(o => o.k === 'w'));
  assert.deepEqual(geometry(after), geometry(before));
  assert.equal(windows(after).length, windows(before).length+1);
});

test('ambiguous room labels respect the ink reader’s rejection of scattered print', () => {
  const img = new Sheet(400, 300), room = new Uint8Array(400*300).fill(11), icon = new Uint8Array(room.length);
  for (let x = 40; x <= 360; x += 10) {
    img.line(x, 39, x, 41, 2);
    img.line(x, 239, x, 241, 2);
  }
  for (let y = 40; y <= 240; y += 10) {
    img.line(39, y, 41, y, 2);
    img.line(359, y, 361, y, 2);
  }
  for (let y = 36; y <= 244; y++) for (let x = 36; x <= 364; x++) {
    if (x <= 44 || x >= 356 || y <= 44 || y >= 236) room[y*400+x] = 2;
    else if (x < 70) room[y*400+x] = 4;
    if (x >= 140 && x <= 190 && y <= 44) icon[y*400+x] = 1;
  }
  assert.equal(R.read(img).walls.length, 0);
  assert.equal(R.read(img, {seg:{room,icon}}).walls.length, 0);
});

test('a gap with one thin line along its middle is a doorway, not a window', () => {
  const s = new Sheet(900, 700), wall = (a, b, c, d) => s.line(a, b, c, d, 18, [95, 95, 95]);
  wall(100, 100, 800, 100); wall(100, 600, 800, 600); wall(100, 100, 100, 600); wall(800, 100, 800, 600);
  wall(450, 100, 450, 280); wall(450, 380, 450, 600); s.line(450, 280, 450, 380, 2, [90, 90, 90]);
  for (const x of [88, 100, 112]) s.line(x, 250, x, 380, 2, [60, 70, 200]); // a real window: three lines
  const ops = R.read(s).walls.flatMap(w => w.ops.map(o => ({ k: o.k, y: (w.a[1] + w.b[1]) / 2, x: (w.a[0] + w.b[0]) / 2 })));
  const mid = ops.filter(o => Math.abs(o.x - 450) < 20);
  assert.deepEqual(mid.map(o => o.k), ['g'], JSON.stringify(ops));
});

// ---------- stairs ----------
const flights = (lines, options = {}) => {
  const W = 600, H = 600, ink = new Uint8Array(W * H), box = [[10, 10], [590, 10], [590, 590], [10, 590]];
  for (const [x0, y0, x1, y1] of lines) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ink[y * W + x] = 1;
  return R.stairs({ walls: box.map((a, i) => ({ a, b: box[(i + 1) % 4], ops: [] })), ink, ppm: 100, width: W, height: H, ...options });
};
const treads = (from, n, step, a, z) => Array.from({ length: n }, (_, i) => [from + i * step, a, from + i * step, z]);
function stairOptions(rects, words = []) {
  const stairs = new Uint8Array(600 * 600);
  for (const [x, y, w, h] of rects)
    for (let row = y; row < y + h; row++) stairs.fill(1, row * 600 + x, row * 600 + x + w);
  return { seg: { stairs }, words };
}
test('partial mask preserves tread geometry and landing direction, absent mask preserves legacy results', () => {
  const lines = [...treads(200, 10, 27, 200, 440), [100, 320, 443, 320]];
  const drawn = flights(lines);
  assert.equal(drawn[0].up, 'w');
  assert.deepEqual(flights(lines, stairOptions([[210, 220, 190, 170]])), drawn);
  assert.deepEqual(flights(lines, { seg: {} }), drawn);
  assert.deepEqual(flights(lines, { seg: { stairs: new Uint8Array(1) } }), drawn);
});
test('a negative mask rejects treads and small false blobs cannot replace them', () => {
  const lines = treads(200, 10, 27, 200, 300);
  assert.equal(flights(lines).length, 1);
  assert.deepEqual(flights(lines, stairOptions([])), []);
  assert.deepEqual(flights(lines, stairOptions([[225, 210, 10, 10], [50, 50, 30, 180]])), []);
});
test('a sparse mask over a furnishing needs internal tread evidence', () => {
  const opts = stairOptions([[200, 200, 120, 150]]);
  for (let y = 201; y < 349; y++)
    opts.seg.stairs.fill(0, y * 600 + 201, y * 600 + 250);
  assert.deepEqual(flights([[200, 270, 320, 270]], opts), []);
  // Four staggered treads are too few for the independent line finder.
  const lines = treads(220, 4, 25, 215, 330);
  assert.deepEqual(flights(lines), []);
  assert.deepEqual(flights(lines, opts), [{ x: 200, y: 200, w: 120, h: 150, up: 'e', dn: false }]);
});
test('exterior step ends need two connecting edges and climb across them', () => {
  const opts = { ...stairOptions([[120, 400, 45, 55], [330, 400, 45, 55]]),
    walls: [{ a: [50, 50], b: [550, 380], ops: [] }] };
  const edge = [120, 410, 375, 410];
  assert.deepEqual(flights([edge], opts), []);
  const lines = [edge, [120, 445, 375, 445]];
  const [flight] = flights(lines, opts);
  assert.equal(flight.up, 'n');
  assert.equal(flight.w, 255);
  assert.deepEqual(flights(lines, { ...opts, walls: [{ a: [50, 50], b: [550, 200], ops: [] }] }), []);
});
test('mask adds missing flights along their long axes and uses UP and DN at opposite ends', () => {
  const rects = [[100, 100, 210, 90], [420, 300, 90, 210]];
  const plain = flights([], stairOptions(rects));
  assert.deepEqual(plain, [{ x: 100, y: 100, w: 210, h: 90, up: 'e', dn: false },
                           { x: 420, y: 300, w: 90, h: 210, up: 'n', dn: false }]);
  const words = [{ text: 'UP', x0: 300, x1: 320, y0: 130, y1: 150 },
                 { text: 'DN', x0: 450, x1: 470, y0: 500, y1: 520 }];
  assert.deepEqual(flights([], stairOptions(rects, words)),
    [{ ...plain[0], up: 'w' }, { ...plain[1], up: 's', dn: true }]);
});
test('two flights side by side, their treads drawn as one line across both, are found', () => {
  const got = flights([...treads(200, 10, 27, 200, 440), [100, 320, 443, 320]]);
  assert.equal(got.length, 1, JSON.stringify(got)); assert.ok(Math.abs(got[0].w - 243) < 6 && Math.abs(got[0].h - 240) < 6, JSON.stringify(got));
});
test('outlines on a bed that do not line up are no staircase', () => {
  assert.deepEqual(flights([[72, 100, 145, 101], [90, 130, 163, 131], [72, 155, 143, 156], [72, 182, 142, 183], [90, 209, 163, 210], [72, 236, 145, 237]]), []);
});
test('a tiled floor is no staircase', () => {
  const tiles = []; for (let i = 0; i <= 8; i++) tiles.push([200 + i * 30, 200, 200 + i * 30, 440], [200, 200 + i * 30, 440, 200 + i * 30]);
  assert.deepEqual(flights(tiles), []);
});
test('treads that run into the walls at their ends are measured to the wall face', () => {
  const walls = [[150, 180, 470, 199], [150, 441, 470, 460]], into = treads(200, 10, 27, 200, 440).map(([x0, , x1], i) => [x0, i % 2 ? 182 : 196, x1, i % 3 ? 458 : 444]);
  const got = flights([...walls, ...into, [100, 320, 443, 320]]);
  assert.equal(got.length, 1, JSON.stringify(got)); assert.ok(Math.abs(got[0].h - 240) < 8, JSON.stringify(got));
});
test('a measurement printed over one tread does not cut the flight in two', () => {
  const lines = treads(200, 10, 27, 200, 440).filter((_, i) => i !== 4), got = flights([...lines, [308, 200, 308, 250], [308, 265, 308, 440], [100, 320, 443, 320]]);
  assert.equal(got.length, 1, JSON.stringify(got)); assert.ok(Math.abs(got[0].w - 243) < 6, JSON.stringify(got));
});

test('a centre divider extending into a landing indicates the direction of a double flight', () => {
  const got = flights([...treads(200, 10, 27, 200, 440), [100, 320, 443, 320]]);
  assert.equal(got[0].up, 'w');
});

test('closely spaced hatching cannot be sampled every other line to make stairs', () => {
  assert.deepEqual(flights(treads(100, 24, 13, 150, 250)), []);
});

test('two shaded pillows against a wall complete a separate duvet outline', () => {
  const width = 400, height = 400, ink = new Uint8Array(width * height);
  const fill = (x, y, w, h) => {
    for (let j = y; j < y + h; j++) ink.fill(1, j * width + x, j * width + x + w);
  };
  fill(54, 108, 52, 70);
  fill(54, 192, 52, 70);
  fill(120, 100, 125, 2);
  fill(120, 268, 125, 2);
  fill(120, 100, 2, 170);
  fill(243, 100, 2, 170);
  const corners = [[40, 40], [360, 40], [360, 360], [40, 360]];
  const walls = corners.map((a, i) => ({ a, b: corners[(i + 1) % 4], ops: [] }));
  const items = R.furniture({ width, height, ink, walls, ppm: 100, th: 16, roomHints: new Uint8Array(ink.length).fill(5) });
  assert.ok(items.some(p => p.kind === 'bed' && p.face === 'e' && p.w > 185), JSON.stringify(items));
});

test('a bright sash interrupts the hollow exterior wall on a reverse print', () => {
  const paper = [15, 45, 80], pen = [220, 230, 240];
  const img = new Sheet(400, 300, paper), room = new Uint8Array(400 * 300);
  for (const line of [[40,40,360,40], [40,240,360,240], [40,40,40,240], [360,40,360,240]]) {
    img.line(...line, 12, pen);
    img.line(...line, 6, paper);
  }
  img.line(120, 40, 198, 40, 8, pen);
  for (let y = 34; y <= 246; y++) for (let x = 34; x <= 366; x++) {
    room[y * 400 + x] = x <= 46 || x >= 354 || y <= 46 || y >= 234 ? 2 : 4;
  }
  const got = R.read(img, { seg: { room, icon: new Uint8Array(room.length) } });
  const windows = got.walls.flatMap(w => w.ops.filter(o => o.k === 'w'));
  assert.equal(windows.length, 1);
  assert.ok(windows[0].doubt && Math.abs(windows[0].e - windows[0].s - 78) < 5);
});

test('ink-traced walls retain the stair mask without enabling model fixtures', () => {
  const { sheet, ppm } = house('solid'), { width, height } = sheet, n = width * height;
  const x = width >> 1, y = height >> 1, stairs = new Uint8Array(n);
  for (let i = y; i < y + 2 * ppm; i++) stairs.fill(1, i * width + x, i * width + x + ppm);
  const got = R.read(sheet, { seg: { stairs, room: new Uint8Array(n), icon: new Uint8Array(n) } });
  assert.equal(got.seg, undefined);
  assert.deepEqual(R.stairs({ ...got, ppm, width, height }), [{ x, y, w: ppm, h: 2 * ppm, up: 'n', dn: false }]);
});

test('a fine mullion does not make a small second window', () => {
  const img = new Sheet(400, 300), room = new Uint8Array(400*300), icon = new Uint8Array(room.length);
  for (const [x,y,u,v] of [[40,40,360,40],[40,240,360,240],[40,40,40,240],[360,40,360,240]]) img.line(x,y,u,v,8);
  for (let y = 36; y <= 244; y++) for (let x = 36; x <= 364; x++) {
    const i = y*400+x;
    room[i] = x <= 44 || x >= 356 || y <= 44 || y >= 236 ? 2 : 4;
    if (y <= 44 && ((x >= 80 && x < 92) || (x >= 94 && x < 170) || (x >= 200 && x < 260))) {
      icon[i] = 1;
      room[i] = 0;
    }
  }
  const panes = R.read(img, { seg: { room, icon } }).walls.flatMap(w => w.ops);
  assert.deepEqual(panes.map(o => Math.round(o.e-o.s)).sort(), [60,90]);
});

test('blueprint folding leaves bridge aligned jambs and widen a clipped door icon', () => {
  const width = 360,
    height = 300,
    ink = new Uint8Array(width * height);
  ink.dark = true;
  for (let x = 0; x <= 80; x++) {
    const y = Math.round(100 - Math.min(x, 80 - x) * 0.7);
    for (let d = -2; d <= 2; d++) ink[(y + d) * width + 100 + x] = 1;
  }
  const wall = (x, t, ops = []) => ({ a: [x, 100], b: [t, 100], ops });
  for (const walls of [[wall(50, 100), wall(180, 240)], [wall(50, 240, [{ k: 'd', s: 50, e: 65 }])]]) {
    const fit = R.furnish({ width, height, ink, walls, ppm: 70, th: 10, style: 'solid' });
    assert.ok(fit.walls.some((w) => w.ops.some((o) => o.k === 'd' && o.e - o.s >= 65)));
  }
});

test('an open porch railing beyond an entrance is not a bank of windows', () => {
  const width = 400,
    height = 320,
    ink = new Uint8Array(width * height);
  ink.dark = true;
  const walls = [
    { a: [50, 100], b: [350, 100], ops: [{ k: 'd', s: 80, e: 150 }] },
    { a: [50, 230], b: [350, 230], ops: [{ k: 'w', s: 50, e: 100 }] }
  ];
  const words = [{ text: 'PORCH', x0: 140, x1: 210, y0: 150, y1: 170 }];
  assert.equal(R.furnish({ width, height, ink, walls, words, ppm: 70, th: 10, style: 'solid' }).walls.length, 1);
});

test('a compact shower X with a strong stairs mask has no treads', () => {
  const width = 300,
    height = 300,
    ink = new Uint8Array(width * height),
    stairMask = ink.slice();
  ink.dark = true;
  for (let y = 0; y < 70; y++)
    for (let x = 0; x < 70; x++) {
      const i = (100 + y) * width + 100 + x;
      stairMask[i] = 1;
      if (Math.abs(x - y) < 2 || Math.abs(x + y - 69) < 2) ink[i] = 1;
    }
  const walls = [{ a: [30, 30], b: [270, 270], ops: [] }];
  assert.deepEqual(R.stairs({ width, height, ink, stairMask, walls, ppm: 80 }), []);
});

test('thin mixed window and door votes on a continuous blueprint wall are not an exit', () => {
  const width = 320,
    height = 300,
    ink = new Uint8Array(width * height),
    icon = ink.slice();
  ink.dark = true;
  for (let x = 100; x < 155; x++)
    for (let y = 95; y <= 105; y++) {
      ink[y * width + x] = 1;
      icon[y * width + x] = y < 103 ? 1 : 2;
    }
  const walls = [{ a: [50, 100], b: [280, 100], ops: [{ k: 'd', s: 50, e: 105 }] }];
  const fit = R.furnish({ width, height, ink, seg: { icon, room: icon.slice() }, walls, ppm: 70, th: 12, style: 'solid' });
  assert.equal(fit.walls[0].ops[0]?.k, 'w');
});

test('wide clear threshold between garage posts is a door', () => {
  const width = 350,
    height = 300,
    ink = new Uint8Array(width * height);
  ink.dark = true;
  for (let x = 50; x <= 290; x++) {
    ink[230 * width + x] = 1;
    if (x < 70 || x > 270) ink[220 * width + x] = 1;
  }
  const walls = [{ a: [50, 220], b: [290, 220], ops: [] }];
  const words = [{ text: 'GARAGE', x0: 120, x1: 190, y0: 90, y1: 110 }];
  assert.ok(R.furnish({ width, height, ink, walls, words, ppm: 65, th: 12, style: 'solid' }).walls[0].ops.some((o) => o.k === 'd'));
});

test('folded pantry door connects to a thin drawn return missed by the wall mask', () => {
  const width = 300,
    height = 300,
    ink = new Uint8Array(width * height);
  ink.dark = true;
  for (let t = 0; t <= 80; t++)
    for (let j = -1; j <= 1; j++) {
      ink[(80 + j) * width + 100 + t] = 1;
      ink[(80 + t) * width + 180 + j] = 1;
      ink[(160 + Math.round(Math.min(t, 80 - t) * 0.8) + j) * width + 100 + t] = 1;
    }
  const walls = [{ a: [100, 30], b: [100, 160], ops: [] }];
  const fit = R.furnish({ width, height, ink, walls, ppm: 70, th: 10, style: 'solid' });
  assert.ok(fit.walls.some((w) => w.ops.some((o) => o.k === 'd')));
});

test('a merged porch window mask is split at the two framed slots', () => {
  const width = 400,
    height = 300,
    ink = new Uint8Array(width * height);
  ink.dark = true;
  for (let x = 50; x < 350; x++)
    for (let y = 95; y <= 105; y++) if (Math.abs(y - 100) > 2 || !((x >= 160 && x < 180) || (x >= 300 && x < 320))) ink[y * width + x] = 1;
  const walls = [
    {
      a: [50, 100],
      b: [350, 100],
      ops: [
        { k: 'd', s: 10, e: 70 },
        { k: 'w', s: 130, e: 180 },
        { k: 'w', s: 182, e: 250 }
      ]
    },
    { a: [50, 230], b: [350, 230], ops: [{ k: 'w', s: 50, e: 100 }] }
  ];
  const words = [{ text: 'PORCH', x0: 140, x1: 210, y0: 150, y1: 170 }];
  const fit = R.furnish({ width, height, ink, walls, words, ppm: 60, th: 10, style: 'solid' });
  assert.deepEqual(
    fit.walls[0].ops.filter((o) => o.k === 'w').map((o) => o.s),
    [110, 250]
  );
});

// ---------- sizes written with a dotted nought ----------
const sized = (acrossText, upText) => {
  const W = 1100, H = 1100, ink = new Uint8Array(W * H), line = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ink[y * W + x] = 1; };
  const walls = [[[150, 150], [1010, 150]], [[1010, 150], [1010, 950]], [[150, 950], [1010, 950]], [[150, 150], [150, 950]]].map(([a, b]) => ({ a, b, ops: [] }));
  line(150, 80, 1010, 81); line(150, 68, 151, 93); line(1009, 68, 1010, 93); // 860 px across
  line(70, 150, 71, 950); line(58, 150, 83, 151); line(58, 949, 83, 950); // 800 px up
  const at = (text, x, y, vert) => ({ text, x0: x - (vert ? 11 : 45), y0: y - (vert ? 45 : 11), x1: x + (vert ? 11 : 45), y1: y + (vert ? 45 : 11), vert });
  return R.findScale({ walls, th: 12, words: [at(acrossText, 580, 62, false), at(upText, 48, 550, true)], width: W, height: H, ink });
};
test('a nought read as an 8 or 9 is put back when the two overall sizes then agree', () => {
  const got = sized('49\'-0"', '34\'-8"'); // 40 by 34 feet, misread
  assert.equal(got.from, 'read'); assert.ok(got.ppm > 69 && got.ppm < 79, JSON.stringify(got));
});
test('sizes that already agree are left as written', () => {
  const got = sized('49\'-0"', '46\'-0"'); // 860/14.94 = 57.6 and 800/14.02 = 57.1
  assert.ok(Math.abs(got.ppm - 57.4) < 2, JSON.stringify(got));
});

test('a folding door is found when a jamb was traced too far into the doorway', () => {
  const width = 360, height = 300, ink = new Uint8Array(width * height);
  ink.dark = true;
  for (let x = 0; x <= 80; x++) { const y = Math.round(100 - Math.min(x, 80 - x) * 0.7); for (let d = -2; d <= 2; d++) ink[(y + d) * width + 100 + x] = 1; }
  const wall = (x, t) => ({ a: [x, 100], b: [t, 100], ops: [] });
  for (const walls of [[wall(50, 124), wall(180, 240)], [wall(50, 100), wall(156, 240)], [wall(240, 180), wall(124, 50)]]) {
    const frame = [[[20, 20], [340, 20]], [[340, 20], [340, 280]], [[20, 280], [340, 280]], [[20, 20], [20, 280]]].map(([a, b]) => ({ a, b, ops: [] }));
    const fit = R.furnish({ width, height, ink, walls: [...walls, ...frame], ppm: 70, th: 10, style: 'solid' });
    const open = x => fit.walls.filter(w => Math.abs(w.a[1] - 100) < 3 && Math.abs(w.b[1] - 100) < 3).every(w => { const lo = Math.min(w.a[0], w.b[0]), hi = Math.max(w.a[0], w.b[0]); return x < lo || x > hi || w.ops.some(o => o.k === 'd' && Math.abs(x - w.a[0]) >= o.s && Math.abs(x - w.a[0]) <= o.e); });
    assert.ok(fit.walls.some(w => w.ops.some(o => o.k === 'd' && o.e - o.s >= 65)) && open(112) && open(140) && open(168), JSON.stringify(fit.walls));
    // the same strokes on the outline of the house are a fireplace, and the wall stays
    const outer = R.furnish({ width, height, ink, walls, ppm: 70, th: 10, style: 'solid' });
    assert.ok(!outer.walls.some(w => w.ops.some(o => o.k === 'd' && o.e - o.s > 75)), JSON.stringify(outer.walls));
  }
});
