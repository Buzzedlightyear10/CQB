// Walk round a map in first person. Mouse and keyboard on a computer; on a phone the view is landscape, a stick on the
// right walks and a finger anywhere else on the screen looks around.
(function () {
  const T = window.THREE, G = window.MapGeo; let cur = null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const WALK = 2.3, RUN = 4.4;

  // ---------- building the place ----------
  function build(sc, W, K) {
    const root = new T.Group(), b = new K.Parts(), M = K.mats(), wood = K.surf('wood'), ceil = K.mc(0xE4E1D8, 0.95), rail = K.mc(0x3B4145, 0.5, 0.4); sc.add(root);
    // One piece of wall. Faces pressed against the next piece are left out: they are never seen, but their edges would throw hairline shadows.
    const walls = W.blocks.filter(q => q.kind === 'wall').map(q => ({ q, d: q.x * q.ux + q.z * q.uz, o: q.z * q.ux - q.x * q.uz })), side = [[0, 1], [1, -1]];
    const left = (lo, hi, cover) => { let o = [[lo, hi]]; for (const [a, z] of cover) o = o.flatMap(([l, r]) => z <= l + 0.002 || a >= r - 0.002 ? [[l, r]] : [[l, a], [z, r]].filter(([m, n]) => n - m > 0.004)); return o; };
    function plaster(q, h, ang, L, t) {
      const du = q.x * q.ux + q.z * q.uz, off = q.z * q.ux - q.x * q.uz, line = walls.filter(w => w.q !== q && w.q.ux * q.ux + w.q.uz * q.uz > 0.9999 && Math.abs(w.o - off) < 0.005 && Math.abs(w.q.ht - q.ht) < 0.005);
      // face: 0 and 1 the ends, 2 top, 3 bottom, 4 and 5 the two sides; a and z along the wall, y and w up it
      const put = (face, a, z, y, w) => { const l = z - a, g = K.boxG(l, w - y, t), uv = g.attributes.uv, m = (a + z) / 2; g.setIndex([0, 1, 2, 3, 4, 5].map(k => g.index.getX(face * 6 + k))); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + (face === 5 ? -(du + z) : face < 4 && face > 1 ? du + a : face === 4 ? du + a : 0), uv.getY(i) + (face === 2 || face === 3 ? 0 : y)); b.add(g, M.wall, q.x + q.ux * m, (y + w) / 2, q.z + q.uz * m, [0, ang, 0]); };
      for (const f of [4, 5]) put(f, -L / 2 - 0.002, L / 2 + 0.002, q.y0 - (q.y0 ? 0.002 : 0), q.y1 + 0.002);
      for (const [f, s] of side) { const e = du + s * L / 2; for (const [y, w] of left(q.y0, q.y1, line.filter(n => Math.abs(n.d - s * n.q.hl - e) < 0.01 || (n.d - n.q.hl < e - 0.01 && n.d + n.q.hl > e + 0.01)).map(n => [n.q.y0, n.q.y1]))) put(f, -L / 2, L / 2, y, w); }
      for (const [f, y] of [[2, q.y1], [3, q.y0]]) for (const [a, z] of left(-L / 2, L / 2, line.filter(n => Math.abs((f === 2 ? n.q.y0 : n.q.y1) - y) < 0.01).map(n => [n.d - n.q.hl - du, n.d + n.q.hl - du]))) put(f, a, z, q.y0, q.y1);
    }
    for (const q of W.blocks) {
      const h = q.y1 - q.y0, ang = -Math.atan2(q.uz, q.ux), L = q.hl * 2, t = q.ht * 2;
      if (q.kind === 'rail') { b.add(K.boxG(L, 0.06, t), rail, q.x, q.y1 - 0.03, q.z, [0, ang, 0]); b.add(K.boxG(L, 0.04, t * 0.6), rail, q.x, q.y0 + h * 0.5, q.z, [0, ang, 0]); const n = Math.max(1, Math.round(L / 0.9)); for (let i = 0; i <= n; i++) { const d = -q.hl + L * i / n; b.add(K.boxG(0.05, h, t), rail, q.x + q.ux * d, q.y0 + h / 2, q.z + q.uz * d, [0, ang, 0]); } }
      else if (q.kind === 'wall') plaster(q, h, ang, L, t);
    }
    // frames, glass and thresholds
    const glass = new T.MeshStandardMaterial({ color: 0xBFD6DE, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false });
    for (const o of W.openings || []) {
      if (o.k === 'g') continue; const dx = o.q[0] - o.p[0], dz = o.q[1] - o.p[1], w = Math.hypot(dx, dz), ang = -Math.atan2(dz, dx), cx = (o.p[0] + o.q[0]) / 2, cz = (o.p[1] + o.q[1]) / 2, ux = dx / w, uz = dz / w, low = o.k === 'w' ? 0.95 : 0, d = o.th + 0.04, put = (bw, bh, bd, a, y) => b.add(K.boxG(bw, bh, bd), wood, cx + ux * a, o.y + y, cz + uz * a, [0, ang, 0]);
      for (const s of [-1, 1]) put(0.06, o.top - low, d, s * (w / 2 - 0.03), (o.top + low) / 2); put(w, 0.06, d, 0, o.top - 0.03);
      if (o.k === 'w') { put(w + 0.08, 0.05, d + 0.08, 0, low); if (w > 0.9) put(0.045, o.top - low, 0.05, 0, (o.top + low) / 2); const g = new T.Mesh(new T.PlaneGeometry(w - 0.1, o.top - low - 0.08), glass); g.position.set(cx, o.y + (o.top + low) / 2, cz); g.rotation.y = ang; g.renderOrder = 2; root.add(g); }
    }
    // floors and ceilings
    const flat = (r, y, mat, up) => { const g = K.planeM(r.x1 - r.x0, r.z1 - r.z0), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) + r.x0, uv.getY(i) - r.z1); b.add(g, mat, (r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2, [up ? -Math.PI / 2 : Math.PI / 2, 0, 0]); };
    if (W.inside[0].closed) for (const r of G.rects(W, W.inside[0])) flat(r, 0.012, M.floor, true);
    for (let k = 1; k < W.decks.length; k++) for (const r of G.rects(W, W.decks[k])) { const y = k * W.fh, top = k === W.decks.length - 1; flat(r, y, top ? M.slab : M.floor, true); flat(r, y - G.SLAB, ceil, false); }
    // slab edges: round the outside and round each stair hole
    const { c, x0, z0, nx, nz } = W.g; for (let k = 1; k < W.decks.length; k++) { const D = W.decks[k], y = k * W.fh - G.SLAB / 2, on = (a, q) => a >= 0 && q >= 0 && a < nx && q < nz && D[q * nx + a]; for (const [da, dq] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let p = 0; p < (da ? nx : nz); p++) { let run = -1; for (let q = 0; q <= (da ? nz : nx); q++) { const A = da ? p : q, B = da ? q : p, e = q < (da ? nz : nx) && on(A, B) && !on(A + da, B + dq); if (e && run < 0) run = q; if (!e && run >= 0) { const l = (q - run) * c, m = (run + q) / 2 * c, X = da ? x0 + (p + (da > 0 ? 1 : 0)) * c : x0 + m, Z = da ? z0 + m : z0 + (p + (dq > 0 ? 1 : 0)) * c; b.add(K.boxG(da ? 0.02 : l, G.SLAB, da ? l : 0.02), M.wall, X, y, Z); run = -1; } } } }
    for (const s of W.stairs) { const n = Math.max(6, Math.round((s.y1 - s.y0) / 0.18)), v = s.up === 'n' || s.up === 's', len = v ? s.z1 - s.z0 : s.x1 - s.x0, wid = v ? s.x1 - s.x0 : s.z1 - s.z0, run = len / n, rise = (s.y1 - s.y0) / n; for (let i = 0; i < n; i++) { const d = run * (i + 0.5), h = rise * (i + 1), x = s.up === 'e' ? s.x0 + d : s.up === 'w' ? s.x1 - d : (s.x0 + s.x1) / 2, z = s.up === 's' ? s.z0 + d : s.up === 'n' ? s.z1 - d : (s.z0 + s.z1) / 2; b.add(K.boxG(v ? wid : run, h, v ? run : wid), M.step, x, s.y0 + h / 2, z); } }
    b.flush(root);
    // furniture, stretched to the size it is drawn. turn: which way the front of each model points, in quarter turns
    const FIT = { bed: ['bed', 2.02, 1.4, -1], sofa: ['sofa', 1.9, 0.86, 0], cupboard: ['cupboard', 1.1, 0.52, 0], worktop: ['kitchen', 2.24, 0.64, 0] };
    for (const q of W.items || []) { const f = FIT[q.kind], t = { s: 0, w: 1, n: 2, e: 3 }[q.face] || 0, along = t % 2 ? q.d : q.w, deep = t % 2 ? q.w : q.d, g = new T.Group(); root.add(g); g.position.set(q.x, q.y, q.z); g.rotation.y = -t * Math.PI / 2; let sx = 1, sz = 1; if (SANI[q.kind]) { SANI[q.kind](g, along, deep, K); continue; }
      if (f) { const [type, w, d, turn] = f; K.addProps(g, [[type, 0, 0, 0, -turn * 90, {}]], []); if (turn) { sx = along / d; sz = deep / w; } else { sx = along / w; sz = deep / d; } } else K.addProps(g, [q.kind === 'table' ? ['table', 0, 0, 0, 0, { s: [along, q.h, deep] }] : ['block', 0, 0, 0, 0, { s: [along, q.h, deep], col: 0xD5D2C8 }]], []); g.scale.set(sx, 1, sz); }
    // doors swing, so each is its own object
    W.doors.forEach(d => { const g = new T.Group(), p = new K.Parts(), w = d.w - 0.02; p.add(K.boxG(w, d.h - 0.09, 0.042), wood, w / 2, (d.h - 0.06) / 2 + 0.01, 0); for (const s of [-1, 1]) p.add(new T.CylinderGeometry(0.014, 0.014, 0.13, 8), rail, w - 0.09, 1.02, s * 0.05, [0, 0, Math.PI / 2]); p.flush(g); g.position.set(d.hx, d.y, d.hz); d.mesh = g; root.add(g); });
    return root;
  }
  // Bathroom fittings. The wall is behind (-z), w runs along it and d out from it.
  const SANI = {
    parts(g, K) { const W = K.mc(0xF3F4F2, 0.18), M = K.mc(0xB9BEC2, 0.25, 0.9); return (geo, x, y, z, o = {}) => { const m = new T.Mesh(geo, o.m || (o.metal ? M : W)); m.position.set(x, y, z); if (o.r) m.rotation.set(...o.r); if (o.s) m.scale.set(...o.s); m.castShadow = m.receiveShadow = true; g.add(m); return m; }; },
    oval(w, d, r) { const s = new T.Shape(), a = w / 2, b = d / 2, q = Math.min(r, a, b); s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.quadraticCurveTo(a, -b, a, -b + q); s.lineTo(a, b - q); s.quadraticCurveTo(a, b, a - q, b); s.lineTo(-a + q, b); s.quadraticCurveTo(-a, b, -a, b - q); s.lineTo(-a, -b + q); s.quadraticCurveTo(-a, -b, -a + q, -b); return s; },
    bath(g, w, d, K) { const put = SANI.parts(g, K), lip = 0.07, s = SANI.oval(w, d, 0.05); s.holes.push(SANI.oval(w - lip * 2, d - lip * 2, Math.min(w, d) * 0.36)); const flat = [-Math.PI / 2, 0, 0]; put(new T.ExtrudeGeometry(s, { depth: 0.56, bevelEnabled: false, curveSegments: 10 }), 0, 0, 0, { r: flat }); put(new T.ShapeGeometry(SANI.oval(w - lip * 1.6, d - lip * 1.6, Math.min(w, d) * 0.36), 10), 0, 0.17, 0, { r: flat }); const lx = w > d ? -w / 2 + 0.12 : 0, lz = w > d ? 0 : -d / 2 + 0.12; put(new T.CylinderGeometry(0.016, 0.016, 0.16, 10), lx, 0.63, lz, { metal: 1 }); put(new T.CylinderGeometry(0.013, 0.013, 0.14, 10), lx + (w > d ? 0.06 : 0), 0.7, lz + (w > d ? 0 : 0.06), { metal: 1, r: w > d ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0] }); },
    toilet(g, w, d, K) { const put = SANI.parts(g, K), back = -d / 2, len = Math.max(0.36, d - 0.2), z = d / 2 - len / 2, k = len / 0.4, x = Math.min(1.15, w / 0.4); put(K.boxG(w * 0.95, 0.38, 0.17), 0, 0.6, back + 0.1); put(K.boxG(w, 0.03, 0.19), 0, 0.805, back + 0.1); put(new T.CylinderGeometry(0.018, 0.018, 0.012, 12), 0, 0.826, back + 0.1, { metal: 1 });
      put(new T.CylinderGeometry(0.19, 0.12, 0.39, 24), 0, 0.195, z, { s: [x, 1, k] }); put(K.boxG(0.22, 0.38, 0.2), 0, 0.19, back + 0.2); put(new T.TorusGeometry(0.155, 0.036, 10, 28), 0, 0.41, z, { r: [Math.PI / 2, 0, 0], s: [x, k, 0.6] }); put(new T.CircleGeometry(0.13, 24), 0, 0.396, z, { m: K.mc(0x8FA6AE, 0.05), r: [-Math.PI / 2, 0, 0], s: [x, k, 1] }); put(new T.CylinderGeometry(0.185, 0.185, 0.022, 24), 0, 0.61, z - len / 2 + 0.03, { r: [Math.PI / 2 - 0.12, 0, 0], s: [x, 1, 1.05] }); },
    basin(g, w, d, K) { const put = SANI.parts(g, K), x = w / 0.5, z = d / 0.42; put(new T.CylinderGeometry(0.07, 0.1, 0.72, 16), 0, 0.36, -0.03); const prof = [[0.06, 0], [0.17, 0.03], [0.235, 0.12], [0.25, 0.17], [0.225, 0.17], [0.205, 0.12], [0.14, 0.055], [0, 0.045]].map(([a, b]) => new T.Vector2(a, b)); const m = put(new T.LatheGeometry(prof, 28), 0, 0.71, 0, { s: [x, 1, z * 0.84] }); m.material = m.material.clone(); m.material.side = T.DoubleSide; put(new T.CylinderGeometry(0.014, 0.016, 0.13, 10), 0, 0.93, -d / 2 + 0.06, { metal: 1 }); put(new T.CylinderGeometry(0.011, 0.011, 0.11, 10), 0, 0.985, -d / 2 + 0.11, { metal: 1, r: [Math.PI / 2, 0, 0] }); },
  };
  const hang = d => { const l = G.leaf(d); d.mesh.rotation.y = -Math.atan2(l.uz, l.ux); };

  // ---------- scenery ----------
  // One side of the building: a road, an alley, a row of buildings or open ground. For looking at only.
  function scenery(sc, W, K, around, photos) {
    const B = W.box, root = new T.Group(), b = new K.Parts(), solid = [], textures = []; sc.add(root); let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const kerb = K.mc(0xA7A59C, 0.95), line = K.mc(0xD9D7CB, 0.9);
    for (const side of ['n', 's', 'e', 'w']) {
      const A = around && around[side]; if (!A || !A.kind) continue; const look = A.look || {}, col = look.wall ? (look.wall[0] << 16) | (look.wall[1] << 8) | look.wall[2] : 0xB9AC98, v = side === 'e' || side === 'w', sg = side === 's' || side === 'e' ? 1 : -1, base = side === 'n' ? B.z0 : side === 's' ? B.z1 : side === 'e' ? B.x1 : B.x0, lo = v ? B.z0 : B.x0, hi = v ? B.z1 : B.x1;
      // a: along the side, o: out from the wall
      const P = (a, o) => v ? [base + sg * o, a] : [a, base + sg * o], flat = (a0, a1, o0, o1, y, mat) => { const [x0, z0] = P(a0, o0), [x1, z1] = P(a1, o1), g = K.planeM(Math.abs(x1 - x0), Math.abs(z1 - z0)); b.add(g, mat, (x0 + x1) / 2, y, (z0 + z1) / 2, [-Math.PI / 2, 0, 0]); }, box = (a0, a1, o0, o1, y0, y1, mat) => { const [x0, z0] = P(a0, o0), [x1, z1] = P(a1, o1); b.add(K.boxG(Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0)), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); };
      const img = photos && photos[side], face = flip => { if (!img) return null; const t = new T.CanvasTexture(img); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (flip) { t.wrapS = T.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; } textures.push(t); return new T.MeshStandardMaterial({ map: t, roughness: 0.95, color: 0xF2F2F2 }); }, F = [face(false), face(true)];
      const house = (a0, a1, o0, deep, h, flip) => {
        box(a0, a1, o0, o0 + deep, 0, h, K.mc(col, 0.95)); box(a0 - 0.15, a1 + 0.15, o0 - 0.15, o0 + deep + 0.15, h, h + 0.25, K.mc(0x6C6A64, 0.95)); const [x, z] = P((a0 + a1) / 2, o0 - 0.02), w = a1 - a0, m = F[flip ? 1 : 0];
        const g = m ? new T.PlaneGeometry(w, h) : (() => { const q = new T.PlaneGeometry(w, h), uv = q.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(w / 3)) * 3, uv.getY(i) * Math.max(1, Math.round(h / 3.2)) * 3.2); return q; })(), q = new T.Mesh(g, m || K.surf('facade')); q.position.set(x, h / 2, z); q.rotation.y = side === 's' ? Math.PI : side === 'n' ? 0 : side === 'e' ? -Math.PI / 2 : Math.PI / 2; q.receiveShadow = true; root.add(q);
        const [cx, cz] = P((a0 + a1) / 2, o0 + deep / 2); solid.push({ x: cx, z: cz, ux: v ? 0 : 1, uz: v ? 1 : 0, hl: w / 2, ht: deep / 2, y0: 0, y1: h });
      };
      const fl = look.floors || 2, row = (o, reach) => { let a = lo - reach, i = 0; while (a < hi + reach - 4) { const w = Math.min(hi + reach - a, img ? 11 + rnd() * 3 : 8 + rnd() * 6), h = 3.2 * clamp(fl + (i % 3 === 1 ? 1 : 0) - (i % 4 === 3 && fl > 1 ? 1 : 0), 1, 6); house(a, a + w - 0.4, o, 9, h, i % 2 === 1); a += w; i++; } };
      const far = v ? 3 : 26;
      if (A.kind === 'road') { const y = v ? 0.006 : 0.01; flat(lo - 70, hi + 70, 3.6, 10.4, y, K.surf('road')); for (const o of [3.4, 10.4]) box(lo - 70, hi + 70, o, o + 0.2, 0, 0.13, kerb); for (let a = lo - 60; a < hi + 60; a += 4) flat(a, a + 2, 6.93, 7.07, y + 0.006, line); for (let a = lo - 24; a < hi + 26; a += 17) { const [x, z] = P(a, 11.1); b.tube(new T.Vector3(x, 0, z), new T.Vector3(x, 6, z), 0.08, 0.05, K.mc(0x4A5054, 0.6, 0.4), 8); box(a - 0.12, a + 0.12, 9.6, 11.1, 5.95, 6.05, K.mc(0x4A5054, 0.6, 0.4)); } row(12.4, far); }
      if (A.kind === 'alley') { flat(lo - 14, hi + 14, 0.15, 2.7, 0.008, K.surf('tile')); const L = hi - lo + (v ? 4 : 20), n = Math.max(1, Math.round(L / 13)), w = L / n; for (let i = 0; i < n; i++) house((lo + hi) / 2 - L / 2 + i * w, (lo + hi) / 2 - L / 2 + (i + 1) * w - 0.02, 2.7, 9, 3.2 * Math.max(2, fl), i % 2 === 1); for (let i = 0; i < 3; i++) { const a = lo + (hi - lo) * (0.12 + i * 0.36); box(a, a + 0.7, 2, 2.6, 0, 1, K.mc([0x3F5B46, 0x4C5358, 0x5A4634][i], 0.8)); const [x, z] = P(a, 2.6); solid.push({ x: x + (v ? -sg * 0.3 : 0.35), z: z + (v ? 0.35 : -sg * 0.3), ux: 1, uz: 0, hl: 0.35, ht: 0.35, y0: 0, y1: 1 }); } }
      if (A.kind === 'buildings') { flat(lo - 26, hi + 26, 4.8, 6.4, 0.007, K.surf('tile')); row(6.6, far); }
      if (A.kind === 'open') { flat(lo - 45, hi + 45, 3.4, 60, v ? 0.004 : 0.007, K.surf('grass')); const L = []; for (let i = 0; i < 16; i++) { const o = 7 + rnd() * 34, [x, z] = P(lo - 26 + rnd() * (hi - lo + 52), o); if (x > B.x0 - 3 && x < B.x1 + 3 && z > B.z0 - 3 && z < B.z1 + 3) continue; L.push(['tree', x, 0, z, rnd() * 360, { k: 0.9 + rnd() * 0.9 }]); solid.push({ x, z, ux: 1, uz: 0, hl: 0.15, ht: 0.15, y0: 0, y1: 3 }); } K.addProps(root, L, []); }
    }
    b.flush(root); W.scenery = solid; return { textures };
  }
  // the front of the buildings, cut from the photo
  function cut(img, look) { const c = (look && look.crop) || { x0: 0, y0: 0, x1: 1, y1: 1 }, w = img.width, h = img.height, o = document.createElement('canvas'); o.width = 1024; o.height = 512; o.getContext('2d').drawImage(img, c.x0 * w, c.y0 * h, (c.x1 - c.x0) * w, (c.y1 - c.y0) * h, 0, 0, 1024, 512); return o; }

  // ---------- the walk ----------
  // map: a checked map. photos: { n|e|s|w: picture }. Must be called from a click or tap, so the phone can turn the screen.
  function start(map, { photos = {}, onExit } = {}) {
    stop(); const K = window.CQB3D.kit, W = G.world(map), p = { ...W.start, yaw: Math.atan2(-W.start.dx, -W.start.dz), pitch: 0 }; let coarse = window.matchMedia('(pointer: coarse)').matches; const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = document.createElement('div'); el.className = 'mp' + (coarse ? ' touch' : ''); el.setAttribute('role', 'application'); el.setAttribute('aria-label', `3D map: ${map.name || 'my map'}`); el.tabIndex = -1;
    const many = W.floors.length > 1, fname = i => i ? String(i) : 'G';
    el.innerHTML = `<div class="mp-view"></div><i class="mp-dot" aria-hidden="true"></i>
      <div class="mp-top"><button class="mp-b mp-exit" type="button">Leave</button>${many ? `<div class="mp-fl" role="group" aria-label="Go to floor">${W.floors.map((_, i) => `<button class="mp-b" type="button" data-f="${i}" aria-label="${i ? 'Floor ' + i : 'Ground floor'}">${fname(i)}</button>`).join('')}</div>` : ''}</div>
      <canvas class="mp-map" width="320" height="320" role="img" aria-label="Small map of this floor"></canvas>
      <button class="mp-b mp-door" type="button" hidden></button>
      <div class="mp-stick" aria-hidden="true"><i></i></div>
      <p class="mp-tip"></p><p class="mp-say" aria-live="polite"></p>`;
    document.body.appendChild(el); document.body.classList.add('playing'); const $ = s => el.querySelector(s), view = $('.mp-view'), tip = $('.mp-tip');
    const inertd = [...document.body.children].filter(n => n !== el && n.tagName !== 'SCRIPT' && !n.inert); inertd.forEach(n => { n.inert = true; });
    // renderer
    const r = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); let ratio = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 2); r.setPixelRatio(ratio); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 0.98; view.appendChild(r.domElement);
    const sc = new T.Scene(), pm = new T.PMREMGenerator(r), env = pm.fromEquirectangular(K.sky()); pm.dispose(); sc.environment = env.texture; sc.environmentIntensity = 0.75; sc.background = K.sky(); sc.backgroundBlurriness = 0.03; sc.fog = new T.Fog(0xC4CDCF, 40, 130);
    const cam = new T.PerspectiveCamera(72, 1, 0.04, 220); cam.rotation.order = 'YXZ'; const ground = new T.Mesh(K.planeM(320, 320), K.mats().ground); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.002; ground.receiveShadow = true; sc.add(ground);
    build(sc, W, K); const scn = scenery(sc, W, K, map.around, Object.fromEntries(Object.entries(photos).map(([k, i]) => [k, cut(i, map.around && map.around[k] && map.around[k].look)]))); W.doors.forEach(hang);
    sc.add(new T.HemisphereLight(0xE4ECF2, 0x6B6558, 0.75)); const sun = new T.DirectionalLight(0xFFF1DC, 2.4), S = Math.max(W.box.x1 - W.box.x0, W.box.z1 - W.box.z0) * 0.62 + 9; sun.position.set(-S * 0.7, S * 1.3, S * 0.8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: S * 4 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; sc.add(sun); r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;
    let post = coarse ? null : K.finisher(r);
    // screen: landscape on a phone. Where the page can't turn the screen, the view itself is turned.
    let turned = false; function fit() { turned = coarse && window.innerHeight > window.innerWidth; el.classList.toggle('turned', turned); const w = view.clientWidth || 1, h = view.clientHeight || 1; r.setSize(w, h); cam.aspect = w / h; cam.fov = clamp(2 * Math.atan(Math.tan(47 * Math.PI / 180) / Math.max(1, w / h)) * 180 / Math.PI, 52, 78); cam.updateProjectionMatrix(); }
    const ro = new ResizeObserver(fit); ro.observe(el); window.addEventListener('resize', fit); fit();
    const page = document.documentElement; if (coarse && page.requestFullscreen) page.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : 0).catch(() => { }).then(() => { if (cur && cur.el === el) fit(); });
    const xy = e => turned ? [e.clientY, window.innerWidth - e.clientX] : [e.clientX, e.clientY];
    // looking and walking
    const keys = new Set(), stick = { id: null, x: 0, y: 0 }, looks = new Map(), knob = $('.mp-stick i'), pad = $('.mp-stick'); let moved = false, locked = false;
    const turn = (dx, dy, k) => { p.yaw -= dx * k; p.pitch = clamp(p.pitch - dy * k, -1.35, 1.35); }, did = () => { if (!moved) { moved = true; setTimeout(() => tip.classList.add('off'), 900); } };
    function tips() { tip.classList.remove('off'); tip.textContent = coarse ? 'Stick on the right to walk. Slide a finger anywhere else to look around.' : 'Click to look around with the mouse. W A S D or arrow keys to walk, Shift to run, E for doors. Esc frees the mouse.'; }
    function center() { const h = pad.offsetWidth / 2; let x = pad.offsetLeft + h, y = pad.offsetTop + h; return [x, y, h]; }
    function setStick(x, y) { const [cx, cy, h] = center(); let a = (x - cx) / h, b = (y - cy) / h; const l = Math.hypot(a, b); if (l > 1) { a /= l; b /= l; } stick.x = a; stick.y = b; knob.style.transform = `translate(${a * h * 0.55}px, ${b * h * 0.55}px)`; }
    const down = e => {
      if (e.target.closest('button')) return; if (e.pointerType !== 'mouse' && !coarse) { coarse = true; el.classList.add('touch'); tips(); fit(); }
      e.preventDefault(); const [x, y] = xy(e); if (coarse && e.pointerType !== 'mouse') { const [cx, cy, h] = center(); if (stick.id === null && Math.hypot(x - cx, y - cy) < h * 1.35) { stick.id = e.pointerId; setStick(x, y); did(); } else looks.set(e.pointerId, [x, y]); }
      else { looks.set(e.pointerId, [x, y]); if (!locked && el.requestPointerLock) { try { const q = view.requestPointerLock(); if (q && q.catch) q.catch(() => { }); } catch (er) { } } }
      try { el.setPointerCapture(e.pointerId); } catch (er) { }
    };
    const mv = e => { if (locked) { if (e.pointerType === 'mouse') { turn(clamp(e.movementX, -200, 200), clamp(e.movementY, -200, 200), 0.0022); did(); } return; } const [x, y] = xy(e); if (e.pointerId === stick.id) { setStick(x, y); return; } const q = looks.get(e.pointerId); if (!q) return; turn(x - q[0], y - q[1], e.pointerType === 'mouse' ? 0.0042 : 0.0058); q[0] = x; q[1] = y; did(); };
    const up = e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; } looks.delete(e.pointerId); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', mv); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up); el.addEventListener('contextmenu', e => e.preventDefault());
    const lock = () => { locked = document.pointerLockElement === view; el.classList.toggle('locked', locked); if (locked) looks.clear(); }; document.addEventListener('pointerlockchange', lock);
    const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
    const kd = e => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'Escape') { e.preventDefault(); if (!locked) leave(); return; } if (e.code === 'Tab') return; const btn = e.target.closest && e.target.closest('button'); if (e.code === 'KeyE' || (!btn && (e.code === 'Space' || e.code === 'Enter'))) { e.preventDefault(); if (!e.repeat) useDoor(); return; } if (MOVE[e.code] || /^(ArrowLeft|ArrowRight|ShiftLeft|ShiftRight|PageUp|PageDown)$/.test(e.code)) { e.preventDefault(); keys.add(e.code); did(); } };
    const ku = e => keys.delete(e.code), calmDown = () => { keys.clear(); stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; looks.clear(); last = 0; };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', calmDown); document.addEventListener('visibilitychange', calmDown);
    // doors and floors
    const db = $('.mp-door'); let door = null; const face = () => [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    function useDoor() { const d = G.reach(W, p, ...face()); if (d) { $('.mp-say').textContent = G.toggle(d, W) ? 'Door open' : 'Door closing'; doorBtn(true); } } db.onclick = useDoor;
    function doorBtn(force) { const d = G.reach(W, p, ...face()); if (d === door && !force) return; door = d; db.hidden = !d; if (d) db.textContent = (d.open ? 'Close door' : 'Open door') + (coarse ? '' : ' (E)'); }
    function toFloor(i) { const s = W.stairs.find(q => q.lv === i - 1); let x, z; if (i && s) { const o = 0.7, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2; [x, z] = s.up === 'n' ? [cx, s.z0 - o] : s.up === 's' ? [cx, s.z1 + o] : s.up === 'e' ? [s.x1 + o, cz] : [s.x0 - o, cz]; if (!G.cell(W, W.decks[i], x, z)) x = undefined; } if (i && x === undefined) { const D = W.inside[i], g = W.g; let bd = -1; const B = W.blocks.filter(q => q.y0 >= i * W.fh - 0.1 && q.y0 < i * W.fh + 1.7); for (let b = 0; b < g.nz; b += 3) for (let a = 0; a < g.nx; a += 3) if (D[b * g.nx + a] === 1 && W.decks[i][b * g.nx + a]) { const X = g.x0 + (a + 0.5) * g.c, Z = g.z0 + (b + 0.5) * g.c; let d = 9; for (const q of B) { const u = X - q.x, v = Z - q.z; d = Math.min(d, Math.hypot(Math.max(0, Math.abs(u * q.ux + v * q.uz) - q.hl), Math.max(0, Math.abs(-u * q.uz + v * q.ux) - q.ht))); } if (d > bd) { bd = d; x = X; z = Z; } } } if (!i) { x = W.start.x; z = W.start.z; } if (x === undefined) return; Object.assign(p, { x, z, y: i * W.fh, vy: 0 }); $('.mp-say').textContent = i ? `Floor ${i}` : 'Ground floor'; }
    el.querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { toFloor(+b.dataset.f); b.blur(); el.focus({ preventScroll: true }); }; });
    // small map
    const mc = $('.mp-map'), g2 = mc.getContext('2d'), sp = Math.max(W.box.x1 - W.box.x0, W.box.z1 - W.box.z0) + 7, mk = 320 / sp, mx = (W.box.x0 + W.box.x1) / 2, mz = (W.box.z0 + W.box.z1) / 2, X = x => 160 + (x - mx) * mk, Z = z => 160 + (z - mz) * mk;
    const lv = () => clamp(Math.floor((p.y + 0.6) / W.fh), 0, W.floors.length - 1); let shown = -1, drawn = '';
    function small() {
      const i = lv(), key = [i, p.x.toFixed(1), p.z.toFixed(1), p.yaw.toFixed(2), W.doors.map(d => +d.open).join('')].join(); if (key === drawn) return; drawn = key; g2.clearRect(0, 0, 320, 320); g2.lineCap = 'round'; const f = W.floors[i];
      g2.fillStyle = 'rgba(190,150,104,.5)'; for (const q of W.items) if (Math.abs(q.y - f.y) < 0.01) g2.fillRect(X(q.x - q.w / 2), Z(q.z - q.d / 2), q.w * mk, q.d * mk);
      g2.strokeStyle = '#EEF2EC'; g2.lineWidth = Math.max(3, f.th * mk); g2.beginPath(); for (const b of W.blocks) if (b.kind === 'wall' && Math.abs(b.y0 - f.y) < 0.01 && b.y1 - b.y0 > 1) { g2.moveTo(X(b.x - b.ux * b.hl), Z(b.z - b.uz * b.hl)); g2.lineTo(X(b.x + b.ux * b.hl), Z(b.z + b.uz * b.hl)); } g2.stroke(); g2.strokeStyle = '#7FA6B8'; g2.lineWidth = 3; g2.beginPath(); for (const o of W.openings || []) if (o.k === 'w' && o.y === f.y) { g2.moveTo(X(o.p[0]), Z(o.p[1])); g2.lineTo(X(o.q[0]), Z(o.q[1])); } g2.stroke();
      g2.strokeStyle = '#C9B77D'; g2.lineWidth = 4; g2.beginPath(); for (const d of W.doors) if (d.y === f.y) { const l = G.leaf(d.open ? { ...d, k: 1 } : { ...d, k: 0 }); g2.moveTo(X(d.hx), Z(d.hz)); g2.lineTo(X(d.hx + l.ux * d.w), Z(d.hz + l.uz * d.w)); } g2.stroke(); g2.lineWidth = 2; g2.strokeStyle = 'rgba(201,183,125,.75)'; g2.beginPath(); for (const s of W.stairs) if (s.lv === i || s.lv === i - 1) { const v = s.up === 'n' || s.up === 's', n = 7; for (let q = 0; q <= n; q++) { const k = q / n; if (v) { const z = s.z0 + (s.z1 - s.z0) * k; g2.moveTo(X(s.x0), Z(z)); g2.lineTo(X(s.x1), Z(z)); } else { const x = s.x0 + (s.x1 - s.x0) * k; g2.moveTo(X(x), Z(s.z0)); g2.lineTo(X(x), Z(s.z1)); } } } g2.stroke();
      g2.save(); g2.translate(clamp(X(p.x), 12, 308), clamp(Z(p.z), 12, 308)); g2.rotate(-p.yaw); g2.fillStyle = '#E8C547'; g2.strokeStyle = '#10181B'; g2.lineWidth = 3; g2.beginPath(); g2.moveTo(0, -15); g2.lineTo(10, 11); g2.lineTo(0, 6); g2.lineTo(-10, 11); g2.closePath(); g2.stroke(); g2.fill(); g2.restore();
      if (i !== shown) { shown = i; el.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.f === i)); }
    }
    // frame loop
    let raf = 0, last = 0, bob = 0, slow = 0, count = 0, eye = p.y; const step = dt => {
      let sx = 0, sy = 0; for (const k of keys) if (MOVE[k]) { sx += MOVE[k][0]; sy += MOVE[k][1]; } const tk = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0), pk = (keys.has('PageUp') ? 1 : 0) - (keys.has('PageDown') ? 1 : 0); p.yaw += tk * 1.9 * dt; p.pitch = clamp(p.pitch + pk * 1.3 * dt, -1.35, 1.35);
      const kl = Math.hypot(sx, sy), run = keys.has('ShiftLeft') || keys.has('ShiftRight'); let v = kl ? (run ? RUN : WALK) : 0; if (kl) { sx /= kl; sy /= kl; } if (stick.id !== null) { const l = Math.hypot(stick.x, stick.y); if (l > 0.14) { sx = stick.x / l; sy = -stick.y / l; v = l > 0.94 ? RUN * 0.8 : WALK * Math.min(1, (l - 0.1) / 0.6); } }
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw), ox = p.x, oz = p.z; if (v) G.move(W, p, (sx * c - sy * s) * v * dt, (-sx * s - sy * c) * v * dt); G.settle(W, p, dt); if (G.swing(W, p, dt)) { W.doors.forEach(hang); r.shadowMap.needsUpdate = true; if (door) doorBtn(true); }
      const went = Math.hypot(p.x - ox, p.z - oz); bob += went * 5.2; eye += (p.y - eye) * Math.min(1, dt * 14); return went;
    };
    function frame(now) {
      raf = requestAnimationFrame(frame); const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; const raw = last ? now - last : 16; last = now; step(dt); cam.position.set(p.x, eye + G.EYE + (calm ? 0 : Math.sin(bob) * 0.018), p.z); cam.rotation.set(p.pitch, p.yaw, 0); doorBtn(); small();
      // on a slow device, drop the extras rather than stutter
      if (++count > 20) { slow = slow * 0.95 + raw * 0.05; if (count > 90 && slow > 30) { if (post) { post.dispose(); post = null; } else if (ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.75); r.setPixelRatio(ratio); fit(); } count = 0; slow = 0; } }
      if (post) post.draw(sc, cam); else r.render(sc, cam);
    }
    function leave() { const back = onExit; stop(); if (back) back(); } $('.mp-exit').onclick = leave;
    cur = { el, p, W, step, leave, end() {
      cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('resize', fit); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', calmDown); document.removeEventListener('visibilitychange', calmDown); document.removeEventListener('pointerlockchange', lock);
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { } try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { } try { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); } catch (e) { }
      sc.traverse(o => { if (o.geometry) o.geometry.dispose(); }); for (const t of scn.textures) t.dispose(); if (post) post.dispose(); env.dispose(); K.freeShared(); r.dispose(); if (r.forceContextLoss) r.forceContextLoss(); inertd.forEach(n => { n.inert = false; }); document.body.classList.remove('playing'); el.remove();
    } };
    tips(); el.focus({ preventScroll: true }); raf = requestAnimationFrame(frame); return cur;
  }
  function stop() { if (!cur) return; const c = cur; cur = null; c.end(); }
  window.MapPlay = { start, stop, now: () => cur };
})();
