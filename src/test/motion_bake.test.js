const test = require('node:test'), assert = require('node:assert'), path = require('path'), { execFileSync } = require('child_process');
const M = require('../motion.js'), { bake, COLS, PERSON } = require('../blender/motion_bake.js'), SCENES = require('../scenes3d.json');
const rec = SCENES.find(r => r.id === '2.2_1'), C = Object.fromEntries(COLS.map((k, i) => [k, i])), hyp = Math.hypot;

test('one sample per frame and sub-frame, over the whole loop', () => {
  const b = bake(rec, { fps: 24, sub: 4 }), L = rec.S.loop;
  assert.equal(b.dt, 1 / 96); assert.equal(b.L, L);
  for (const a of b.actors) assert.equal(a.rows.length, Math.round(L * 96) + 1);
  for (const a of b.actors) for (const r of a.rows) assert.equal(r.length, COLS.length);
});

test('people only, each with its index in the scene', () => {
  const b = bake(rec), want = rec.S.actors.map((a, i) => PERSON(a) ? i : -1).filter(i => i >= 0);
  assert.deepEqual(b.actors.map(a => a.i), want);
  const dogs = SCENES.find(r => (r.S.actors || []).some(a => a.dog || a.drone));
  for (const a of bake(dogs).actors) { const s = dogs.S.actors[a.i]; assert.ok(!s.dog && !s.drone); }
});

test('positions and feet are motion.js, with the same seed as the app', () => {
  const b = bake(rec);
  for (const a of b.actors) {
    const m = M.make(rec.S.actors[a.i].p, 1 / 32, 3.2, { seed: a.i });
    for (const j of [0, 50, 200, 400, a.rows.length - 1]) {
      const r = a.rows[j], t = j * b.dt, p = m.pos(t), s = m.state(t);
      assert.ok(hyp(r[C.x] - p[0], r[C.z] - p[1], r[C.y] - p[2]) < 1e-4, `${a.i} at ${t}`);
      assert.ok(Math.abs(r[C.yaw] - s.yaw) < 1e-4 && Math.abs(r[C.hips] - s.hips) < 1e-4);
      for (const f of [0, 1]) { const q = s.feet[f]; assert.ok(hyp(r[C[`f${f}x`]] - q.x, r[C[`f${f}z`]] - q.z, r[C[`f${f}y`]] - q.y) < 1e-4); assert.equal(r[C[`f${f}air`]], q.air); }
    }
  }
});

test('a 3D (m3) scene is baked in metres, with its own floor height', () => {
  const r3 = SCENES.find(r => r.m3 && (r.S.actors || []).some(PERSON)), b = bake(r3), a = b.actors[0];
  const p = M.make(r3.S.actors[a.i].p, 1, r3.S.fh || 3.2, { seed: a.i }).pos(1);
  const r = a.rows[Math.round(1 / b.dt)]; assert.ok(hyp(r[C.x] - p[0], r[C.z] - p[1], r[C.y] - p[2]) < 1e-4);
});

test('the command line prints the same as bake(), from a file or stdin', () => {
  const js = path.join(__dirname, '..', 'blender', 'motion_bake.js'), file = path.join(__dirname, '..', 'scenes3d.json');
  const a = JSON.parse(execFileSync(process.execPath, [js, file, '2.2_1'], { maxBuffer: 1 << 26 }));
  const b = JSON.parse(execFileSync(process.execPath, [js, '-'], { input: JSON.stringify(rec), maxBuffer: 1 << 26 }));
  assert.deepEqual(a, b); assert.deepEqual(a, JSON.parse(JSON.stringify(bake(rec))));
});
