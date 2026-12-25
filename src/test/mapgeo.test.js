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
test('a house with no way in is given one, and the start is outside it', () => { const f = floor(); f.walls[2].ops = []; const w = G.world(map(f)); assert.ok(Math.abs(w.start.x) > 5 || Math.abs(w.start.z) > 4, JSON.stringify(w.start)); });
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
const fix = (m, f, ppm) => { const was = f.ppm; f.ppm = ppm; f.scaleFrom = 'user'; G.shareScale(m, { floor: f, was }); };
test('correcting the size of the one measured floor takes the floor matched to it along', () => { const a = floor(), b = floor({ ppm: 57, scaleFrom: 'doors' }), m = map(a, b); G.shareScale(m); fix(m, a, 25); assert.ok(Math.abs(b.ppm - 25) < 0.5, `ppm ${b.ppm}`); assert.equal(b.scaleFrom, 'floor'); });
test('estimated floors of the same size stay together when one is corrected', () => { const a = floor({ scaleFrom: 'doors' }), b = floor({ ppm: 52, scaleFrom: 'doors' }), m = map(a, b); fix(m, a, 25); assert.ok(Math.abs(b.ppm - 25) < 0.5, `ppm ${b.ppm}`); assert.equal(b.scaleFrom, 'floor'); });
test('a floor with its own measurements is not moved by a correction to another', () => { const a = floor(), b = floor(), c = floor({ ppm: 57, scaleFrom: 'doors' }), m = map(a, b, c); G.shareScale(m); fix(m, b, 25); assert.equal(a.ppm, 50); assert.ok(Math.abs(c.ppm - 50) < 0.5, `ppm ${c.ppm}`); });
test('one loose wall, and no walls at all', () => { for (const walls of [[W([0, 0], [4, 0])], []]) { const w = G.world(map(floor({ walls }))); assert.ok(isFinite(w.start.x)); const p = walk(w, { ...w.start, y: 0 }, 1, 1); assert.ok(isFinite(p.x) && p.y === 0); } });
test('the player cannot wander off the map', () => { const w = G.world(map()), p = at(0, 7); G.move(w, p, 0, 500); assert.ok(p.z < w.edge.z1 + 0.01); });
test('two plans from one sheet share its scale', () => { const sq = (n, k) => ({ walls: [[0, 0, n, 0], [n, 0, n, n], [n, n, 0, n], [0, n, 0, 0]].map(([a, b, c, d]) => ({ a: [a, b], b: [c, d], ops: [] })), ppm: k }), m = { floors: [{ ...sq(1000, 30), scaleFrom: 'doors', sheet: { id: 'a', k: 3 } }, { ...sq(400, 40), scaleFrom: 'read', sheet: { id: 'a', k: 2 } }] }; G.shareScale(m); assert.equal(m.floors[0].ppm, 60); assert.equal(m.floors[0].scaleFrom, 'floor'); });
const plan = L => ({ ppm: 100, th: 12, stairs: [], walls: L.map(([a, b, c, d]) => ({ a: [a, b], b: [c, d], ops: [] })) }), BOX = [[0, 0, 1000, 0], [1000, 0, 1000, 800], [1000, 800, 0, 800], [0, 800, 0, 0]];
test('an upper floor lines up on its walls even when the one below has a porch', () => { const low = plan([...BOX, [400, 0, 400, 800], [400, 800, 400, 1100]]), up = plan([...BOX, [400, 0, 400, 800]]), W = G.world({ wallH: 2.4, floors: [low, up] }); assert.ok(Math.abs(W.floors[1].dz - W.floors[0].dz) < 0.02 && Math.abs(W.floors[1].dx - W.floors[0].dx) < 0.02, JSON.stringify([W.floors[0].dz, W.floors[1].dz])); });
test('a wall drawn across the stairwell above does not block the stairs', () => { const low = plan(BOX), up = plan([...BOX, [300, 450, 700, 450]]); low.stairs = [{ x: 450, y: 300, w: 100, h: 300, up: 'n' }]; const W = G.world({ wallH: 2.4, floors: [low, up] }), s = W.stairs[0], p = { x: (s.x0 + s.x1) / 2, z: s.z1 + 0.5, y: 0 }; for (let i = 0; i < 60; i++) { G.move(W, p, 0, -0.08); G.settle(W, p, 0.03); } assert.ok(p.y > W.fh - 0.05, JSON.stringify(p)); assert.ok(p.z < s.z0); });

