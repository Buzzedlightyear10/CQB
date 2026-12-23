// move.js: how everyone moves in the films, read from the app's own 3D view.
// Writes <base>/scenes3d.json (every scene that has a film) and <base>/move/<scene id>.json: for each frame (24 a
// second) and each figure, where every joint is, in Blender's axes: [x, y, z, qw, qx, qy, qz].
//   g: the figure; j: body, head, arms with weapon, left hip, knee, foot, right hip, knee, foot, then two free arms
//   (shoulder, elbow each); f: 1 when the free arms are in use; b: height of the number badge; m: height of the marker
// Run after src/build.py:  node src/blender/move.js <base folder> [part] [parts]     needs Playwright
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const ROOT = path.join(__dirname, '../..'), BASE = process.argv[2], PART = +process.argv[3] || 0, PARTS = +process.argv[4] || 1;
if (!BASE) { console.error('usage: node move.js <base folder> [part] [parts]'); process.exit(1); }
let src = fs.readFileSync(path.join(ROOT, 'src/motion.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'src/three3d.js'), 'utf8');
const swap = (a, b) => { if (src.split(a).length !== 2) throw Error('three3d.js has changed near: ' + a.slice(0, 60)); src = src.replace(a, () => b); };
swap('    function frame(now) {\n      raf = requestAnimationFrame(frame);', '    function frame(now) {\n      raf = 0;');
swap('      if (post && rich) post.draw(sc, cam);', '      window.RIG = { T, root, actors };\n      if (window.NODRAW) { } else if (post && rich) post.draw(sc, cam);');
swap('    applyLight(); applyCam();\n    raf = requestAnimationFrame(frame);', '    applyLight(); applyCam(); window.FRAME = frame;');

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 64, height: 40 } });
  await p.goto('file://' + path.join(ROOT, 'index.html')); await p.addScriptTag({ content: src });
  const scenes = await p.evaluate(() => {
    const out = {}; (function walk(o) {
      if (!o || typeof o !== 'object') return;
      if (o.film) out[o.film.split('/').pop().slice(0, -4)] = { title: o.h || '', m3: !!o.m3, S: o.m3 || o.s3 || o.s };
      Object.values(o).forEach(walk);
    })(DATA);
    return Object.keys(out).map(id => ({ id, ...out[id] }));
  });
  fs.mkdirSync(path.join(BASE, 'move'), { recursive: true });
  if (!PART) fs.writeFileSync(path.join(BASE, 'scenes3d.json'), JSON.stringify(scenes));
  for (const [i, r] of scenes.entries()) {
    if (i % PARTS !== PART) continue;
    fs.writeFileSync(path.join(BASE, 'move', r.id + '.json'), await p.evaluate(r => {
      window.NODRAW = 1; document.body.innerHTML = '<div id=h style="width:64px;height:40px"></div>';
      const S = JSON.parse(JSON.stringify(r.S)), N = Math.max(2, Math.round((S.loop || 8) * 24)), out = []; let at = 0, ck = 1e6;
      CQB3D.mount(document.getElementById('h'), r.m3 ? { m3: S } : { d: 'plan', s: S }, { stage: { light: 'day', live: () => 1, at: () => at, view: (t, h) => ({ az: 0, el: 0.6, r: 9, tx: h.tx, ty: 1, tz: h.tz }) } });
      for (let k = 0; k < 12; k++) FRAME(ck += 1000 / 24);  // let poses settle
      const R = window.RIG, P = new R.T.Vector3(), Q = new R.T.Quaternion(), X = new R.T.Vector3(), f = x => +x.toFixed(4);
      const one = o => { o.matrixWorld.decompose(P, Q, X); return [P.x, -P.z, P.y, Q.w, Q.x, -Q.z, Q.y].map(f); };
      for (let k = 0; k < N; k++) {
        at = k / 24; FRAME(ck += 1000 / 24); R.root.updateMatrixWorld(true);
        out.push(R.actors.map(A => {
          const U = A.g.userData; if (!U.legs) return { g: one(A.g) };
          const free = U.fa && U.fa[0].visible ? 1 : 0;
          return { g: one(A.g), j: [U.upper, U.head, U.arms, U.legs[0], U.legs[1], U.feet[0], U.legs[2], U.legs[3], U.feet[1], ...(free ? U.fa : [])].map(one), f: free, b: U.badge ? f(U.badge.position.y) : 0, m: f(U.my || 2.1) };
        }));
      }
      return JSON.stringify(out);
    }, r));
  }
  await b.close();
})();
