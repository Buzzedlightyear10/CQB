#!/usr/bin/env node
// Bakes the app's walk (../motion.js) for the Blender films, so the films and the live 3D lessons move the same way
// and the maths lives in one place. For one 3D scene it samples every person (kinds o, h, c; not dogs or drones)
// at the film's frame rate times `sub` (the films use motion blur, which reads the pose between frames too).
//
//   node motion_bake.js <scenes3d.json> <scene id> [--fps 24] [--sub 4]
//   node motion_bake.js - [--fps 24] [--sub 4]        (one scene record, as in scenes3d.json, on stdin)
//
// Prints JSON: {id, fps, sub, dt, L, cols, actors: [{i, k, n, rows}]}. Row j is the state at t = j * dt, in
// motion.js's own frame: metres, x right, z = plan y (down), y up, yaw in radians (plan degrees, unwrapped).
// Plan scenes are measured from the plan's corner (the Blender builder moves them by W(0, 0)), m3 scenes from the middle.
const fs = require('fs'), path = require('path');

function loadMotion() {
  for (const p of [process.env.CQB_MOTION, path.join(__dirname, '..', 'motion.js'), path.join(__dirname, 'motion.js')])
    if (p && fs.existsSync(p)) return require(p);
  throw new Error('motion.js not found next to or above ' + __dirname);
}

const PX = 1 / 32, FLOOR_H = 3.2;
const FOOT = ['x', 'z', 'y', 'yaw', 'pitch', 'air'];
const COLS = ['x', 'z', 'y', 'yaw', 'hips', 'lean', 'roll', 'head', 'bob', 'lat', 'swing', 'w', 'v',
  ...FOOT.map(k => 'f0' + k), ...FOOT.map(k => 'f1' + k)];
const PERSON = a => !a.drone && !a.dog && ['o', 'h', 'c'].includes(a.k || 'o');
const r5 = v => Math.round(v * 1e5) / 1e5;

function row(s) {
  const out = [s.x, s.z, s.y, s.yaw, s.hips, s.lean, s.roll, s.head, s.bob, s.lat, s.swing, s.w, s.v];
  for (const f of s.feet) out.push(f.x, f.z, f.y, f.yaw, f.pitch, f.air);
  return out.map(r5);
}

// rec: one entry of scenes3d.json
function bake(rec, { fps = 24, sub = 4, M = loadMotion() } = {}) {
  const S = rec.S || {}, m3 = !!rec.m3, L = S.loop || 8, dt = 1 / (fps * sub), n = Math.round(L / dt) + 1;
  const k = m3 ? 1 : PX, fh = m3 ? (S.fh || FLOOR_H) : FLOOR_H, actors = [];
  (S.actors || []).forEach((a, i) => {
    if (!PERSON(a)) return;
    const m = M.make(a.p, k, fh, { seed: i }), rows = [];
    for (let j = 0; j < n; j++) rows.push(row(m.state(j * dt)));
    actors.push({ i, k: a.k || 'o', n: a.n === undefined ? '' : String(a.n), rows });
  });
  return { id: rec.id, m3, fps, sub, dt, L, cols: COLS, actors };
}

function main(argv) {
  const opt = { fps: 24, sub: 4 }, pos = [];
  for (let i = 0; i < argv.length; i++) { if (argv[i] === '--fps' || argv[i] === '--sub') opt[argv[i].slice(2)] = +argv[++i]; else pos.push(argv[i]); }
  let rec;
  if (pos[0] === '-' || !pos.length) rec = JSON.parse(fs.readFileSync(0, 'utf8'));
  else {
    const all = JSON.parse(fs.readFileSync(pos[0], 'utf8')); rec = all.find(r => r.id === pos[1]);
    if (!rec) { process.stderr.write(`no scene ${pos[1]} in ${pos[0]}\n`); process.exit(2); }
  }
  process.stdout.write(JSON.stringify(bake(rec, opt)));
}

module.exports = { bake, COLS, PERSON };
if (require.main === module) main(process.argv.slice(2));
