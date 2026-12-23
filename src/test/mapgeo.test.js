const test = require('node:test'), assert = require('node:assert'), G = require('../mapgeo.js');
// 10 x 8 m house at 50 px a metre, a wall across the middle with a door, front door at the bottom
const P = 50, W = (a, b, ops = []) => ({ a: a.map(v => v * P + 100), b: b.map(v => v * P + 100), ops: ops.map(([s, e, k, x]) => ({ s: s * P, e: e * P, k, hinge: 0, side: 1, ...x })) });
const floor = (o = {}) => ({ w: 700, h: 600, ppm: P, th: 10, scaleFrom: 'read', stairs: [], walls: [W([0, 0], [10, 0], [[2, 3.5, 'w']]), W([10, 0], [10, 8]), W([0, 8], [10, 8], [[4.5, 5.5, 'd']]), W([0, 0], [0, 8]), W([0, 4], [10, 4], [[7, 8, 'd']])], ...o });
const map = (...f) => ({ v: 1, wallH: 2.4, floors: f.length ? f : [floor()] });
const at = (x, z, y = 0) => ({ x, y, z }); // the house centre is 0,0 so it runs from -5,-4 to 5,4
const walk = (w, p, dx, dz, n = 200) => { for (let i = 0; i < n; i++) { G.move(w, p, dx / n, dz / n); G.settle(w, p, 0.05); } return p; };

test('the house is centred and true to size', () => { const w = G.world(map()); assert.ok(Math.abs(w.box.x0 + 5) < 0.2 && Math.abs(w.box.x1 - 5) < 0.2 && Math.abs(w.box.z1 - 4) < 0.2); });
test('a wall stops the player', () => { const w = G.world(map()), p = walk(w, at(-2, 2), 0, -6); assert.ok(p.z > 0.1 + G.R - 0.02 && p.z < 0.5, `z ${p.z}`); });
test('no walking through a wall at any speed', () => { const w = G.world(map()), p = at(-2, 2); G.move(w, p, 0, -30); assert.ok(p.z > 0.3); G.move(w, p, -60, 0); assert.ok(p.x > -5); });
test('the player slides along a wall', () => { const w = G.world(map()), p = walk(w, at(-2, 1), 3, -3); assert.ok(p.x > 0.5); });
test('a shut door stops the player, an open one lets them through', () => { const w = G.world(map()), d = w.doors.find(d => Math.abs(d.z) < 0.1); let p = walk(w, at(2.5, 2), 0, -4); assert.ok(p.z > 0.2); G.toggle(d); p = walk(w, at(2.5, 2), 0, -4); assert.ok(p.z < -1.5, `z ${p.z}`); });
test('the door in reach is the one the player faces', () => { const w = G.world(map()), d = w.doors.find(d => Math.abs(d.z) < 0.1); assert.equal(G.reach(w, at(2.5, 1.2), 0, -1), d); assert.equal(G.reach(w, at(2.5, 1.2), 0, 1), null); assert.equal(G.reach(w, at(-4, 3), 0, -1), null); });
test('a window does not let the player through', () => { const w = G.world(map()), p = walk(w, at(-2.2, -2), 0, -6); assert.ok(p.z > -4); });
test('an open gap does', () => { const f = floor(); f.walls[4].ops = [{ s: 100, e: 200, k: 'g' }]; const p = walk(G.world(map(f)), at(-2, 2), 0, -4); assert.ok(p.z < -1.5); });
test('the start is outside the front door, facing it', () => { const w = G.world(map()); assert.ok(Math.abs(w.start.x) < 0.3 && w.start.z > 5, JSON.stringify(w.start)); assert.ok(w.start.dz < -0.9); });
test('with no way in from outside the start is inside', () => { const f = floor(); f.walls[2].ops = []; const w = G.world(map(f)); assert.ok(Math.abs(w.start.x) < 5 && Math.abs(w.start.z) < 4); });
const stairs = { x: 100 + 0.5 * P, y: 100 + 5 * P, w: 4 * P, h: 1 * P, up: 'e' };
test('stairs lead to the next floor and back', () => {
  const w = G.world(map(floor({ stairs: [stairs] }), floor())), p = walk(w, at(-4.75, 1.5), 5.2, 0, 400); assert.ok(Math.abs(p.y - w.fh) < 0.05, `y ${p.y} x ${p.x}`); walk(w, p, -5, 0, 400); assert.ok(p.y < 0.3, `y ${p.y} x ${p.x}`);
});
test('the side of a staircase is solid', () => { const w = G.world(map(floor({ stairs: [stairs] }), floor())), p = walk(w, at(-1.5, 3.2), 0, -1.6); assert.ok(p.z > 2.1, `z ${p.z}`); });
test('stairs with no floor above are left out', () => assert.equal(G.world(map(floor({ stairs: [stairs] }))).stairs.length, 0));
test('the upper floor holds the player and has a hole for the stairs', () => { const w = G.world(map(floor({ stairs: [stairs] }), floor())); assert.ok(Math.abs(G.groundAt(w, 3, 2, w.fh) - w.fh) < 1e-6); assert.ok(G.groundAt(w, -4, 1.5, w.fh) < w.fh - 1); });
test('floors drawn in different places on the page line up', () => { const g = floor(); for (const q of g.walls) for (const e of ['a', 'b']) { q[e] = [q[e][0] + 77, q[e][1] - 40]; } const w = G.world(map(floor(), g)); assert.ok(Math.hypot(w.floors[1].dx - w.floors[0].dx + 77 / P, w.floors[1].dz - w.floors[0].dz - 40 / P) < 0.05); });
test('a smaller upper floor sits over the walls it shares', () => { const g = floor(); g.walls = [W([0, 0], [5, 0]), W([5, 0], [5, 4]), W([0, 4], [5, 4]), W([0, 0], [0, 4])]; const w = G.world(map(floor(), g)), xs = w.floors[1].walls.flatMap(q => [q.a[0], q.b[0]]); assert.ok(Math.abs(Math.min(...xs) + 5) < 0.15 || Math.abs(Math.max(...xs) - 5) < 0.15); });
test('a floor without measurements takes its scale from one that has them', () => { const g = floor({ ppm: 57, scaleFrom: 'doors' }), m = map(floor(), g); G.shareScale(m); assert.ok(Math.abs(g.ppm - 50) < 0.5); assert.equal(g.scaleFrom, 'floor'); });
test('one loose wall, and no walls at all', () => { for (const walls of [[W([0, 0], [4, 0])], []]) { const w = G.world(map(floor({ walls }))); assert.ok(isFinite(w.start.x)); const p = walk(w, { ...w.start, y: 0 }, 1, 1); assert.ok(isFinite(p.x) && p.y === 0); } });
test('the player cannot wander off the map', () => { const w = G.world(map()), p = at(0, 7); G.move(w, p, 0, 500); assert.ok(p.z < w.edge.z1 + 0.01); });
test('two plans from one sheet share its scale', () => { const sq = (n, k) => ({ walls: [[0, 0, n, 0], [n, 0, n, n], [n, n, 0, n], [0, n, 0, 0]].map(([a, b, c, d]) => ({ a: [a, b], b: [c, d], ops: [] })), ppm: k }), m = { floors: [{ ...sq(1000, 30), scaleFrom: 'doors', sheet: { id: 'a', k: 3 } }, { ...sq(400, 40), scaleFrom: 'read', sheet: { id: 'a', k: 2 } }] }; G.shareScale(m); assert.equal(m.floors[0].ppm, 60); assert.equal(m.floors[0].scaleFrom, 'floor'); });
