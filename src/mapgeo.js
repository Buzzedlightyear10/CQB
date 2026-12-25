// Turns a checked drawing into a place: walls with real openings, floors, stairs and doors, all in metres,
// and moves the player through it. No page or 3D code in here, so it can be tested on its own.
(function (root) {
  const R = 0.26, STEP = 0.5, HEAD = 1.75, SLAB = 0.22, CELL = 0.15, SILL = 0.95, TOPW = 2.1, TOPD = 2.06, YARD = 13;
  const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const boxOf = W => { const X = W.flatMap(w => [w.a[0], w.b[0]]), Z = W.flatMap(w => [w.a[1], w.b[1]]); return W.length ? { x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z) } : { x0: -3, x1: 3, z0: -3, z1: 3 }; };
  const metres = f => (f.walls || []).filter(w => hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]) > f.ppm * 0.05).map(w => ({ a: [w.a[0] / f.ppm, w.a[1] / f.ppm], b: [w.b[0] / f.ppm, w.b[1] / f.ppm], ops: (w.ops || []).map(o => ({ ...o, s: o.s / f.ppm, e: o.e / f.ppm })).filter(o => o.e - o.s > 0.05).sort((p, q) => p.s - q.s) }));

  // A floor without measurements of its own takes the size of one that has them, when their outlines are about the same.
  // "fix" is given when the reader has just corrected a floor's size: { floor, was: its pixels a metre before }.
  function shareScale(map, fix) {
    // With no other floor to go by, the floors that went with the corrected one still do, however far it moved.
    if (fix && !map.floors.some(f => f !== fix.floor && (f.scaleFrom === 'read' || f.scaleFrom === 'user'))) {
      const span = (f, ppm) => { const b = boxOf(f.walls); return Math.max(b.x1 - b.x0, b.z1 - b.z0) / ppm; }, was = span(fix.floor, fix.was);
      for (const f of map.floors) if (f !== fix.floor) { const tied = f.scaleFrom === 'floor', k = span(f, f.ppm) / was; if (tied || (f.walls.length > 2 && k > 0.72 && k < 1.38)) { f.ppm *= (tied ? 1 : k) * fix.floor.ppm / fix.was; f.scaleFrom = 'floor'; } }
    }
    const good = map.floors.find(f => (f.scaleFrom === 'read' || f.scaleFrom === 'user') && f.walls.length > 2); if (!good) return; const g = boxOf(metres(good)), gl = Math.max(g.x1 - g.x0, g.z1 - g.z0);
    // plans cut from one sheet are drawn to one scale
    for (const f of map.floors) if (f !== good && f.sheet && good.sheet && f.sheet.id === good.sheet.id && f.scaleFrom !== 'read' && f.scaleFrom !== 'user') { f.ppm = good.ppm * f.sheet.k / good.sheet.k; f.scaleFrom = 'floor'; }
    for (const f of map.floors) if (f !== good && f.scaleFrom !== 'floor' && f.walls.length > 2 && f.scaleFrom !== 'read' && f.scaleFrom !== 'user') { const b = boxOf(metres(f)), k = Math.max(b.x1 - b.x0, b.z1 - b.z0) / gl; if (k > 0.72 && k < 1.38) { f.ppm *= k; f.scaleFrom = 'floor'; } }
  }

  // Where an upper floor sits over the one below: try the corners and the middle, keep the place where most walls stand on walls.
  // extra: other places worth trying, such as where the two drawings of one staircase meet.
  function lineUp(low, up, extra = []) {
    const A = boxOf(low), B = boxOf(up), C = []; for (const [i, j] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) C.push([A.x0 + (A.x1 - A.x0) * i - B.x0 - (B.x1 - B.x0) * i, A.z0 + (A.z1 - A.z0) * j - B.z0 - (B.z1 - B.z0) * j]);
    const score = ([dx, dz]) => { let n = 0; for (const u of up) { const L = hyp(u.b[0] - u.a[0], u.b[1] - u.a[1]), k = Math.ceil(L / 0.4); for (let i = 0; i <= k; i++) { const x = u.a[0] + (u.b[0] - u.a[0]) * i / k + dx, z = u.a[1] + (u.b[1] - u.a[1]) * i / k + dz; let d = 1; for (const w of low) { const vx = w.b[0] - w.a[0], vz = w.b[1] - w.a[1], l = hyp(vx, vz), c = Math.abs((u.b[0] - u.a[0]) * vx + (u.b[1] - u.a[1]) * vz) / (L * l); if (c < 0.95) continue; const t = clamp(((x - w.a[0]) * vx + (z - w.a[1]) * vz) / (l * l), 0, 1); d = Math.min(d, hyp(x - w.a[0] - vx * t, z - w.a[1] - vz * t)); } n += Math.max(0, 0.3 - d) / 0.3 * L / (k + 1); } } return n; };
    let best = C[0], bs = score(C[0]) + 1e-6; for (const c of C.slice(1)) { const s = score(c); if (s > bs) { bs = s; best = c; } } for (const c of extra) { const s = score(c) * 1.15; if (s > bs) { bs = s; best = c; } }
    // then slide it, one direction at a time, to put long walls exactly over long walls
    const len = w => hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]), long = (L, j) => L.filter(w => Math.abs(w.b[j] - w.a[j]) < 0.1 && len(w) > 1).sort((p, q) => len(q) - len(p)).slice(0, 9).map(w => (w.a[j] + w.b[j]) / 2);
    for (let r = 0; r < 2; r++) for (const j of [0, 1]) for (const a of long(low, j)) for (const b of long(up, j)) { const c = best.slice(); c[j] = a - b; if (Math.abs(c[j] - best[j]) > 3 || Math.abs(c[j] - best[j]) < 0.01) continue; const s = score(c); if (s > bs + 0.05) { bs = s; best = c; } } return best;
  }

  // the part of a wall that would stand in a stairwell is left out: pieces either side stay
  function clear(w, s) {
    const e = 0.12, t = 0.75, r = { x0: s.x0 + e - (s.up === 'w' ? t : 0), x1: s.x1 - e + (s.up === 'e' ? t : 0), z0: s.z0 + e - (s.up === 'n' ? t : 0), z1: s.z1 - e + (s.up === 's' ? t : 0) }, d = [w.b[0] - w.a[0], w.b[1] - w.a[1]], L = hyp(...d); let lo = 0, hi = 1;
    for (const [o, v, a, b] of [[w.a[0], d[0], r.x0, r.x1], [w.a[1], d[1], r.z0, r.z1]]) { if (Math.abs(v) < 1e-9) { if (o <= a || o >= b) return [w]; continue; } const p = (a - o) / v, q = (b - o) / v; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); } if ((hi - lo) * L < 0.05) return [w];
    return [[0, lo * L], [hi * L, L]].filter(([p, q]) => q - p > 0.1).map(([p, q]) => ({ a: [w.a[0] + d[0] * p / L, w.a[1] + d[1] * p / L], b: [w.a[0] + d[0] * q / L, w.a[1] + d[1] * q / L], ops: w.ops.map(o => ({ ...o, s: Math.max(o.s, p) - p, e: Math.min(o.e, q) - p })).filter(o => o.e - o.s > 0.3) }));
  }

  // ---------- nobody may be shut in ----------
  // Works on a floor as drawn (pixels, and ppm): widens doorways too narrow to walk through, moves furniture out of them,
  // and makes a way into any room that has none. A ground floor is entered from outside; an upper one from its stairs or
  // its biggest room. Returns how many ways in were added; each is marked so the editor can ask for it to be checked.
  const WIDE = 0.8, WAY = 0.9, STEPC = 0.1;
  const len = w => hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]), along = (w, d) => { const L = len(w); return [w.a[0] + (w.b[0] - w.a[0]) * d / L, w.a[1] + (w.b[1] - w.a[1]) * d / L]; };
  function open(w, s, e, extra) { // cut a passable opening, taking over whatever windows were there
    w.ops = (w.ops || []).filter(o => o.k !== 'w' || o.e <= s || o.s >= e); w.ops.push({ s, e, k: 'g', side: 1, hinge: 0, ...extra }); w.ops.sort((a, b) => a.s - b.s);
  }
  function widen(f) {
    const need = WIDE * f.ppm;
    for (const w of f.walls) { const L = len(w); if (L < need) continue; for (const o of [...(w.ops || [])]) { if (o.k === 'w' || o.e - o.s >= need - 0.5) continue; const s = clamp((o.s + o.e - need) / 2, 0, L - need); o.s = s; o.e = s + need; w.ops = w.ops.filter(q => q === o || q.k !== 'w' || q.e <= o.s || q.s >= o.e); } }
  }
  function clearDoorways(f) {
    if (!f.items || !f.items.length) return; const spots = [], p = f.ppm;
    for (const w of f.walls) { const L = len(w); if (!L) continue; const nx = -(w.b[1] - w.a[1]) / L, ny = (w.b[0] - w.a[0]) / L; for (const o of w.ops || []) if (o.k !== 'w') { const [x, y] = along(w, (o.s + o.e) / 2); for (const d of [-0.45, -0.2, 0.2, 0.45]) spots.push([x + nx * d * p, y + ny * d * p]); } }
    const g = 0.1 * p; f.items = f.items.filter(q => !spots.some(([x, y]) => x > q.x - g && x < q.x + q.w + g && y > q.y - g && y < q.y + q.h + g));
  }
  // the floor at the player's size, cut into the pieces that can be walked without passing a wall
  function areas(f, items, shut, offset = 0) {
    const p = f.ppm, th = f.th ? clamp(f.th / p, 0.1, 0.35) : 0.15, c = STEPC * p, b = boxOf(f.walls), x0 = b.x0 - p - offset * c, z0 = b.z0 - p - offset * c, nx = Math.ceil((b.x1 - b.x0 + 2 * p) / c) + 1, nz = Math.ceil((b.z1 - b.z0 + 2 * p) / c) + 1, m = new Int32Array(nx * nz);
    const solid = (x, y, ux, uy, hl, ht) => { const rr = R * p, ex = Math.abs(ux) * hl + Math.abs(uy) * ht + rr, ey = Math.abs(uy) * hl + Math.abs(ux) * ht + rr; for (let j = Math.max(0, Math.floor((y - ey - z0) / c)); j < Math.min(nz, Math.ceil((y + ey - z0) / c)); j++) for (let i = Math.max(0, Math.floor((x - ex - x0) / c)); i < Math.min(nx, Math.ceil((x + ex - x0) / c)); i++) { const dx = x0 + (i + 0.5) * c - x, dy = z0 + (j + 0.5) * c - y, a = Math.max(0, Math.abs(dx * ux + dy * uy) - hl), n = Math.max(0, Math.abs(dy * ux - dx * uy) - ht); if (a * a + n * n < rr * rr) m[j * nx + i] = -1; } };
    for (const w of f.walls) {
      const L = len(w); if (L <= p * 0.05) continue; const ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L, t = th * p / 2; let cur = -t;
      const piece = (s, e) => { if (e - s < 0.5) return; const [x, y] = along(w, (s + e) / 2); solid(x, y, ux, uy, (e - s) / 2, t); };
      for (const o of [...(w.ops || [])].sort((a, z) => a.s - z.s)) { if (o.k === 'w' || (shut && (shut === true || shut.has(o)))) continue; piece(cur, o.s); cur = Math.max(cur, o.e); }
      piece(cur, L + (cur >= L - 0.5 ? 0 : t));
    }
    if (items) for (const q of f.items || []) solid(q.x + q.w / 2, q.y + q.h / 2, 1, 0, q.w / 2, q.h / 2);
    const list = [null], todo = [];
    for (let k = 0; k < m.length; k++) {
      if (m[k]) continue; const id = list.length; let n = 0, ax = nx, bx = 0, az = nz, bz = 0; m[k] = id; todo.push(k);
      while (todo.length) { const i = todo.pop(), a = i % nx, z = (i - a) / nx; n++; if (a < ax) ax = a; if (a > bx) bx = a; if (z < az) az = z; if (z > bz) bz = z; for (const [d, ok] of [[1, a < nx - 1], [-1, a > 0], [nx, z < nz - 1], [-nx, z > 0]]) if (ok && !m[i + d]) { m[i + d] = id; todo.push(i + d); } }
      // A strip behind furniture can lose a row of cells to rounding.
      // Allow a one-cell margin when clearing items, never when cutting walls.
      const area = n * STEPC * STEPC, span = Math.min(bx - ax, bz - az);
      list.push({ id, n, room: items ? area >= 0.25 && span >= 1 : area >= 0.35 && span >= 2 });
    }
    const at = (x, y) => { const a = Math.floor((x - x0) / c), z = Math.floor((y - z0) / c); return a < 0 || z < 0 || a >= nx || z >= nz ? 0 : Math.max(0, m[z * nx + a]); };
    return { list, at, m, nx, c, x0, z0, th };
  }
  // the doorways that lead straight out of the building: with every opening shut, one side of them is the outdoors
  function outward(f) {
    const G = areas(f, false, true), out = G.m[0], p = f.ppm, d = (G.th / 2 + R + 0.15) * p, set = new Set();
    for (const w of f.walls) { const L = len(w); if (!L) continue; const nx = -(w.b[1] - w.a[1]) / L, ny = (w.b[0] - w.a[0]) / L; for (const o of w.ops || []) if (o.k !== 'w') { const [x, y] = along(w, (o.s + o.e) / 2); if (G.at(x + nx * d, y + ny * d) === out || G.at(x - nx * d, y - ny * d) === out) set.add(o); } }
    return set;
  }
  function joined(f, G, upper) {
    const out = G.m[0]; if (!upper) return out;
    for (const s of f.stairs || []) for (const [i, j] of [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.1], [0.5, 0.9]]) { const id = G.at(s.x + s.w * i, s.y + s.h * j); if (id && id !== out) return id; }
    const rooms = G.list.filter(r => r && r.room && r.id !== out).sort((a, b) => b.n - a.n); return rooms.length ? rooms[0].id : out;
  }
  // the best place to cut into a room that can't be got to: an inside wall before an outside one, a window before blank wall
  function wayIn(f, G, seed, out, upper) {
    const p = f.ppm, step = STEPC * p, reachOut = (G.th / 2 + R + 0.15) * p; let best = null;
    for (const w of f.walls) {
      const L = len(w); if (L < WIDE * p) continue; const nx = -(w.b[1] - w.a[1]) / L, ny = (w.b[0] - w.a[0]) / L; let run = null;
      const done = () => { if (run && run.e - run.s >= 0.15 * p) { const win = (w.ops || []).find(o => o.k === 'w' && o.s < run.e && o.e > run.s), score = (run.other === out && seed !== out ? 0 : run.other === out ? 1000 : 2000) + (win ? 500 : 0) + (run.e - run.s) / p; if (!best || score > best.score) best = { w, run, win, score }; } run = null; };
      for (let d = 0; d <= L; d += step) {
        const [x, y] = along(w, d), a = G.at(x + nx * reachOut, y + ny * reachOut), b = G.at(x - nx * reachOut, y - ny * reachOut);
        if ((w.ops || []).some(o => o.k !== 'w' && d >= o.s && d <= o.e)) { done(); continue; }
        const ra = a && G.list[a].room, rb = b && G.list[b].room, other = a === seed && rb && b !== seed ? a : b === seed && ra && a !== seed ? b : 0;
        let into = other ? (other === a ? b : a) : 0; if (upper && into === out) into = 0; /* never a door onto the drop */
        if (!into || (run && run.into !== into)) done(); if (into) { if (!run) run = { s: d, e: d, into, other }; else run.e = d; }
      }
      done();
    }
    return best;
  }
  // Two parallel traces of one wall can be too far apart for the normal
  // probe, yet too close for a player to stand between them. Find the
  // shortest straight crossing from a stranded room back to open ground.
  function bridge(f, G, seed) {
    const { m, nx, list } = G;
    const paths = [], limit = Math.ceil(2 / STEPC);
    for (let i = 0; i < m.length; i++) {
      if (m[i] <= 0 || m[i] === seed || !list[m[i]].room) continue;
      for (const d of [1, -1, nx, -nx]) {
        if (m[i + d] !== -1) continue;
        for (let k = 2; k <= limit; k++) {
          const j = i + d * k;
          if (m[j] === -1) continue;
          if (m[j] === seed && k * STEPC >= 2 * R + G.th) paths.push({ i, j, k });
          break;
        }
      }
    }
    paths.sort((a, b) => a.k - b.k);
    for (const path of paths) {
      const cuts = cross(f, G, [path.i, path.j]);
      if (cuts) return cuts;
    }
    return 0;
  }
  function cross(f, { nx, c, x0, z0 }, best) {
    const [[x, y], [u, v]] = best.map(i => [x0 + (i % nx + 0.5) * c, z0 + (Math.floor(i / nx) + 0.5) * c]);
    let added = 0;
    for (const w of f.walls) {
      const L = len(w), dx = (w.b[0] - w.a[0]) / L, dy = (w.b[1] - w.a[1]) / L;
      const normal = (a, b) => (a - w.a[0]) * dy - (b - w.a[1]) * dx;
      const a = normal(x, y), b = normal(u, v);
      if (a * b >= 0 || L < 0.05 * f.ppm) continue;
      const t = a / (a - b), mid = (x + t * (u - x) - w.a[0]) * dx + (y + t * (v - y) - w.a[1]) * dy;
      if (mid < 0 || mid > L || (w.ops || []).some(o => o.k !== 'w' && mid >= o.s && mid <= o.e)) continue;
      const wide = Math.min(L, WAY * f.ppm), s = clamp(mid - wide / 2, 0, L - wide);
      open(w, s, s + wide, { added: true, doubt: true });
      added++;
    }
    return added;
  }
  function unseal(f, upper) {
    if (!f || !(f.ppm > 0) || !f.walls || f.walls.length < 3) return 0; widen(f); clearDoorways(f); let added = 0;
    // nor may furniture fill a room: one with less than a third of its floor left is emptied (before rooms are joined up)
    if (f.items && f.items.length) {
      const bare = areas(f), full = areas(f, true), left = new Float64Array(bare.list.length), filled = new Set();
      for (let k = 0; k < bare.m.length; k++) if (bare.m[k] > 0 && full.m[k] >= 0) left[bare.m[k]]++;
      for (const r of bare.list) if (r && r.room && r.id !== bare.m[0] && left[r.id] < r.n / 3) filled.add(r.id);
      if (filled.size) f.items = f.items.filter(q => { for (let y = q.y; y <= q.y + q.h; y += bare.c) for (let x = q.x; x <= q.x + q.w; x += bare.c) if (filled.has(bare.at(x, y))) return false; return true; });
    }
    for (let n = 0; n < 60; n++) {
      const G = areas(f, false, upper ? outward(f) : null), out = G.m[0], seed = joined(f, G, upper), lost = G.list.some(r => r && r.room && r.id !== seed && r.id !== out);
      // a ground floor nobody can get into has nothing joined to the outside
      const inside = !upper && G.list.some(r => r && r.room && r.id !== out), closed = inside && !G.list.some(r => r && r.room && r.id !== out && r.id === seed) && lost && !entered(f, G, out);
      if (!lost && !closed) break;
      const best = wayIn(f, G, seed, out, upper); if (!best) {
        const cuts = upper ? 0 : bridge(f, G, seed);
        if (!cuts) break;
        added += cuts;
        continue;
      }
      const { w, run, win } = best, L = len(w), wide = Math.min(WAY * f.ppm, L), mid = win ? clamp((win.s + win.e) / 2, run.s, run.e) : (run.s + run.e) / 2, s = clamp(mid - wide / 2, 0, L - wide);
      open(w, s, s + wide, { added: true, doubt: true }); added++;
    }
    // furniture must not wall a room off either
    // A narrow gap beside a cabinet can pass one row of samples but block
    // the player half a cell over. Check both alignments before keeping it.
    for (const offset of [0, 0.5]) {
      if (!f.items?.length) break;
      const bare = areas(f, false, null, offset);
      for (let n = 0; n < 4 && f.items.length; n++) {
        const full = areas(f, true, null, offset), seed = joined(f, full, upper), c = full.c, g = (R + 0.15) * f.ppm;
        const stuck = new Set(full.list.filter(r => r && r.room && r.id !== seed && r.id !== full.m[0]).map(r => r.id)); if (!stuck.size) break;
        const before = f.items.length; f.items = f.items.filter(q => { for (let y = q.y - g; y <= q.y + q.h + g; y += c) for (let x = q.x - g; x <= q.x + q.w + g; x += c) if (stuck.has(full.at(x, y)) && bare.at(x, y)) return false; return true; });
        if (f.items.length === before) break;
      }
    }
    return added;
  }
  // does any doorway lead in from the outside?
  function entered(f, G, out) {
    const p = f.ppm, reachOut = (G.th / 2 + R + 0.15) * p;
    for (const w of f.walls) { const L = len(w); if (!L) continue; const nx = -(w.b[1] - w.a[1]) / L, ny = (w.b[0] - w.a[0]) / L; for (const o of w.ops || []) if (o.k !== 'w') { const [x, y] = along(w, (o.s + o.e) / 2), a = G.at(x + nx * reachOut, y + ny * reachOut), b = G.at(x - nx * reachOut, y - ny * reachOut); if (a === out || b === out) return true; } }
    return false;
  }

  function world(map) {
    const H = clamp(+map.wallH || 2.4, 2.1, 8), fh = H + SLAB, W = { H, fh, floors: [], blocks: [], doors: [], stairs: [], slabs: [], th: [] };
    // played on a copy with nobody shut in, so maps saved before this, or edited by hand, work too
    const floors = map.floors.map((f, i) => { const g = { ...f, walls: (f.walls || []).map(w => ({ ...w, ops: (w.ops || []).map(o => ({ ...o })) })), items: [...(f.items || [])] }; unseal(g, i > 0); return g; });
    floors.forEach((f, i) => {
      const walls = metres(f), th = f.th ? clamp(f.th / f.ppm, 0.1, 0.35) : 0.15; let d; if (!i) { const b = boxOf(walls); d = [-(b.x0 + b.x1) / 2, -(b.z0 + b.z1) / 2]; } else d = walls.length && W.floors[i - 1].walls.length ? lineUp(W.floors[i - 1].walls, walls, W.stairs.filter(s => s.lv === i - 1).flatMap(s => (f.stairs || []).filter(q => q.dn && (q.w > q.h) === (s.up === 'e' || s.up === 'w')).flatMap(q => [[s.x0 - q.x / f.ppm, s.z0 - q.y / f.ppm], [s.x1 - (q.x + q.w) / f.ppm, s.z1 - (q.y + q.h) / f.ppm]]))) : [W.floors[i - 1].dx, W.floors[i - 1].dz];
      for (const w of walls) for (const e of ['a', 'b']) w[e] = [w[e][0] + d[0], w[e][1] + d[1]];
      W.floors.push({ walls, th, dx: d[0], dz: d[1], y: i * fh });
      if (i < floors.length - 1) for (const s of f.stairs || []) { if (s.dn) continue; /* leads down: the floor below has the same flight */ const q = { x0: s.x / f.ppm + d[0], x1: (s.x + s.w) / f.ppm + d[0], z0: s.y / f.ppm + d[1], z1: (s.y + s.h) / f.ppm + d[1], up: s.up || 'n', y0: i * fh, y1: (i + 1) * fh, lv: i }; if (q.x1 - q.x0 > 0.3 && q.z1 - q.z0 > 0.3) W.stairs.push(q); }
    });
    for (const s of W.stairs) { const f = W.floors[s.lv + 1], O = boxOf(f.walls), rim = w => ['a', 'b'].every(e => Math.abs(w[e][0] - O.x0) < 0.3) || ['a', 'b'].every(e => Math.abs(w[e][0] - O.x1) < 0.3) || ['a', 'b'].every(e => Math.abs(w[e][1] - O.z0) < 0.3) || ['a', 'b'].every(e => Math.abs(w[e][1] - O.z1) < 0.3); f.walls = f.walls.flatMap(w => rim(w) ? [w] : clear(w, s)); }
    W.box = boxOf(W.floors.flatMap(f => f.walls)); const B = W.box; W.edge = { x0: B.x0 - YARD, x1: B.x1 + YARD, z0: B.z0 - YARD, z1: B.z1 + YARD };
    grid(W);
    // each wall, and the slightly wider band that hides the edge of the slab above it
    W.floors.forEach((f, i) => { for (const w of f.walls) { raise(W, w, f.th, i * fh, H); const L = hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]), k = Math.max(f.th + 0.05, 0.33) / 2 / L, ex = (w.b[0] - w.a[0]) * k, ez = (w.b[1] - w.a[1]) * k; block(W, [w.a[0] - ex, w.a[1] - ez], [w.b[0] + ex, w.b[1] + ez], Math.max(f.th + 0.05, 0.33), i * fh + H, (i + 1) * fh, 'wall'); } });
    // low rails round the hole in the floor above each staircase, open where the stairs arrive
    for (const s of W.stairs) { const y = s.y1, T = 0.05, side = { n: [s.x0, s.z0, s.x1, s.z0], s: [s.x0, s.z1, s.x1, s.z1], w: [s.x0, s.z0, s.x0, s.z1], e: [s.x1, s.z0, s.x1, s.z1] }; for (const k in side) { if (k === s.up) continue; const [a, b, c, d] = side[k]; if (!W.floors[s.lv + 1].walls.some(w => near(w, (a + c) / 2, (b + d) / 2) < 0.35)) block(W, [a, b], [c, d], T, y, y + 0.95, 'rail'); } }
    // furniture: solid, but low pieces can be seen over
    const TALL = { bed: 0.6, sofa: 0.8, table: 0.75, cupboard: 1.9, worktop: 0.92, box: 0.8, bath: 0.58, toilet: 0.8, basin: 0.88 }; W.items = []; floors.forEach((f, i) => { for (const q of f.items || []) { const F = W.floors[i], w = q.w / f.ppm, d = q.h / f.ppm; if (!(w > 0.1 && d > 0.1)) continue; const x = (q.x + q.w / 2) / f.ppm + F.dx, z = (q.y + q.h / 2) / f.ppm + F.dz, h = TALL[q.kind] || 0.8, y = i * fh; W.items.push({ x, z, y, w, d, h, kind: TALL[q.kind] ? q.kind : 'box', face: q.face || 's' }); block(W, [x - w / 2, z], [x + w / 2, z], d, y, y + h, 'item'); } });
    W.start = begin(W); return W;
  }
  const near = (w, x, z) => { const vx = w.b[0] - w.a[0], vz = w.b[1] - w.a[1], t = clamp(((x - w.a[0]) * vx + (z - w.a[1]) * vz) / (vx * vx + vz * vz), 0, 1); return hyp(x - w.a[0] - vx * t, z - w.a[1] - vz * t); };
  function block(W, p, q, th, y0, y1, kind) { const L = hyp(q[0] - p[0], q[1] - p[1]); if (L < 0.01 || y1 - y0 < 0.01) return; W.blocks.push({ x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, ux: (q[0] - p[0]) / L, uz: (q[1] - p[1]) / L, hl: L / 2, ht: th / 2, y0, y1, kind }); }
  // one wall, with its doors, windows and open gaps cut out
  function raise(W, w, th, y, H) {
    const L = hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], at = d => [w.a[0] + u[0] * d, w.a[1] + u[1] * d]; let cur = -th / 2;
    const ops = []; for (const o of w.ops) { const s = Math.max(o.s, ops.length ? ops[ops.length - 1].e : 0), e = Math.min(o.e, L); if (e - s > 0.05) ops.push({ ...o, s, e }); }
    for (const o of ops) {
      if (o.s > cur + 0.01 && o.s > 0.01) block(W, at(cur), at(o.s), th, y, y + H, 'wall'); cur = o.e;
      if (o.k === 'w') { block(W, at(o.s), at(o.e), th, y, y + SILL, 'wall'); block(W, at(o.s), at(o.e), th, y + Math.min(TOPW, H), y + H, 'wall'); }
      if (o.k === 'd') { block(W, at(o.s), at(o.e), th, y + TOPD, y + H, 'wall'); const wd = o.e - o.s, two = o.pair || wd > 1.35, side = o.side < 0 ? -1 : 1; for (const h of two ? [0, 1] : [o.hinge ? 1 : 0]) { const l = two ? wd / 2 : wd, s = h ? -1 : 1, p = at(h ? o.e : o.s); W.doors.push({ hx: p[0], hz: p[1], ux: u[0] * s, uz: u[1] * s, nx: -u[1] * side, nz: u[0] * side, w: l, y, h: Math.min(TOPD, H), th: Math.min(0.045, th), wallTh: th, open: false, k: 0, x: at((o.s + o.e) / 2)[0], z: at((o.s + o.e) / 2)[1], ox: u[0], oz: u[1], full: wd, pair: two }); } }
      (W.openings = W.openings || []).push({ k: o.k, p: at(o.s), q: at(o.e), y, th, top: o.k === 'w' ? Math.min(TOPW, H) : TOPD });
    }
    if (cur < L + th / 2 - 0.01) block(W, at(cur), at(L + (cur >= L - 0.01 ? 0 : th / 2)), th, y, y + H, 'wall');
  }

  // ---------- floors ----------
  // Which squares are indoors on each level: everything the outside can't reach once doors and windows are shut.
  function grid(W) {
    const B = W.box, c = Math.max(CELL, Math.max(B.x1 - B.x0, B.z1 - B.z0) / 700), x0 = B.x0 - c * 4, z0 = B.z0 - c * 4, nx = Math.ceil((B.x1 - B.x0) / c) + 8, nz = Math.ceil((B.z1 - B.z0) / c) + 8; Object.assign(W, { g: { c, x0, z0, nx, nz } });
    W.inside = W.floors.map(f => {
      const m = new Uint8Array(nx * nz); for (const w of f.walls) { const L = hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]), n = Math.max(1, Math.ceil(L / (c * 0.4))), r = Math.max(f.th / 2, c * 0.75); for (let i = 0; i <= n; i++) { const x = w.a[0] + (w.b[0] - w.a[0]) * i / n, z = w.a[1] + (w.b[1] - w.a[1]) * i / n; for (let b = Math.floor((z - r - z0) / c); b <= (z + r - z0) / c; b++) for (let a = Math.floor((x - r - x0) / c); a <= (x + r - x0) / c; a++) { const d = hyp(x0 + (a + 0.5) * c - x, z0 + (b + 0.5) * c - z); if (a >= 0 && b >= 0 && a < nx && b < nz && d <= r && m[b * nx + a] !== 2) m[b * nx + a] = d <= c * 0.55 ? 2 : 3; } } }
      const st = [0]; m[0] = 1; while (st.length) { const i = st.pop(), a = i % nx; for (const [d, ok] of [[1, a < nx - 1], [-1, a > 0], [nx, i + nx < m.length], [-nx, i >= nx]]) if (ok && !m[i + d]) { m[i + d] = 1; st.push(i + d); } }
      let room = 0; for (const v of m) if (!v) room++; const o = new Uint8Array(m.length), b = boxOf(f.walls), whole = room * c * c < 2 && f.walls.length > 1; for (let i = 0; i < m.length; i++) { const x = x0 + (i % nx + 0.5) * c, z = z0 + (Math.floor(i / nx) + 0.5) * c; o[i] = whole ? (x > b.x0 - 0.1 && x < b.x1 + 0.1 && z > b.z0 - 0.1 && z < b.z1 + 0.1 ? 1 : 0) : m[i] === 1 || m[i] === 3 || room * c * c < 2 ? 0 : m[i] === 2 ? 2 : 1; }
      if (!whole) for (let i = nx; i < m.length - nx; i++) if (m[i] === 3 && (m[i - 1] === 0 || m[i + 1] === 0 || m[i - nx] === 0 || m[i + nx] === 0)) o[i] = room * c * c < 2 ? 0 : 1; // the indoor half of a thick wall
      o.closed = !whole && room * c * c >= 2; return o;
    });
    // slabs: over every room below and under every room above, less the holes for stairs
    W.decks = W.floors.map((_, i) => i ? new Uint8Array(nx * nz) : W.inside[0]); W.decks.push(new Uint8Array(nx * nz));
    for (let k = 1; k <= W.floors.length; k++) { const D = W.decks[k], lo = W.inside[k - 1], hi = W.inside[k]; for (let i = 0; i < D.length; i++) D[i] = lo[i] || (hi && hi[i]) ? 1 : 0; for (const s of W.stairs) if (s.lv === k - 1) for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) { const x = x0 + (a + 0.5) * c, z = z0 + (b + 0.5) * c; if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) D[b * nx + a] = 0; } }
  }
  // squares joined into as few rectangles as is easy, for drawing
  function rects(W, m) { const { c, x0, z0, nx, nz } = W.g, u = new Uint8Array(m.length), o = []; for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) { if (!m[b * nx + a] || u[b * nx + a]) continue; let e = a; while (e < nx && m[b * nx + e] && !u[b * nx + e]) e++; let f = b + 1; for (; f < nz; f++) { let ok = true; for (let i = a; i < e; i++) if (!m[f * nx + i] || u[f * nx + i]) { ok = false; break; } if (!ok) break; } for (let j = b; j < f; j++) for (let i = a; i < e; i++) u[j * nx + i] = 1; o.push({ x0: x0 + a * c, x1: x0 + e * c, z0: z0 + b * c, z1: z0 + f * c }); } return o; }
  const cell = (W, m, x, z) => { const { c, x0, z0, nx, nz } = W.g, a = Math.floor((x - x0) / c), b = Math.floor((z - z0) / c); return a < 0 || b < 0 || a >= nx || b >= nz ? 0 : m[b * nx + a]; };
  function rampAt(s, x, z) { if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) return null; const k = s.up === 'e' ? (x - s.x0) / (s.x1 - s.x0) : s.up === 'w' ? (s.x1 - x) / (s.x1 - s.x0) : s.up === 's' ? (z - s.z0) / (s.z1 - s.z0) : (s.z1 - z) / (s.z1 - s.z0); return s.y0 + (s.y1 - s.y0) * k; }
  // the same for someone standing right next to the stairs
  const beside = (s, x, z) => x < s.x0 - 0.16 || x > s.x1 + 0.16 || z < s.z0 - 0.16 || z > s.z1 + 0.16 ? null : rampAt(s, clamp(x, s.x0, s.x1), clamp(z, s.z0, s.z1));
  // height of whatever is underfoot, no more than a step above y
  function groundAt(W, x, z, y) { let h = 0; for (let k = 1; k < W.decks.length; k++) { const d = k * W.fh; if (d <= y + STEP && d > h && cell(W, W.decks[k], x, z)) h = d; } for (const s of W.stairs) { const r = rampAt(s, x, z); if (r !== null && r <= y + STEP && r > h) h = r; } return h; }

  // ---------- moving ----------
  const leaf = d => { const a = d.k * Math.PI / 2 * 0.98, c = Math.cos(a), s = Math.sin(a), ux = d.ux * c + d.nx * s, uz = d.uz * c + d.nz * s; return { x: d.hx + ux * d.w / 2, z: d.hz + uz * d.w / 2, ux, uz, hl: d.w / 2, ht: d.th / 2 + 0.03, y0: d.y, y1: d.y + d.h }; };
  function push(p, b) { if (p.y + HEAD <= b.y0 || p.y + STEP * 0.9 >= b.y1) return; const dx = p.x - b.x, dz = p.z - b.z, a = dx * b.ux + dz * b.uz, n = -dx * b.uz + dz * b.ux, ca = clamp(a, -b.hl, b.hl), cn = clamp(n, -b.ht, b.ht), ea = a - ca, en = n - cn, d = hyp(ea, en); let ma = 0, mn = 0; if (d > R) return; if (d > 1e-6) { const k = (R - d) / d; ma = ea * k; mn = en * k; } else { const pa = b.hl - Math.abs(a), pn = b.ht - Math.abs(n); if (pn <= pa) mn = (n < 0 ? -1 : 1) * (pn + R); else ma = (a < 0 ? -1 : 1) * (pa + R); } p.x += b.ux * ma - b.uz * mn; p.z += b.uz * ma + b.ux * mn; }
  function near2(W) { if (W.bins) return W.bins; const S = 3, m = new Map(); for (const b of W.blocks) { const ex = Math.abs(b.ux) * b.hl + Math.abs(b.uz) * b.ht + R + 0.2, ez = Math.abs(b.uz) * b.hl + Math.abs(b.ux) * b.ht + R + 0.2; for (let i = Math.floor((b.x - ex) / S); i <= (b.x + ex) / S; i++) for (let j = Math.floor((b.z - ez) / S); j <= (b.z + ez) / S; j++) { const k = i + ',' + j; if (!m.has(k)) m.set(k, []); m.get(k).push(b); } } return (W.bins = { S, m }); }
  function move(W, p, dx, dz) {
    const L = hyp(dx, dz), n = Math.max(1, Math.ceil(L / 0.08)), E = W.edge, { S, m } = near2(W); if (n > 4000) { dx *= 4000 / n; dz *= 4000 / n; }
    for (let i = 0; i < Math.min(n, 4000); i++) {
      const ox = p.x, oz = p.z; p.x += dx / n; p.z += dz / n; const B = m.get(Math.floor(p.x / S) + ',' + Math.floor(p.z / S)) || [];
      for (let k = 0; k < 3; k++) { for (const b of B) push(p, b); for (const d of W.doors) if (d.k < 0.05 && Math.abs(d.y - p.y) < 2 && Math.abs(d.x - p.x) < 4 && Math.abs(d.z - p.z) < 4) push(p, leaf(d)); if (W.scenery) for (const b of W.scenery) push(p, b); }
      p.x = clamp(p.x, E.x0, E.x1); p.z = clamp(p.z, E.z0, E.z1);
      // stairs are solid underneath: step on at the bottom or the top, not from the side
      for (const s of W.stairs) { const r = beside(s, p.x, p.z); if (r === null || r <= p.y + STEP || s.y0 > p.y + HEAD) continue; const rx = beside(s, ox, p.z), rz = beside(s, p.x, oz), ok = q => q === null || q <= p.y + STEP; if (ok(rx)) p.x = ox; else if (ok(rz)) p.z = oz; else { p.x = ox; p.z = oz; } }
      const g = groundAt(W, p.x, p.z, p.y); if (g > p.y) p.y = g; else if (p.y - g < 0.35) p.y = g;
    }
    return p;
  }
  function settle(W, p, dt) { const g = groundAt(W, p.x, p.z, p.y); if (p.y > g + 1e-4) { p.vy = (p.vy || 0) + 9.8 * dt; p.y = Math.max(g, p.y - p.vy * dt); } else { p.y = g; p.vy = 0; } return p; }

  // ---------- doors ----------
  const mates = (W, d) => W.doors.filter(q => q === d || (d.pair && q.pair && q.y === d.y && hyp(q.x - d.x, q.z - d.z) < 0.02));
  function toggle(d, W) { const to = !d.open; for (const q of W ? mates(W, d) : [d]) { q.open = to; if (!W) q.k = to ? 1 : 0; } return to; }
  function swing(W, p, dt) { let moving = false; for (const d of W.doors) { const to = d.open ? 1 : 0; if (d.k === to) continue; if (!to && p && Math.abs(p.y - d.y) < 1.5 && hyp(p.x - d.x, p.z - d.z) < d.full / 2 + 0.1) { d.open = true; continue; } /* never shut on the player */ d.k = to ? Math.min(1, d.k + dt * 2.6) : Math.max(0, d.k - dt * 2.6); moving = true; } return moving; }
  function reach(W, p, dx, dz) { let best = null, bs = 0; for (const d of W.doors) { if (Math.abs(d.y - p.y) > 1.2) continue; const vx = d.x - p.x, vz = d.z - p.z, L = hyp(vx, vz); if (L > 2) continue; const c = L < 0.4 ? 1 : (vx * dx + vz * dz) / L; if (c < 0.45) continue; const s = c / (0.5 + L); if (s > bs) { bs = s; best = d; } } return best; }

  // ---------- where to begin ----------
  // You always start outside: facing the way in, and clear of every room.
  function begin(W) {
    const f = W.floors[0], m = W.inside[0], B = W.box, ground = W.blocks.filter(b => b.y0 < 1); let best = null;
    const clear = (x, z) => !ground.some(q => { const X = x - q.x, Z = z - q.z; return hyp(Math.max(0, Math.abs(X * q.ux + Z * q.uz) - q.hl), Math.max(0, Math.abs(-X * q.uz + Z * q.ux) - q.ht)) < R; });
    if (m.closed) for (const w of f.walls) {
      const L = hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L, uz = (w.b[1] - w.a[1]) / L;
      for (const o of w.ops) {
        if (o.k === 'w' || o.e - o.s < 0.55) continue; const x = w.a[0] + ux * (o.s + o.e) / 2, z = w.a[1] + uz * (o.s + o.e) / 2;
        for (const s of [1, -1]) {
          const nx = -uz * s, nz = ux * s, out = d => !cell(W, m, x + nx * d, z + nz * d); if (!out(0.7) || out(-0.7)) continue;
          // back away until clear of the whole building, not just its rooms: a porch or car bay is still the house
          const past = d => Math.max(B.x0 - x - nx * d, x + nx * d - B.x1, B.z0 - z - nz * d, z + nz * d - B.z1);
          let far = 0.7; while (far < 20 && (far < 2.6 - 1e-9 || past(far) < 1.2) && out(far + 0.1) && clear(x + nx * (far + 0.1), z + nz * (far + 0.1))) far += 0.1;
          if (past(far) < 0.6) continue; const v = (o.k === 'd' ? 2 : 1) + (o.e - o.s) * 0.2 + nz * 0.3 - far * 0.15;
          if (!best || v > best.v) best = { v, x: x + nx * far, z: z + nz * far, dx: -nx, dz: -nz };
        }
      }
    }
    if (best) return { x: best.x, y: 0, z: best.z, dx: best.dx, dz: best.dz };
    // no doorway to walk straight out of: in front of the building, where one can walk furthest in (a porch, a car bay)
    const mid = (B.x0 + B.x1) / 2; let at = mid, deep = -1;
    for (let x = B.x0 + 0.4; x <= B.x1 - 0.4; x += 0.2) { let d = 0; while (d < 4 && clear(x, B.z1 + 0.6 - d)) d += 0.2; const v = d - Math.abs(x - mid) * 0.05; if (v > deep) { deep = v; at = x; } }
    return { x: at, y: 0, z: B.z1 + 2, dx: 0, dz: -1 };
  }

  const api = { world, move, settle, groundAt, toggle, swing, reach, leaf, rects, shareScale, unseal, cell, R, EYE: 1.62, SLAB };
  root.MapGeo = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
