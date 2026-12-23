const test = require('node:test'), assert = require('node:assert'), hyp = Math.hypot;
globalThis.window = globalThis.window || {};
require('../motion.js'); // as on the page: motion.js first, then the diagrams
require('../diagrams.js');
const D = window.DIAGRAMS, AT = (p, t) => window.DIAGRAM_AT(p, t), KF = (p, t) => window.DIAGRAM_KF(p, t), F = 1 / 60;
// number one of the four-man entry, in plan units (32 to a metre), as in motion.test.js
const P = [[0, 182, 112, 90], [1, 182, 112, 90], [1.5, 165.6, 113.7, 26], [2, 156, 126.3, 15.8], [2.5, 150.8, 141.2, 5.6], [3, 150.5, 157, -4.4], [3.5, 182, 112, 64.7], [3.8, 182, 112, 64.7], [4, 188, 139, 2.5], [4.3, 208, 150, 0], [4.75, 230, 214, 123.1], [5, 230, 214, 123.1], [6.1, 348.8, 234, -68.3]];
const LINE = [[0, 60, 150, 0], [1.5, 170, 150, 0], [3, 280, 155, 0]];
const speed = (f, p, t) => { const a = f(p, t - F), b = f(p, t + F); return hyp(b[0] - a[0], b[1] - a[1]) / (2 * F); };
const wrap = d => ((d % 360) + 540) % 360 - 180;
const scene = (actors, loop = 8) => ({ walls: [], actors, loop });
// where the plan draws operator n's body (the 6.2 circle in his colour)
const body = (svg, c = '#5AA9E6') => { const m = svg.match(new RegExp(`<circle cx="([-\\d.]+)" cy="([-\\d.]+)" r="6.2" fill="${c}"`)); return m && [+m[1], +m[2]]; };
const near = (q, pts) => Math.min(...pts.slice(1).map((b, i) => { const a = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return hyp(q[0] - a[0] - dx * u, q[1] - a[1] - dy * u); }));
const boots = svg => (svg.match(/<ellipse[^>]*ry="1.7"[^>]*fill="#0B1417"[^>]*>/g) || []);

test('a soldier walks on through a waypoint instead of stopping dead there', () => {
  assert.ok(speed(KF, LINE, 1.5) < 5, 'the old easing stops at the waypoint');
  assert.ok(speed(AT, LINE, 1.5) > 40, `${speed(AT, LINE, 1.5)} plan units a second`);
  const svg = D.plan(1.5, scene([{ n: 1, p: LINE }])), q = AT(LINE, 1.5), b = body(svg);
  assert.ok(b && hyp(b[0] - q[0], b[1] - q[1]) < 1e-6, 'the plan draws him where the flowing path is');
});

test('he is still where each keyframe says, when it says (within 4 plan units)', () => {
  for (const k of P) { const q = AT(P, k[0]); assert.ok(hyp(q[0] - k[1], q[1] - k[2]) < 4, `${k} drawn at ${q}`); assert.ok(Math.abs(wrap(q[2] - k[3])) < 4, `${k} facing ${q[2]}`); }
});

test('the heading turns smoothly: no jumps, and no stop-start at each key', () => {
  let prev, big = 0;
  for (let t = 0; t <= 6.3; t += F) { const a = AT(P, t)[2]; if (prev !== undefined) big = Math.max(big, Math.abs(wrap(a - prev))); prev = a; }
  assert.ok(big < 8, `${big} degrees in one frame`);
  // a steady turn keeps turning through its middle keys, where the old easing paused
  const TURN = [[0, 60, 150, 0], [1, 120, 150, 30], [2, 180, 170, 60], [3, 240, 200, 90]];
  let most = 0; prev = undefined; for (let t = 0; t <= 3; t += F) { const a = AT(TURN, t)[2]; if (prev !== undefined) most = Math.max(most, Math.abs(a - prev)); prev = a; }
  assert.ok(most < 3, `${most} degrees in one frame`);
  for (const t of [1, 2]) { const r = (AT(TURN, t + F)[2] - AT(TURN, t - F)[2]) / (2 * F); assert.ok(r > 10, `turning ${r} degrees a second at ${t}`); }
});

