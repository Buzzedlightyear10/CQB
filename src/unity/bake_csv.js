#!/usr/bin/env node
// The app's walk (../motion.js, through ../blender/motion_bake.js) as plain text for the Unity film builder:
//   node bake_csv.js <scenes3d.json> <scene id> [fps]
// Prints "scene,<id>,<m3 0|1>,<dt>,<loop>", then for each person "actor,<index>,<kind>,<n>,<rows>" followed by
// a line "meta,<index>,<hide>,<from>,<down>,<unseen>,<colour>" (time ranges as a:b;a:b), then one line per sample:
// x,z,y,yaw,v,lean (motion.js's frame: metres, x right, z = plan y down, yaw in radians).
const fs = require('fs'), path = require('path'), { bake } = require(path.join(__dirname, '..', 'blender', 'motion_bake.js'));
const [file, id, fps = 24] = process.argv.slice(2), rec = JSON.parse(fs.readFileSync(file, 'utf8')).find(r => r.id === id);
if (!rec) { process.stderr.write(`no scene ${id}\n`); process.exit(2); }
const B = bake(rec, { fps: +fps, sub: 1 }), C = B.cols, at = k => C.indexOf(k), out = [`scene,${B.id},${B.m3 ? 1 : 0},${B.dt},${B.L}`];
for (const a of B.actors) {
  out.push(`actor,${a.i},${a.k},${a.n},${a.rows.length}`);
  const A = rec.S.actors[a.i], rs = q => (q || []).map(r => r.join(':')).join(';');
  out.push(`meta,${a.i},${rs(A.hide)},${A.from === undefined ? '' : A.from},${rs(A.down)},${rs(A.unseen)},${A.col || ''}`);
  for (const r of a.rows) out.push(['x', 'z', 'y', 'yaw', 'v', 'lean'].map(k => r[at(k)]).join(','));
}
process.stdout.write(out.join('\n') + '\n');