// ---------- no plan may trap the player ----------
const reaches = (map_, x, z) => { // flood the floor at the player's size from the start; can it get to (x, z)?
  const w = G.world(map_), step = 0.1, seen = new Set(), todo = [[w.start.x, w.start.z]]; for (const d of w.doors) { d.open = true; d.k = 1; }
  const clear = (a, b) => { const p = at(a, b); G.move(w, p, 0, 0); return Math.hypot(p.x - a, p.z - b) < 0.02; };
  while (todo.length) { const [a, b] = todo.pop(); if (Math.hypot(a - x, b - z) < 0.25) return true; for (const [u, v] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const p = at(a, b); G.move(w, p, u, v); const k = Math.round(p.x / step) + ',' + Math.round(p.z / step); if (!seen.has(k) && Math.abs(p.x) < 8 && Math.abs(p.z) < 8 && Math.hypot(p.x - a, p.z - b) > step / 2) { seen.add(k); todo.push([p.x, p.z]); } } }
  return false;
};
const shut = (...ops) => { const f = floor(); f.walls[4] = W([0, 4], [10, 4], ops); return f; };
test('a room with no doorway is given one', () => { assert.ok(reaches(map(shut()), -2, -2)); });
test('a room behind only an inside window can still be entered', () => { assert.ok(reaches(map(shut([2, 3.5, 'w'])), -2, -2)); });
test('a doorway read too narrow to pass is widened', () => { assert.ok(reaches(map(shut([7, 7.45, 'd'])), -2, -2)); });
test('furniture in the only doorway is taken out of the way', () => { const f = shut([7, 8, 'g']); f.items = [{ kind: 'cupboard', x: 100 + 6.8 * P, y: 100 + 3.8 * P, w: 1.4 * P, h: 0.5 * P }]; assert.ok(reaches(map(f), -2, -2)); });
test('unsealing marks what it adds and does nothing the second time', () => { const f = shut(); assert.equal(G.unseal(f), 1); assert.ok(f.walls.flatMap(w => w.ops).some(o => o.added && o.doubt)); assert.equal(G.unseal(f), 0); });
test('a house that is already open is left alone', () => { const f = floor(); assert.equal(G.unseal(f), 0); });
test('you always start outside the house', () => {
  const sealed = floor(); sealed.walls[2].ops = []; const open_ = floor(); open_.walls = open_.walls.slice(0, 2);
  for (const f of [floor(), shut(), sealed, open_, shut([2, 3.5, 'w'])]) { const w = G.world(map(f)), p = w.start; assert.equal(G.cell(w, w.inside[0], p.x, p.z), 0, JSON.stringify(p)); const B = w.box; assert.ok(p.x < B.x0 || p.x > B.x1 || p.z < B.z0 || p.z > B.z1, 'clear of the building ' + JSON.stringify(p)); }
});
test('furniture that fills a small room is taken out', () => { const f = shut([7, 8, 'g']); f.walls.push(W([8, 0], [8, 2], []), W([8, 2], [10, 2], [[0.5, 1.5, 'g']])); f.items = [{ kind: 'box', x: 100 + 8.1 * P, y: 100 + 0.1 * P, w: 1.8 * P, h: 1.8 * P }]; assert.ok(reaches(map(f), 4, -3)); });
test('an upper floor room with no doorway is joined to the rest, not opened to the drop', () => { const f = shut(); assert.equal(G.unseal(f, true), 1); assert.equal(f.walls[4].ops.filter(o => o.added).length, 1); });

test('a double trace across the entrance needs a passage through both walls', () => {
  const f = floor({ walls: [] });
  for (const pad of [0, 0.36]) {
    const corners = [[-pad, -pad], [6 + pad, -pad], [6 + pad, 5 + pad], [-pad, 5 + pad]];
    corners.forEach((a, i) => f.walls.push(W(a, corners[(i + 1) % 4])));
  }
  assert.equal(G.unseal(f), 2);
  assert.equal(G.unseal(f), 0);
  const world = G.world(map(f)), p = { ...world.start };
  for (let i = 0; i < 50; i++) G.move(world, p, p.dx * 0.08, p.dz * 0.08);
  assert.ok(G.cell(world, world.inside[0], p.x, p.z));
});

test('a narrow pocket behind a table is cleared without cutting a wall', () => {
  const f = floor({ items: [{ x: 141, y: 105, w: 25, h: 107, kind: 'table' }] });
  f.walls.push(W([0, 2.3], [2, 2.3]));
  assert.equal(G.unseal(f), 0);
  assert.equal(f.items.length, 0);
});

test('a gap between cupboards must stay passable between grid samples', () => {
  // A 54 cm gap centred at 2.05 m leaves only 2 cm for the player centre.
  const items = [
    { kind: 'cupboard', x: 350, y: 105, w: 30, h: 84 },
    { kind: 'cupboard', x: 350, y: 216, w: 30, h: 79 }
  ];
  const world = G.world(map(floor({ items })));
  assert.ok(world.items.length < 2);
  assert.equal(world.floors[0].walls.flatMap(w => w.ops).filter(o => o.added).length, 0);
});