test('the dotted path and the trail follow the flowing path', () => {
  const svg = D.plan(2.2, scene([{ n: 1, p: P }])), pts = svg.match(/<polyline points="([^"]+)"/)[1].split(' ').map(s => s.split(',').map(Number));
  for (let t = 0; t <= 6.1; t += 0.05) { const q = AT(P, t); assert.ok(near(q, pts) < 1, `path misses ${q} at ${t.toFixed(2)}`); }
  const dots = [...svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="2\.\d+" fill="#5AA9E6" opacity/g)].map(m => [+m[1], +m[2]]);
  assert.ok(dots.length >= 2, 'a trail behind him');
  dots.forEach((d, i) => { const q = AT(P, 2.2 - (i + 1) * 0.18); assert.ok(hyp(d[0] - q[0], d[1] - q[1]) < 1e-6, `trail dot ${i}`); });
});

test('anyone standing stays exactly still, with no steps drawn', () => {
  const still = [[0, 100, 120, 45], [9, 100, 120, 45]], waits = [[0, 40, 60, 0], [1, 100, 60, 0], [3, 100, 60, 0], [4, 160, 60, 0]];
  for (let t = 0; t < 8; t += 0.37) assert.deepEqual(AT(still, t), [100, 120, 45]);
  for (let t = 1.35; t < 2.65; t += 0.1) { const q = AT(waits, t); assert.ok(hyp(q[0] - 100, q[1] - 60) < 1e-9, `drifts to ${q} at ${t.toFixed(2)}`); }
  for (const [p, t] of [[still, 2], [waits, 2]]) assert.equal(boots(D.plan(t, scene([{ n: 1, p }, { k: 'h', p }]))).length, 0, `steps drawn at ${t}`);
});

test('walking shows boots that change feet step by step, and keeps them on the figure', () => {
  const W = [[0, 40, 150, 0], [4, 440, 150, 0]], seen = new Set();
  for (let t = 0.6; t < 3.4; t += 0.05) {
    const svg = D.plan(t, scene([{ n: 1, p: W }])), b = boots(svg), q = AT(W, t);
    assert.equal(b.length, 2, `two boots at ${t.toFixed(2)}`);
    const xs = b.map(e => +e.match(/cx="([-\d.]+)"/)[1]);
    for (const x of xs) assert.ok(Math.abs(x - q[0]) < 20, `a boot ${x - q[0]} from the body`);
    seen.add(xs[0] > xs[1] ? 0 : 1); // which foot is ahead
  }
  assert.equal(seen.size, 2, 'the feet take turns');
});

test('hostiles and civilians move on the same flowing path', () => {
  const svg = D.plan(1.5, scene([{ k: 'h', p: LINE }])), q = AT(LINE, 1.5), m = svg.match(/<path d="M([-\d.]+),([-\d.]+) L[^"]*" fill="#E5533D"/);
  assert.ok(hyp(+m[1] - q[0], +m[2] + 10 - q[1]) < 1e-6, `${m[1]},${m[2]} vs ${q}`);
  const c = D.plan(1.5, scene([{ k: 'c', p: LINE }])).match(/<rect x="([-\d.]+)" y="([-\d.]+)" width="16" height="16" rx="3" fill="#63B97A"/);
  assert.ok(hyp(+c[1] + 8 - q[0], +c[2] + 8 - q[1]) < 1e-6);
});

test('without motion.js the plan falls back to the keyframe easing', () => {
  const M = window.CQBMotion; delete window.CQBMotion;
  try {
    const p = LINE.map(k => k.slice()); // a fresh path, so nothing made earlier is reused
    for (const t of [0, 0.7, 1.5, 2.2, 3]) assert.deepEqual(AT(p, t), KF(p, t));
    const svg = D.plan(0.7, scene([{ n: 1, p }])), b = body(svg), q = KF(p, 0.7);
    assert.ok(hyp(b[0] - q[0], b[1] - q[1]) < 1e-6);
    assert.equal(boots(svg).length, 0);
    assert.ok(/<polyline points=/.test(svg));
  } finally { window.CQBMotion = M; }
});
