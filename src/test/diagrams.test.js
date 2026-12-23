const test = require('node:test'), assert = require('node:assert');
globalThis.window = globalThis.window || {};
require('../diagrams.js');
const plan = (actors, bubble = [1, 3, 200, 110, 'Number 1 slices the pie', 'b']) => ({ walls: [], actors, bubbles: [bubble], loop: 10 });
const man = (n, ...p) => ({ n, p: p.map(([t, x, y]) => [t, x, y, 0]) }), still = (n, x, y) => man(n, [0, x, y], [9, x, y]);
// the bubble's plate as drawn at time t
const plate = (S, t) => { const m = window.DIAGRAMS.plan(t, S).match(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="22" rx="11" fill="#22343A"/); return { x: +m[1], y: +m[2], w: +m[3], h: 22 }; };
const covers = (b, x, y) => x > b.x - 9 && x < b.x + b.w + 9 && y > b.y - 9 && y < b.y + b.h + 9;

test('a speech bubble stays where the scene puts it when nobody is under it', () => { const b = plate(plan([still(1, 60, 250)]), 2); assert.equal(b.x + b.w / 2, 200); assert.equal(b.y, 83); });
test('a speech bubble does not hide the people it is about', () => { const S = plan([still(1, 190, 95), still(2, 150, 90)]), b = plate(S, 2); for (const [x, y] of [[190, 95], [150, 90]]) assert.ok(!covers(b, x, y), JSON.stringify(b)); });
test('it keeps clear of someone walking through, and does not jump about', () => { const S = plan([man(1, [0, 60, 95], [1, 60, 95], [3, 330, 95])]), at = [1, 1.5, 2, 2.5, 2.9].map(t => plate(S, t)); for (const b of at) assert.deepEqual(b, at[0]); for (let t = 1; t < 3; t += 0.1) assert.ok(!covers(at[0], 60 + 135 * (t - 1), 95), `covered at ${t.toFixed(1)}`); });
test('a bubble stays on the plan', () => { const b = plate(plan([still(1, 30, 40)], [1, 3, 20, 20, 'Number 1 slices the pie', 'b']), 2); assert.ok(b.x >= 0 && b.x + b.w <= 480 && b.y >= 0, JSON.stringify(b)); assert.ok(!covers(b, 30, 40), JSON.stringify(b)); });
