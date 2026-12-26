// Reads a floor plan: a blueprint, a photo of one or a hand sketch. Pixels in, walls with doors and windows out,
// then the scale from the measurements written on it. Runs on the device and never touches the page.
(function (root) {
  const hyp = Math.hypot, D2R = Math.PI / 180;

  // ---------- ink ----------
  // Dark on light, whatever the paper colour or the light in the photo. White-on-blue prints are turned round first.
  function inkOf(img) {
    const { data, width: W, height: H } = img, n = W * H, g = new Float32Array(n), hist = new Int32Array(256);
    for (let i = 0, j = 0; i < n; i++, j += 4) { const a = data[j + 3] / 255, v = (data[j] * 0.3 + data[j + 1] * 0.59 + data[j + 2] * 0.11) * a + 255 * (1 - a); g[i] = v; hist[v | 0]++; }
    const pct = p => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= n * p) return v; } return 255; };
    // which side of the paper colour the drawing is on: compare each pixel with its neighbourhood
    const bs = Math.max(12, Math.round(Math.max(W, H) / 14)), bw = Math.ceil(W / bs), bh = Math.ceil(H / bs), med = new Float32Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { const v = []; for (let y = by * bs; y < Math.min(H, by * bs + bs); y += 2) for (let x = bx * bs; x < Math.min(W, bx * bs + bs); x += 2) v.push(g[y * W + x]); v.sort((a, b) => a - b); med[by * bw + bx] = v[v.length >> 1]; }
    let lo = 0, hi = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = g[y * W + x] - med[((y / bs) | 0) * bw + ((x / bs) | 0)]; if (d < -35) lo++; else if (d > 35) hi++; }
    const dark = pct(0.5) < 140 && hi > lo * 1.2; if (dark) for (let i = 0; i < n; i++) g[i] = 255 - g[i];
    // paper brightness around each pixel: grow the bright parts until anything as narrow as a wall is gone, then shrink them back. Walls
    // and lines vanish from it, while a broad shadow, soft or sharp, stays where it is and so is not taken for ink.
    const q = 4, qw = Math.ceil(W / q), qh = Math.ceil(H / q), sm = new Float32Array(qw * qh), R0 = Math.max(4, Math.round(Math.max(W, H) / 36 / q));
    for (let y = 0; y < qh; y++) for (let x = 0; x < qw; x++) { let v = 0, k = 0; for (let b = y * q; b < Math.min(H, y * q + q); b++) for (let a = x * q; a < Math.min(W, x * q + q); a++) { v += g[b * W + a]; k++; } sm[y * qw + x] = v / k; }
    const sweep = (m, r, up) => { for (const [n1, n2, s1, s2] of [[qh, qw, qw, 1], [qw, qh, 1, qw]]) { const L = new Float32Array(n2); for (let i = 0; i < n1; i++) { for (let k = 0; k < n2; k++) L[k] = m[i * s1 + k * s2]; for (let k = 0; k < n2; k++) { let v = L[k]; for (let e = Math.max(0, k - r); e <= Math.min(n2 - 1, k + r); e++) if (up ? L[e] > v : L[e] < v) v = L[e]; m[i * s1 + k * s2] = v; } } } };
    sweep(sm, R0, true); sweep(sm, R0 + 1, false);
    const c = new Float32Array(n), ch = new Int32Array(101);
    for (let y = 0; y < H; y++) { const fy = Math.max(0, Math.min(qh - 1, (y + 0.5) / q - 0.5)), y0 = fy | 0, y1 = Math.min(qh - 1, y0 + 1), ky = fy - y0; for (let x = 0; x < W; x++) { const fx = Math.max(0, Math.min(qw - 1, (x + 0.5) / q - 0.5)), x0 = fx | 0, x1 = Math.min(qw - 1, x0 + 1), kx = fx - x0, b = (sm[y0 * qw + x0] * (1 - kx) + sm[y0 * qw + x1] * kx) * (1 - ky) + (sm[y1 * qw + x0] * (1 - kx) + sm[y1 * qw + x1] * kx) * ky, v = Math.max(0, Math.min(1, 1 - g[y * W + x] / Math.max(12, b))); c[y * W + x] = v; ch[(v * 100) | 0]++; } }
    // the contrast that best splits ink from paper, kept within sensible limits
    let sum = 0, tot = 0, best = 0, cut = 25; for (let v = 0; v <= 100; v++) { tot += ch[v]; sum += v * ch[v]; }
    let wb = 0, sb = 0; for (let v = 0; v <= 100; v++) { wb += ch[v]; sb += v * ch[v]; const wf = tot - wb; if (!wb || !wf) continue; const d = sb / wb - (sum - sb) / wf, z = wb * wf * d * d; if (z > best) { best = z; cut = v; } }
    cut = Math.max(16, Math.min(45, cut)) / 100; const ink = new Uint8Array(n), pale = new Uint8Array(n), low = Math.max(0.09, cut * 0.4); for (let i = 0; i < n; i++) { ink[i] = c[i] > cut ? 1 : 0; pale[i] = c[i] > low ? 1 : 0; }
    ink.dark = dark; ink.pale = pale; return ink;
  }

  // ---------- photos of paper ----------
  // 3x3 map that takes four points to four others
  function quad(f, t) {
    const A = []; for (let i = 0; i < 4; i++) { const [x, y] = f[i], [u, v] = t[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
    for (let i = 0; i < 8; i++) { let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i] || 1e-9; for (let c = i; c < 9; c++) A[i][c] /= d; for (let r = 0; r < 8; r++) if (r !== i) { const k = A[r][i]; for (let c = i; c < 9; c++) A[r][c] -= k * A[i][c]; } }
    return [...A.map(r => r[8]), 1];
  }
  const invert3 = m => { const [a, b, c, d, e, f, g, h, i] = m, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map(v => v / D); };
  const apply3 = (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; };
  // A sheet photographed on a table: cut the table away and square the sheet up.
  function flatten(img) { const a = byTable(img); if (a.squared) return a; const b = byEdges(img); return b || a; }
  // Any desk, however busy, and with shadows on the paper: look for four long straight edges with lighter paper inside and something else beyond.
  function byEdges(img) {
    const { data, width: W, height: H } = img, f = Math.max(1, Math.floor(Math.max(W, H) / 360)), w = Math.floor(W / f), h = Math.floor(H / f); if (w < 60 || h < 60) return null;
    const px = new Float32Array(w * h * 3), n = f * f; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const k = ((y * f + j) * W + x * f + i) * 4; r += data[k]; g += data[k + 1]; b += data[k + 2]; } const i = (y * w + x) * 3; px[i] = (r + g + b) / 3 / n; px[i + 1] = (r - g) / n * 1.6; px[i + 2] = (b - g) / n * 1.6; }
    const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? -1 : (y * w + x) * 3; }, gap = (i, j) => hyp(px[i] - px[j], px[i + 1] - px[j + 1], px[i + 2] - px[j + 2]), far = Math.max(8, Math.round(Math.max(w, h) * 0.036));
    // is there paper on one side of this point and not on the other? (nx, ny) points inwards. Null when the picture ends there.
    const side = (x, y, nx, ny) => { const a = at(x + nx * 3, y + ny * 3), b = at(x - nx * 3, y - ny * 3), c = at(x - nx * far, y - ny * far), d = at(x - nx * far / 2, y - ny * far / 2), e = at(x + nx * far * 0.7, y + ny * far * 0.7); if (a < 0 || b < 0 || c < 0 || d < 0) return null; return gap(a, b) > 20 && px[a] > px[b] - 6 && gap(a, d) > 16 && gap(a, c) > 16 && (e < 0 || gap(a, e) < 26); }; // the last test: a pale wall line has paper on both sides
    // straight edges, by voting
    const NA = 180, D = Math.ceil(hyp(w, h)), acc = new Float32Array(NA * (2 * D + 1)), pts = [], cs = Array.from({ length: NA }, (_, a) => [Math.cos(a * Math.PI / NA), Math.sin(a * Math.PI / NA)]);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = (y * w + x) * 3; let bx = 0, by = 0, bm = 0; for (let c = 0; c < 3; c++) { const gx = px[i + 3 + c] - px[i - 3 + c], gy = px[i + w * 3 + c] - px[i - w * 3 + c], m = hyp(gx, gy); if (m > bm) { bm = m; bx = gx / m; by = gy / m; } } if (bm < 16 || (side(x, y, bx, by) !== true && side(x, y, -bx, -by) !== true)) continue; pts.push([x, y, bx, by]); const a0 = Math.round(Math.atan2(by, bx) / Math.PI * NA); for (let q = -8; q <= 8; q++) { const a = ((a0 + q) % NA + NA) % NA; acc[a * (2 * D + 1) + Math.round(x * cs[a][0] + y * cs[a][1]) + D]++; } }
    const L = [], RW = 2 * D + 1; for (let t = 0; t < 26; t++) { let b = 0, bi = -1; for (let i = 0; i < acc.length; i++) if (acc[i] > b) { b = acc[i]; bi = i; } if (b < Math.min(w, h) * 0.16) break; const a = (bi / RW) | 0, r = bi % RW - D; L.push(fit(a, r)); for (let q = -4; q <= 4; q++) { let a2 = a + q, s = 1; if (a2 < 0) { a2 += NA; s = -1; } if (a2 >= NA) { a2 -= NA; s = -1; } for (let e = -6; e <= 6; e++) { const k = r * s + e + D; if (k >= 0 && k < RW) acc[a2 * RW + k] = 0; } } }
    // the line through the points that voted for it
    function fit(a, r) { let [c, s] = cs[a]; for (let k = 0; k < 2; k++) { let N = 0, mx = 0, my = 0; const P = pts.filter(p => Math.abs(p[0] * c + p[1] * s - r) < 2.2 && Math.abs(p[2] * c + p[3] * s) > 0.9); if (P.length < 8) break; for (const p of P) { mx += p[0]; my += p[1]; N++; } mx /= N; my /= N; let xx = 0, xy = 0, yy = 0; for (const p of P) { xx += (p[0] - mx) ** 2; xy += (p[0] - mx) * (p[1] - my); yy += (p[1] - my) ** 2; } const t = Math.atan2(2 * xy, xx - yy) / 2, nx = -Math.sin(t), ny = Math.cos(t), g = nx * c + ny * s < 0 ? -1 : 1; c = nx * g; s = ny * g; r = mx * c + my * s; } return { c, s, r }; }
    const cross2 = (p, q) => { const d = p.c * q.s - p.s * q.c; return Math.abs(d) < 0.3 ? null : [(p.r * q.s - q.r * p.s) / d, (p.c * q.r - q.c * p.r) / d]; }, turn = (p, q) => Math.abs(p.c * q.c + p.s * q.s);
    const pairs = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (turn(L[i], L[j]) > 0.82) pairs.push([i, j]);
    let best = null; const mg = Math.max(w, h) * 0.02, inn = p => p && p[0] > -mg && p[1] > -mg && p[0] < w + mg && p[1] < h + mg;
    for (let u = 0; u < pairs.length; u++) for (let v = u + 1; v < pairs.length; v++) {
      const [a, b] = pairs[u], [c, d] = pairs[v]; if (turn(L[a], L[c]) > 0.6 || turn(L[b], L[d]) > 0.6) continue; const Q = [cross2(L[a], L[c]), cross2(L[a], L[d]), cross2(L[b], L[d]), cross2(L[b], L[c])]; if (!Q.every(inn)) continue; let ar = 0; for (let i = 0; i < 4; i++) { const p = Q[i], q = Q[(i + 1) % 4]; ar += p[0] * q[1] - q[0] * p[1]; } if (Math.abs(ar) / 2 < w * h * 0.2) continue;
      const mx = (Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4, my = (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4; let lo = 1, sum = 0; for (let i = 0; i < 4 && lo > 0.62; i++) { const p = Q[i], q = Q[(i + 1) % 4], l = hyp(q[0] - p[0], q[1] - p[1]) || 1; let nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l; if ((mx - p[0]) * nx + (my - p[1]) * ny < 0) { nx = -nx; ny = -ny; } let hit = 0, tot = 0; for (let t = 0.03; t < 0.98; t += 0.02) { const k = side(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, nx, ny); if (k === null) continue; tot++; if (k) hit++; } const z = tot > 12 ? hit / tot : 0; lo = Math.min(lo, z); sum += z; }
      if (lo > 0.62 && sum > 3.1) { const sc = sum / 4 + Math.abs(ar) / 2 / (w * h) * 0.25; if (!best || sc > best.sc) best = { sc, Q }; }
    }
    if (!best) return null; let Q = best.Q; let ar = 0; for (let i = 0; i < 4; i++) { const p = Q[i], q = Q[(i + 1) % 4]; ar += p[0] * q[1] - q[0] * p[1]; } if (ar < 0) Q = Q.reverse(); // clockwise from the top left
    let s0 = 0; for (let i = 1; i < 4; i++) if (Q[i][0] + Q[i][1] < Q[s0][0] + Q[s0][1]) s0 = i; Q = [0, 1, 2, 3].map(i => Q[(i + s0) % 4]); return square(img, Q.map(p => [(p[0] + 0.5) * f, (p[1] + 0.5) * f]), 0.009);
  }
  // the four-cornered area S, drawn out as a flat sheet, trimmed a little all round
  function square(img, S, trim) {
    const { data, width: W, height: H } = img, D = (p, q) => hyp(p[0] - q[0], p[1] - q[1]), OW = Math.round((D(S[0], S[1]) + D(S[3], S[2])) / 2), OH = Math.round((D(S[0], S[3]) + D(S[1], S[2])) / 2), g = -Math.max(OW, OH) * trim, M = quad([[g, g], [OW - g, g], [OW - g, OH - g], [g, OH - g]], S), o = new Uint8ClampedArray(OW * OH * 4);
    for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) { const [u, v] = apply3(M, x, y), x0 = Math.max(0, Math.min(W - 2, Math.floor(u))), y0 = Math.max(0, Math.min(H - 2, Math.floor(v))), a = Math.max(0, Math.min(1, u - x0)), b = Math.max(0, Math.min(1, v - y0)), i = (y0 * W + x0) * 4, j = (y * OW + x) * 4; for (let k = 0; k < 3; k++) o[j + k] = (data[i + k] * (1 - a) + data[i + 4 + k] * a) * (1 - b) + (data[i + W * 4 + k] * (1 - a) + data[i + W * 4 + 4 + k] * a) * b; o[j + 3] = 255; }
    return { img: { data: o, width: OW, height: OH }, changed: true, squared: true };
  }
  function byTable(img) {
    const { data, width: W, height: H } = img, f = Math.max(1, Math.floor(Math.max(W, H) / 360)), w = Math.floor(W / f), h = Math.floor(H / f), same = { img, changed: false }; if (w < 40 || h < 40) return same;
    const px = new Float32Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const k = ((y * f + j) * W + x * f + i) * 4; r += data[k]; g += data[k + 1]; b += data[k + 2]; } const n = f * f, L = (r + g + b) / 3 / n, i = (y * w + x) * 3; px[i] = L; px[i + 1] = (r - g) / n * 1.6; px[i + 2] = (b - g) / n * 1.6; }
    // Areas of even colour. Light falls off slowly across a photo, but the edge of the sheet is a sudden step wherever you cross it.
    const bl = new Float32Array(px.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let v = 0, n = 0; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { v += px[(b * w + a) * 3 + c]; n++; } bl[(y * w + x) * 3 + c] = v / n; }
    const gap = (i, j) => hyp(bl[i * 3] - bl[j * 3], bl[i * 3 + 1] - bl[j * 3 + 1], bl[i * 3 + 2] - bl[j * 3 + 2]), lab0 = new Int32Array(w * h), cnt = [0], st = new Int32Array(w * h), wallp = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (gap(i - 1, i + 1) > 13 || gap(i - w, i + w) > 13) wallp[i] = 1; } // a step: areas stop here, so they can't creep up a slanting edge
    for (let s = 0; s < lab0.length; s++) { if (lab0[s] || wallp[s]) continue; const id = cnt.length; let k = 0, n = 0; st[k++] = s; lab0[s] = id; while (k) { const i = st[--k], x = i % w; n++; for (const [d, ok] of [[1, x < w - 1], [-1, x > 0], [w, i + w < w * h], [-w, i >= w]]) if (ok && !lab0[i + d] && !wallp[i + d] && gap(i, i + d) < 9) { lab0[i + d] = id; st[k++] = i + d; } } cnt.push(n); }
    // The table: an area on the rim with something of another colour beyond its edge. Past a plain wall line there is only more of the same paper.
    const rim = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!x || !y || x === w - 1 || y === h - 1) rim.push(y * w + x);
    const step = Math.max(4, Math.round(Math.max(w, h) * 0.036)), tb = new Uint8Array(w * h), rims = new Map(); for (const i of rim) rims.set(lab0[i], (rims.get(lab0[i]) || 0) + 1); let n = 0;
    for (const [id, r] of rims) {
      if (cnt[id] < w * h * 0.006) continue; let dif = 0, tot = 0; for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (lab0[i] !== id) continue; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (lab0[i + a + b * w] === id) continue; const X = x + a * step, Y = y + b * step, u = x - a, v = y - b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; tot++; if (lab0[Y * w + X] !== id && gap(v * w + u, Y * w + X) > 24) dif++; } }
      if (tot > (w + h) * 0.1 && dif / tot > 0.7 && r > rim.length * 0.03) for (let i = 0; i < tb.length; i++) if (lab0[i] === id) { tb[i] = 1; n++; }
    }
    { const deep = dist(tb, w, h, 0); let t = 0; for (const v of deep) t = Math.max(t, v); if (t < Math.max(w, h) * 0.026) return same; } // a dark wall right at the edge of the picture, not a table
    if (n < w * h * 0.025) return same; const back = dist(tb, w, h, 1), need = 3; for (let i = 0; i < tb.length; i++) if (back[i] <= need) tb[i] = 1;
    // the sheet: everything the table doesn't cover
    const pap = tb.map(v => 1 - v), P = parts(pap, w, h, 1), big = P.list.slice(1).sort((a, b) => b.n - a.n)[0]; if (!big || big.n < w * h * 0.2) return same; for (let i = 0; i < tb.length; i++) if (P.lab[i] && P.lab[i] !== big.id) tb[i] = 1;
    const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => { let best = null, bv = 1e9; for (let y = big.y0; y <= big.y1; y++) for (let x = big.x0; x <= big.x1; x++) if (P.lab[y * w + x] === big.id && a * x + b * y < bv) { bv = a * x + b * y; best = [x, y]; } return best; });
    let ar = 0; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; ar += p[0] * q[1] - q[0] * p[1]; } ar = Math.abs(ar) / 2; const rimT = rim.filter(i => tb[i]).length / rim.length;
    const whole = rimT > 0.85 && ar > big.n * 0.93 && ar < big.n * 1.09;
    // a dark outer wall right at the edge of a tight crop is not a table
    const B4 = [[big.x0, big.y0], [big.x1, big.y0], [big.x1, big.y1], [big.x0, big.y1]], lean = Math.max(...c.map((p, i) => hyp(p[0] - B4[i][0], p[1] - B4[i][1])));
    if (lean < Math.max(w, h) * 0.02 && Math.max(big.x0, big.y0, w - 1 - big.x1, h - 1 - big.y1) < Math.max(w, h) * 0.045) return same;
    if (whole) return square(img, c.map(p => [(p[0] + 0.5) * f, (p[1] + 0.5) * f]), -0.003);
    // only part of the sheet's outline shows: paint the table over with the nearest paper colour
    const o = new Uint8ClampedArray(data), grow = dist(tb, w, h, 1), fill = i => { const y = (i / w) | 0, x = i % w; for (let r = 2; r < Math.max(w, h); r += 2) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < w && Y < h && grow[Y * w + X] > 4) return Y * w + X; } return -1; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (grow[i] > 1.5) continue; const q = fill(i), qy = (q / w) | 0, qx = q % w, k = q < 0 ? 0 : (qy * f * W + qx * f) * 4; for (let b = 0; b < (y === h - 1 ? H - y * f : f); b++) for (let a = 0; a < (x === w - 1 ? W - x * f : f); a++) { const j = ((y * f + b) * W + x * f + a) * 4; o[j] = q < 0 ? 240 : data[k]; o[j + 1] = q < 0 ? 240 : data[k + 1]; o[j + 2] = q < 0 ? 240 : data[k + 2]; } }
    return { img: { data: o, width: W, height: H }, changed: true, squared: false };
  }

  // ---------- mask helpers ----------
  // distance (in pixels) from every pixel to the nearest pixel whose value is "v"
  function dist(m, W, H, v) {
    const d = new Float32Array(W * H), B = 1e6, S = Math.SQRT2; for (let i = 0; i < d.length; i++) d[i] = m[i] === v ? 0 : B;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let q = d[i]; if (!q) continue; if (x) q = Math.min(q, d[i - 1] + 1); if (y) { q = Math.min(q, d[i - W] + 1); if (x) q = Math.min(q, d[i - W - 1] + S); if (x < W - 1) q = Math.min(q, d[i - W + 1] + S); } d[i] = q; }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let q = d[i]; if (!q) continue; if (x < W - 1) q = Math.min(q, d[i + 1] + 1); if (y < H - 1) { q = Math.min(q, d[i + W] + 1); if (x) q = Math.min(q, d[i + W - 1] + S); if (x < W - 1) q = Math.min(q, d[i + W + 1] + S); } d[i] = q; }
    return d;
  }
  // connected parts; "v" picks ink (1, 8 neighbours) or paper (0, 4 neighbours)
  function parts(m, W, H, v = 1) {
    const lab = new Int32Array(W * H), out = [null], st = new Int32Array(W * H);
    for (let s = 0; s < lab.length; s++) {
      if (m[s] !== v || lab[s]) continue; const id = out.length, p = { id, n: 0, x0: W, y0: H, x1: 0, y1: 0 }; let k = 0; st[k++] = s; lab[s] = id;
      while (k) { const i = st[--k], x = i % W, y = (i / W) | 0; p.n++; if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if ((!a && !b) || (!v && a && b)) continue; const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (m[j] === v && !lab[j]) { lab[j] = id; st[k++] = j; } } }
      p.w = p.x1 - p.x0 + 1; p.h = p.y1 - p.y0 + 1; out.push(p);
    }
    return { lab, list: out };
  }
  // stroke width at every ink pixel: the shortest of its runs in four directions
  function strokes(m, W, H) {
    const o = new Float32Array(W * H).fill(1e6);
    const run = (x, y, dx, dy, k) => { while (x >= 0 && y >= 0 && x < W && y < H) { if (!m[y * W + x]) { x += dx; y += dy; continue; } let n = 0, X = x, Y = y; while (X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X]) { n++; X += dx; Y += dy; } const L = n * k; for (let i = 0; i < n; i++) { const j = y * W + x; if (L < o[j]) o[j] = L; x += dx; y += dy; } } };
    for (let y = 0; y < H; y++) { run(0, y, 1, 0, 1); run(0, y, 1, 1, Math.SQRT2); run(0, y, 1, -1, Math.SQRT2); } for (let x = 0; x < W; x++) { run(x, 0, 0, 1, 1); if (x) { run(x, 0, 1, 1, Math.SQRT2); run(x, H - 1, 1, -1, Math.SQRT2); } }
    return o;
  }
  // thin a mask down to lines one pixel wide (Zhang-Suen)
  function thin(m0, W, H) {
    const m = m0.slice(); for (let x = 0; x < W; x++) m[x] = m[(H - 1) * W + x] = 0; for (let y = 0; y < H; y++) m[y * W] = m[y * W + W - 1] = 0;
    let L = []; for (let i = 0; i < m.length; i++) if (m[i]) L.push(i); let go = true;
    while (go) { go = false; for (let s = 0; s < 2; s++) { const del = []; for (const i of L) { const a = m[i - W], b = m[i - W + 1], c = m[i + 1], d = m[i + W + 1], e = m[i + W], f = m[i + W - 1], g = m[i - 1], h = m[i - W - 1], n = a + b + c + d + e + f + g + h; if (n < 2 || n > 6) continue; if ((!a && b) + (!b && c) + (!c && d) + (!d && e) + (!e && f) + (!f && g) + (!g && h) + (!h && a) !== 1) continue; if (s ? (a && c && g) || (a && e && g) : (a && c && e) || (c && e && g)) continue; del.push(i); } if (del.length) { go = true; for (const i of del) m[i] = 0; L = L.filter(i => m[i]); } } }
    // stair-steps on slanting lines would look like junctions: drop every pixel the line doesn't need
    for (const i of L) { const q = [m[i + 1], m[i - W + 1], m[i - W], m[i - W - 1], m[i - 1], m[i + W - 1], m[i + W], m[i + W + 1]]; let n = 0, c = 0; for (const v of q) n += v; for (let k = 0; k < 8; k += 2) { const a = 1 - q[k], b = 1 - q[k + 1], d = 1 - q[(k + 2) % 8]; c += a - a * b * d; } if (n >= 2 && c === 1) m[i] = 0; }
    return m;
  }
  // follow the thin lines between ends and junctions
  function chains(sk, W) {
    const N8 = [1, W, -1, -W, W + 1, W - 1, -W - 1, -W + 1], nb = i => N8.filter(d => sk[i + d]).map(d => i + d), pts = []; for (let i = 0; i < sk.length; i++) if (sk[i]) pts.push(i);
    const deg = i => { const a = [sk[i - W], sk[i - W + 1], sk[i + 1], sk[i + W + 1], sk[i + W], sk[i + W - 1], sk[i - 1], sk[i - W - 1]]; let t = 0; for (let k = 0; k < 8; k++) if (!a[k] && a[(k + 1) % 8]) t++; return t; };
    const node = new Uint8Array(sk.length); for (const i of pts) { const n = nb(i).length; if (n === 1 || deg(i) >= 3 || n >= 4) node[i] = 1; }
    const used = new Uint8Array(sk.length), out = [], P = i => [i % W, (i / W) | 0];
    const walk = (s, f) => { const c = [s, f]; used[f] = node[f] ? 0 : 1; let p = s, q = f; while (!node[q]) { const n = nb(q).filter(j => j !== p && !c.includes(j, Math.max(0, c.length - 4)) && (!used[j] || node[j])); if (!n.length) break; const j = n.find(k => node[k]) ?? n[0]; p = q; q = j; if (!node[q]) used[q] = 1; c.push(q); if (q === s) break; } return c.map(P); };
    for (const i of pts) if (node[i]) for (const j of nb(i)) if (!used[j] && !(node[j] && j < i)) out.push(walk(i, j));
    for (const i of pts) if (!used[i] && !node[i]) { used[i] = 1; const n = nb(i); if (n.length) out.push(walk(i, n[0])); }
    return out;
  }
  // cut a run wherever it turns sharply, so a door leaf and its swing come apart
  function corners(c, k) {
    const n = c.length; if (n < k * 2 + 3) return [c]; const cut = [0], t = i => { const a = c[i - k], b = c[i], d = c[i + k], p = Math.atan2(b[1] - a[1], b[0] - a[0]), q = Math.atan2(d[1] - b[1], d[0] - b[0]); return angDiff(p / D2R, q / D2R, 360); };
    for (let i = k; i < n - k; i++) { const v = t(i); if (v < 48) continue; let b = i, bv = v; while (i < n - k && t(i) >= 48) { const q = t(i); if (q > bv) { bv = q; b = i; } i++; } cut.push(b); } cut.push(n - 1); const o = []; for (let i = 0; i < cut.length - 1; i++) o.push(c.slice(cut[i], cut[i + 1] + 1)); return o;
  }
  function simplify(p, eps) {
    const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]];
    if (hyp(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 3 && p.length > 8) { let b = 0, k = 0; p.forEach((q, i) => { const d = hyp(q[0] - p[0][0], q[1] - p[0][1]); if (d > b) { b = d; k = i; } }); keep[k] = 1; st.length = 0; st.push([0, k], [k, p.length - 1]); }
    while (st.length) { const [i, j] = st.pop(); if (j - i < 2) continue; const [x, y] = p[i], dx = p[j][0] - x, dy = p[j][1] - y, L = hyp(dx, dy) || 1; let b = 0, k = 0; for (let q = i + 1; q < j; q++) { const d = Math.abs((p[q][0] - x) * dy - (p[q][1] - y) * dx) / L; if (d > b) { b = d; k = q; } } if (b > eps) { keep[k] = 1; st.push([i, k], [k, j]); } }
    const o = []; keep.forEach((v, i) => v && o.push(i)); return o;
  }

  // ---------- segments ----------
  const segLen = s => hyp(s.b[0] - s.a[0], s.b[1] - s.a[1]), dirOf = s => { const L = segLen(s) || 1; return [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L]; };
  const angOf = s => Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) / D2R;
  const angDiff = (a, b, m = 180) => { const d = ((a - b) % m + m) % m; return Math.min(d, m - d); };
  const off = (p, s) => { const u = dirOf(s); return (p[0] - s.a[0]) * u[1] - (p[1] - s.a[1]) * u[0]; };
  const pos = (p, s) => { const u = dirOf(s); return (p[0] - s.a[0]) * u[0] + (p[1] - s.a[1]) * u[1]; };
  function cross(s, t) { const [ux, uy] = dirOf(s), [vx, vy] = dirOf(t), d = ux * vy - uy * vx; if (Math.abs(d) < 0.17) return null; const k = ((t.a[0] - s.a[0]) * vy - (t.a[1] - s.a[1]) * vx) / d; return [s.a[0] + ux * k, s.a[1] + uy * k]; }
  // straight line through the middle part of a run of points; its ends are where the run ends
  function fit(pts, trim) {
    const n = pts.length, t = Math.min(Math.floor(n * 0.25), trim), q = pts.slice(t, n - t || n); let mx = 0, my = 0; for (const p of q) { mx += p[0]; my += p[1]; } mx /= q.length; my /= q.length;
    let xx = 0, xy = 0, yy = 0; for (const p of q) { const a = p[0] - mx, b = p[1] - my; xx += a * a; xy += a * b; yy += b * b; } const th = 0.5 * Math.atan2(2 * xy, xx - yy), u = [Math.cos(th), Math.sin(th)], pr = p => (p[0] - mx) * u[0] + (p[1] - my) * u[1]; let k0 = pr(pts[0]), k1 = pr(pts[n - 1]);
    return { a: [mx + u[0] * k0, my + u[1] * k0], b: [mx + u[0] * k1, my + u[1] * k1] };
  }
  const turnTo = (s, deg) => { const L = segLen(s) / 2, m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], f = Math.cos((angOf(s) - deg) * D2R) < 0 ? -1 : 1, c = Math.cos(deg * D2R) * L * f, d = Math.sin(deg * D2R) * L * f; s.a = [m[0] - c, m[1] - d]; s.b = [m[0] + c, m[1] + d]; return s; };
  // the building's own axis, in degrees either side of level
  function axis(S) { const h = new Float32Array(90); for (const s of S) { const a = ((angOf(s) % 90) + 90) % 90, L = segLen(s); for (let k = -2; k <= 2; k++) h[(Math.round(a) + k + 90) % 90] += L * (3 - Math.abs(k)); } let b = 0; for (let i = 1; i < 90; i++) if (h[i] > h[b]) b = i; let s = 0, w = 0; for (const q of S) { let d = (((angOf(q) % 90) + 90) % 90) - b; if (d > 45) d -= 90; if (d < -45) d += 90; if (Math.abs(d) < 4) { s += d * segLen(q); w += segLen(q); } } const a = b + (w ? s / w : 0); const r = a > 45 ? a - 90 : a; return Math.abs(r) < 1.2 ? 0 : r; }
  // join pieces that lie on one line and touch or nearly touch
  function merge(S, tol, gap) {
    S = S.slice().sort((p, q) => segLen(q) - segLen(p)).slice(0, 700);
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const s = S[i], t = S[j]; if (angDiff(angOf(s), angOf(t)) > (segLen(t) < tol * 8 ? 14 : 6)) continue; if (Math.abs(off(t.a, s)) > tol || Math.abs(off(t.b, s)) > tol) continue;
      const L = segLen(s), p = pos(t.a, s), q = pos(t.b, s), lo = Math.min(p, q), hi = Math.max(p, q); if (lo > L + gap || hi < -gap) continue;
      const u = dirOf(s), wt = segLen(t) / (L + segLen(t)), o = (off(t.a, s) + off(t.b, s)) / 2 * wt, base = [s.a[0] + u[1] * o, s.a[1] - u[0] * o], k0 = Math.min(0, lo), k1 = Math.max(L, hi);
      s.a = [base[0] + u[0] * k0, base[1] + u[1] * k0]; s.b = [base[0] + u[0] * k1, base[1] + u[1] * k1]; S.splice(j, 1); j = i;
    }
    return S;
  }
  // stretch or trim wall ends so corners and T-junctions meet
  function join(S, reach) {
    for (const s of S) for (const e of ['a', 'b']) { let best = null, bd = reach; for (const t of S) { if (t === s) continue; const x = cross(s, t); if (!x) continue; const p = pos(x, t); if (p < -reach || p > segLen(t) + reach) continue; const d = hyp(x[0] - s[e][0], x[1] - s[e][1]); if (d < bd) { bd = d; best = x; } } if (best) s['_' + e] = best; }
    for (const s of S) for (const e of ['a', 'b']) if (s['_' + e]) { s[e] = s['_' + e]; delete s['_' + e]; }
    return S.filter(s => segLen(s) > 2);
  }

  // ---------- photographs on the sheet ----------
  // A catalogue page prints a photo of the house beside its plan. Ink can't fill a broad stretch of a drawing (a dark area that
  // wide counts as paper), but a photo's grain and shading do: wherever squares mostly covered in faint or dark ink cluster,
  // clear the ink, a little round the edge too. Walls, hatching and lettering never pack that tightly over that much paper.
  // Returns the share of the picture cleared.
  function unphoto(ink, W, H) {
    const t = Math.max(8, Math.round(Math.max(W, H) / 40)), tw = Math.ceil(W / t), th = Math.ceil(H / t), d = new Float32Array(tw * th), k = new Float32Array(tw * th), pale = ink.pale || ink;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((y / t) | 0) * tw + ((x / t) | 0); k[i]++; if (pale[y * W + x]) d[i]++; }
    for (let i = 0; i < d.length; i++) d[i] /= k[i] || 1;
    const at = (x, y) => x >= 0 && y >= 0 && x < tw && y < th ? d[y * tw + x] : 0, core = new Uint8Array(tw * th);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) if (at(x, y) > 0.5 && at(x - 1, y) > 0.5 && at(x + 1, y) > 0.5 && at(x, y - 1) > 0.5 && at(x, y + 1) > 0.5) core[y * tw + x] = 1;
    const { lab, list } = parts(core, tw, th), off = new Uint8Array(tw * th); let any = false;
    for (let i = 0; i < core.length; i++) if (core[i] && list[lab[i]].n >= 8) { off[i] = 1; any = true; } if (!any) return 0;
    for (let r = 0; r < 3; r++) { const o = off.slice(); for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) if (!o[y * tw + x] && at(x, y) > (r ? 0.2 : 0) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && y + b >= 0 && x + a < tw && y + b < th && o[(y + b) * tw + x + a])) off[y * tw + x] = 1; }
    // a photo is a rectangle: its sky and pale walls go with it, though too faint to count above
    const P = parts(off, tw, th), gone = new Uint8Array(tw * th); let n = 0;
    for (const p of P.list) if (p) for (let y = Math.max(0, p.y0 - 1); y <= Math.min(th - 1, p.y1 + 1); y++) for (let x = Math.max(0, p.x0 - 1); x <= Math.min(tw - 1, p.x1 + 1); x++) gone[y * tw + x] = 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (gone[((y / t) | 0) * tw + ((x / t) | 0)]) { const i = y * W + x; ink[i] = 0; if (ink.pale) ink.pale[i] = 0; n++; }
    return n / (W * H);
  }

  // A scan of a book or a loose sheet shows the scanner round the page: a dark band along the picture's edge, touching it, that
  // reaches nowhere inward. It is not a wall, and on a faint drawing it would outweigh the walls.
  function unedge(ink, W, H) {
    const size = Math.max(W, H), z = size * 0.03, { lab, list } = parts(ink, W, H), near = new Float32Array(list.length), touch = new Float32Array(list.length);
    for (let i = 0; i < ink.length; i++) if (ink[i]) { const x = i % W, y = (i / W) | 0, d = Math.min(x, y, W - 1 - x, H - 1 - y); if (d <= z) near[lab[i]]++; if (d === 0) touch[lab[i]]++; }
    const off = list.map(p => p && Math.max(p.w, p.h) > size * 0.3 && near[p.id] >= p.n * 0.95 && touch[p.id] >= Math.max(p.w, p.h) * 0.2);
    for (let i = 0; i < ink.length; i++) if (ink[i] && off[lab[i]]) { ink[i] = 0; if (ink.pale) ink.pale[i] = 0; }
  }

  // ---------- which marks are walls ----------
  const DIM = 1400;
  // the ink without its lettering: bold labels are as thick as walls and would be taken for them
  function unlettered(ink, W, H) {
    const { rows, lab } = textLines(ink, W, H), off = new Uint8Array(lab.length ? Math.max(...rows.flatMap(r => [...r.ids]), 0) + 1 : 1), of = new Map(); for (const p of parts(ink, W, H).list) if (p) of.set(p.id, p);
    for (const r of rows) { const L = [...r.ids].map(i => of.get(i)).filter(Boolean); if (L.length < 3 || L.filter(p => p.n <= p.w * p.h * 0.88 && Math.min(p.w, p.h) > 2 && Math.max(p.w, p.h) > 4).length < Math.max(2, L.length * 0.4)) continue; for (const p of L) off[p.id] = 1; } // a row of solid blocks is pillars, not a word
    const o = ink.slice(); for (let i = 0; i < o.length; i++) if (o[i] && lab[i] < off.length && off[lab[i]]) o[i] = 0; o.pale = ink.pale; o.dark = ink.dark; return o;
  }
  // Clears recognised words off the wall mask. Whatever reaches well past the word on two opposite sides is a wall behind it.
  function unword(mask, words, W, H, th) {
    for (const w of words) {
      if (!/[A-Za-z0-9]{2}/.test(w.text || '') || (w.conf !== undefined && w.conf < 55)) continue; const x0 = Math.max(0, Math.floor(w.x0) - 1), x1 = Math.min(W - 1, Math.ceil(w.x1) + 1), y0 = Math.max(0, Math.floor(w.y0) - 1), y1 = Math.min(H - 1, Math.ceil(w.y1) + 1); if (x1 - x0 < 4 || y1 - y0 < 4) continue;
      const row = y => { for (let x = x0; x <= x1; x++) if (!mask[y * W + x]) return false; return true; }, col = x => { for (let y = y0; y <= y1; y++) if (!mask[y * W + x]) return false; return true; }, tall = y1 - y0 > th * 3.5, wide = x1 - x0 > th * 3.5, R = new Set(), C = new Set();
      if (wide) for (let y = y0; y <= y1; y++) if (row(y)) R.add(y); if (tall) for (let x = x0; x <= x1; x++) if (col(x)) C.add(x);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!R.has(y) && !C.has(x)) mask[y * W + x] = 0;
    }
  }
  // A plan seller's rendered plan draws its walls in one grey among coloured tiles, plants, lawns and a red plot line, and outlines
  // the furniture in black. Only ink of the walls' own colour can be wall there; the doors and windows are still read from all the ink.
  function wallInk(img, ink, W, H) {
    const d = img.data, n = W * H, sat = new Uint8Array(n), lum = new Uint8Array(n); let neutral = 0, all = 0;
    for (let i = 0, j = 0; i < n; i++, j += 4) { const r = d[j], g = d[j + 1], b = d[j + 2]; sat[i] = Math.max(r, g, b) - Math.min(r, g, b); lum[i] = (r * 0.3 + g * 0.59 + b * 0.11) | 0; if (ink[i]) { all++; if (sat[i] < 40) neutral++; } }
    if (!all || ink.dark || neutral < all * 0.5) return ink; // drawn in a coloured pen, or white on blue: all of it is linework
    const o = ink.slice(); o.pale = ink.pale; o.dark = ink.dark; for (let i = 0; i < n; i++) if (o[i] && sat[i] >= 60) o[i] = 0;
    // the walls' shade is the commonest one among the thick strokes: rendered furniture comes in many darker shades that can outweigh it together
    const dd = dist(o, W, H, 0), hist = new Int32Array(256); let k = 0; for (let i = 0; i < n; i++) if (o[i] && dd[i] >= 2.5) { hist[lum[i]]++; k++; }
    if (k <= Math.max(W, H)) return o; let pk = 0, top = -1; for (let v = 0; v < 256; v++) { let c = 0; for (let e = Math.max(0, v - 6); e <= Math.min(255, v + 6); e++) c += hist[e]; if (c > top) { top = c; pk = v; } }
    let sw = 0, sv = 0; for (let e = Math.max(0, pk - 6); e <= Math.min(255, pk + 6); e++) { sw += hist[e]; sv += hist[e] * e; } const med = sv / sw;
    // grey walls: anything much darker is furniture, lettering or the walls' own edges, and the grey is wall even where a lawn or tiles meet it
    if (med > 80 && med < 200) { for (let i = 0; i < n; i++) { if (o[i] && lum[i] < med - 50) o[i] = 0; else if (!o[i] && Math.abs(lum[i] - med) <= 12 && sat[i] < 25) o[i] = 1; } o.shade = med; }
    return o;
  }
  // pen: all the linework, for the width of the pen lines, when ink holds only what can be wall
  function wallMask(ink, W, H, pen = ink, outlinesOnly = false) {
    const size = Math.max(W, H), st = strokes(pen, W, H), h = new Float32Array(Math.ceil(size * 0.08) + 2); for (let i = 0; i < pen.length; i++) if (pen[i]) { const w = Math.round(st[i]); if (w < h.length) h[w] += 1 / Math.max(1, w); }
    let ht = 0; for (const v of h) ht += v; const hs = h.map((v, i) => v + (h[i + 1] || 0)); let tw = 0; // width of the finest pen line in real use
    for (let w = 1; w < h.length - 1 && !tw; w++) if (hs[w] > ht * 0.07 && h[w] >= h[w + 1]) tw = w; if (!tw) for (let w = 1; w < h.length; w++) if (h[w] > (h[tw] || 0)) tw = w;
    const fatten = (m, cut) => { const d = dist(m, W, H, 0), core = new Uint8Array(m.length); let any = 0; for (let i = 0; i < m.length; i++) if (d[i] > cut) { core[i] = 1; any = 1; } if (!any) return null; const e = dist(core, W, H, 1), o = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) o[i] = m[i] && e[i] <= cut + 0.8 ? 1 : 0; return o; };
    const worth = m => { const s2 = strokes(m, W, H), hh = new Float32Array(h.length); let L = 0, blob = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; const { lab, list } = parts(m, W, H); for (let i = 0; i < m.length; i++) if (m[i]) { const p = list[lab[i]]; if (Math.max(p.w, p.h) < size * 0.05) continue; const w = Math.round(s2[i]); if (w >= hh.length) { blob++; continue; } hh[w] += 1 / Math.max(1, w); L += 1 / Math.max(1, w); const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } let a = 0, th = 0; for (let w = 0; w < hh.length; w++) { a += hh[w]; if (a >= L * 0.6) { th = w; break; } } return { L, th, blob, w: x1 - x0, h: y1 - y0 }; };
    let ix0 = W, ix1 = 0, iy0 = H, iy1 = 0; for (let i = 0; i < ink.length; i++) if (ink[i]) { const x = i % W, y = (i / W) | 0; ix0 = Math.min(ix0, x); ix1 = Math.max(ix1, x); iy0 = Math.min(iy0, y); iy1 = Math.max(iy1, y); }
    const good = q => q.L > size * 0.9 && q.w > (ix1 - ix0) * 0.3 && q.h > (iy1 - iy0) * 0.3 && q.th > 0;
    // solid walls: clearly thicker than the pen lines
    const cut = Math.max(4, tw * 2.2 + 1) / 2, solid = !outlinesOnly && tw < size * 0.012 && fatten(ink, cut); if (solid) { const q = worth(solid); if (good(q)) {
      // thinner walls joined to those: inner walls on a soft blueprint are hardly thicker than its pen lines, but they run into the outer walls
      const tc = Math.max(4, tw * 1.6 + 1) / 2, added = new Uint8Array(ink.length);
      if (tw < 2) { const thin = fatten(ink, tc); if (thin) { const { lab, list } = parts(thin, W, H), on = new Uint8Array(list.length); for (let i = 0; i < thin.length; i++) if (solid[i] && thin[i]) on[lab[i]] = 1; for (let i = 0; i < thin.length; i++) if (thin[i] && on[lab[i]] && !solid[i]) { solid[i] = 1; added[i] = 1; } } }
      // Where the finest pen is two pixels or more, a stroke twice its width is wall weight (a one-pixel pen blurs to three, so there a wall
      // needs five, as above).
      else { const thin = fatten(ink, Math.min(tc, tw - 0.1)); if (thin) {
        // joined to the walls, or to a piece that is, across a hairline: a hollow wall's two faces leave a pale seam where walls meet
        const J = Math.max(2, Math.round(tw * 1.5)), near = dist(thin, W, H, 1), { lab, list } = parts(thin.map((v, i) => near[i] <= J ? 1 : 0), W, H), on = new Uint8Array(list.length); for (let i = 0; i < thin.length; i++) if (solid[i] && thin[i]) on[lab[i]] = 1;
        // A thinner stretch on a wall's own line, between two pieces of it and wider than a junction, is a window or a doorway drawn in that wall: it
        // stays open.
        const D = Math.round(size * 0.1), gz = new Uint8Array(ink.length); for (let o = 0; o < 2; o++) { const A = o ? H : W, B = o ? W : H, at = (a, b) => o ? a * W + b : b * W + a; for (let b = 0; b < B; b++) { let last = -1; for (let a = 0; a < A;) { if (!solid[at(a, b)]) { a++; continue; } let e = a; while (e < A && solid[at(e, b)]) e++; if (e - a >= q.th * 2) { if (last >= 0 && a - last >= q.th * 2 && a - last <= D) for (let k = last; k < a; k++) gz[at(k, b)] = 1; last = e; } a = e; } } }
        // An elevation's window frames and trim are drawn in the same weight, among its siding and shingles: none of that is wall.
        for (const b of sideViews(ink, pen, W, H, tw)) for (let y = b.y0; y < b.y1; y++) gz.fill(1, y * W + b.x0, y * W + b.x1);
        for (let i = 0; i < thin.length; i++) if (thin[i] && on[lab[i]] && !solid[i] && !gz[i]) { solid[i] = 1; added[i] = 1; } } }
      return { mask: solid, th: q.th, style: 'solid', tw, thin: added }; } }
    // walls drawn as two lines: find the usual spacing between long parallel lines and fill between them
    const runs = min => { const L = [new Uint8Array(ink.length), new Uint8Array(ink.length)]; for (let o = 0; o < 2; o++) { const A = o ? H : W, B = o ? W : H, at = (a, b) => o ? a * W + b : b * W + a; for (let b = 0; b < B; b++) for (let a = 0; a < A;) { if (!ink[at(a, b)]) { a++; continue; } let e = a; while (e < A && ink[at(e, b)]) e++; if (e - a >= min) for (let k = a; k < e; k++) L[o][at(k, b)] = 1; a = e; } } return L; }, long = runs(size * 0.035);
    // from each long line to the next long line beside it; hatching between the two doesn't matter
    const gmax = Math.round(size * 0.035), hg = new Float32Array(gmax + 2);
    const facing = (L, count) => { const out = []; for (let o = 0; o < 2; o++) { const A = o ? H : W, B = o ? W : H, at = (a, b) => o ? a * W + b : b * W + a; for (let a = 0; a < A; a++) for (let b = 1; b < B; b++) { if (!(L[o][at(a, b - 1)] && !L[o][at(a, b)])) continue; let e = b, k = 0; while (e < B && e - b <= gmax && !L[o][at(a, e)]) { if (ink[at(a, e)]) k++; e++; } if (e < B && e - b <= gmax && e - b >= 2 && k <= (e - b) * 0.6) { if (count) hg[e - b]++; out.push([o, a, b, e]); } } } return out; };
    const pairs = facing(long, true), bits = facing(runs(size * 0.012), false);
    const sm = hg.map((v, i) => v + (hg[i - 1] || 0) + (hg[i + 1] || 0)), tryLim = [];
    for (let i = 3; i <= gmax; i++) if (sm[i] > size * 0.3 && sm[i] >= (sm[i - 1] || 0) && sm[i] >= (sm[i + 1] || 0)) tryLim.push(i);
    // Tables, stairs and title blocks have close lines too. The walls are the thickness at which the filled strips join up into a building.
    const found = []; const cut2 = Math.max(tw * 1.5, 2.2 + tw * 0.5);
    for (const g of tryLim) {
      const lim = Math.round(g * 1.18) + 1, m = long[0].map((v, i) => v | long[1][i]); for (const [o, a, b, e] of pairs) if (e - b <= lim) for (let k = b; k < e; k++) m[o ? a * W + k : k * W + a] = 2;
      { const near = dist(m, W, H, 2), ok = tryLim.filter(q => q <= g && sm[q] > sm[g] * 0.3), like = d => ok.some(q => Math.abs(d - q) <= Math.max(1.5, q * 0.15)); for (const [o, a, b, e] of bits) if (e - b <= lim && like(e - b) && near[o ? a * W + b : b * W + a] <= lim * 1.6) for (let k = b - 1; k <= e; k++) m[o ? a * W + k : k * W + a] = 1; for (let i = 0; i < m.length; i++) if (m[i]) m[i] = 1; } // short pieces of wall between two doors
      // the small squares left where two hollow walls cross
      const { lab, list } = parts(m, W, H, 0), din = dist(m, W, H, 1), deep = new Float32Array(list.length); for (let i = 0; i < m.length; i++) if (!m[i] && din[i] > deep[lab[i]]) deep[lab[i]] = din[i];
      for (let i = 0; i < m.length; i++) if (!m[i]) { const p = list[lab[i]]; if ((p.w <= lim * 1.6 && p.h <= lim * 1.6) || deep[lab[i]] * 2 <= lim * 0.8 + 2) m[i] = 1; }
      const f = fatten(m, Math.max(cut2, g > 12 ? 0 : g * 0.3 + tw * 0.5)); if (!f) continue; const P = parts(f, W, H), big = P.list.slice(1).sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (!big || Math.min(big.w, big.h) < size * 0.12) continue;
      found.push({ area: big.w * big.h, f, P, big, lim });
    }
    const top = Math.max(0, ...found.map(q => q.area)), most = found.find(q => q.area > top * 0.55);
    if (most) { const { f, P, big, lim } = most; for (let i = 0; i < f.length; i++) if (f[i]) { const p = P.list[P.lab[i]]; if (p.x1 < big.x0 - lim || p.x0 > big.x1 + lim || p.y1 < big.y0 - lim || p.y0 > big.y1 + lim) f[i] = 0; } const q = worth(f); if (q.L > size * 0.9 && q.th > 0 && q.w > size * 0.15 && q.h > size * 0.12) return { mask: f, th: q.th, style: 'double', tw }; }
    return { mask: ink.slice(), th: tw, style: 'line', tw };
  }

  // ---------- openings ----------
  function makeProbe(ink, wall, W, H) {
    const pale = ink.pale || ink;
    const at = (m, x, y, r) => { x = Math.round(x); y = Math.round(y); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X]) return true; } return false; };
    return {
      // a door's swing: a quarter circle from one side of the gap round to the open leaf
      swing(s, p, e, th, slack, sketch) {
        const u = dirOf(s), g = e - p; let best = null; const leafAt = (cx, cy, r, side) => { let b = 0; for (let o = -3; o <= 3; o++) { let n = 0, m = 0; for (let k = 0.3; k < 0.95; k += 0.05) { m++; if (at(pale, cx + u[0] * o - u[1] * r * k * side, cy + u[1] * o + u[0] * r * k * side, 1)) n++; } b = Math.max(b, n / m); } return b; };
        const tryArc = (hp, dir, rad) => { for (const side of [1, -1]) for (const o of [0, side * th / 2, -side * th / 2]) if (sketch || o * side >= 0 || rad > th * 3) /* a small leaf hinged on the far face would hardly leave the wall: a window sill passes for its swing */ for (const k of [0.86, 0.93, 1, 1.07, 1.14]) { const r = rad * k, cx = s.a[0] + u[0] * hp - u[1] * o, cy = s.a[1] + u[1] * hp + u[0] * o; let n = 0, m = 0, busy = 0; for (let a = 14; a <= 80; a += 3) { const c = Math.cos(a * D2R) * r * dir, d = Math.sin(a * D2R) * r * side, x = cx + u[0] * c - u[1] * d, y = cy + u[1] * c + u[0] * d; if (Math.abs(d + o) < th * 0.6 + 2) continue; m++; if (!at(pale, x, y, slack) || at(wall, x, y, 0)) continue; n++; const G = slack * 2 + 3, ex = c / r * G, ey = d / r * G; for (const g of [1, -1]) if (at(pale, x + g * (u[0] * ex - u[1] * ey), y + g * (u[1] * ex + u[0] * ey), 0)) busy += 0.5; } const q = (n - busy * 0.45) / m; if (m > 6 && q > 0.66 && (!best || q > best.q)) best = { q, arc: n / m, leaf: leafAt(cx, cy, r, side), side, hinge: hp === p ? 0 : 1 }; } };
        tryArc(p, 1, g); tryArc(e, -1, g); if (best) return best; tryArc(p, 1, g / 2); const L = best; best = null; tryArc(e, -1, g / 2);
        // Two borderline arcs can be the same patch of clutter sampled
        // from opposite jambs. Require at least one clean sweep in print.
        return L && best ? { weakPair: !sketch && Math.max(L.q, best.q) < 0.75, q: best.q, arc: Math.min(L.arc, best.arc), leaf: Math.min(L.leaf, best.leaf), side: L.side, hinge: 0, pair: true } : null;
      },
      // glazing: thin lines running along the gap, inside the wall's thickness
      glass(s, p, e, th) {
        const u = dirOf(s), n = Math.max(6, Math.round(e - p)), R = Math.max(3, Math.round(th * 0.75)); let hit = 0, tot = 0;
        for (let i = 2; i < n - 2; i++) { const d = p + (e - p) * i / n, x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d; let on = false; tot++; for (let o = -R; o <= R && !on; o++) on = at(ink, x - u[1] * o, y + u[0] * o, 0); if (on) hit++; }
        return tot ? hit / tot : 0;
      },
      // one thin dark line across the gap, on a face of the wall, and nothing else in it: a door drawn without its leaf, as many sellers' plans do.
      // The faces are measured on the wall itself just beside the gap, as walls differ in thickness. Returns the share of the gap that
      // looks so, the side the line is on and the wall's own thickness.
      threshold(s, p, e, th) {
        const u = dirOf(s), R = Math.round(th * 1.3) + 3, across = (d, m) => { const x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d, v = []; for (let o = -R; o <= R; o++) v.push(at(m, x - u[1] * o, y + u[0] * o, 0) || (m === pale && at(wall, x - u[1] * o, y + u[0] * o, 0))); return v; };
        const F = []; for (const d of [p - 3, p - 6, e + 3, e + 6]) { const v = across(d, pale); let c = -1; for (let k = 0; k <= R && c < 0; k++) c = v[R - k] ? R - k : v[R + k] ? R + k : -1; if (c < 0) continue; let a = c, b = c; while (a > 0 && v[a - 1]) a--; while (b < v.length - 1 && v[b + 1]) b++; F.push([a - R, b - R]); }
        if (F.length < 2) return { f: 0, side: 1, ww: 0 };
        const mid = q => { const z = F.map(f => f[q]).sort((x, y) => x - y); return z[z.length >> 1]; }, f0 = mid(0), f1 = mid(1), ww = f1 - f0 + 1, n = Math.max(6, Math.round(e - p)); let hit = 0, tot = 0, side = 0;
        for (let i = 2; i < n - 2; i++) { const d = p + (e - p) * i / n, x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d; let k = 0, lo = 0, hi = 0, dark = 0, was = false;
          for (let o = Math.max(-R, f0 - 2); o <= Math.min(R, f1 + 2); o++) { const X = x - u[1] * o, Y = y + u[0] * o, v = at(pale, X, Y, 0); if (v && !was) { k++; lo = o; } if (v) { hi = o; if (at(ink, X, Y, 0)) dark++; } was = v; }
          tot++; const at0 = Math.abs(lo - f0) <= 2, at1 = Math.abs(hi - f1) <= 2; /* the line's width is that of its dark core: its soft edge is not line */ if (k === 1 && dark && dark <= Math.max(3, ww * 0.3) && dark * 2.5 <= ww && (at0 || at1)) { hit++; side += at0 ? -1 : 1; } }
        return { f: tot ? hit / tot : 0, side: side < 0 ? -1 : 1, ww };
      },
      // glazing right across a gap, as separate lines or as one band filling the wall's thickness. The wall's faces are measured on one
      // side only (dir -1: before p, 1: after e), as the gap may run into a corner on the other.
      glazing(s, p, e, th, dir) {
        const u = dirOf(s), R = Math.round(th * 1.3) + 3, F = [];
        for (const k of [3, 6, 9].map(v => v + th)) { const d = dir < 0 ? p - k : e + k, /* clear of any wall crossing at the gap's end */ x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d, v = []; for (let o = -R; o <= R; o++) v.push(at(pale, x - u[1] * o, y + u[0] * o, 0) || at(wall, x - u[1] * o, y + u[0] * o, 0)); let c = -1; for (let q = 0; q <= R && c < 0; q++) c = v[R - q] ? R - q : v[R + q] ? R + q : -1; if (c < 0) continue; let a = c, b = c; while (a > 0 && v[a - 1]) a--; while (b < v.length - 1 && v[b + 1]) b++; F.push([a - R, b - R]); }
        if (F.length < 2) return 0; const mid = q => F.map(f => f[q]).sort((x, y) => x - y)[F.length >> 1], f0 = mid(0), f1 = mid(1), ww = f1 - f0 + 1; if (ww < 3) return 0;
        const n = Math.max(6, Math.round(e - p)); let hit = 0, tot = 0;
        for (let i = 2; i < n - 2; i++) { const d = p + (e - p) * i / n, x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d; let k = 0, on = 0, was = false; for (let o = f0; o <= f1; o++) { const X = x - u[1] * o, Y = y + u[0] * o, v = at(pale, X, Y, 0) && !at(wall, X, Y, 0); /* glass is never wall: a solid block (a hearth) is not glazing */ if (v && !was) k++; if (v) on++; was = v; } tot++; if (k >= 2 || on >= ww * 0.6) hit++; }
        return tot ? hit / tot : 0;
      },
      // A long gap can hold a window and a doorway side by side with no wall between: glazing (two lines or more, or a band across the
      // wall) along one stretch, one line or nothing along the next. Returns the stretches to judge one by one.
      split(s, p, e, th) {
        if (e - p < th * 5) return [[p, e]];
        const u = dirOf(s), R = Math.round(th * 1.3) + 3, F = [];
        for (const d of [p - 3, p - 6, e + 3, e + 6]) { const x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d, v = []; for (let o = -R; o <= R; o++) v.push(at(pale, x - u[1] * o, y + u[0] * o, 0) || at(wall, x - u[1] * o, y + u[0] * o, 0)); let c = -1; for (let q = 0; q <= R && c < 0; q++) c = v[R - q] ? R - q : v[R + q] ? R + q : -1; if (c < 0) continue; let a = c, b = c; while (a > 0 && v[a - 1]) a--; while (b < v.length - 1 && v[b + 1]) b++; F.push([a - R, b - R]); }
        if (F.length < 2) return [[p, e]]; const f0 = Math.max(...F.map(f => f[0])) - 1, f1 = Math.min(...F.map(f => f[1])) + 1, ww = f1 - f0 + 1; /* the narrowest: a sofa against the wall only widens it */ if (ww < 3) return [[p, e]];
        const n = Math.round(e - p), G = [];
        for (let i = 0; i <= n; i++) { const d = p + i, x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d; let k = 0, on = 0, was = false; for (let o = f0; o <= f1; o++) { const X = x - u[1] * o, Y = y + u[0] * o, v = at(pale, X, Y, 0) && !at(wall, X, Y, 0); if (v && !was) k++; if (v) on++; was = v; } G.push(k >= 2 || on >= ww * 0.6 ? 1 : 0); }
        const sm = G.map((_, i) => { let c = 0, t = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n, i + 3); j++) { c += G[j]; t++; } return c * 2 > t ? 1 : 0; });
        let runs = []; for (let i = 0; i <= n; i++) if (!runs.length || runs[runs.length - 1].g !== sm[i]) runs.push({ g: sm[i], a: i, b: i }); else runs[runs.length - 1].b = i;
        for (let go = true; go && runs.length > 1;) { go = false; const j = runs.findIndex(r => r.b - r.a + 1 < th * 1.5); if (j >= 0) { const r = runs[j], nb = j === 0 ? runs[1] : runs[j - 1]; nb.a = Math.min(nb.a, r.a); nb.b = Math.max(nb.b, r.b); runs.splice(j, 1); runs = runs.reduce((L, q) => (L.length && L[L.length - 1].g === q.g ? (L[L.length - 1].b = q.b) : L.push(q), L), []); go = true; } }
        if (runs.length < 2 || !runs.some(r => r.g && r.b - r.a + 1 >= th * 2.5) || !runs.some(r => !r.g && r.b - r.a + 1 >= th * 2.5)) return [[p, e]];
        return runs.map(r => [p + r.a, p + r.b + (r.b === n ? 0 : 1)]);
      },
      // What the lines in a glazed-looking gap make of it, within the wall's faces as measured beside the gap: marks right across it
      // (a window's frame ends and mullions), how much of it has a line clear of both faces (the glass between the sills), and how much
      // is one dark band nearly as thick as the wall itself (the wall going on, drawn a shade too thin to be taken for wall).
      pattern(s, p, e, th) {
        const u = dirOf(s), R = Math.round(th * 1.3) + 3, F = [];
        for (const d of [p - 3, p - 6, e + 3, e + 6]) { const x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d, v = [], w = []; for (let o = -R; o <= R; o++) { const X = x - u[1] * o, Y = y + u[0] * o, k = at(wall, X, Y, 0); v.push(at(pale, X, Y, 0) || k); w.push(k || at(ink, X, Y, 0)); } let c = -1; for (let q = 0; q <= R && c < 0; q++) c = v[R - q] ? R - q : v[R + q] ? R + q : -1; if (c < 0) continue; let a = c, b = c; while (a > 0 && v[a - 1]) a--; while (b < v.length - 1 && v[b + 1]) b++; let t = 0; for (let k = a; k <= b; k++) t += w[k]; F.push([a - R, b - R, t]); }
        if (F.length < 2) return null; const mid = q => F.map(f => f[q]).sort((x, y) => x - y)[F.length >> 1], f0 = mid(0), f1 = mid(1), ww = f1 - f0 + 1, wk = mid(2); /* wk: how much of that is the wall's own dark ink */ if (ww < 3) return null;
        const n = Math.round(e - p); let mull = 0, inner = 0, band = 0, was = false, wasIn = false;
        for (let i = 0; i <= n; i++) { const d = p + i, x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d, runs = []; let from = null, dk = 0, dr = 0, dw = false;
          for (let o = f0 - 2; o <= f1 + 3; o++) { const X = x - u[1] * o, Y = y + u[0] * o, v = o <= f1 + 2 && at(pale, X, Y, 0), k = o >= f0 && o <= f1 && at(ink, X, Y, 0); if (v && from === null) from = o; if (!v && from !== null) { runs.push([from, o - 1]); from = null; } if (k) { dk++; if (!dw) dr++; } dw = k; }
          const across = runs.some(r => r[1] - r[0] + 1 >= ww * 0.8), inside = i > th * 0.6 && i < n - th * 0.6; if (across && inside && (!was || !wasIn)) mull++; was = across; wasIn = inside; /* not the wall's own end, where the gap starts; a band of glass right across counts as soon as it is inside */
          if (runs.some(r => r[0] > f0 + 1 && r[1] < f1 - 1)) inner++; if (dr === 1 && dk >= Math.max(3, wk * 0.75)) band++; }
        return { mull, inner: inner / (n + 1), band: band / (n + 1), ww };
      },
      // A flight of stairs: the line along the gap is one of a row of evenly spaced lines like it, further apart than a window's panes,
      // running on to both sides and ending where the gap does, as treads end at the flight's sides. A window at the end of a flight has
      // treads on one side only, and a tiled floor's lines run on past the walls.
      treads(s, p, e, th, swingSide = 0) {
        const u = dirOf(s), R = Math.round(swingSide ? e - p : th * 6), lines = d => { const x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d, c = []; let from = null; for (let o = -R; o <= R + 1; o++) { const v = o <= R && at(pale, x - u[1] * o, y + u[0] * o, 0); if (v && from === null) from = o; if (!v && from !== null) { if (o - from <= th * 0.6) c.push((from + o - 1) / 2); from = null; } } return c; };
        const C = [0.25, 0.4, 0.55, 0.7].map(k => lines(p + (e - p) * k)), L = C.flat().reduce((L, c) => (C.filter(q => q.some(v => Math.abs(v - c) <= 2)).length >= 3 && !L.some(v => Math.abs(v - c) <= 2) && L.push(c), L), []) /* in three places of four: a line drawn along the flight crosses one */, c0 = L.reduce((b, c) => Math.abs(c) < Math.abs(b) ? c : b, 1e9); if (Math.abs(c0) > th * 0.75) return false; /* the line the gap was taken for glass by */
        const side = k => L.filter(c => (c - c0) * k > th * 0.5).map(c => Math.abs(c - c0)).sort((a, b) => a - b), A = side(-1), B = side(1); // At the end of a flight all the treads lie on the swing side.
        // The first four should be evenly spaced inside the swept area.
        if (swingSide) {
          const steps = swingSide > 0 ? B : A;
          if (steps.length < 4) return false;
          // A leader can add a stroke between consecutive treads.
          return steps.slice(3).some(d => {
            const pitch = d / 4;
            return pitch >= th * 0.8 && [1, 2, 3].every(i => steps.some(v => Math.abs(v - pitch * i) < pitch * 0.3));
          });
        }
        if (A.length < 2 || B.length < 2) return false;
        const st = [A[0], A[1] - A[0], B[0], B[1] - B[0]], m = st.reduce((a, b) => a + b) / 4; if (m < th * 0.8 || m > th * 4 || st.some(v => Math.abs(v - m) > m * 0.25)) return false;
        const out = [lines(p - th * 1.5), lines(e + th * 1.5)], nb = [c0 - A[0], c0 - A[1], c0 + B[0], c0 + B[1]]; return nb.filter(c => out.some(q => q.some(v => Math.abs(v - c) <= 2))).length <= 1;
      },
      // two or more separate lines along the gap, faint ones too: a window, whatever stands in front of it
      panes(s, p, e, th) {
        const u = dirOf(s), n = Math.max(6, Math.round(e - p)), R = Math.round(th * 0.62); let hit = 0, tot = 0;
        for (let i = 3; i < n - 3; i++) { const d = p + (e - p) * i / n, x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d; let k = 0, was = false, on = 0; for (let o = -R; o <= R; o++) { const v = at(pale, x - u[1] * o, y + u[0] * o, 0); if (v) on++; if (v && !was) k++; was = v; } tot++; if (k >= 2 && on < R * 1.5) hit++; }
        return tot ? hit / tot : 0;
      },
    };
  }

  // ---------- the reader ----------
  // words: lettering already recognised on the drawing, so none of it is taken for wall
  // Evidence scores, not probabilities. Attach review metadata only after
  // classification so that it never participates in candidate selection.
  function review(q, confidence) {
    q.confidence = Math.min(1, confidence);
    if (confidence < 0.85) q.doubt = true;
    return q;
  }

  // Trace through symbols so the wall stays continuous under each opening.
  // On illustrations and elevations the network can label almost the entire
  // building "Other". Prefer the print reader when it has no room context.
  function modelContext({ room, icon }, W, H) {
    if (room?.length !== W*H || icon?.length !== W*H) return;
    let known = 0, other = 0, area = 0;
    for (let i = 0; i < room.length; i++) {
      if (room[i] === 11) other++;
      if (room[i] >= 3 && room[i] <= 10) known++;
      if (room[i] === 2) area++;
    }
    if (area < Math.max(W,H)*2 || (!known && other)) return;
    return { room, icon, uncertain: other > known * 2 };
  }

  function modelMask({ room, icon, uncertain }, ink, W, H) {
    const size = Math.max(W, H), mask = new Uint8Array(W * H);
    // Use the cleaned drawing to exclude photographs, gutters and scanner edges.
    const near = dist(ink, W, H, 1);
    for (let i = 0; i < mask.length; i++) {
      // The centre of a wide open doorway can be far from any stroke.
      const symbol = icon[i] === 1 || icon[i] === 2;
      if (symbol || (room[i] === 2 && near[i] <= size * 0.018)) mask[i] = 1;
    }
    // A dark scanner frame can be labelled wall even where the ink reader
    // removed the edge. Reject disconnected pieces confined to the margins
    // on uncertain sheets or when most predictions hug the page edge.
    const rim = size * 0.08;
    let border = 0, retained = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i]) {
      retained++;
      const x = i % W, y = Math.floor(i / W);
      if (Math.min(x, W-1-x, y, H-1-y) < rim) border++;
    }
    if (border > retained * 0.5 || (uncertain && !ink.dark)) {
      const { lab, list } = parts(mask,W,H), inside = new Uint8Array(list.length);
      for (let y = Math.ceil(rim); y < H-rim; y++) for (let x = Math.ceil(rim); x < W-rim; x++) inside[lab[y*W+x]] = 1;
      for (let i = 0; i < mask.length; i++) if (!inside[lab[i]]) mask[i] = 0;
    }
    // Median local width, sampled at ridges of the distance transform.
    const d = dist(mask, W, H, 0), widths = [];
    for (let i = W; i < mask.length - W; i++) {
      if (d[i] >= 1.5 && d[i] < size * 0.02 &&
          ((d[i] > d[i-1] && d[i] >= d[i+1]) || (d[i] > d[i-W] && d[i] >= d[i+W]))) widths.push(d[i] * 2);
    }
    if (widths.length < size * 0.2) return;
    widths.sort((a,b) => a-b);
    // Close cracks between separately labelled jambs and symbols before
    // thinning. Reverse prints often lose a full stroke at the jamb.
    const th = widths[widths.length >> 1], radius = th * (ink.dark ? 0.65 : 0.35);
    const outer = dist(mask, W, H, 1);
    for (let i = 0; i < mask.length; i++) mask[i] = +(outer[i] <= radius);
    const inner = dist(mask, W, H, 0);
    for (let i = 0; i < mask.length; i++) mask[i] = +(inner[i] > radius);
    return { style: 'solid', mask, th, icon, room };
  }

  function symbols(icon, W, H, th) {
    const out = [];
    for (const type of [2,1]) {
      const partsOfType = parts(icon,W,H,type).list.filter(p => p && p.n >= th*th*0.25);
      // A swing stroke can split a door label into two short, aligned stubs.
      if (type === 2) for (const p of partsOfType) {
        if (!p.n || Math.max(p.w,p.h) > 2*th) continue;
        const q = partsOfType.find(q => q !== p && q.n && Math.max(q.w,q.h) <= 2*th &&
          ((Math.abs(q.x0-p.x0)+Math.abs(q.x1-p.x1) < th && Math.abs(q.y0-p.y1) <= 1.3*th) ||
           (Math.abs(q.y0-p.y0)+Math.abs(q.y1-p.y1) < th && Math.abs(q.x0-p.x1) <= 1.3*th)));
        if (!q) continue;
        p.x0 = Math.min(p.x0,q.x0); p.x1 = Math.max(p.x1,q.x1);
        p.y0 = Math.min(p.y0,q.y0); p.y1 = Math.max(p.y1,q.y1);
        p.w = p.x1-p.x0+1; p.h = p.y1-p.y0+1;
        p.n += q.n; q.n = 0;
      }
      for (const p of partsOfType) if (p.n && Math.max(p.w,p.h) >= Math.max(W,H)*0.009) out.push({type,p});
    }
    return out;
  }

  function attachSymbols(walls, labels, ink, wallPix, W, H, th, clearance, fuse = false) {
    const probe = makeProbe(ink, wallPix, W, H);
    const size = Math.max(W,H), slack = Math.max(1, Math.round(size * 0.0015));
    for (const {type,p} of labels) {
      const center = [(p.x0+p.x1)/2,(p.y0+p.y1)/2];
      let best, cost = Infinity;
      for (const wall of walls) {
        const gap = Math.abs(off(center,wall)), mid = pos(center,wall), length = segLen(wall);
        if (gap > th * 1.3 || mid < 0 || mid > length) continue;
        const [u,v] = dirOf(wall), span = Math.abs(u)*p.w + Math.abs(v)*p.h;
        const s = Math.max(0,mid-span/2), e = Math.min(length,mid+span/2);
        const penalty = gap + Math.abs(v)*p.w + Math.abs(u)*p.h + span-(e-s);
        if (e-s >= Math.max(3,0.55*Math.max(p.w,p.h)) && penalty < cost) {
          best = {wall,s,e}; cost = penalty;
        }
      }
      if (!best) continue;
      const {wall,s,e} = best;
      const overlap = wall.ops.find(o => o.s < e && o.e > s);
      if (overlap) {
        // A pane can resemble a weak swing. Preserve the measured jambs.
        if (fuse && type === 1 && overlap.k === 'd' && overlap.confidence < 0.6 &&
            Math.min(e,overlap.e)-Math.max(s,overlap.s) > (overlap.e-overlap.s)*0.5) {
          wall.ops[wall.ops.indexOf(overlap)] = review({s:overlap.s, e:overlap.e, k:'w'},0.7);
        }
        continue;
      }
      if (fuse && (e-s < th*2.5 || p.n < p.w*p.h*0.55)) continue;
      if (type === 1) wall.ops.push(review({s,e,k:'w'},p.n/(p.w*p.h)));
      else {
        const sw = probe.swing(wall,s,e,th,slack,false);
        const op = {s,e,k:'d',side:sw?.side || 1,hinge:sw?.hinge || 0};
        if (fuse) op.inferred = true;
        if (sw?.pair) op.pair = 1;
        if (clearance(wall,op)) wall.ops.push(review(op,sw ? 0.7*sw.q + 0.3*sw.leaf : 0.4));
      }
    }
    for (const wall of walls) wall.ops.sort((a,b) => a.s-b.s);
  }

  // Many sellers draw a doorway with no leaf or arc: just one thin line across the gap, along the middle of the wall.
  // Read as panes it becomes a window and shuts the room. Windows are drawn with two lines or more, or along a face.
  function doorways({ walls, th }, ink, W, H) {
    if (th < 12) return; // only where walls are clearly heavier than the pen: a thin line can't be mistaken for one
    const R = Math.round(th * 0.65), size = Math.max(W, H), thin = Math.max(3, th * 0.25);
    // the outer walls keep what they were read as: that is where windows drawn as one line are
    const xs = walls.flatMap(w => [w.a[0], w.b[0]]), ys = walls.flatMap(w => [w.a[1], w.b[1]]), box = [[Math.min(...xs), Math.max(...xs)], [Math.min(...ys), Math.max(...ys)]];
    for (const wall of walls) {
      if ([0, 1].some(j => box[j].some(v => Math.abs(wall.a[j] - v) < th * 1.5 && Math.abs(wall.b[j] - v) < th * 1.5))) continue;
      const L = segLen(wall); if (L < th * 3) continue; const [ux, uy] = dirOf(wall), n = Math.floor(L), kind = new Uint8Array(n + 1);
      for (let d = 0; d <= n; d++) {
        const x = wall.a[0] + ux * d, y = wall.a[1] + uy * d; let dark = 0, runs = 0, first = 0, last = 0, was = 0;
        for (let o = -R; o <= R; o++) { const X = Math.round(x - uy * o), Y = Math.round(y + ux * o), v = X >= 0 && Y >= 0 && X < W && Y < H ? ink[Y * W + X] : 0; if (v) { dark++; if (!was) { runs++; first = o; } last = o; } was = v; }
        kind[d] = dark >= th * 0.7 ? 2 : runs === 1 && last - first < thin && Math.abs(first + last) / 2 <= th * 0.25 ? 1 : 0;
      }
      // in a wall drawn mostly as a thin line, a thin line is the wall and not a way through it
      let heavy = 0, fine = 0; for (const k of kind) if (k === 2) heavy++; else if (k === 1) fine++; if (heavy < fine) continue;
      const solidBy = (d, step) => { for (let k = 1; k <= 5; k++) if (kind[d + step * k] === 2) return true; return false; };
      for (let d = 1; d < n; d++) {
        if (kind[d] !== 1) continue; let e = d; while (kind[e + 1] === 1) e++;
        // A short, unsupported model door can cover just part of a drawn threshold.
        const door = o => o.k === 'd' && !(o.confidence <= 0.4 && o.e - o.s < (e - d) * 0.9) &&
          Math.min(e, o.e) - Math.max(d, o.s) > (e - d) * 0.7;
        if (e - d >= th * 1.8 && e - d <= size * 0.12 && solidBy(d, -1) && solidBy(e, 1) && !wall.ops.some(door)) {
          wall.ops = wall.ops.filter(o => o.e <= d || o.s >= e); wall.ops.push(review({ s: d, e: e + 1, k: 'g' }, 0.8)); wall.ops.sort((a, b) => a.s - b.s);
        }
        d = e;
      }
    }
  }

  function read(img, opts = {}) {
    const got = readPlan(img, opts);
    // Ink-traced plans deliberately omit seg for fixtures. Still carry stair evidence.
    if (!got.seg && opts.seg?.stairs) got.stairMask = opts.seg.stairs;
    if (got.style === 'solid' && got.walls.length) doorways(got, inkOf(img), img.width, img.height);
    return got;
  }

  function readPlan(img, { words = [], seg } = {}) {
    const W = img.width, H = img.height, none = { walls: [], th: 0, style: 'none', axis: 0 }; if (W < 40 || H < 40) return none;
    const ink = inkOf(img), size = Math.max(W, H); if (unphoto(ink, W, H) > 0.45) return none; /* a photograph, not a drawing */ unedge(ink, W, H); let cnt = 0; for (const v of ink) cnt += v; if (cnt < size * 0.3 || cnt > W * H * 0.6) return none;
    const model = seg && modelContext(seg, W, H);
    const useModel = () => {
      const wm = modelMask(model, ink, W, H);
      if (!wm) return;
      const got = traceWalls(img, words, ink, null, 0, wm, none);
      if (got?.walls.length >= 3) return { ...got, seg };
    };
    if (model && (!model.uncertain || ink.dark)) {
      const got = useModel();
      if (got) return got;
    }
    const pen = unlettered(ink, W, H), wi = wallInk(img, ink, W, H), wallShade = wi.shade || 0, drawing = unlettered(wi, W, H);
    const trace = outlinesOnly => {
      const wm = wallMask(drawing, W, H, pen, outlinesOnly);
      if (seg?.icon?.length === W * H) wm.hints = seg.icon;
      if (outlinesOnly && wm.style !== 'double') return none;
      if (model?.uncertain && !ink.dark) wm.model = seg;
      return traceWalls(img, words, ink, pen, wallShade, wm, none);
    };
    // Hatching can pass the solid ink test but skeletonize into isolated
    // fragments. Retry only a rejected mask, keeping the photo exclusions.
    const got = trace(false) || trace(true);
    if (!model?.uncertain || ink.dark) return got;
    // Furnished illustrations can trace beds and tables as partitions.
    // Keep ink geometry where it already accounts for most symbols.
    // Don't let a low-context mask revive an elevation rejected by ink.
    if (!got.walls.length || got.roomHints) return got;
    return useModel() || got;
  }

  function traceWalls(img, words, ink, pen, wallShade, wm, none) {
    const W = img.width, H = img.height, size = Math.max(W, H);
    const rejected = wm.style === 'solid' ? null : none;
    const line = wm.style === 'line', mask = wm.mask; let th = Math.max(2, wm.th);
    // lettering and other small marks
    if (!line) unword(mask, words, W, H, th);
    { const { lab, list } = parts(mask, W, H), lim = size * (line ? 0.055 : 0.012); for (let i = 0; i < mask.length; i++) if (mask[i]) { const p = list[lab[i]]; if (Math.max(p.w, p.h) < lim) mask[i] = 0; } }
    const marks = [];
    if (line) { // windows in sketches are narrow boxes on the wall: note them, then fill them so the wall stays whole
      const near = dist(mask, W, H, 1), shut = new Uint8Array(mask.length), hr = Math.max(1.5, size * 0.0022); for (let i = 0; i < mask.length; i++) shut[i] = near[i] <= hr ? 1 : 0; // a corner that doesn't quite close still counts as closed
      const { lab, list } = parts(shut, W, H, 0), fill = new Uint8Array(list.length), area = p => p.n, nar = Math.max(6, size * 0.028);
      for (const p of list) if (p) { const s = Math.min(p.w, p.h), l = Math.max(p.w, p.h); if (s <= nar && l <= size * 0.28) { fill[p.id] = 1; if (l >= s * 2 && l > size * 0.022 && area(p) > s * l * 0.35) marks.push({ x0: p.x0 - hr, y0: p.y0 - hr, x1: p.x1 + hr, y1: p.y1 + hr }); } }
      const hole = new Uint8Array(mask.length); let any = 0; for (let i = 0; i < mask.length; i++) if (fill[lab[i]]) { hole[i] = 1; any = 1; } if (any) { const hd = dist(hole, W, H, 1); for (let i = 0; i < mask.length; i++) if (hd[i] <= hr + 1) mask[i] = 1; }
    }
    // Pinholes in scanned solid ink make thinning trace a loop around every speck.
    // Seal only enclosed defects smaller than the pen, leaving the symbol ink intact.
    if (wm.style === 'solid') {
      const { lab, list } = parts(mask, W, H, 0), fill = new Uint8Array(list.length);
      for (const p of list) if (p && p.x0 && p.y0 && p.x1 < W - 1 && p.y1 < H - 1 &&
        Math.max(p.w, p.h) <= Math.min(wm.tw, th / 3)) fill[p.id] = 1;
      // Isolated voids may be intentional. Require repeated defects along the walls.
      let area = 0, holes = 0;
      for (const v of mask) area += v;
      for (const v of fill) holes += v;
      if (holes * 2 * th * th > area) {
        for (let i = 0; i < mask.length; i++) if (fill[lab[i]]) mask[i] = 1;
      }
    }
    const wallPix = mask.slice(), ch = chains(thin(mask, W, H), W).flatMap(c => line ? corners(c, Math.max(5, Math.round(size * 0.008))) : [c]), eps = line ? Math.max(2.5, size * 0.0065) : Math.max(1.8, th * 0.3), trim = Math.round(th);
    let S = []; const arcs = [];
    for (const c of ch) {
      if (c.length < 3) continue; const k = simplify(c, eps);
      if (line) { // a door swing in a sketch: a steady bend, not a corner
        const L = c.length, chord = hyp(c[0][0] - c[L - 1][0], c[0][1] - c[L - 1][1]); let dev = 0; const q = { a: c[0], b: c[L - 1] }; if (chord > 6) for (const p of c) dev = Math.max(dev, Math.abs(off(p, q)));
        if (chord > size * 0.025 && chord < size * 0.24 && dev / chord > 0.11 && dev / chord < 0.36) { const m = c[L >> 1], x = (c[0][0] + c[L - 1][0]) / 2, y = (c[0][1] + c[L - 1][1]) / 2, sag = hyp(m[0] - x, m[1] - y), r = (chord * chord / 4 + sag * sag) / (2 * sag), ux = (x - m[0]) / sag, uy = (y - m[1]) / sag, cx = m[0] + ux * r, cy = m[1] + uy * r; let bad = 0; for (const p of c) if (Math.abs(hyp(p[0] - cx, p[1] - cy) - r) > Math.max(3, r * 0.09)) bad++; if (bad < L * 0.12) { arcs.push({ c: [cx, cy], r, e: [c[0], c[L - 1]] }); continue; } }
      }
      for (let i = 0; i < k.length - 1; i++) { const p = c.slice(k[i], k[i + 1] + 1); if (p.length < 3) continue; const s = fit(p, trim); s.n = p.length; if (segLen(s) >= 2) S.push(s); }
    }
    // texture or noise: next to nothing in it runs straight for any distance
    let far = 0, all = 0; for (const s of S) { const L = segLen(s); all += L; if (L > size * 0.03) far += L; } if (!S.length || far < all * 0.1) return rejected;
    // Hatching can dominate the trace length. Keep a drawing only if long
    // straight runs independently support both building axes.
    if (far < all * 0.2) {
      const a = axis(S);
      const fragments = [];
      for (const s of S) {
        if (segLen(s) < Math.max(th * 0.6, size * 0.005)) continue;
        for (const angle of [a, a + 90]) if (angDiff(angOf(s), angle) < 12) {
          fragments.push(turnTo(s, angle));
          break;
        }
      }
      S = merge(fragments, th * 0.7, th * 1.5).filter(s => segLen(s) >= size * 0.012);
      const support = angle => S.reduce((n, s) =>
        n + (segLen(s) > size * 0.03 && angDiff(angOf(s), angle) < 7 ? segLen(s) : 0), 0);
      if (Math.min(support(a), support(a + 90)) < size * 0.5) return rejected;
    }
    const ax = axis(S), snap = (s, t) => { for (const a of [ax, ax + 90]) if (angDiff(angOf(s), a) < t) return turnTo(s, a); return s; };
    if (wm.style === 'double') S = S.filter(s => Math.min(angDiff(angOf(s), ax), angDiff(angOf(s), ax + 90)) < 12);
    const small = line ? size * 0.02 : th * 0.9; S = S.map(s => snap(s, segLen(s) < size * 0.06 ? 16 : 7)); const tol = line ? size * 0.009 : Math.max(2, th * 0.55);
    S = merge(S.filter(s => segLen(s) >= Math.max(3, small * 0.5)), tol, line ? size * 0.012 : th * 0.9).map(s => snap(s, 7)); S = merge(S, tol, line ? size * 0.012 : th * 0.9);
    const free = (s, e, R) => !S.some(t => t !== s && Math.abs(off(s[e], t)) < R && pos(s[e], t) > -R && pos(s[e], t) < segLen(t) + R);
    // spurs and overshoots
    const R0 = line ? size * 0.012 : th * 0.8; S = S.filter(s => segLen(s) >= small || (!line && !free(s, 'a', R0 * 2) && !free(s, 'b', R0 * 2)) || (!line && S.some(t => t !== s && segLen(t) > segLen(s) * 2 && Math.abs(off(s.a, t)) < tol * 1.3 && Math.abs(off(s.b, t)) < tol * 1.3)));
    // Faded corners of a reverse print often stop several strokes short.
    S = join(S, line ? size * 0.022 : th * (wm.icon && ink.dark ? 3.2 : wm.style === 'double' ? 1.9 : 1.3));
    if (line) S = S.filter(s => segLen(s) >= size * 0.04 || (!free(s, 'a', R0) && !free(s, 'b', R0)));

    // a door needs somewhere to go: with a wall right in front of it on either side it is only a mark on the drawing
    const room = (s, d, n) => { const u = dirOf(s), a = [s.a[0] + u[0] * d, s.a[1] + u[1] * d], w = { a, b: [a[0] - u[1] * n * size, a[1] + u[0] * n * size] }; let m = size; for (const t of S) { if (t === s) continue; const x = cross(w, t); if (!x) continue; const k = pos(x, w), j = pos(x, t); if (k > 1 && k < m && j > -th / 2 && j < segLen(t) + th / 2) m = k; } return m; };
    const clearance = (s,o) => o.k !== 'd' || [1, -1].every(n => { const g = o.e - o.s; return Math.max(...[0.25, 0.5, 0.75].map(k => room(s, o.s + g * k, n))) > g * (o.pair ? 0.3 : 0.55); });
    if (wm.icon) {
      // A faint line alongside outdoor space is often a porch rail.
      if (ink.dark) S = S.filter(w => {
        const [u,v] = dirOf(w), length = segLen(w);
        let rail = 0;
        for (let t = 0; t < length; t++) {
          const at = d => Math.round(w.a[1]+v*t+u*d)*W + Math.round(w.a[0]+u*t-v*d);
          if (wm.room[at(th)] !== 1 && wm.room[at(-th)] !== 1) continue;
          let hits = 0;
          for (let j = -th; j <= th; j++) if (ink[at(j)]) hits++;
          if (hits < th*0.6) rail++;
        }
        return rail < length*0.5;
      });
      for (const w of S) w.ops = [];
      attachSymbols(S, symbols(wm.icon,W,H,th), ink, wallPix, W, H, th, clearance);
      // A mullion can split off a short end of a long pane. Keep separate
      // windows when there is a pier between them or both spans are substantial.
      for (const w of S) {
        for (let i = w.ops.length - 1; i > 0; i--) {
          const a = w.ops[i-1], b = w.ops[i];
          if (a.k !== 'w' || b.k !== 'w' || b.s - a.e >= th/2) continue;
          const short = Math.min(a.e-a.s, b.e-b.s), long = Math.max(a.e-a.s, b.e-b.s);
          if (short <= 2*th && short < long/3) {
            w.ops.splice(i-1, 2, review({ k:'w', s:a.s, e:b.e }, Math.min(a.confidence, b.confidence)));
          }
        }
      }
      // On reverse prints the two outlines of an exterior wall have a
      // darker channel between them. A bright sash fills that channel
      // for a short run, with the same hollow wall on either side.
      if (ink.dark && th >= 8) for (const s of S) {
        const L = Math.floor(segLen(s)), [u, v] = dirOf(s);
        if (L < 10 * th) continue;
        const profile = [];
        for (let i = 0; i < L; i++) {
          const light = d => {
            const x = Math.round(s.a[0] + u*i - v*d), y = Math.round(s.a[1] + v*i + u*d);
            if (x < 0 || y < 0 || x >= W || y >= H) return 0;
            const j = (y*W+x)*4;
            return img.data[j]*0.3 + img.data[j+1]*0.59 + img.data[j+2]*0.11;
          };
          let trough = 0;
          for (let d = -2; d <= 2; d++) trough = Math.max(trough,
            Math.min(light(d-th*0.4), light(d+th*0.4)) - light(d));
          profile.push(trough);
        }
        for (let i = 0; i < L; i++) {
          if (profile[i] > 15) continue;
          let end = i;
          while (end+1 < L && profile[end+1] <= 15) end++;
          const jamb = j => j >= 0 && j+th <= L && profile.slice(j,j+th).filter(v => v > 20).length > th*0.6;
          if (end-i > th*3 && end-i < th*14 && jamb(i-th) && jamb(end+1) &&
              [1,-1].some(n => room(s,(i+end)/2,n) === size) &&
              !s.ops.some(o => o.s < end+th && o.e > i-th &&
                !(o.k === 'w' && o.doubt && o.e-o.s < (end-i)/2 && o.e > i && o.s < end))) {
            s.ops = s.ops.filter(o => o.e <= i || o.s >= end);
            s.ops.push(review({ s:i, e:end+1, k:'w' }, 0.65));
            s.ops.sort((a,b) => a.s-b.s);
          }
          i = end;
        }
      }
      return {walls:S.map(({a,b,ops}) => ({a,b,ops})),th,style:'solid',axis:ax,ink,wallPix};
    }
    // walls on one line with a gap between them, or a wall that stops short of the next: doors, windows, open ways
    const probe = makeProbe(ink, wallPix, W, H), slack = line ? Math.max(2, Math.round(size * 0.004)) : Math.max(1, Math.round(size * 0.0015)), pt = line ? Math.max(4, size * 0.006) : th;
    // how much of a stretch really has wall in it, and whether a wall runs with the building or at a slant
    const solidOn = (s, p, e) => { const u = dirOf(s); let n = 0; for (let d = Math.max(0, p); d <= e; d++) { const x = Math.round(s.a[0] + u[0] * d), y = Math.round(s.a[1] + u[1] * d); if (x >= 0 && y >= 0 && x < W && y < H && wallPix[y * W + x]) n++; } return n; }, slant = s => Math.min(angDiff(angOf(s), ax), angDiff(angOf(s), ax + 90)) > 3;
    // Openings are found twice on a printed plan: its clearest doors show how well it draws them, and anything far short of that
    // (stair treads, a worktop corner, a shower tray) was never a door.
    const first = S.map(s => ({ a: s.a.slice(), b: s.b.slice() })); let good = 0, clean = false, Q = [], leafless = 0, swings = false, reran = false; const again = () => { if (line || reran) return false; let go = false; if (Q.length >= 4) { const q = Q.slice().sort((a, b) => b - a), m = q[q.length >> 2]; good = m - (wm.style === 'solid' && m >= 0.96 ? 0.03 : 0.14); clean = m > 0.93 && q[q.length - 1] >= good; go = m > 0.93 && q[q.length - 1] < good; }
      if (leafless && Q.filter(q => q >= 0.9).length >= 3) { swings = true; go = true; } /* the drawing shows its doors' swings clearly: a lone line across a gap is glass there */ if (go) { reran = true; clean = false; } return go; };
    let ops, leafs; const limG = size * 0.13, limE = size * 0.3;
    for (;;) {
    ops = new Map(S.map(s => [s, []])); leafs = [];
    // On shaded renderings a continuous coloured frame can run right past
    // a furnishing that resembles a swing. Look along the wall, so a block
    // of coloured flooring beside it cannot supply the frame.
    const colouredFrame = (s, p, e) => {
      const [ux, uy] = dirOf(s), data = img.data;
      for (let offset = -Math.ceil(th * 0.65); offset <= th * 0.65; offset++) {
        let hits = 0;
        for (let i = 1; i <= 20; i++) {
          const t = p + (e - p) * i / 21;
          const x = Math.round(s.a[0] + ux * t - uy * offset), y = Math.round(s.a[1] + uy * t + ux * offset);
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const j = (y * W + x) * 4, r = data[j], g = data[j + 1], b = data[j + 2];
          if ((ink.pale || ink)[y * W + x] && Math.max(r, g, b) - Math.min(r, g, b) >= 60) hits++;
        }
        if (hits >= 14) return true;
      }
      return false;
    };
    // A swing spanning many wall thicknesses needs a clear arc. Otherwise
    // unrelated linework can connect distant walls across open space.
    const swingScore = sw => sw.weakPair ? 0.35 : 0.7 * sw.q + 0.3 * sw.leaf;
    const kindOf = (s, p, e) => {
      const g = e - p, got = g < size * 0.22 && probe.swing(s, p, e, pt, slack, line);
      const sw = got && (line || wallShade || g <= th * 10 || got.q >= 0.85) && (!good || (got.q >= good && got.leaf > 0.6)) ? got : null;
      const tq = line ? null : probe.threshold(s, p, e, th);
      const panes = !line && probe.panes(s, p, e, tq.ww > 0 ? Math.min(th, tq.ww) : th), glazed = panes > 0.72;
      const bare = !line && sw && (sw.pair ? sw.leaf < 0.95 || g < th * 4.2 : g < th * (sw.leaf < 0.4 ? 3.2 : 1.8)) && probe.glass(s, p, e, th) > 0.85; /* a line right across the gap, and no full leaf or no room for one */
      if (wallShade && sw && !line && colouredFrame(s, p, e)) return { k: 'w', confidence: 0.9 };
      if (sw && !bare && (!glazed || (sw.arc > 0.93 && sw.leaf > 0.75))) {
        leafs.push({ s: { a: s.a.slice(), b: s.b.slice() }, p, e, sw }); Q.push(sw.q);
        return Object.assign({ k: 'd', confidence: swingScore(sw) }, sw.pair ? (sw.weakPair ? { pair: 1, weakPair: true } : { pair: 1 }) : { hinge: sw.hinge }, { side: sw.side });
      }
      if (!glazed && !line && !swings && g >= th * 1.5 && g <= th * 9 && tq.f > 0.8 && g >= tq.ww * 1.8) {
        leafless++; return { k: 'd', hinge: 0, side: tq.side, thresholdFit: tq.f };
      }
      const glass = !glazed && !line && probe.glass(s, p, e, th);
      if (glazed || glass > 0.85) {
        if (!line && (g <= th * 1.5 || (g <= th * 3 && bareMax(s, p, e) <= th * 1.5))) return { k: 'x' }; /* lines across a sliver no wider than the wall are the drafting, not a window: close it */
        if (!line && probe.treads(s, p, e, th)) return null; /* a tread of a flight of stairs is no window, and the walls either side of the flight are not one wall */
        const pa = line ? null : probe.pattern(s, p, e, th);
        if (pa && pa.band > 0.85) return { k: 'x' }; /* the wall goes on, only drawn thinner */
        if (pa && g > th * 12 && !pa.mull && pa.inner < 0.3) return { k: 'g' }; /* plain lines along the faces of a gap wider than any window, with no frame, mullion or glass between: a garage door, and nobody can be kept out by it */
        return { k: 'w', confidence: glazed ? panes : glass * 0.75 };
      }
      return g < limG ? { k: 'g' } : null;
    };
    // the part of a gap with no wall in it: a door right beside a corner leaves a stub too short to be found as a wall of its own
    // the longest stretch along the wall's middle with no wall in it
    const bareMax = (s, p, e) => { const u = dirOf(s); let best = 0, r = p; for (let d = p; d <= e + 1; d++) { const x = Math.round(s.a[0] + u[0] * d), y = Math.round(s.a[1] + u[1] * d); if (d > e || (x >= 0 && y >= 0 && x < W && y < H && wallPix[y * W + x])) { best = Math.max(best, d - r); r = d + 1; } } return best; };
    const bares = (s, p, e) => { if (line) return [[p, e]]; const u = dirOf(s), on = d => { const x = Math.round(s.a[0] + u[0] * d), y = Math.round(s.a[1] + u[1] * d); return x >= 0 && y >= 0 && x < W && y < H && wallPix[y * W + x]; }; const o = []; let r = p; for (let d = p; d <= e + 1; d++) if (d > e || on(d)) { if (d - r > th * 0.8) o.push([r, d]); r = d + 1; } return o.length ? o : [[p, e]]; };
    const kindsOf = (s, p, e) => { const o = []; for (const [a, b] of bares(s, p, e)) { const k = kindOf(s, a, b); if (!k) return null; const sub = k.k === 'w' && !line && wallShade ? probe.split(s, a, b, th) : [[a, b]]; /* a window as a whole may be a window and a doorway side by side */ if (sub.length > 1) { for (const [c, d] of sub) { const q = kindOf(s, c, d); if (!q) return null; if (q.k !== 'x') o.push({ s: c, e: d, ...q }); } } else if (k.k !== 'x') o.push({ s: a, e: b, ...k }); } return o; };
    const closed = (s, p, e, not) => !line && S.some(q => { if (q === s || q === not || angDiff(angOf(q), angOf(s)) > 5) return false; const o = [off(q.a, s), off(q.b, s)]; if (Math.max(Math.abs(o[0]), Math.abs(o[1])) > th * 1.6) return false; const lo = Math.min(pos(q.a, s), pos(q.b, s)), hi = Math.max(pos(q.a, s), pos(q.b, s)); return Math.min(hi, e) - Math.max(lo, p) > (e - p) * 0.7; });
    let go = true;
    while (go) { go = false; const C = []; for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const s = segLen(S[i]) >= segLen(S[j]) ? S[i] : S[j], t = s === S[i] ? S[j] : S[i]; if (angDiff(angOf(s), angOf(t)) > 4 || Math.abs(off(t.a, s)) > tol * 1.5 || Math.abs(off(t.b, s)) > tol * 1.5) continue; const L = segLen(s), lo = Math.min(pos(t.a, s), pos(t.b, s)), hi = Math.max(pos(t.a, s), pos(t.b, s)), after = lo > L - 1, g = after ? lo - L : -hi; if ((!after && hi > 1) || g < 1 || g > limE) continue; C.push({ s, t, g, p: after ? L : hi, e: after ? lo : 0, after, lo, hi }); }
      C.sort((a, b) => a.g - b.g);
      for (const c of C) { if (S.some(q => q !== c.s && q !== c.t && angDiff(angOf(q), angOf(c.s)) > 20 && (() => { const x = cross(c.s, q); if (!x) return false; const k = pos(x, c.s), m = pos(x, q); return k > c.p + c.g * 0.12 && k < c.e - c.g * 0.12 && m > -tol && m < segLen(q) + tol; })())) continue;
        if (closed(c.s, c.p, c.e, c.t)) continue; const k = kindsOf(c.s, c.p, c.e); if (!k) continue; const flip = pos(c.t.a, c.s) > pos(c.t.b, c.s), TL = segLen(c.t), u = dirOf(c.s), sh = c.after ? 0 : -c.lo, os = ops.get(c.s).map(o => ({ ...o, s: o.s + sh, e: o.e + sh })), ot = ops.get(c.t).map(o => flip ? { ...o, s: c.lo + sh + TL - o.e, e: c.lo + sh + TL - o.s, hinge: o.hinge === undefined ? undefined : 1 - o.hinge, side: -o.side } : { ...o, s: o.s + c.lo + sh, e: o.e + c.lo + sh });
        const all = [...os, ...ot, ...k.map(o => ({ ...o, s: o.s + sh, e: o.e + sh }))].sort((a, b) => a.s - b.s); if (!c.after) c.s.a = [c.s.a[0] + u[0] * c.lo, c.s.a[1] + u[1] * c.lo]; else c.s.b = [c.s.a[0] + u[0] * c.hi, c.s.a[1] + u[1] * c.hi]; ops.delete(c.t); S.splice(S.indexOf(c.t), 1); ops.set(c.s, all); go = true; break; } }
    // open door leaves and their swings are not walls
    const dropLeaves = () => { if (!line) return;
      S = S.filter(s => !leafs.some(l => { const u = dirOf(l.s), g = l.e - l.p, hp = l.sw.hinge ? l.e : l.p, c = [l.s.a[0] + u[0] * hp, l.s.a[1] + u[1] * hp], D = p => hyp(p[0] - c[0], p[1] - c[1]) / g, m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]; return segLen(s) < g * 1.1 && [s.a, s.b, m].every(p => D(p) > 0.72 && D(p) < 1.18) && angDiff(angOf(s), angOf(l.s)) > 5 && angDiff(angOf(s), angOf(l.s)) < 85; }));
      S = S.filter(s => !leafs.some(l => { const u = dirOf(l.s), hp = l.sw.hinge ? l.e : l.p, g = l.e - l.p, c = [l.s.a[0] + u[0] * hp, l.s.a[1] + u[1] * hp]; if (angDiff(angOf(s), angOf(l.s)) < 60 || segLen(s) > g * 1.4) return false; const d = Math.min(hyp(s.a[0] - c[0], s.a[1] - c[1]), hyp(s.b[0] - c[0], s.b[1] - c[1])); return d < g * 0.3; }) && !arcs.some(a => { const L = segLen(s); if (Math.abs(L - a.r) > a.r * 0.35) return false; const near = (p, q, R) => hyp(p[0] - q[0], p[1] - q[1]) < R, R = a.r * 0.3; return a.e.some(q => (near(s.a, a.c, R) && near(s.b, q, R)) || (near(s.b, a.c, R) && near(s.a, q, R))) && (free(s, 'a', R0) || free(s, 'b', R0)); }));
    };
    dropLeaves();
    // A blueprint draws an open door's leaf like a little wall, and the thinner walls taken in above take it in too: a piece made of those,
    // standing out from a door's hinge no longer than its leaf, is the leaf. Done before walls are stretched to meet, so none reaches one.
    if (!line && wm.thin) { const fromThin = s => { const u = dirOf(s), L = segLen(s); let t = 0, k = 0; for (let d = 0; d <= L; d += 2) { const x = s.a[0] + u[0] * d, y = s.a[1] + u[1] * d; let st = false, tn = false; for (let o = -2; o <= 2; o++) { const X = Math.round(x - u[1] * o), Y = Math.round(y + u[0] * o); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const i = Y * W + X; if (wm.thin[i]) tn = true; else if (mask[i]) st = true; } if (st || tn) { t++; if (!st) k++; } } return t > 0 && k >= t * 0.7; };
      S = S.filter(s => !(leafs.some(l => { const u = dirOf(l.s), hp = l.sw.hinge ? l.e : l.p, g = l.e - l.p, c = [l.s.a[0] + u[0] * hp, l.s.a[1] + u[1] * hp]; return angDiff(angOf(s), angOf(l.s)) >= 60 && segLen(s) <= g * 1.4 && Math.min(hyp(s.a[0] - c[0], s.a[1] - c[1]), hyp(s.b[0] - c[0], s.b[1] - c[1])) < g * 0.3; }) && fromThin(s)));
      // A leaf drawn open part way stands out at a slant from one side of a doorway, no longer than the doorway is wide, with its far end over
      // the doorway joined to nothing but another such leaf: a folding door draws two that meet in a point.
      const jambs = S.flatMap(t => { const u = dirOf(t); return ops.get(t).filter(q => q.k !== 'w').flatMap(q => [q.s, q.e].map(d => ({ t, q, c: [t.a[0] + u[0] * d, t.a[1] + u[1] * d] }))); });
      const tip = s => { if (!slant(s) || !fromThin(s)) return null; for (const j of jambs) { const A = angDiff(angOf(s), angOf(j.t)); if (j.t === s || A < 15 || A > 75 || segLen(s) > j.q.e - j.q.s + th) continue; for (const [h, f] of [['a', 'b'], ['b', 'a']]) { const k = pos(s[f], j.t); if (hyp(s[h][0] - j.c[0], s[h][1] - j.c[1]) < th * 1.2 && k > j.q.s - th / 2 && k < j.q.e + th / 2) return f; } } return null; };
      const ajar = new Map(); for (const s of S) { const f = tip(s); if (f) ajar.set(s, f); }
      S = S.filter(s => !ajar.has(s) || S.some(t => { const p = s[ajar.get(s)]; return t !== s && !ajar.has(t) && Math.abs(off(p, t)) < R0 && pos(p, t) > -R0 && pos(p, t) < segLen(t) + R0; })); }
    // a gap between a wall's end and the wall it points at
    for (const s of S) for (const end of ['a', 'b']) { const loose = free(s, end, R0 * 1.3); let best = null; // at a corner only a door's swing counts
      for (const t of S) { if (t === s) continue; const x = cross(s, t); if (!x) continue; const m = pos(x, t), k = pos(x, s), g = end === 'a' ? -k : k - segLen(s); const ov = line ? tol : th * 1.3; if (m < -ov || m > segLen(t) + ov || g < (loose ? 1 : th * 1.5) || g > limE || (best && g > best.g)) continue; best = { g, x }; } if (!best) continue;
      const L = segLen(s), half = line ? 0 : th / 2; const p = end === 'a' ? -best.g + half : L, e = end === 'a' ? 0 : L + best.g - half; if (loose && e - p < th * 0.8) { s[end] = best.x; if (end === 'a') ops.set(s, ops.get(s).map(o => ({ ...o, s: o.s + best.g, e: o.e + best.g }))); continue; } if (closed(s, p, e)) continue; const k = kindsOf(s, p, e), glazed = () => probe.glazing(s, p, e, th, end === 'a' ? 1 : -1) > 0.9; if (k && !line && slant(s) && solidOn(s, 0, L) < (e - p) * 1.3 && !(k.every(o => o.k === 'w') && glazed())) continue; /* a short piece at a slant reaching across a gap is a scrap of lettering or a door's leaf, unless glass fills the wall's thickness there */ if (!k || (!line && best.g > size * 0.09 && k.some(o => o.k === 'g')) || ((!loose || wm.style === 'double') && (!k.length || !k.every(o => o.k === 'd')) && !(wm.style !== 'double' && k.length && k.every(o => o.k === 'w') && probe.glazing(s, p, e, th, end === 'a' ? 1 : -1) > 0.9))) continue; /* at a corner only a door's swing, or glazing all the way, counts */ const sh = end === 'a' ? best.g : 0; const o = ops.get(s).map(q => ({ ...q, s: q.s + sh, e: q.e + sh })); for (const q of k) o.push({ ...q, s: q.s + sh, e: q.e + sh }); s[end] = best.x; ops.set(s, o.sort((a, b) => a.s - b.s)); }
    // thick walls thin down to lines that stop short of their ends: measure each opening on the drawing itself
    if (!line) for (const s of S) { const u = dirOf(s), on = d => { const x = Math.round(s.a[0] + u[0] * d), y = Math.round(s.a[1] + u[1] * d); return x >= 0 && y >= 0 && x < W && y < H && wallPix[y * W + x]; }; for (const o of ops.get(s)) { const m = (o.s + o.e) / 2; let a = m, b = m; while (a > o.s - th && !on(a)) a--; while (b < o.e + th && !on(b)) b++; if (b - a > th * 0.7) { o.s = Math.max(0, a); o.e = Math.min(segLen(s), b); } } }
    dropLeaves();
    // window boxes noted earlier
    for (const m of marks) { const c = [(m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2], l = Math.max(m.x1 - m.x0, m.y1 - m.y0), a = m.x1 - m.x0 > m.y1 - m.y0 ? 0 : 90; for (const s of S) { if (angDiff(angOf(s), a) > 15 || Math.abs(off(c, s)) > size * 0.014) continue; const k = pos(c, s), L = segLen(s); if (k < l / 2 - 4 || k > L - l / 2 + 4) continue; const o = ops.get(s); const j = o.find(q => q.k === 'w' && q.s < k + l / 2 + size * 0.02 && q.e > k - l / 2 - size * 0.02); if (j) { j.s = Math.max(0, Math.min(j.s, k - l / 2)); j.e = Math.min(L, Math.max(j.e, k + l / 2)); break; } if (o.some(q => q.s < k + l / 2 && q.e > k - l / 2)) break; o.push({ s: Math.max(0, k - l / 2), e: Math.min(L, k + l / 2), k: 'w' }); o.sort((p, q) => p.s - q.s); break; } }
    // hollow walls: a window shows as extra lines between the two faces
    if (wm.style === 'double') for (const s of S) {
      const L = segLen(s), u = dirOf(s), o = ops.get(s), at = (d, k) => !!ink[Math.round(s.a[1] + u[1] * d + u[0] * k) * W + Math.round(s.a[0] + u[0] * d - u[1] * k)];
      // "between" comes from this wall's own two faces: an inner wall is often much thinner than the outer ones th was measured on
      const gaps = [], mids = [], reach = Math.ceil(th * 0.75); for (let d = 0; d <= L; d += 2) { const runs = []; for (let k = -reach, from = null; k <= reach + 1; k++) { const v = k <= reach && at(d, k); if (v && from === null) from = k; if (!v && from !== null) { runs.push([from, k - 1]); from = null; } } if (runs.length === 2) { gaps.push(runs[1][0] - runs[0][1] - 1); mids.push((runs[0][1] + runs[1][0]) / 2); } }
      const median = a => a.slice().sort((p, q) => p - q)[a.length >> 1], full = Math.max(1, Math.floor(th * 0.22)), faced = gaps.length > 4, R = faced ? Math.max(0, Math.min(full, Math.floor(median(gaps) / 2) - 1)) : full, c = faced ? Math.round(median(mids)) : 0; let run = -1, miss = 0;
      for (let d = 0; d <= L + 1; d++) { let on = false; if (d <= L) for (let k = c - R; k <= c + R && !on; k++) on = at(d, k);
        if (on) { if (run < 0) run = d; miss = 0; } else if (run >= 0 && ++miss > 3) { const e = d - miss; if (e - run > Math.max(th * 1.8, size * 0.025) && e - run < size * 0.3 && !o.some(q => q.s < e && q.e > run)) o.push({ s: run, e, k: 'w' }); run = -1; miss = 0; } } o.sort((p, q) => p.s - q.s); }
    // benches, sofas and worktops drawn with two close lines: inside the building, "glazed" for most of their length or joined to nothing at one end
    if (wm.style === 'double') { const X = S.flatMap(s => [s.a[0], s.b[0]]), Y = S.flatMap(s => [s.a[1], s.b[1]]), B = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)], rim = p => Math.min(Math.abs(p[0] - B[0]), Math.abs(p[0] - B[1]), Math.abs(p[1] - B[2]), Math.abs(p[1] - B[3])) < th * 1.6, mid = s => [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
      for (let go2 = true; go2;) { go2 = false; for (const s of S) { const L = segLen(s), o = ops.get(s), gl = o.reduce((n, q) => n + (q.k === 'w' ? q.e - q.s : 0), 0), loose = ['a', 'b'].filter(e => free(s, e, R0 * 1.6)).length; if (rim(mid(s)) && L > size * 0.05) continue; if (gl > L * 0.45 || (loose && L < size * 0.065 && !o.some(q => q.k === 'd')) || (loose === 2 && L < size * 0.12)) { S.splice(S.indexOf(s), 1); ops.delete(s); go2 = true; break; } } } }
    // mostly gap and little wall: a stray mark stretched until it met something
    if (!line) S = S.filter(s => { const L = segLen(s), gap = ops.get(s).reduce((n, o) => n + (o.k === 'w' ? 0 : o.e - o.s), 0), n = solidOn(s, 0, L); return n > gap * (slant(s) ? 1.2 : 0.22) && !(slant(s) && L < th * 4 && (free(s, 'a', R0) || free(s, 'b', R0))); });
    // A door whose wall is only a stub, too short to be found: from every wall end and corner, look across to the next wall for a clear swing.
    // A single arc with no supporting wall is easy to find in dense symbols.
    // Require a clean arc or independent swings at both jambs.
    const stubDoors = () => { const add = [], seen = [];
      for (const s of S) for (const end of ['a', 'b']) { const loose = free(s, end, R0 * 1.3), u = dirOf(s), q = end === 'a' ? 1 : -1; if (segLen(s) < th * 3) continue; let best = null;
        for (const [vx, vy] of [[-u[1], u[0]], [u[1], -u[0]], [Math.cos(ax * D2R), Math.sin(ax * D2R)], [-Math.cos(ax * D2R), -Math.sin(ax * D2R)], [-Math.sin(ax * D2R), Math.cos(ax * D2R)], [Math.sin(ax * D2R), -Math.cos(ax * D2R)]]) for (const back of loose ? [0, th * 0.5, th, -th * 0.5] : [0]) {
          const a = [s[end][0] + u[0] * back * q, s[end][1] + u[1] * back * q], w = { a, b: [a[0] + vx * limG, a[1] + vy * limG] }; let to = 0; for (const t of S) { if (t === s) continue; const x = cross(w, t); if (!x) continue; const m = pos(x, t), k = pos(x, w); if (m < -th || m > segLen(t) + th || k < th * 3 || k > limG || (to && k > to)) continue; to = k; } if (!to || seen.some(k => hyp(k[0] - a[0], k[1] - a[1]) < th && k[2] * vx + k[3] * vy > 0.99)) continue;
          // a stub's own wall can come out short, so the gap looks wider than the door: also try it a wall's thickness in from either end
          w.b = [a[0] + vx * to, a[1] + vy * to]; for (const [p0, e0] of bares(w, th / 2, to - th / 2)) for (const [p, e] of [[p0, e0], [p0, e0 - th], [p0 + th, e0]]) { if (e - p < th * 2.5 || solidOn(w, p + th * 0.6, e - th * 0.6) > (e - p) * 0.12) continue; const sw = probe.swing(w, p, e, pt, slack, line); if (sw && sw.q >= good - 0.02 && (sw.pair || sw.q >= 0.92) && sw.arc > 0.86 && sw.leaf > 0.75 && !(best && best.sw.q >= sw.q)) best = { w, p, e, sw, s, end, loose, v: [vx, vy] }; } }
        if (!best || closed(best.w, best.p, best.e) || add.some(o => Math.abs(off(best.w.a, o.w)) < th * 2 && Math.abs(off(best.w.b, o.w)) < th * 2)) continue; add.push(best); seen.push([...best.w.a, ...best.v]); }
      for (const o of add) { S.push(o.w); ops.set(o.w, [Object.assign({ s: o.p, e: o.e, k: 'd', confidence: swingScore(o.sw) }, o.sw.pair ? { pair: 1 } : { hinge: o.sw.hinge }, { side: o.sw.side })]); if (o.loose) o.s[o.end] = o.w.a.slice(); } };
    if (good) stubDoors();
    if (!again()) { if (clean) stubDoors(); break; } // a clean drawing needs no second pass, but its stubs still need looking at
    S = first;
    }
    // glass corners and bay windows drawn with thin lines only: the outside wall goes on along them, so nobody walks out through a gap
    if (wm.style === 'solid') { const inky = (x, y, r) => { x = Math.round(x); y = Math.round(y); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (x + a >= 0 && y + b >= 0 && x + a < W && y + b < H && ink[(y + b) * W + x + a]) return true; return false; };
      const outer = w => { const L = segLen(w), a = [0.3, 0.7].map(k => room(w, L * k, 1)), b = [0.3, 0.7].map(k => room(w, L * k, -1)), out = v => v.every(d => d >= size), inn = v => v.some(d => d < size); return (out(a) && inn(b)) || (out(b) && inn(a)); }, glaze = (a, b) => { const w = { a, b }, L = segLen(w); if (L < th * 2.5 || !outer(w)) return false; S.push(w); ops.set(w, [{ s: th * 0.6, e: L - th * 0.6, k: 'w' }]); return true; };
      const ends = () => S.flatMap(s => ['a', 'b'].filter(e => free(s, e, R0 * 1.3)).map(e => ({ s, e, p: s[e], u: (([x, y]) => e === 'a' ? [-x, -y] : [x, y])(dirOf(s)) })));
      for (const n of ends()) { let far = 0, miss = 0; for (let d = th * 0.5; d < size * 0.3 && miss < 4; d++) if (inky(n.p[0] + n.u[0] * d, n.p[1] + n.u[1] * d, 1)) { far = d; miss = 0; } else miss++; if (far > th * 2.5 && solidOn({ a: n.p, b: [n.p[0] + n.u[0] * far, n.p[1] + n.u[1] * far] }, th, far) < far * 0.4) glaze(n.p.slice(), [n.p[0] + n.u[0] * far, n.p[1] + n.u[1] * far]); }
      const E = ends(), C = []; for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const a = E[i].p, b = E[j].p, D = hyp(a[0] - b[0], a[1] - b[1]); if (E[i].s === E[j].s || D > size * 0.09) continue; const v = [(b[0] - a[0]) / D, (b[1] - a[1]) / D]; let hit = 0, n = 0; for (let k = 0.1; k < 0.95; k += 0.05) { n++; let on = false; for (let o = -D * 0.22; o <= D * 0.22 && !on; o++) on = inky(a[0] + v[0] * D * k - v[1] * o, a[1] + v[1] * D * k + v[0] * o, 0); if (on) hit++; } if (D < th * 3 || hit > n * 0.85) C.push({ i, j, D }); }
      const used = new Set(); for (const c of C.sort((p, q) => p.D - q.D)) { if (used.has(c.i) || used.has(c.j)) continue; const a = E[c.i].p, b = E[c.j].p; if (c.D < th * 3) { b[0] = a[0]; b[1] = a[1]; used.add(c.i).add(c.j); } else if (glaze(a.slice(), b.slice())) used.add(c.i).add(c.j); } }
    // If the room segmentation was unreliable, keep the ink geometry. Use
    // only continuous symbol evidence over an existing gap. On plans with
    // swings, an empty doorway without an arc can be an open passage.
    if (wm.hints && !line) for (const w of S) {
      const [u,v] = dirOf(w);
      for (const o of ops.get(w) || []) {
        if (o.k !== 'g') continue;
        let glass = 0, door = 0;
        for (let d = o.s; d < o.e; d++) {
          const x = Math.round(w.a[0]+u*d), y = Math.round(w.a[1]+v*d);
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const c = wm.hints[y*W+x];
          if (c === 1) glass++;
          if (c === 2) door++;
        }
        const span = o.e-o.s, mid = (o.s+o.e)/2;
        if (glass > span*0.8 && (room(w,mid,1) === size || room(w,mid,-1) === size)) {
          Object.assign(o, {k:'w', confidence:0.7});
        } else if (door > span*0.8 && leafless >= 3 && leafless * 2 >= Q.length && span >= th*1.6 && span <= th*9) {
          Object.assign(o, {k:'d', inferred:true, hinge:0, side:probe.threshold(w,o.s,o.e,th).side, confidence:0.5});
        }
      }
    }
    for (const s of S) ops.set(s, ops.get(s).filter(o => clearance(s,o)));
    // a door hardly wider than the wall is a scrap of lettering or a junction, not a door: real doors are several wall thicknesses wide
    if (!line) for (const s of S) ops.set(s, (ops.get(s) || []).filter(o => o.k !== 'd' || o.e - o.s >= th * 1.6));
    if (!line) S = unwall(S, ops, { img, W, H, th, shade: wallShade });
    // The corner or T where two thick walls meet can thin to a short stroke at a slant from one wall's end to the other wall, as at the darker
    // spot where a printed blueprint's hollow walls meet. That stroke is the corner itself: drop it and carry the walls that stop short on to
    // where they cross. A short slanting wall between walls that do not cross beside it, as a bay's side between two parallel walls, stays.
    // Done last, so doors and windows are found just as before.
    if (!line) { const bit = s => segLen(s) < th * 1.8 && !(ops.get(s) || []).length && Math.min(angDiff(angOf(s), ax), angDiff(angOf(s), ax + 90)) > 12, at = (p, t) => Math.abs(off(p, t)) < R0 && pos(p, t) > -R0 && pos(p, t) < segLen(t) + R0;
      for (let go = true; go;) { go = false; for (const s of S.filter(bit).sort((p, q) => segLen(p) - segLen(q))) { const L = segLen(s), J = S.filter(t => t !== s && !bit(t) && angDiff(angOf(t), angOf(s)) > 15 && (at(s.a, t) || at(s.b, t))); let best = null;
        for (const t of J) for (const v of J) { if (!((at(s.a, t) && at(s.b, v)) || (at(s.b, t) && at(s.a, v)))) continue; if (t === v) { best = best || { t, v, d: L }; continue; } /* lying within one wall's thickness */ if (angDiff(angOf(t), angOf(v)) < 30) continue; const x = cross(t, v), d = x && hyp(x[0] - (s.a[0] + s.b[0]) / 2, x[1] - (s.a[1] + s.b[1]) / 2); if (x && d < L + R0 && (!best || !best.x || d < best.d)) best = { t, v, x, d }; }
        if (!best) continue; if (best.x) for (const t of [best.t, best.v]) { const k = pos(best.x, t), e = k < 0 ? 'a' : k > segLen(t) ? 'b' : null; /* only ever lengthened: a wall that runs on past the corner meets another wall there */ if (!e || hyp(t[e][0] - best.x[0], t[e][1] - best.x[1]) >= L + R0) continue; t[e] = best.x.slice(); if (e === 'a') ops.set(t, (ops.get(t) || []).map(o => ({ ...o, s: o.s - k, e: o.e - k }))); } // openings are measured from the wall's start
        S.splice(S.indexOf(s), 1); ops.delete(s); go = true; break; } } }
    // A bright wall edge on a reverse print can look like a leaf against
    // a nearby curve. Check the middle of the passage, avoiding thresholds
    // on its outer faces and ignoring the jambs at either end.
    if (ink.dark && !line) for (const s of S) {
      const [ux, uy] = dirOf(s);
      ops.set(s, (ops.get(s) || []).filter(o => {
        if (o.k !== 'd') return true;
        for (let v = -1; v <= 1; v++) {
          let hits = 0;
          for (let k = 0; k < 20; k++) {
            const t = o.s + (o.e - o.s) * (0.12 + k * 0.04);
            const x = Math.round(s.a[0] + ux * t - uy * v), y = Math.round(s.a[1] + uy * t + ux * v);
            if (ink[y * W + x]) hits++;
          }
          if (hits >= 18) return false;
        }
        return true;
      }));
    }
    // Leave landings and doubtful pairs open only after testing for a
    // solid threshold. A continuous wall must not become a passage.
    if (!line) for (const s of S) for (const o of ops.get(s) || []) {
      if (o.k === 'd' && (o.weakPair || (!o.pair && probe.treads(s, o.s, o.e, th, o.side)))) {
        o.k = 'g'; delete o.side; delete o.hinge; delete o.pair; delete o.weakPair;
      }
    }
    // Drawings side by side on one sheet: a wall never runs on across the paper between them. An opening that spans the gutter
    // between two drawings, with its two ends in different ones, is that paper: the wall stops either side of it.
    const clear = (s, t, R) => { const u = dirOf(s), c = [s.a[0] + u[0] * t, s.a[1] + u[1] * t]; for (const g of [1, -1]) for (let d = th + 2; d < R; d++) { const x = Math.round(c[0] - u[1] * d * g), y = Math.round(c[1] + u[0] * d * g); if (x < 0 || y < 0 || x >= W || y >= H) break; if (pen[y * W + x]) return false; } return true; };
    if (S.some(s => (ops.get(s) || []).some(o => { for (let t = o.s; t <= o.e; t += 2) if (clear(s, t, size * 0.08)) return true; return false; }))) { const D = drawings(ink, W, H, pen).map(q => q.in); if (D.length >= 2) {
      const box = p => D.findIndex(q => p[0] >= q.x0 && p[0] <= q.x1 && p[1] >= q.y0 && p[1] <= q.y1), T = [];
      for (const s of S) {
        const O = (ops.get(s) || []).slice().sort((p, q) => p.s - q.s), u = dirOf(s), at = t => [s.a[0] + u[0] * t, s.a[1] + u[1] * t];
        // the paper between them: any line across the wall there, from end to end of the two drawings, meets no ink
        const gut = O.find(o => { const i = box(at(o.s)), j = box(at(o.e)); if (i < 0 || j < 0 || i === j) return false; const out = []; for (let t = o.s; t <= o.e; t += 1) if (box(at(t)) < 0) out.push(t); if (!out.length) return false;
          const v = Math.abs(u[0]) > Math.abs(u[1]), lo = Math.min(D[i][v ? 'y0' : 'x0'], D[j][v ? 'y0' : 'x0']), hi = Math.max(D[i][v ? 'y1' : 'x1'], D[j][v ? 'y1' : 'x1']);
          return out.every(t => { const c = at(t); let n = 0; for (let k = Math.round(lo); k <= hi; k++) { const x = v ? Math.round(c[0]) : k, y = v ? k : Math.round(c[1]); if (x >= 0 && y >= 0 && x < W && y < H && pen[y * W + x]) n++; } return n <= (hi - lo) * 0.01 + 3; }); });
        if (!gut) { T.push(s); continue; }
        // each side ends at the drawing's own corner, where the opening may have begun a little short of it
        const reach = Math.max(th * 3, 6), end = (t0, dir) => { let best = t0; for (const t of S) { if (t === s || angDiff(angOf(t), angOf(s)) < 60) continue; const X = cross(s, t); if (!X) continue; const k = pos(X, s), q = pos(X, t); if (q < -reach || q > segLen(t) + reach || (k - t0) * dir < 0 || Math.abs(k - t0) > reach) continue; if (Math.abs(k - t0) > Math.abs(best - t0) || best === t0) best = k; } return best; };
        const A = { ...s, a: s.a, b: at(end(gut.s, 1)) }, B = { ...s, a: at(end(gut.e, -1)), b: s.b }; ops.delete(s);
        ops.set(A, O.filter(o => o.e <= gut.s)); ops.set(B, O.filter(o => o.s >= gut.e).map(o => ({ ...o, s: o.s - gut.e, e: o.e - gut.e }))); T.push(A, B);
      }
      S = T.filter(s => segLen(s) >= 2);
    } }
    S = tidy(S, ops, { size, th, line, R0, W, H });
    // Low resolution reverse prints can merge a sash with the wall during
    // thickening. Look back at the unfilled ink for a narrow dark channel
    // between bright rails, bounded by solid wall at both jambs.
    if (ink.dark && !line && th >= 5) for (const s of S) {
      const L = Math.floor(segLen(s)), [ux, uy] = dirOf(s);
      if (L < th * 6) continue;
      const profile = new Uint8Array(L), openings = ops.get(s) || [];
      for (let i = 0; i < L; i++) {
        let left = 0, gap = 0, right = 0;
        for (let j = -Math.round(th); j <= th; j++) {
          const x = Math.round(s.a[0] + ux*i - uy*j), y = Math.round(s.a[1] + uy*i + ux*j);
          if (x >= 0 && y >= 0 && x < W && y < H && ink.pale[y*W+x]) {
            if (!gap) left++;
            else if (++right >= th*0.2 && gap >= th*0.18 && gap <= th*0.65 &&
              Math.abs(j-right-gap/2) < th*0.65 && left >= th*0.2) profile[i] = 1;
          } else if (left && !right) gap++;
        }
        if (!profile[i] && left >= th*0.85) profile[i] = 2;
      }
      for (let i = 0; i < L; i++) {
        if (profile[i] !== 1) continue;
        let end = i, hits = 1;
        for (let t = i+1; t < L && t-end <= th; t++) if (profile[t] === 1) { end = t; hits++; }
        const jamb = j => j >= 0 && j+th <= L && profile.slice(j,j+th).filter(v => v === 2).length > th*0.65;
        if (end-i > th*5 && hits > (end-i)*0.7 && jamb(i-th) && jamb(end+1) &&
          !openings.some(o => o.s < end+th && o.e > i-th)) openings.push({ s:i, e:end, k:'w', confidence: hits/(end-i+1) });
        i = end;
      }
      openings.sort((a,b) => a.s-b.s);
    }
    // On shaded plans isolate dark furniture outlines from the floor finish.
    if (wallShade) {
      const dark = new Uint8Array(W * H), d = img.data;
      for (let i = 0; i < dark.length; i++) {
        const j = i * 4;
        if (ink[i] && d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11 < wallShade * 0.75) dark[i] = 1;
      }
      ink.rendered = dark;
    }
    for (const w of S) for (const o of ops.get(w) || []) {
      // Bare gaps and reconstructed frames lack a complete symbol. In
      // single-line sketches the same strokes can also be furniture.
      let score = o.k === 'g' ? 0.3 : o.confidence ?? 0.6;
      if (o.thresholdFit !== undefined) {
        // Repeated continuous thresholds are stronger evidence than one
        // isolated line, but give no direct evidence of the hinge.
        if (o.k === 'd') score = o.thresholdFit * (leafless >= 3 ? 0.95 : 0.65);
        delete o.thresholdFit;
      }
      if (o.k === 'w' && score >= 0.7 && score < 0.85 && o.e - o.s >= th * 3) {
        const mid = (o.s + o.e) / 2;
        if ((room(w, mid, 1) === size) !== (room(w, mid, -1) === size)) score += 0.15;
      }
      review(o, line ? score * 0.75 : score);
    }
    const walls = S.map(s => ({ a: s.a, b: s.b, ops: ops.get(s) || [] }));
    const result = { walls, th: line ? 0 : th, style: wm.style, axis: ax, ink, wallPix };
    if (!wm.model || line) return result;
    const labels = symbols(wm.hints,W,H,th);
    const count = walls.reduce((sum,w) => sum + w.ops.filter(o => o.k !== 'g').length, 0);
    if (count < labels.length/2) return result;
    result.roomHints = wm.model.room;
    if (!labels.length) return result;
    // A swing with neither a wall nor a door under it is often furniture.
    // Keep the ink gap open, but don't put a moving leaf across it.
    for (const w of S) {
      w.ops = ops.get(w);
      const [u,v] = dirOf(w);
      for (const o of w.ops) {
        if (o.k !== 'd') continue;
        let support = 0;
        for (let d = o.s; d < o.e; d++) {
          const i = Math.round(w.a[1]+v*d)*W + Math.round(w.a[0]+u*d);
          if (wm.model.room[i] === 2 || wm.hints[i] === 2) support++;
        }
        if (support < (o.e-o.s)*0.25) {
          o.k = 'g';
          delete o.hinge; delete o.side; delete o.pair;
          review(o,0.3);
        }
      }
    }
    attachSymbols(S, labels, ink, wallPix, W, H, th, clearance, true);
    return result;
  }

  // Walls that are not, on a plan whose walls are all one grey (shade). A "wall" that is nearly all window or open way, with slivers of
  // solid between, is a worktop or a plot line stitched together: such plans draw their glazing between grey piers. And a "wall" with
  // hardly any of that grey along its solid parts is furniture, as is a short grey piece standing alone in a room. So is one whose grey
  // is shading: a bed's sheet or a cushion shaded from dark to light passes through the walls' grey, but a drawn wall is one flat grey.
  function unwall(S, ops, { img, W, H, th, shade }) {
    // joined: meeting another wall at an angle, or end to end. A piece running along a wall close by is not joined to it.
    const near = (p, t, r) => Math.abs(off(p, t)) < r && pos(p, t) > -r && pos(p, t) < segLen(t) + r, ends = (s, t) => [s.a, s.b].some(p => [t.a, t.b].some(q => hyp(p[0] - q[0], p[1] - q[1]) < th * 1.5));
    const alone = s => !S.some(t => t !== s && (ends(s, t) || (angDiff(angOf(s), angOf(t)) > 20 && ([s.a, s.b].some(p => near(p, t, th)) || [t.a, t.b].some(p => near(p, s, th))))));
    const d = img.data, lum = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return -1; const j = (y * W + x) * 4, r = d[j], g = d[j + 1], b = d[j + 2]; return Math.max(r, g, b) - Math.min(r, g, b) < 25 ? r * 0.3 + g * 0.59 + b * 0.11 : -1; }; // -1: coloured, or off the picture
    return S.filter(s => { const L = segLen(s), O = ops.get(s) || [], u = dirOf(s), R = Math.round(th / 2) + 3, far = th * 3; let solid = 0, k = 0, soft = 0;
      for (let t = 0; t <= L; t++) { if (O.some(o => t >= o.s && t <= o.e)) continue; solid++; if (!shade) continue; const x = s.a[0] + u[0] * t, y = s.a[1] + u[1] * t, at = q => lum(x - u[1] * q, y + u[0] * q), gr = q => Math.abs(at(q) - shade) <= 14; let n = 0, c = null; for (let q = -R; q <= R; q++) if (gr(q)) { n++; if (c === null || Math.abs(q) < Math.abs(c)) c = q; } if (n < 3) continue; k++;
        // where the grey band across here stops: a drawn wall stops at a step, its outline or the floor; shading goes on fading, paler or
        // darker, a little further from the grey at every step. A flat floor of a near grey, or a speckled wall, doesn't keep going so.
        let lo = c, hi = c; while (hi - c < far && gr(hi + 1)) hi++; while (c - lo < far && gr(lo - 1)) lo--;
        const fades = (e, v) => { const q = [1, 2, 3].map(j => Math.abs(at(e + v * j) - shade)); return q[2] <= 30 && q[1] >= q[0] && q[2] >= q[1] && q[2] >= q[0] + 2; }; if ((hi - c < far && fades(hi, 1)) || (c - lo < far && fades(lo, -1))) soft++; }
      if (shade && O.length && O.every(o => o.k !== 'd') && solid < th * 2.5 && solid < (L + 1) * 0.2) return false; // a black-walled plan draws a bay window or a glazed corner so
      if (shade && !O.length && L < th * 4 && alone(s)) return false;
      return !shade || !solid || (k >= solid * 0.3 && soft < k * 0.5); });
  }
  // keep the building; drop the sheet border, dimension lines outside it and furniture inside it
  function tidy(S, ops, { size, th, line, R0, W, H }) {
    const touch = (s, t, R) => ['a', 'b'].some(e => Math.abs(off(s[e], t)) < R && pos(s[e], t) > -R && pos(s[e], t) < segLen(t) + R) || ['a', 'b'].some(e => Math.abs(off(t[e], s)) < R && pos(t[e], s) > -R && pos(t[e], s) < segLen(s) + R);
    const crossIn = (s, t) => { const x = cross(s, t); return !!x && pos(x, s) > -1 && pos(x, s) < segLen(s) + 1 && pos(x, t) > -1 && pos(x, t) < segLen(t) + 1; };
    const group = L => { const id = L.map((_, i) => i), f = i => id[i] === i ? i : (id[i] = f(id[i])); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (touch(L[i], L[j], R0 * 1.5) || crossIn(L[i], L[j])) id[f(i)] = f(j); const m = new Map(); L.forEach((s, i) => { const k = f(i); if (!m.has(k)) m.set(k, []); m.get(k).push(s); }); return [...m.values()].map(w => { const xs = w.flatMap(s => [s.a[0], s.b[0]]), ys = w.flatMap(s => [s.a[1], s.b[1]]); return { w, len: w.reduce((n, s) => n + segLen(s), 0), x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }); };
    let G = group(S); const area = g => (g.x1 - g.x0) * (g.y1 - g.y0);
    // a plain box round everything, joined to nothing, with a real plan inside
    G = G.filter(g => !(g.w.length <= 6 && g.w.every(s => !(ops.get(s) || []).length) && G.some(k => k !== g && k.w.length >= 4 && area(k) > area(g) * 0.12 && k.x0 > g.x0 && k.x1 < g.x1 && k.y0 > g.y0 && k.y1 < g.y1) && g.x1 - g.x0 > W * 0.8 && g.y1 - g.y0 > H * 0.8));
    const solid = g => { let L = 0, O = 0; for (const s of g.w) { L += segLen(s); for (const o of ops.get(s) || []) O += o.e - o.s; } return L ? 1 - O / L : 0; };
    if (!G.length) return []; G.sort((a, b) => b.len - a.len); const M = G[0], pad = size * 0.012, doors = g => g.w.some(s => (ops.get(s) || []).some(o => o.k !== 'g'));
    const keep = G.filter(g => { if (g === M) return true; const inside = g.x0 > M.x0 - pad && g.x1 < M.x1 + pad && g.y0 > M.y0 - pad && g.y1 < M.y1 + pad, big = Math.max(g.x1 - g.x0, g.y1 - g.y0); if (!inside && !line && g.w.length >= 2 && big > size * 0.05 && g.w.some(s => segLen(s) > size * 0.03 && M.w.some(t => segLen(t) > size * 0.03 && angDiff(angOf(s), angOf(t)) < 3 && Math.abs(off(s.a, t)) < th && Math.min(...[s.a, s.b].flatMap(p => [t.a, t.b].map(q => hyp(p[0] - q[0], p[1] - q[1])))) < size * 0.14))) return true; if (!inside) return (g.w.length >= 4 && Math.min(g.x1 - g.x0, g.y1 - g.y0) > size * 0.08 && g.len > M.len * 0.12) || (doors(g) && g.w.length >= 2 && solid(g) > 0.4); /* a "wall" that is nearly all window is a dimension line stitched together */ if (g.w.length >= 3 && big < size * 0.17 && !doors(g)) return false; return big > size * (line ? 0.05 : 0.02) || doors(g); });
    const out = keep.flatMap(g => g.w);
    // nothing recognisable: one or two stray strokes are not a building
    return out.length < 3 && !out.some(s => (ops.get(s) || []).length) && M.len < size * 0.5 ? [] : out;
  }

  // ---------- a sheet with several drawings on it ----------
  // Boxes round each separate drawing: floor plans, elevations, sections. One drawing, or none that stand apart, gives an empty list.
  function drawings(ink, W, H, pen) {
    const size = Math.max(W, H), m = pen ? pen.slice() : unlettered(ink, W, H), { lab, list } = parts(m, W, H), frame = new Uint8Array(list.length); for (const p of list) if (p && p.w > W * 0.8 && p.h > H * 0.8 && p.n < p.w * p.h * 0.06) frame[p.id] = 1; for (let i = 0; i < m.length; i++) if (frame[lab[i]]) m[i] = 0;
    const d = dist(m, W, H, 1), r = size * 0.008, fat = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) fat[i] = d[i] <= r ? 1 : 0; let B = parts(fat, W, H).list.slice(1).map(p => ({ x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1 })).filter(p => Math.max(p.x1 - p.x0, p.y1 - p.y0) > size * 0.05);
    const A = q => (q.x1 - q.x0) * (q.y1 - q.y0), lap = (p, q) => Math.max(0, Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0)) * Math.max(0, Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0));
    for (let go = true; go;) { go = false; for (let i = 0; i < B.length && !go; i++) for (let j = i + 1; j < B.length; j++) if (lap(B[i], B[j]) > Math.min(A(B[i]), A(B[j])) * 0.12) { const p = B[i], q = B[j]; B.splice(j, 1); B[i] = { x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1) }; go = true; break; } }
    const top = Math.max(0, ...B.map(A)); B = B.filter(q => A(q) > top * 0.22 && Math.min(q.x1 - q.x0, q.y1 - q.y0) > size * 0.12); if (B.length < 2) return [];
    // room for the measurements round each one, but not into the next
    const pad = size * 0.045; return B.map(q => { const o = { x0: q.x0 - pad, y0: q.y0 - pad, x1: q.x1 + pad, y1: q.y1 + pad, in: q }; for (const t of B) { if (t === q) continue; if (Math.min(q.y1, t.y1) > Math.max(q.y0, t.y0)) { if (t.x0 >= q.x1) o.x1 = Math.min(o.x1, (t.x0 + q.x1) / 2); if (t.x1 <= q.x0) o.x0 = Math.max(o.x0, (t.x1 + q.x0) / 2); } if (Math.min(q.x1, t.x1) > Math.max(q.x0, t.x0)) { if (t.y0 >= q.y1) o.y1 = Math.min(o.y1, (t.y0 + q.y1) / 2); if (t.y1 <= q.y0) o.y0 = Math.max(o.y0, (t.y1 + q.y0) / 2); } } o.x0 = Math.max(0, Math.round(o.x0)); o.y0 = Math.max(0, Math.round(o.y0)); o.x1 = Math.min(W, Math.round(o.x1)); o.y1 = Math.min(H, Math.round(o.y1)); return o; }).sort((a, b) => Math.abs(a.y0 - b.y0) > size * 0.1 ? a.y0 - b.y0 : a.x0 - b.x0);
  }
  // Side views on the sheet, from the drawing alone: an elevation draws its siding, shingles and brick as close rows of fine lines over
  // much of itself, where a floor plan leaves its rooms open. Boxes of the drawings (the whole picture when it holds one) that do so.
  function sideViews(ink, pen, W, H, tw) {
    const pale = ink.pale || ink, T = 16, tx = Math.ceil(W / T), ty = Math.ceil(H / T), C = [new Float32Array(tx * ty), new Float32Array(tx * ty)];
    for (let o = 0; o < 2; o++) { const A = o ? W : H, B = o ? H : W, at = (a, b) => o ? b * W + a : a * W + b; for (let b = 0; b < B; b++) for (let a = 0; a < A;) { if (!pale[at(a, b)]) { a++; continue; } let e = a; while (e < A && pale[at(e, b)]) e++; if (e - a <= tw * 2) { const c = (a + e) >> 1, x = o ? c : b, y = o ? b : c; C[o][((y / T) | 0) * tx + ((x / T) | 0)]++; } a = e; } }
    // a tile crossed by fine lines at least every eight pixels, on average
    const hz = new Uint8Array(tx * ty); for (let i = 0; i < hz.length; i++) if (Math.max(C[0][i], C[1][i]) >= T * 2) hz[i] = 1;
    const D = drawings(ink, W, H, pen), B = D.length ? D : [{ x0: 0, y0: 0, x1: W, y1: H }];
    return B.filter(b => { let n = 0, k = 0; for (let y = Math.floor(b.y0 / T); y < Math.ceil(b.y1 / T); y++) for (let x = Math.floor(b.x0 / T); x < Math.ceil(b.x1 / T); x++) { n++; k += hz[y * tx + x]; } return n && k >= n * 0.1; });
  }
  // What the title near each drawing says it is. level: 0 basement, 1 ground, 2 the one above, and so on; null when it isn't a floor plan
  function titles(boxes, words, size) {
    const near = boxes.map(() => []); for (const w of words) { if (!/[a-z]{3}/i.test(w.text)) continue; const cx = (w.x0 + w.x1) / 2, cy = (w.y0 + w.y1) / 2; let b = -1, bd = size * 0.09; boxes.forEach((q, i) => { const t = q.in || q; if (cx < t.x0 || cx > t.x1) return; const d = cy > t.y1 - size * 0.02 ? Math.max(0, cy - t.y1) : cy < t.y0 ? (t.y0 - cy) * 1.6 : 1e9; if (d < bd) { bd = d; b = i; } }); if (b >= 0) near[b].push(w); }
    return near.map(L => { const t = L.sort((p, q) => Math.abs(p.y0 - q.y0) > (p.y1 - p.y0) * 0.6 ? p.y0 - q.y0 : p.x0 - q.x0).map(w => w.text).join(' ').toLowerCase(), side = /elevation|section|perspective|detail|site plan|roof plan/.test(t), plan = !side && /plan|floor|storey|story|level|layout/.test(t); return { text: t, side, plan, level: !plan ? null : /basement|cellar|lower/.test(t) ? 0 : /second|2nd/.test(t) ? 2 : /third|3rd/.test(t) ? 3 : /fourth|4th/.test(t) ? 4 : /upper/.test(t) ? 2 : 1 + (/first|1st/.test(t) && near.some(k => k !== L && /ground/i.test(k.map(w => w.text).join(' '))) ? 1 : 0) }; });
  }
  // A section or elevation carries heights: numbers that grow steadily up the page. Lengths on a floor plan never do that.
  function sideView(words) {
    const P = []; for (const w of words) { const t = w.text.replace(/[^\d.,+\- ]/g, '').trim(); if (!w.vert && /^[+-]?\d{1,3}[.,]\s?\d{3}$/.test(t)) P.push([parseFloat(t.replace(/\s/g, '').replace(',', '.')), (w.y0 + w.y1) / 2]); } let best = 0;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const [a, y] = P[i], [b, z] = P[j]; if (Math.abs(a - b) < 1 || (a - b) * (z - y) <= 0) continue; const k = (b - a) / (z - y), tol = Math.abs(k) * Math.abs(z - y) * 0.03 + 0.12, L = new Set(P.filter(([v, q]) => Math.abs(a + k * (q - y) - v) < tol).map(q => q[0])); best = Math.max(best, L.size); }
    return best >= 6 && best > new Set(P.map(q => q[0])).size * 0.55;
  }

  // ---------- lettering ----------
  // Small marks standing in a row are lettering. Each row comes back with its box and direction, ready for the text reader.
  function textLines(ink, W, H) {
    const size = Math.max(W, H), { lab, list } = parts(ink, W, H), big = size * 0.05, C = list.slice(1).filter(p => Math.max(p.w, p.h) <= big * 1.6), main = C.filter(p => Math.max(p.w, p.h) >= Math.max(5, size * 0.0045) && p.n > 5), tiny = C.filter(p => !main.includes(p)), out = [];
    const rows = (L, v) => { const [a0, a1, b0, b1, bh] = v ? ['y0', 'y1', 'x0', 'x1', 'w'] : ['x0', 'x1', 'y0', 'y1', 'h'], id = L.map((_, i) => i), f = i => id[i] === i ? i : (id[i] = f(id[i])), S = L.map((p, i) => [p, i]).sort((p, q) => p[0][a0] - q[0][a0]);
      for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const p = S[i][0], q = S[j][0], h = Math.max(p[bh], q[bh]), m = Math.min(p[bh], q[bh]); if (q[a0] - p[a1] > big) break; if (h > big) continue; const ov = Math.min(p[b1], q[b1]) - Math.max(p[b0], q[b0]) + 1; const g = q[a0] - p[a1], link = g <= h * 0.95 || (g < h * 2.3 && tiny.some(t => t[a0] > p[a1] && t[a1] < q[a0] && t[b0] > Math.min(p[b0], q[b0]) - h * 0.3 && t[b1] < Math.max(p[b1], q[b1]) + h * 0.3)); if (ov < m * 0.55 || !link || (h > m * 2.4 && m > 3 && Math.max(p.n, q.n) > Math.min(p.n, q.n) * 9)) continue; id[f(S[i][1])] = f(S[j][1]); }
      const g = new Map(); L.forEach((p, i) => { const k = f(i); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }); return [...g.values()]; };
    const add = (g, v) => { const o = { vert: v, x0: Math.min(...g.map(p => p.x0)), y0: Math.min(...g.map(p => p.y0)), x1: Math.max(...g.map(p => p.x1)), y1: Math.max(...g.map(p => p.y1)), ids: new Set(g.map(p => p.id)) }, h = v ? o.x1 - o.x0 : o.y1 - o.y0, e = h * 0.45; if (h < 5) return; for (const t of tiny) if (t.x0 > o.x0 - e && t.x1 < o.x1 + e && t.y0 > o.y0 - e && t.y1 < o.y1 + e) o.ids.add(t.id); out.push(o); };
    let left = []; for (const g of rows(main, false)) { if (g.length >= 3) add(g, false); else left.push(...g); }
    let rest = []; for (const g of rows(left, true)) { if (g.length >= 3) add(g, true); else rest.push(...g); }
    const pair = []; for (const g of rows(rest, false)) { if (g.length === 2) add(g, false); else pair.push(...g); }
    for (const g of rows(pair, true)) if (g.length === 1 && g[0].w > g[0].h * 1.7 && g[0].w < big) add(g, false); else if (g.length === 2 || (g[0].h > g[0].w * 1.7 && g[0].n > g[0].h * g[0].w * 0.2)) add(g, true);
    return { rows: out, lab };
  }

  // ---------- measurements ----------
  // "12'-6\"", "3.50 m", "3500", "4.2 x 3.6 m", "1:100". Lengths come back in metres (m); plain numbers without a unit in n.
  const UNIT = { mm: 0.001, cm: 0.01, m: 1, ft: 0.3048 };
  function parseMeasure(text) {
    let t = String(text || '').replace(/[’‘′`´°º]/g, "'").replace(/[”“″]/g, '"').replace(/''/g, '"').replace(/[–—]/g, '-').replace(/(\d)[oO](?=\d|\b)/g, '$10').trim();
    let q = /(\d+)\s*\/\s*(\d+)\s*"\s*=\s*1\s*'/.exec(t); if (q) return { ratio: 12 * q[2] / q[1] };
    q = /(?:^|[^\d/.:])1\s*:\s*(\d{2,4})(?![\d:/])/.exec(t); if (q && +q[1] >= 10) return { ratio: +q[1] };
    const one = (v, ft) => {
      v = v.trim().replace(/^[[\]|lI!]\s?(?=\d)/, '1').replace(/^S(?=\s?m\b)/, '5').replace(/^B(?=\s?m\b)/, '8') /* a handwritten 1 often comes back as a bracket */.replace(/^[(~±=]+|[)=.,;]+$/g, '').trim(); let k;
      // beside a length in feet and inches, a run of digits is feet and inches with the marks misread: 12407 is 12'-0" (the dash read as a 4, the inch mark as a 7), 130" is 13'-0"
      if (ft && (k = /^(\d{2})(?:4(\d)7?|(\d)")$/.exec(v))) return { m: +k[1] * 0.3048 + +(k[2] || k[3]) * 0.0254, unit: 'ft' };
      // feet and inches with the marks worn off: 40 -o", 34 . 0", 16 0'. A slashed nought comes back as @, o or Q
      if ((k = /^(\d{1,3})\s*'?(?:\s*[-.]\s*|\s+)([@oOQ]|\d{1,2})\s*["'*]+\.?$/.exec(v)) && !/^\d+\.\d/.test(v) && (/\d/.test(k[2]) ? +k[2] : 0) < 12) return { m: +k[1] * 0.3048 + (/\d/.test(k[2]) ? +k[2] : 0) * 0.0254, unit: 'ft' };
      if ((k = /^(\d{1,3})\s*(?:'|ft\.?|feet|foot)\s*(-?)\s*(?:(\d{1,2})(?!\s*\/))?\s*(?:(\d{1,2})\s*\/\s*(\d{1,2}))?\s*(?:"|'|in\.?|inch(?:es)?)?$/i.exec(v))) { let i = +k[3] || 0; if (i >= 12) { if (k[2] || !/^4\d$/.test(k[3])) return null; i = +k[3][1]; } /* there are never 40 inches: 12'40" is 12'-0" with the dash read as a 4 */ return { m: +k[1] * 0.3048 + (i + (k[4] ? k[4] / k[5] : 0)) * 0.0254, unit: 'ft' }; }
      if ((k = /^(\d{1,3})\s*"\s*-\s*([@oOQ]|\d{1,2})\s*'?$/.exec(v)) && (/\d/.test(k[2]) ? +k[2] : 0) < 12) return { m: +k[1] * 0.3048 + (/\d/.test(k[2]) ? +k[2] : 0) * 0.0254, unit: 'ft' }; // 21"-0: the foot mark read as an inch mark
      if ((k = /^(\d{1,3})\s*(?:"|in\.?|inch(?:es)?)$/i.exec(v))) return { m: k[1] * 0.0254, unit: 'ft', inch: +k[1] };
      if ((k = /^(\d{1,5}(?:[.,]\d{1,3})?)\s*(mm|cm|m|mtrs?|met(?:er|re)s?)\.?$/i.exec(v))) { const u = /^mm$/i.test(k[2]) ? 'mm' : /^cm$/i.test(k[2]) ? 'cm' : 'm'; if (u === 'm' && /^\d{3,4}$/.test(k[1])) return { m: k[1] / 100, unit: u }; /* a lost decimal point: 449 m is 4.49 m */ return { m: parseFloat(k[1].replace(',', '.')) * UNIT[u], unit: u }; }
      if ((k = /^(\d{1,2})\s?-\s?(\d{1,2})$/.exec(v)) && +k[2] < 12 && +k[1] > 2) return { m: +k[1] * 0.3048 + k[2] * 0.0254, unit: 'ft' }; // 12-6: feet and inches with the marks lost
      if ((k = /^(\d{1,3}[.,]\d{1,3}|[1-9]\d{2,4})$/.exec(v))) return { n: parseFloat(k[1].replace(',', '.')), unit: null };
      if ((k = /^(\d{1,2})$/.exec(v))) return { n: +k[1], unit: null, bare: true };
      return null;
    };
    const two = t.split(/\s*[x×X*]\s*/); if (two.length > 2) return null; let a = one(two[0]), b = two.length > 1 ? one(two[1]) : null;
    if (two.length > 1 && !a) { const k = /((?:\d[\d.,'"\s-]*)(?:mm|cm|m|ft|in)?)$/i.exec(two[0]); a = k && one(k[1]); } // "KITCHEN 12' x 10'"
    if (two.length > 1) { const feet = v => v && v.unit === 'ft' && !v.inch, odd = v => !v || v.n >= 100 || v.inch >= 100; if (feet(b) && odd(a)) a = one(two[0], 1) || a; if (feet(a) && odd(b)) b = one(two[1], 1) || b; } // a room is not 12407 feet or 130 inches across
    if (two.length === 1) { if (!a || a.bare) return null; b = null; } else if (!a || !b) return null;
    const L = b ? [a, b] : [a], unit = (L.find(v => v.unit) || {}).unit || null;
    if (unit) { const m = L.map(v => v.m !== undefined ? v.m : v.n * UNIT[unit]); return m.every(v => v > 0) ? { m, unit } : null; }
    return L.every(v => v.n > 0) ? { m: null, n: L.map(v => v.n), unit: null } : null;
  }
  // Every number votes for the scales it could mean, given the lines and walls near it; the scale most of them agree on wins.
  function findScale({ walls, th = 0, words = [], width: W, height: H, ink, wallPix, pagePxPerM }) {
    const size = Math.max(W, H), M = [], ratio = [], up = [], lev = []; for (const w of walls) { const a = angDiff(angOf(w), 90); if (a < 20) up.push(w); else if (a > 70) lev.push(w); }
    for (const w of words) { const q = parseMeasure(w.text); if (!q) continue; if (q.ratio) ratio.push(q.ratio); else M.push({ w, q }); }
    const xs = walls.flatMap(w => [w.a[0], w.b[0]]), ys = walls.flatMap(w => [w.a[1], w.b[1]]), span = walls.length ? Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) : size * 0.7;
    const at = (w, v, ax) => { const [i, j] = ax ? [1, 0] : [0, 1], d = w.b[j] - w.a[j]; return Math.abs(d) < 1e-6 ? w.a[i] : w.a[i] + (w.b[i] - w.a[i]) * (v - w.a[j]) / d; }; // where an upright wall crosses the level of the text
    const spans = (w, L) => { const [i, j] = L ? [1, 0] : [0, 1]; return Math.min(w.a[j], w.b[j]) - size * 0.004 <= Math.max(w.a[j], w.b[j]) && [Math.min(w.a[j], w.b[j]), Math.max(w.a[j], w.b[j])]; };
    // ax 0: a length across the page; 1: up and down it. Returns [pixels, weight] pairs.
    function lengths(w, ax) {
      const o = [], c = [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2], [i, j] = ax ? [1, 0] : [0, 1], ts = [w.x1 - w.x0, w.y1 - w.y0], h = Math.min(...ts), along = ts[i], P = ax ? lev : up, N = ax ? H : W, K = ax ? W : H;
      const px = (a, b) => { a = Math.round(a); b = Math.round(b); return a >= 0 && b >= 0 && a < N && b < K ? (ax ? ink[a * W + b] : ink[b * W + a]) : 0; }, wp = (a, b) => wallPix && (ax ? wallPix[Math.round(a) * W + Math.round(b)] : wallPix[Math.round(b) * W + Math.round(a)]);
      if (ink) { // the dimension line beside the number, from tick to tick
        const seen = [];
        for (let d = 0; d <= h * 3.4; d++) for (const sg of d ? [1, -1] : [1]) { const v = Math.round(c[j] + sg * d); if (v < 1 || v >= K - 1 || seen.some(q => Math.abs(q - v) < 5)) continue;
          const inText = Math.abs(v - c[j]) < ts[j] * 0.6, run = (dir) => { let a = inText ? (dir > 0 ? (ax ? w.y1 : w.x1) : (ax ? w.y0 : w.x0)) : c[i], b = v, miss = 0, end = a, n = 0; const tk = []; const lim = inText ? h * 2.6 : 5; for (a = Math.round(a); a > 0 && a < N - 1; a += dir) { let f = -1; for (const q of [0, 1, -1, 2, -2]) if (px(a, b + q)) { f = b + q; break; } if (f < 0) { if (++miss > (n ? 5 : lim)) break; continue; } miss = 0; n++; b = f; end = a; let u = 0, l = 0; while (u < h && px(a, b - u - 1)) u++; while (l < h && px(a, b + l + 1)) l++; if (u + l >= Math.max(6, h * 0.42) && u >= 2 && l >= 2) { const last = tk[tk.length - 1]; if (last && Math.abs(last.e - a) <= 3) last.e = a; else tk.push({ s: a, e: a }); } } return { end, n, tk: tk.map(q => (q.s + q.e) / 2) }; };
          const l = run(-1), r = run(1); if (l.n + r.n < Math.max(h * 1.5, along * 0.35) || Math.min(l.n, r.n) < 3) continue; seen.push(v); if (!inText && wp(c[i], v) && th) continue; const k = 1 - d / (h * 12);
          const A = l.tk.length ? l.tk : [l.end], B = r.tk.length ? r.tk : [r.end]; o.push([B[0] - A[0], k]); if (l.tk.length || r.tk.length) o.push([r.end - l.end, k * 0.75]); if (B[1]) o.push([B[1] - A[0], k * 0.6]); if (A[1]) o.push([B[0] - A[1], k * 0.6]); }
      }
      const X = P.map(q => at(q, Math.max(spans(q, ax)[0], Math.min(spans(q, ax)[1], c[j])), ax)); // between any two walls the number sits midway between
      for (let a = 0; a < X.length; a++) for (let b = 0; b < X.length; b++) { const s = X[b] - X[a]; if (X[a] >= c[i] || X[b] <= c[i] || s < size * 0.04) continue; const e = Math.abs(c[i] - (X[a] + X[b]) / 2) / s; if (e > 0.16) continue; for (const [t, k] of [[0, 1], [-th, 0.97], [th, 0.95]]) o.push([s + t, 0.72 * k * (1 - e)]); }
      return o;
    }
    function room(w, ax) { const c = [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2], [i, j] = ax ? [1, 0] : [0, 1]; let lo = -1e9, hi = 1e9; for (const q of ax ? lev : up) { const [a, b] = spans(q, ax); if (c[j] < a - 3 || c[j] > b + 3) continue; const x = at(q, c[j], ax); if (x < c[i]) lo = Math.max(lo, x); else hi = Math.min(hi, x); } return lo > -1e8 && hi < 1e8 ? hi - lo : 0; }
    // A model label over a bare passage gives no measured leaf width.
    const doors = walls.flatMap(w => w.ops || []), wd = k => { const v = doors.filter(o => !o.inferred && o.k === k && !o.pair && o.e - o.s > span * 0.022).map(o => o.e - o.s).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; }, door = wd('d') || wd('g');
    const votes = M.map(({ w, q }) => { const V = q.m || q.n, o = []; // [pixels per unit, weight, which length]
      if (V.length === 2) { const a = room(w, 0), b = room(w, 1); for (const [p, r, k] of [[0, 1, 0.9], [1, 0, 0.86]]) if (a && b) for (const t of [th, 0]) { const x = (a - t) / V[p], y = (b - t) / V[r]; if (Math.abs(Math.log(x / y)) < 0.09) o.push([Math.sqrt(x * y), k * 1.25 * (t ? 1 : 0.95)]); else { o.push([x, k * 0.4], [y, k * 0.4]); } } }
      else { for (const [L, k] of lengths(w, w.vert ? 1 : 0)) o.push([L / V[0], k]); if (!w.vert) for (const [L, k] of lengths(w, 1)) o.push([L / V[0], k * 0.8]); for (const ax of [0, 1]) { const r = room(w, ax); if (r) o.push([(r - th) / V[0], 0.35]); } }
      return { o: o.filter(v => v[0] > 0 && isFinite(v[0])), free: !q.m, n: V }; });
    // A dotted or slashed nought is often read as an 8 or a 9 (40'-0" comes back as 49-0"). The overall width and height
    // check each other: when they disagree badly, and putting the noughts back makes them agree, that was the reading.
    const overall = () => {
      const box = [[Math.min(...xs), Math.max(...xs)], [Math.min(...ys), Math.max(...ys)]], side = [[], []];
      for (const { w, q } of M) {
        if (!q.m || q.m.length !== 1 || q.unit !== 'ft') continue;
        const c = [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2];
        for (const ax of [0, 1]) { if (c[1 - ax] > box[1 - ax][0] - size * 0.005 && c[1 - ax] < box[1 - ax][1] + size * 0.005) continue; // written outside the building, beside that side
          const full = box[ax][1] - box[ax][0], L = lengths(w, ax).filter(([t]) => t > full * 0.82 && t < full * 1.08).sort((p, r) => r[1] - p[1])[0];
          if (L) side[ax].push({ px: L[0], m: q.m[0] }); }
      }
      const noughts = m => { const inches = Math.round(m / 0.0254), ft = Math.floor(inches / 12), rest = inches % 12, v = n => { const d = String(n), o = [n]; for (let i = 0; i < d.length; i++) if (d[i] === '8' || d[i] === '9') o.push(+(d.slice(0, i) + '0' + d.slice(i + 1))); return o; }; return v(ft).flatMap(f => v(rest).map(r => (f * 12 + r) * 0.0254)).filter(x => x > 0); };
      for (const a of side[0]) for (const b of side[1]) {
        if (Math.abs(Math.log((a.px / a.m) / (b.px / b.m))) < Math.log(1.2)) return null;
        let best = null; for (const x of noughts(a.m)) for (const y of noughts(b.m)) { const d = Math.abs(Math.log((a.px / x) / (b.px / y))), changed = (x !== a.m) + (y !== b.m); if (d < Math.log(1.1) && (!best || changed < best.changed || (changed === best.changed && d < best.d))) best = { d, changed, ppm: Math.sqrt((a.px / x) * (b.px / y)) }; }
        if (best) return { ppm: best.ppm, from: 'read', reads: 2 };
      }
      return null;
    };
    if (ink && walls.length) { const o = overall(); if (o) return o; }
    const free = votes.some(v => v.free), likely = s => { const b = span / s; if (b < 1.5 || b > 400) return 0; let k = b < 3 || b > 150 ? 0.7 : 1; if (door) { const d = Math.abs(Math.log(door / s / 0.9)); k *= d < 0.4 ? 1 : d < 0.75 ? 0.8 : 0.45; } return k; };
    let best = null;
    for (const u of free ? ['mm', 'cm', 'm', 'ft'] : ['m']) {
      const f = v => v.free ? 1 / UNIT[u] : 1, nice = !free ? 1 : votes.filter(v => v.free).every(v => v.n.every(n => u === 'mm' ? n >= 300 : u === 'cm' ? n >= 30 && n < 3000 : n < 100)) ? 1.05 : 0.6;
      for (const v of votes) for (const [r] of v.o) { const s = r * f(v), L = likely(s); if (!L) continue; let sc = 0, n = 0; for (const q of votes) { let m = 0; for (const [x, k] of q.o) m = Math.max(m, k * (1 - Math.abs(Math.log(x * f(q) / s)) / 0.035)); if (m > 0.3) { sc += m; n++; } } const g = sc * L * nice; if (!best || g > best.g) best = { g, sc, n, s, f }; }
    }
    if (best && (best.n > 1 && best.sc >= 1.5 || best.g >= (best.n > 1 ? 1 : votes.some(v => !v.free && v.o.some(([x]) => Math.abs(Math.log(x / best.s)) < 0.02)) ? 0.62 : 0.74))) { let a = 0, b = 0; for (const q of votes) { let m = 0, l = 0; for (const [x, k] of q.o) { const e = Math.log(x * best.f(q) / best.s), v = k * (1 - Math.abs(e) / 0.035); if (v > m) { m = v; l = e; } } if (m > 0.3) { a += l * m; b += m; } } return { ppm: best.s * Math.exp(b ? a / b : 0), from: 'read', reads: best.n }; }
    if (ratio.length && pagePxPerM) return { ppm: pagePxPerM / ratio[0], from: 'read', reads: 1 };
    if (door) return { ppm: door / 0.9, from: 'doors', reads: 0 };
    return { ppm: Math.max(1, span / 10), from: 'guess', reads: 0 };
  }

  // ---------- furniture ----------
  // Pieces drawn as clear boxes, inside the building and clear of the doors. What each one is comes from its size and the wall behind it.
  function maskedFlights(lines, mask, W, H, ppm, bounds, pale, dark) {
    const area = q => q.w * q.h;
    // Even a fragment can confirm a drawn run. Count actual foreground
    // pixels so a hollow or L-shaped component cannot confirm its whole box.
    const kept = lines.filter(q => {
      let hits = 0;
      for (let y = Math.max(0, Math.ceil(q.y)); y < Math.min(H, q.y + q.h); y++)
        for (let x = Math.max(0, Math.ceil(q.x)); x < Math.min(W, q.x + q.w); x++)
          hits += mask[y * W + x];
      return hits >= area(q) * 0.08;
    });
    // Count distinct ink bands across the interior, ignoring the frame.
    // Partial treads need not share endpoints or exact spacing here.
    function bands(p, vertical, coverage = 1 / 3) {
      const length = vertical ? p.w : p.h, across = vertical ? p.h : p.w;
      let count = 0, on = false;
      for (let i = Math.floor(length * 0.1); i < length * 0.9; i++) {
        let dark = 0;
        for (let j = 0; j < across; j++)
          dark += pale[(p.y0 + (vertical ? j : i)) * W + p.x0 + (vertical ? i : j)];
        const next = dark > across * coverage;
        if (next && !on) count++;
        on = next;
      }
      return count;
    }
    // The stairs mask sometimes covers just one corner of a shower.
    // Search for both diagonals, with clear space between their arms.
    function crossedTray(p) {
      const r = Math.min(p.w, p.h) * .4;
      const ink = (x, y) => pale[Math.round(y) * W + Math.round(x)];
      for (let x = p.x0; x <= p.x0 + p.w; x += 3) {
        for (let y = p.y0; y <= p.y0 + p.h; y += 3) {
          let hits = 0, clear = 0;
          for (let i = 3; i <= 9; i++) for (const sign of [-1, 1]) {
            const d = sign * r * i / 9;
            if (!ink(x + d, y) && !ink(x, y + d)) clear++;
            for (const m of [-1, 1]) {
              for (let j = -3; j <= 3; j++) if (ink(x + d, y + m * d + j)) { hits++; break; }
            }
          }
          if (hits >= 23 && clear >= 9) return true;
        }
      }
      return false;
    }
    // On shallow entrance steps the model sometimes marks just the
    // two ends. Join aligned fragments only across two drawn tread edges.
    const ends = [];
    function entrance(p, axis) {
      const a = axis ? 'y0' : 'x0', b = axis ? 'x0' : 'y0';
      const size = axis ? 'h' : 'w', depth = axis ? 'w' : 'h';
      const centre = q => q[b] + q[depth] / 2;
      const [lo, hi] = bounds[1 - axis];
      if (centre(p) >= lo && centre(p) <= hi) return;
      for (const q of ends) {
        if (Math.abs(centre(q) - centre(p)) > ppm * 0.25) continue;
        const start = Math.min(p[a], q[a]);
        const span = Math.max(p[a] + p[size], q[a] + q[size]) - start;
        if (span < ppm * 1.2 || span > ppm * 4 || span < 2 * Math.max(p[size], q[size])) continue;
        const pad = Math.round(ppm * 0.12);
        const edge = Math.max(0, Math.min(p[b], q[b]) - pad);
        const end = Math.min(axis ? W : H, Math.max(p[b] + p[depth], q[b] + q[depth]) + pad);
        const box = { [a]: start, [b]: edge, [size]: span, [depth]: end - edge };
        if (bands(box, !!axis, 0.75) >= 2) return box;
      }
    }
    for (let p of parts(mask, W, H).list) {
      if (!p) continue;
      const short = Math.min(p.w, p.h) / ppm, long = Math.max(p.w, p.h) / ppm;
      const fill = p.n / area(p);
      if (short < 0.25 || short > 4 || long > 8 || fill < 0.5) continue;
      let joined;
      if (short < 0.6 || long < 0.75) {
        if (long > 1 || ends.length >= 64) continue;
        joined = entrance(p, 0) || entrance(p, 1);
        if (!joined) { ends.push(p); continue; }
        p = joined;
      }
      const x = p.x0, y = p.y0, cx = x + p.w / 2, cy = y + p.h / 2;
      const gap = Math.max(bounds[0][0] - cx, cx - bounds[0][1], bounds[1][0] - cy, cy - bounds[1][1]);
      // Exterior flights may sit just beyond the traced walls.
      if (gap > ppm * 1.5) continue;
      const across = bands(p, true), down = bands(p, false);
      // A compact square with no repeated tread edges on a blueprint
      // is often a shower tray, even when the mask fills it completely.
      if (dark && !joined && long < 1.5 && short > long * .75 && Math.max(across, down) <= 3 && crossedTray(p)) continue;
      // A small patch on bedding or a shower can otherwise erase the item.
      if (!joined && Math.max(across, down) < 3 && (gap > 0 || (fill < 0.75 && short < 1.8))) continue;
      if (kept.some(q => Math.min(x + p.w, q.x + q.w) > Math.max(x, q.x) &&
                         Math.min(y + p.h, q.y + q.h) > Math.max(y, q.y))) continue;
      // Paired runs may be wider than their travel. Trust a clear tread
      // axis on compact flights, otherwise retain the long-axis fallback.
      const clear = long < short * 1.5 && Math.max(across, down) >= 4 && Math.abs(across - down) >= 3;
      kept.push({ x, y, w: p.w, h: p.h, long: joined ? p.w < p.h : clear ? across > down : p.w > p.h });
    }
    return kept;
  }

  // A flight of stairs: a ladder of level or upright lines, evenly spaced about a step apart. up: which way it climbs, from the UP or DN beside it
  function stairs({ walls, ink, seg, stairMask = seg?.stairs, ppm, width: W, height: H, words = [] }) {
    if (!walls.length || !(ppm > 0) || !ink) return []; const X = walls.flatMap(w => [w.a[0], w.b[0]]), Y = walls.flatMap(w => [w.a[1], w.b[1]]), B = [[Math.min(...X), Math.max(...X)], [Math.min(...Y), Math.max(...Y)]], out = [], pale = ink.pale || ink;
    for (let o = 0; o < 2; o++) { // o = 0: level treads, stacked down the page
      const [a0, a1] = B[o], [b0, b1] = B[1 - o], at = (a, b) => pale[o ? a * W + b : b * W + a], lo = ppm * 0.6, hi = ppm * 1.9, L = [];
      const t = Math.max(3, Math.round(ppm * 0.045)), thick = (a, b) => at(a, b - t) && at(a, b + t); // dark well to both sides: a wall, not a drawn line
      for (let b = Math.max(1, b0 | 0); b < b1; b++) for (let a = Math.max(0, a0 | 0); a < a1;) { if (!at(a, b)) { a++; continue; } let e = a, gap = 0, z = a; while (e < a1 && gap <= 2) { if (at(e, b)) { z = e; gap = 0; } else gap++; e++; }
        let u = a, v = z; while (u < v && thick(u, b)) u++; while (v > u && thick(v, b)) v--; // a tread stops at the face of the wall it runs into
        if (v - u > lo && v - u < ppm * 2.7) { const p = L.find(q => q.b1 >= b - 2 && Math.abs(q.a - u) < ppm * 0.15 && Math.abs(q.z - v) < ppm * 0.15); if (p) p.b1 = b; else L.push({ a: u, z: v, A: a, Z: z, b0: b, b1: b }); /* a, z: up to the walls; A, Z: as drawn */ } a = e; }
      const T = L.filter(t => t.b1 - t.b0 < ppm * 0.12).map(t => ({ ...t, b: (t.b0 + t.b1) / 2 })), used = new Set();
      const slack = Math.max(3, ppm * 0.15); // the treads of a flight end together: outlines on a bed or a shelf don't
      for (const s of T) { if (used.has(s)) continue; const run = [s]; let step = 0; let missed = 0; for (const t of T) { const q = run[run.length - 1], far = t.b - q.b, skip = step && !missed && Math.abs(far - 2 * step) <= step * 0.3, g = skip ? far / 2 : far; /* one tread hidden under a printed measurement */ if (g < ppm * 0.15 || g > ppm * 0.42 || ((Math.abs(t.a - s.a) > slack || Math.abs(t.z - s.z) > slack) && (Math.abs(t.A - s.A) > slack || Math.abs(t.Z - s.Z) > slack))) continue; if (step && Math.abs(g - step) > step * 0.3) continue; step = step ? (step * (run.length - 1) + g) / run.length : g; if (skip) missed = 1; run.push(t); }
        // Short flights with a landing can have only five visible nosings.
        if (run.length < 5 || (run.length === 5 && (step < ppm * 0.23 || step > ppm * 0.36))) continue; const p = Math.min(...run.map(t => t.a)), q = Math.max(...run.map(t => t.z)), r = run[0].b, e = run[run.length - 1].b;
        // A hatch or a filled rectangle can give a regular run when
        // sampling every few lines. Check for clear space between treads.
        let clear = 0;
        for (let i = 1; i < run.length; i++) {
          const b = Math.round((run[i - 1].b + run[i].b) / 2);
          let white = 0;
          for (let a = p; a <= q; a++) if (!at(a, b)) white++;
          if (white > (q - p) * 0.5) clear++;
        }
        if (clear < (run.length - 1) * 0.6) continue;
        // Wider than one flight: two side by side, with one line between them down the middle. Tiles have several.
        let landing;
        if (run.some(t => t.z - t.a >= hi)) {
          let bands = 0, was = false, divider;
          for (let a = Math.round(p + (q - p) / 3); a <= p + (q - p) * 2 / 3; a++) { let n = 0; for (let b = Math.round(r); b <= e; b++) if (at(a, b)) n++; const on = n > (e - r) * 0.85; if (on && !was) { bands++; divider = a; } was = on; }
          if (run.length < 6 || bands !== 1) continue;
          // A centre line continuing beyond the treads marks the landing.
          // An explicit UP or DN label still takes precedence.
          const continues = (edge, sign) => {
            let hits = 0;
            for (let i = 1; i <= step * 2; i++) {
              const b = Math.round(edge + sign * i);
              if (b >= 0 && b < (o ? W : H) && at(divider, b)) hits++;
            }
            return hits > step * 1.6;
          };
          const low = continues(r, -1), high = continues(e, 1);
          if (low !== high) landing = o ? (low ? 'w' : 'e') : (low ? 'n' : 's');
        }
        run.forEach(t => used.add(t)); out.push(o ? { x: r, y: p, w: e - r, h: q - p, long: 1, landing } : { x: p, y: r, w: q - p, h: e - r, long: 0, landing }); } }
    const candidates = stairMask?.length === W * H ? maskedFlights(out, stairMask, W, H, ppm, B, pale, ink.dark) : out;
    const A = q => q.w * q.h; candidates.sort((p, q) => A(q) - A(p)); return candidates.filter((q, i) => !candidates.slice(0, i).some(p => Math.min(p.x + p.w, q.x + q.w) > Math.max(p.x, q.x) && Math.min(p.y + p.h, q.y + q.h) > Math.max(p.y, q.y))).slice(0, 6).map(q => {
      let up = q.landing || (q.long ? 'e' : 'n'), dn = false, bd = ppm * 1.6; for (const w of words) { const u = /^\W*up\W*$/i.test(w.text), d = /^\W*(dn|down)\W*$/i.test(w.text); if (!u && !d) continue; const cx = (w.x0 + w.x1) / 2, cy = (w.y0 + w.y1) / 2, gap = hyp(Math.max(q.x - cx, cx - q.x - q.w, 0), Math.max(q.y - cy, cy - q.y - q.h, 0)); if (gap > bd) continue; bd = gap; dn = d; const start = q.long ? cx < q.x + q.w / 2 : cy < q.y + q.h / 2; up = q.long ? (start === u ? 'e' : 'w') : (start === u ? 's' : 'n'); }
      return { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.w), h: Math.round(q.h), up, dn }; });
  }

  // Baths, toilets and basins: closed ovals and round-cornered tubs of the right size against a wall. A toilet points away from its
  // wall, a basin lies along it. One alone could be a chair, so it takes two near each other, or a room labelled as a bathroom.
  function fixtures({ walls, ink, stairs = [], ppm, width: W, height: H, words = [] }) {
    if (!walls.length || !(ppm > 24) || !ink) return []; const { lab, list } = parts(ink.pale || ink, W, H, 0), C = [];
    for (const p of list) { if (!p) continue; const w = p.w / ppm, h = p.h / ppm, lo = Math.min(w, h), hi = Math.max(w, h), fill = p.n / (p.w * p.h); if (lo < 0.19 || hi > 2 || lo > 1 || fill < 0.68 || fill > 0.955 || p.x0 < 2 || p.y0 < 2) continue;
      const e = Math.max(1, Math.round(Math.min(p.w, p.h) * 0.09)), has = (x, y) => lab[y * W + x] === p.id, corner = [[p.x0, p.y0, 1, 1], [p.x1, p.y0, -1, 1], [p.x0, p.y1, 1, -1], [p.x1, p.y1, -1, -1]].filter(([x, y, a, b]) => !has(x + a * (e - 1), y + b * (e - 1))).length, holes = (() => { let n = 0; const X = p.x0 + (p.w >> 1), Y = p.y0 + (p.h >> 1); for (let k = 0.2; k <= 0.8; k += 0.1) { if (!has(p.x0 + Math.round(p.w * k), Y)) n++; if (!has(X, p.y0 + Math.round(p.h * k))) n++; } return n; })();
      const c = [p.x0 + p.w / 2, p.y0 + p.h / 2], d = {}; for (const w of walls) { const lv = Math.abs(w.b[1] - w.a[1]) < Math.abs(w.b[0] - w.a[0]) * 0.1, up = Math.abs(w.b[0] - w.a[0]) < Math.abs(w.b[1] - w.a[1]) * 0.1; if (!lv && !up) continue; const [i, j] = lv ? [0, 1] : [1, 0]; if (c[i] < Math.min(w.a[i], w.b[i]) || c[i] > Math.max(w.a[i], w.b[i])) continue; const v = (w.a[j] - c[j]) / ppm, k = lv ? (v < 0 ? 'n' : 's') : (v < 0 ? 'w' : 'e'); if (d[k] === undefined || Math.abs(v) < d[k]) d[k] = Math.abs(v); }
      const near = Object.keys(d).sort((a, b) => d[a] - d[b])[0]; if (!near) continue; const lying = w >= h, along = lying === (near === 'n' || near === 's');
      if (lo >= 0.45 && hi >= 1.05 && corner >= 3 && holes <= 3 && lo / hi > 0.35 && d[near] < 0.85) C.push({ kind: 'bath', p, near, d: d[near] }); else if (hi > 0.62 || lo > 0.5 || corner < 2 || fill > 0.9 || holes > 5) continue;
      else { const tall = hi / lo > 1.15; let side = near; if (tall) { const ax = lying ? ['w', 'e'] : ['n', 's'], b = ax.filter(k => d[k] !== undefined).sort((a, b) => d[a] - d[b])[0]; if (b && d[b] > 0.36 && d[b] < 0.72 && (!along || d[near] > 0.42)) { C.push({ kind: 'toilet', p, near: b, d: d[b] }); continue; } } if ((along || !tall) && d[side] < 0.46) C.push({ kind: 'basin', p, near: side, d: d[side] }); } }
    const mid = q => [q.p.x0 + q.p.w / 2, q.p.y0 + q.p.h / 2], bath = words.filter(w => /bath|toilet|\bwc\b|w\.c|wash|ensuite|en-suite|powder/i.test(w.text)).map(w => [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2]), far = (a, b) => hyp(a[0] - b[0], a[1] - b[1]) / ppm;
    // a bath drawn with two outlines is one bath
    const one = C.filter(q => !C.some(o => o !== q && o.kind === q.kind && far(mid(o), mid(q)) < 0.25 && (o.p.w * o.p.h > q.p.w * q.p.h || (o.p.w * o.p.h === q.p.w * q.p.h && o.p.id < q.p.id))));
    // Exclude stair annotations before looking for mutually supporting fixtures.
    const candidates = one.filter(q => {
      const [x, y] = mid(q);
      return !stairs.some(s => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h);
    });
    const ok = candidates.filter(q => bath.some(b => far(b, mid(q)) < 2.6) || candidates.some(o => o !== q && o.kind !== q.kind && far(mid(o), mid(q)) < 2.6)), sure = candidates.filter(q => ok.includes(q) || (q.kind === 'basin' && ok.some(o => far(mid(o), mid(q)) < 3)));
    // The cistern at the back of a WC can look like a second, narrow basin.
    const fittedFixtures = sure.map(q => { const m = ppm * 0.04; let { x0, y0, x1, y1 } = q.p; if (q.kind === 'bath') { x0 -= m; y0 -= m; x1 += m; y1 += m; } else { const g = Math.max(0, (q.d - (q.near === 'n' || q.near === 's' ? q.p.h : q.p.w) / ppm / 2 - 0.08)) * ppm, wide = q.kind === 'toilet' ? 0.4 : 0.5, v = q.near === 'n' || q.near === 's', grow = Math.max(0, (wide * ppm - (v ? q.p.w : q.p.h)) / 2); if (v) { x0 -= grow; x1 += grow; } else { y0 -= grow; y1 += grow; } if (q.near === 'n') y0 -= g; if (q.near === 's') y1 += g; if (q.near === 'w') x0 -= g; if (q.near === 'e') x1 += g; }
      return review({ x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0), kind: q.kind, face: { n: 's', s: 'n', e: 'w', w: 'e' }[q.near] }, ok.includes(q) ? 0.9 : 0.6); });
    return fittedFixtures.filter(q => q.kind !== 'basin' || !fittedFixtures.some(t =>
      t.kind === 'toilet' && t.face === q.face &&
      Math.min(q.x+q.w, t.x+t.w)-Math.max(q.x,t.x) > q.w*0.45 &&
      Math.min(q.y+q.h, t.y+t.h)-Math.max(q.y,t.y) > q.h*0.45));
  }
  // A segmented fitting can lack the closed ink outline required by fixtures().
  // Keep it only near a supporting wall and point it away from that wall.
  function addFittings(items, { walls, stairs = [], ppm, width, height, seg }) {
    if (!seg || !(ppm > 0)) return;
    for (const [id,kind] of [[5,'toilet'], [6,'basin'], [9,'bath']]) {
      for (const p of parts(seg.icon, width, height, id).list) {
        if (!p || p.n < p.w*p.h*0.38 || Math.min(p.w,p.h) < ppm*0.18 ||
            Math.max(p.w,p.h) > ppm*(id === 9 ? 2.5 : 1.3)) continue;
        const x = p.x0+p.w/2, y = p.y0+p.h/2;
        const room = seg.room[Math.floor(y)*width+Math.floor(x)];
        if (room !== 6 && room !== 11 && !(room === 3 && id === 6)) continue;
        if (id === 9 && Math.max(p.w,p.h) < ppm) continue;
        if (stairs.some(s => x >= s.x && x <= s.x+s.w && y >= s.y && y <= s.y+s.h)) continue;
        if (items.some(q => q.x < p.x1 && q.x+q.w > p.x0 && q.y < p.y1 && q.y+q.h > p.y0)) continue;
        let face, best = ppm;
        for (const w of walls) {
          const d = pos([x,y],w), [u,v] = dirOf(w);
          if (d < 0 || d > segLen(w) || w.ops.some(o => o.s < d && d < o.e)) continue;
          const dx = x-w.a[0]-u*d, dy = y-w.a[1]-v*d, gap = hyp(dx,dy);
          if (gap >= best || gap < Math.min(p.w,p.h)*0.35) continue;
          // A toilet faces along its long axis, even next to a side wall.
          if (id === 5 && (p.w > 1.3*p.h && Math.abs(dx) < Math.abs(dy) ||
                           p.h > 1.3*p.w && Math.abs(dx) > Math.abs(dy))) continue;
          best = gap;
          face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n');
        }
        if (face) items.push(review({ kind, face, x:p.x0, y:p.y0, w:p.w, h:p.h },0.65));
      }
    }
  }

  // with the fixtures put in, whatever else was read in their place goes; a worktop under a basin stays
  function fitted(o) {
    const { seg, width, roomHints = seg?.room } = o;
    const center = q => Math.floor(q.y + q.h / 2) * width + Math.floor(q.x + q.w / 2);
    const X = fixtures(o).filter(q => {
      if (!roomHints) return true;
      const i = center(q), room = roomHints[i];
      // Patio furniture and kitchen appliances also contain rounded outlines.
      if (room === 1 || (room === 3 && q.kind !== 'basin')) return false;
      if (!seg) return true;
      const id = seg.icon[i];
      if (id === 4) return false;
      // Let the full symbol supply the footprint when the bowl alone was ambiguous.
      return !(room === 6 && ((id === 6 && q.kind === 'toilet') || (id === 5 && q.kind === 'basin')));
    });
    addFittings(X, o);
    const cut = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
      Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const pieces = furniture(o).filter(q => {
      // A fireplace surround can look like a sofa. Its continuous flue
      // line divides the narrow box lengthwise, well inside its outline.
      if (o.ink?.dark && q.kind==='sofa' && q.doubt) {
        const vertical=q.h>q.w, length=Math.max(q.h,q.w), depth=Math.min(q.h,q.w);
        for (let j=Math.ceil(depth*.25);j<=depth*.75;j++) {
          let n=0;
          for (let i=0;i<length;i++) n+=o.ink[(q.y+(vertical?i:j))*width+q.x+(vertical?j:i)];
          if (n>length*.9) return false;
        }
      }
      // Window jambs and narrow strips of wall can form closed rectangles.
      if (roomHints?.[center(q)] === 2 && q.doubt) return false;
      return !X.some(x => x.kind === 'basin' ? cut(q, x) > q.w * q.h * 0.6 :
        cut(q, x) > Math.min(q.w * q.h, x.w * x.h) * 0.3);
    });
    return [...pieces.flatMap(q => {
      if (!X.some(x => x.kind === 'basin' && cut(q, x) > x.w * x.h * 0.4)) return [q];
      if (roomHints && q.kind !== 'worktop') return [];
      return [review({ ...q, kind: q.kind === 'worktop' ? 'worktop' : 'box' }, 0.4)];
    }), ...X];
  }
  function furniture({ walls, ink, seg, roomHints = seg?.room, th = 0, ppm, width: W, height: H, words = [], stairs: ST = [] }) {
    if (!walls.length || !(ppm > 0) || !ink) return []; const letters = unlettered(ink, W, H), pale = (ink.rendered || ink.pale || ink).slice(); { const gone = new Uint8Array(pale.length); let any = 0; for (let i = 0; i < gone.length; i++) if (ink[i] && !letters[i]) { gone[i] = 1; any = 1; } if (any) { const d = dist(gone, W, H, 1); for (let i = 0; i < gone.length; i++) if (d[i] < 2.5 && !letters[i]) pale[i] = 0; } } for (const s of ST) for (let y = Math.max(0, s.y - 3); y <= Math.min(H - 1, s.y + s.h + 3); y++) for (let x = Math.max(0, s.x - 3); x <= Math.min(W - 1, s.x + s.w + 3); x++) pale[y * W + x] = 0;
    const m = new Uint8Array(W * H), half = Math.max(th / 2 + 2, ppm * 0.05, 4), xs = walls.flatMap(w => [w.a[0], w.b[0]]), ys = walls.flatMap(w => [w.a[1], w.b[1]]), X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys);
    for (let y = Math.max(0, Y0 | 0); y < Math.min(H, Y1); y++) for (let x = Math.max(0, X0 | 0); x < Math.min(W, X1); x++) m[y * W + x] = pale[y * W + x];
    const wipe = (x0, y0, x1, y1, f) => { for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, x1); x++) if (f(x, y)) m[y * W + x] = 0; }, keep = [];
    for (const w of walls) { const L = segLen(w), u = dirOf(w); wipe(Math.min(w.a[0], w.b[0]) - half, Math.min(w.a[1], w.b[1]) - half, Math.max(w.a[0], w.b[0]) + half, Math.max(w.a[1], w.b[1]) + half, (x, y) => Math.abs(off([x, y], w)) <= half && pos([x, y], w) > -half && pos([x, y], w) < L + half);
      for (const o of w.ops || []) if (o.k !== 'w') { const g = o.e - o.s, mid = (o.s + o.e) / 2, c = [w.a[0] + u[0] * mid, w.a[1] + u[1] * mid]; keep.push({ c, g }); if (o.k !== 'd') continue; for (const h of o.pair ? [o.s, o.e] : [o.hinge ? o.e : o.s]) { const r = (o.pair ? g / 2 : g) * 1.13, q = [w.a[0] + u[0] * h, w.a[1] + u[1] * h], sd = o.side < 0 ? -1 : 1; wipe(q[0] - r, q[1] - r, q[0] + r, q[1] + r, (x, y) => hyp(x - q[0], y - q[1]) <= r && off([x, y], w) * sd > -half && Math.abs(pos([x, y], w) - mid) < g * 0.65); } } }
    // Allow for rounding when reclassifying symbols changes the door scale.
    const near = (x0, y0, x1, y1) => { const o = {}; for (const w of walls) { const lv = Math.abs(w.b[1] - w.a[1]) < Math.abs(w.b[0] - w.a[0]), [i, j] = lv ? [0, 1] : [1, 0], lo = Math.min(w.a[i], w.b[i]), hi = Math.max(w.a[i], w.b[i]), a = lv ? x0 : y0, b = lv ? x1 : y1; if (Math.min(hi, b) - Math.max(lo, a) < (b - a) * 0.6) continue; const v = (w.a[j] + w.b[j]) / 2, r = half + ppm * 0.2 + (roomHints ? 0.5 : 0); if (lv) { if (Math.abs(y0 - v) < r) o.n = 1; if (Math.abs(y1 - v) < r) o.s = 1; } else { if (Math.abs(x0 - v) < r) o.w = 1; if (Math.abs(x1 - v) < r) o.e = 1; } } return o; };
    // straight strokes, level and upright, allowing for a little wander
    const lines = [[], []], tol = Math.max(1, Math.round(ppm * 0.02)), jump = Math.max(2, Math.round(ppm * 0.03)), any = new Uint8Array(m.length); { const d = dist(m, W, H, 1); for (let i = 0; i < m.length; i++) any[i] = d[i] <= tol ? 1 : 0; }
    for (let o = 0; o < 2; o++) { const A = o ? H : W, B = o ? W : H, on = (a, b) => any[o ? a * W + b : b * W + a], raw = []; for (let b = 1; b < B - 1; b++) for (let a = 0; a < A;) { if (!on(a, b)) { a++; continue; } let e = a, last = a; while (e < A && e - last <= jump) { if (on(e, b)) last = e; e++; } if (last - a > ppm * 0.33) raw.push([b, a, last]); a = last + jump + 1; }
      raw.sort((p, q) => (q[2] - q[1]) - (p[2] - p[1])); const grid = new Map(); for (const q of raw) { let dup = false; for (let b = q[0] - tol * 2 - 1; b <= q[0] + tol * 2 + 1 && !dup; b++) for (const t of grid.get(b) || []) if (Math.min(q[2], t[2]) - Math.max(q[1], t[1]) > (q[2] - q[1]) * 0.8 && (q[2] - q[1]) > (t[2] - t[1]) * 0.6) { dup = true; break; } if (dup) continue; if (!grid.has(q[0])) grid.set(q[0], []); grid.get(q[0]).push(q); lines[o].push(q); if (lines[o].length > 500) break; } }
    const cover = (o, b, a0, a1) => { let best = 0; for (let k = -tol; k <= tol; k++) { let n = 0, t = 0; for (let a = Math.round(a0); a <= a1; a++) { t++; const B = Math.round(b) + k; if (B >= 0 && any[o ? a * W + B : B * W + a]) n++; } best = Math.max(best, t ? n / t : 0); } return best; };
    // a box: two facing strokes of the same length, or a stroke facing a wall, joined up at both ends by strokes or walls
    const C = [], slip = ppm * 0.13, add = (x0, y0, x1, y1) => { const w = (x1 - x0) / ppm, h = (y1 - y0) / ppm, lo = Math.min(w, h), hi = Math.max(w, h); if (lo < 0.35 || hi > 3.4 || hi < 0.55 || lo > 2.3) return; const ww = near(x0, y0, x1, y1), f = { n: cover(0, y0, x0, x1), s: cover(0, y1, x0, x1), w: cover(1, x0, y0, y1), e: cover(1, x1, y0, y1) }, ink4 = ['n', 's', 'w', 'e'].filter(k => f[k] > 0.8); if (ink4.length < 2 || !['n', 's', 'w', 'e'].every(k => f[k] > 0.8 || ww[k]) || Object.keys(ww).length > 2) return; C.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, ww, fit: (f.n + f.s + f.w + f.e) / 4 }); };
    for (let o = 0; o < 2; o++) { const L = lines[o].slice().sort((p, q) => p[0] - q[0]), put = (b0, b1, a0, a1) => o ? add(b0, a0, b1, a1) : add(a0, b0, a1, b1);
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j][0] - L[i][0] < ppm * 3.5; j++) { const p = L[i], q = L[j]; if (Math.abs(p[1] - q[1]) < slip && Math.abs(p[2] - q[2]) < slip) put(p[0], q[0], (p[1] + q[1]) / 2, (p[2] + q[2]) / 2); }
      for (const w of walls) { const lv = Math.abs(w.b[1] - w.a[1]) < Math.abs(w.b[0] - w.a[0]); if (lv === !!o) continue; const v = (w.a[o ? 0 : 1] + w.b[o ? 0 : 1]) / 2, lo = Math.min(w.a[o ? 1 : 0], w.b[o ? 1 : 0]) - half, hi = Math.max(w.a[o ? 1 : 0], w.b[o ? 1 : 0]) + half; for (const p of L) { const g = p[0] - v; if (Math.abs(g) < half + ppm * 0.3 || Math.abs(g) > ppm * 2.4 || p[1] < lo || p[2] > hi) continue; g > 0 ? put(v + half, p[0], p[1], p[2]) : put(p[0], v - half, p[1], p[2]); } } }
    // blobs too: the outline of a hand-drawn piece is rarely straight enough for the above
    const { lab, list: outlines } = parts(m, W, H);
    { const list = outlines, e = Math.max(3, Math.round(ppm * 0.07)); for (const p of list) { if (!p || Math.max(p.w, p.h) < ppm * 0.55 || Math.max(p.w, p.h) > ppm * 3.4) continue; const ww = near(p.x0, p.y0, p.x1, p.y1), f = { n: 0, s: 0, w: 0, e: 0 }; for (let x = p.x0; x <= p.x1; x++) for (const [k, y0, d] of [['n', p.y0, 1], ['s', p.y1, -1]]) for (let q = 0; q <= e; q++) { const Y = y0 + d * q; if (Y >= 0 && Y < H && lab[Y * W + x] === p.id) { f[k] += 1 / p.w; break; } } for (let y = p.y0; y <= p.y1; y++) for (const [k, x0, d] of [['w', p.x0, 1], ['e', p.x1, -1]]) for (let q = 0; q <= e; q++) { const X = x0 + d * q; if (X >= 0 && X < W && lab[y * W + X] === p.id) { f[k] += 1 / p.h; break; } }
      if (Object.values(f).filter(v => v > 0.74).length >= 2 && ['n', 's', 'w', 'e'].every(k => f[k] > 0.74 || ww[k])) C.push({ x: p.x0, y: p.y0, w: p.w, h: p.h, ww, fit: (f.n + f.s + f.w + f.e) / 4 }); } }
    // On lightly outlined beds the duvet and the pillows can be separate
    // components. Extend the duvet to a head wall only if both pillows
    // are filled and separated by a light seam.
    if (roomHints && !ink.rendered) for (const p of outlines) {
      if (!p || p.n > p.w * p.h * 0.15) continue;
      for (const side of ['n', 's', 'w', 'e']) {
        const vertical = side === 'n' || side === 's', sign = side === 'n' || side === 'w' ? 1 : -1;
        const span = vertical ? p.w : p.h, depth = vertical ? p.h : p.w;
        if (span < 1.3 * ppm || span > 2.1 * ppm || depth < ppm || depth > 1.6 * ppm) continue;
        const start = vertical ? p.x0 : p.y0, end = vertical ? p.y0 : p.x0;
        const seam = end + (sign < 0 ? depth : 0);
        const point = (a, d) => vertical ? [start + span * a, seam - sign * d] : [seam - sign * d, start + span * a];
        const dark = (a, d) => { const [x, y] = point(a, d); return m[Math.round(y) * W + Math.round(x)]; };
        if (![0.18, 0.28, 0.38, 0.48].every(d => dark(0.25, d * ppm) && dark(0.75, d * ppm) && !dark(0.5, d * ppm))) continue;
        const [x, y] = point(0, sign > 0 ? ppm * 0.7 : -depth);
        const [u, v] = point(1, sign > 0 ? -depth : ppm * 0.7);
        if (!near(x, y, u, v)[side]) continue;
        C.push({ x, y, w: u - x, h: v - y, ww: { [side]: 1 }, fit: 0.95, head: side });
      }
    }
    const A = q => q.w * q.h, over = (q, o) => Math.max(0, Math.min(q.x + q.w, o.x + o.w) - Math.max(q.x, o.x)) * Math.max(0, Math.min(q.y + q.h, o.y + o.h) - Math.max(q.y, o.y)), g = ppm * 0.18; let P = C.filter(q => Math.min(q.w, q.h) >= ppm * 0.35 && Math.min(q.w, q.h) <= ppm * 2.3 && !keep.some(d => hyp(Math.max(q.x - d.c[0], d.c[0] - q.x - q.w, 0), Math.max(q.y - d.c[1], d.c[1] - q.y - q.h, 0)) < d.g * 0.42 + ppm * 0.12)).sort((a, b) => A(b) - A(a));
    P = P.filter(q => !(A(q) > ppm * ppm * 1.8 && P.some(o => o.x > q.x + g && o.y > q.y + g && o.x + o.w < q.x + q.w - g && o.y + o.h < q.y + q.h - g && A(o) > ppm * ppm * 0.35))); // a rug, with a table on it
    const pick = []; for (const q of P) if (!pick.some(o => over(q, o) > A(q) * 0.25)) pick.push(q);
    // the name of the room a piece stands in: the nearest label with no wall in between
    const names = words.map(w => ({ k: (/kitch|pantry|util/i.test(w.text) && 'kitchen') || (/bath|\bwc\b|w\.c|toilet|shower|\bwash/i.test(w.text) && 'bath') || (/bed\s?r|\bbed\b|master/i.test(w.text) && 'bed') || (/offic|study|meet|conf|class/i.test(w.text) && 'office') || (/living|lounge|family|dining|hall|sitting/i.test(w.text) && 'living'), c: [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2] })).filter(n => n.k);
    const room = c => { let b = null, bd = 1e9; for (const n of names) { const d = hyp(n.c[0] - c[0], n.c[1] - c[1]); if (d < bd && !walls.some(w => { const s = (p, q, t) => (q[0] - p[0]) * (t[1] - p[1]) - (q[1] - p[1]) * (t[0] - p[0]); return s(w.a, w.b, c) * s(w.a, w.b, n.c) < 0 && s(c, n.c, w.a) * s(c, n.c, w.b) < 0; })) { bd = d; b = n.k; } } return b; };
    const treads = q => { const o = q.w > q.h ? 1 : 0, L = lines[o].filter(l => o ? l[0] > q.x - 2 && l[0] < q.x + q.w + 2 && Math.min(l[2], q.y + q.h) - Math.max(l[1], q.y) > q.h * 0.55 : l[0] > q.y - 2 && l[0] < q.y + q.h + 2 && Math.min(l[2], q.x + q.w) - Math.max(l[1], q.x) > q.w * 0.55); if (ST.some(s => {
        // A stair arrow may split a flight into a detected run and a short
        // rectangular remainder. Check for continuing treads in that remainder.
        const along = o ? [q.x, q.w, s.x, s.w] : [q.y, q.h, s.y, s.h];
        const [a, b, c, d] = along;
        const align = o ? Math.abs(q.y - s.y) : Math.abs(q.x - s.x);
        return align < ppm * 0.3 && Math.max(a - c - d, c - a - b) < ppm * 0.6 &&
          (L.length >= 3 || Math.min(b, d) > ppm && Math.abs(b - d) < ppm * 0.25);
      })) return true;
      if (L.length < 7) return false; if (!ink.rendered) return true;
      // A solid fill generates many parallel strokes too. Real treads
      // have spaces between them across the middle of the flight.
      let runs = 0, prev = false;
      for (let i = 0; i < (o ? q.w : q.h); i++) {
        const x = Math.round(q.x + (o ? i : q.w / 2)), y = Math.round(q.y + (o ? q.h / 2 : i));
        const on = m[y * W + x];
        if (on && !prev) runs++;
        prev = on;
      }
      return runs >= 5;
    };
    // Cabinet divisions resemble treads. Keep a shallow run of units
    // in a segmented kitchen, facing away from its long backing wall.
    const counter = q => !ink.rendered && roomHints && Math.min(q.w, q.h) >= ppm * 0.6 && Math.min(q.w, q.h) <= ppm * 0.95 &&
      Math.max(q.w, q.h) >= ppm * 1.5 && roomHints[Math.floor(q.y + q.h / 2) * W + Math.floor(q.x + q.w / 2)] === 3;
    const pieces = pick.filter(q => counter(q) || !treads(q)).slice(0, 60).map(p => {
      const w = p.w / ppm, h = p.h / ppm, lo = Math.min(w, h), hi = Math.max(w, h), ww = p.ww;
      const long = w >= h ? ['n', 's'] : ['w', 'e'], short = w >= h ? ['w', 'e'] : ['n', 's'], back = long.find(k => ww[k]), OP = { n: 's', s: 'n', e: 'w', w: 'e' }; let kind = 'table', face = w >= h ? 's' : 'e';
      // Two dark pillows separated by light bedding identify the head
      // even on nearly square beds where the longer side is ambiguous.
      const pillows = side => {
        const vertical = side === 'n' || side === 's';
        const darkAt = (across, depth) => {
          const t = side === 's' || side === 'e' ? 1 - depth : depth;
          return ink.rendered[Math.round(p.y + p.h * (vertical ? t : across)) * W + Math.round(p.x + p.w * (vertical ? across : t))];
        };
        return [0.09, 0.13, 0.17, 0.21].filter(d => darkAt(0.25, d) && darkAt(0.75, d) && !darkAt(0.5, d)).length >= 3;
      };
      const head = p.head || ink.rendered && lo >= 1.2 && hi <= 2.45 && Object.keys(ww).find(pillows);
      const rm = room([p.x + p.w / 2, p.y + p.h / 2]); if (head && (!rm || rm === 'bed')) { kind = 'bed'; face = OP[head]; }
      else if (lo >= (rm === 'bed' ? 0.8 : 1.05) && rm !== 'bath' && rm !== 'kitchen' && rm !== 'office' && lo <= 2.3 && hi >= 1.85 && hi <= 2.45 && (lo >= 1.15 || short.some(k => ww[k]))) { kind = 'bed'; const b = short.find(k => ww[k]) || back; face = b && short.includes(b) ? OP[b] : short[1]; if (lo > 1.7 && back && !short.some(k => ww[k])) face = OP[back]; }
      else if (back && lo <= 0.72 && hi >= 0.7) { kind = 'cupboard'; face = OP[back]; } else if (back && lo > 0.72 && lo <= 1.1 && hi >= 1.3) { kind = 'sofa'; face = OP[back]; } else if (lo < 0.62 && hi < 0.75) kind = 'box';
      if (kind === 'cupboard') kind = rm === 'kitchen' || rm === 'living' ? 'worktop' : rm === 'office' ? 'table' : rm === 'bath' ? 'box' : kind; if (rm === 'bath' || (rm === 'kitchen' && kind === 'sofa')) kind = rm === 'bath' ? 'box' : 'worktop'; if (rm === 'office' && kind === 'sofa') kind = 'table';
      if (roomHints && !rm && (kind === 'cupboard' || kind === 'table') &&
          roomHints[Math.floor(p.y+p.h/2)*W + Math.floor(p.x+p.w/2)] === 3) kind = 'worktop';
      if (counter(p) && (!rm || rm === 'kitchen')) { kind = 'worktop'; face = back ? OP[back] : w >= h ? 's' : 'e'; }
      // a long shallow shape against a living room wall is a fireplace or a doorway's lining, not a kitchen worktop
      if (kind === 'worktop' && rm === 'living') return null;
      const score = head ? 0.95 : p.fit * (kind === 'box' || kind === 'cupboard' || (kind === 'table' && hi > 2.5 * lo) ? 0.65 : 1);
      return review({ x: Math.round(p.x), y: Math.round(p.y), w: Math.round(p.w), h: Math.round(p.h), kind, face }, score);
    }).filter(Boolean);
    // In shaded drawings separate seat cushions can survive even when the
    // outline merges with the wall. Require two matching seats and a third
    // panel (often a patterned end cushion) along the same backing wall.
    if (ink.rendered) {
      const panels = parts(ink, W, H, 0).list.filter(p => p &&
        Math.min(p.w, p.h) >= ppm * 0.21 && Math.max(p.w, p.h) <= ppm * 0.52 + (roomHints ? 1 : 0));
      const plain = p => p.n > p.w * p.h * 0.88;
      for (const p of panels) {
        if (!plain(p)) continue;
        const horizontal = p.w > p.h, span = horizontal ? p.w : p.h;
        if (span < ppm * 0.34 || span < 1.12 * Math.min(p.w, p.h)) continue;
        const next = (a, sign) => panels.find(b => {
          const dx = b.x0 - a.x0, dy = b.y0 - a.y0;
          return Math.abs((horizontal ? dx : dy) * sign - span) < span * 0.24 &&
            Math.abs(horizontal ? dy : dx) < span * 0.18 &&
            Math.abs(b.w - p.w) + Math.abs(b.h - p.h) < span * 0.35;
        });
        const q = next(p, 1);
        if (!q || !plain(q)) continue;
        const end = next(q, 1) || next(p, -1);
        if (!end) continue;
        const row = [p, q, end], x = Math.min(...row.map(a => a.x0)), y = Math.min(...row.map(a => a.y0));
        const w = Math.max(...row.map(a => a.x1)) - x, h = Math.max(...row.map(a => a.y1)) - y;
        const sides = near(x, y, x + w, y + h);
        const back = (horizontal ? ['n','s'] : ['w','e']).find(k => sides[k]);
        if (!back || keep.some(t => hyp(Math.max(x-t.c[0],t.c[0]-x-w,0), Math.max(y-t.c[1],t.c[1]-y-h,0)) < t.g*0.42) ||
          pieces.some(a => a.x < x+w && a.x+a.w > x && a.y < y+h && a.y+a.h > y)) continue;
        pieces.push(review({ x, y, w, h, kind: 'sofa', face: { n:'s', s:'n', w:'e', e:'w' }[back] }, 0.9));
      }
    }
    // A range drawn in plan has four round burners on a square grid.
    // Only reinterpret a wall-backed rectangle, never add a freestanding item.
    const hasRange = p => {
      const pad = Math.ceil(ppm * 0.12), x = p.x - pad, y = p.y - pad, w = p.w + 2 * pad, h = p.h + 2 * pad;
      if (x < 0 || y < 0 || x+w > W || y+h > H) return false;
      const patch = new Uint8Array(w*h);
      for (let j = 0; j < h; j++) patch.set((ink.pale || ink).subarray((y+j)*W+x, (y+j)*W+x+w), j*w);
      const rings = parts(patch, w, h, 0).list.filter(a => a && a.x0 && a.y0 && a.x1 < w-1 && a.y1 < h-1 &&
        a.w >= ppm*0.12 && a.w <= ppm*0.3 && Math.abs(a.w-a.h) < ppm*0.05 &&
        a.n > a.w*a.h*0.55 && a.n < a.w*a.h*0.93);
      return rings.some(a => rings.some(b => {
        const dx = b.x0-a.x0, dy = b.y0-a.y0;
        if (dx < ppm*0.23 || dx > ppm*0.52 || Math.abs(dx-dy) > ppm*0.07) return false;
        return [a,b].every((r,i) => rings.some(t => hyp(t.x0-r.x0, t.y0-(i ? a : b).y0) < ppm*0.06));
      }));
    };
    for (const p of pieces) if ((p.kind === 'sofa' || p.kind === 'cupboard') && hasRange(p)) p.kind = 'worktop';

    // On shaded plans an L counter shares two walls. Follow its thin
    // inside edges from their common corner. Both legs need a compact
    // dark fitting with clear counter space on either side.
    if (ink.rendered && ppm >= 20 && ppm < Math.max(W,H)/2) {
      const leg = (x, y, dx, dy, nx, ny, depth) => {
        const at = (mask, i, j) => {
          const a = x + dx*i + nx*j, b = y + dy*i + ny*j;
          return a >= 0 && b >= 0 && a < W && b < H && mask[b*W+a];
        };
        let last = 0, dark = 0, clear = 0;
        for (let i = 0; i < ppm*3.5 && i-last < ppm*0.08; i++) {
          if (at(ink.pale || ink,i,0)) last = i;
          let hits = 0;
          for (let j = 3; j < depth-half; j++) hits += at(ink.rendered,i,j) ? 1 : 0;
          if (hits >= depth*0.12) dark++;
          if (hits <= depth * 0.06) clear++;
        }
        return last > ppm*1.5 && dark > ppm*0.2 && clear > last*0.55 ? last : 0;
      };
      for (const v of walls) for (const h of walls) {
        if (Math.abs(v.a[0]-v.b[0]) > 2 || Math.abs(h.a[1]-h.b[1]) > 2) continue;
        const X = Math.round(v.a[0]), Y = Math.round(h.a[1]);
        if (Math.min(Math.abs(v.a[1]-Y), Math.abs(v.b[1]-Y)) > half) continue;
        const dy = Math.sign(v.a[1]+v.b[1]-2*Y);
        for (const dx of [-1,1]) {
          if (Math.max(...[h.a,h.b].map(a => dx*(a[0]-X))) < ppm*2 || segLen(v) < ppm*2) continue;
          const start = Math.ceil(ppm*0.46), stop = ppm*0.78;
          let found = false;
          for (let a = start; !found && a < stop; a++) for (let b = start; b < stop; b++) {
            const x = X+dx*a, y = Y+dy*b;
            if (x < 0 || y < 0 || x >= W || y >= H || !(ink.pale || ink)[y*W+x]) continue;
            let w = leg(x,y,dx,0,0,-dy,b);
            if (!w) continue;
            let d = leg(x,y,0,dy,-dx,0,a);
            if (!d) continue;
            // The inside stroke can bleed into a perpendicular wall.
            for (const s of walls) {
              if (Math.abs(s.a[0]-s.b[0]) < 2 && (s.a[1]-y)*(s.b[1]-y) <= 0 && dx*(s.a[0]-x) > 0)
                w = Math.min(w, dx*(s.a[0]-x)-half);
              if (Math.abs(s.a[1]-s.b[1]) < 2 && (s.a[0]-x)*(s.b[0]-x) <= 0 && dy*(s.a[1]-y) > 0)
                d = Math.min(d, dy*(s.a[1]-y)-half);
            }
            if (Math.min(w,d) < ppm) continue;
            const row = { x: Math.min(x+dx*w,X+dx*half), y: Math.min(y,Y+dy*half), w: w+a-half, h: b-half, face: dy>0?'s':'n', kind:'worktop' };
            const col = { x: Math.min(x,X+dx*half), y: Math.min(y,y+dy*d), w: a-half, h: d, face: dx>0?'e':'w', kind:'worktop' };
            if ([row,col].some(q => pieces.some(p => over(q,p)) || keep.some(t =>
              hyp(Math.max(q.x-t.c[0],t.c[0]-q.x-q.w,0), Math.max(q.y-t.c[1],t.c[1]-q.y-q.h,0)) < t.g*0.4))) continue;
            pieces.push(review(row, 0.9), review(col, 0.9));
            found = true;
            break;
          }
        }
      }
    }
    return pieces.filter(p => p.kind !== 'box' || Math.max(p.w, p.h) >= ppm * 0.65 || room([p.x + p.w / 2, p.y + p.h / 2]));
  }

  // In a sketch the furniture is drawn with the same line as the walls: small boxes without a door are pieces, not rooms.
  // On reversed prints a pair of folded leaves can leave either two short
  // jambs or a tiny door icon at just one jamb. Require both sloping strokes
  // and clear paper between them and the threshold.
  function blueprintWalls({ ink, width: W, ppm, words = [], seg, th, stairs = [] }, walls) {
    const mark = (x, y, mask = ink) => x >= 0 && x < W && mask[Math.round(y) * W + Math.round(x)];
    function fold(a, b) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        L = hyp(dx, dy);
      if (L < 0.65 * ppm || L > 2.3 * ppm) return;
      for (const side of [-1, 1])
        for (const depth of [0.28, 0.35, 0.42, 0.5, 0.58]) {
          let hits = 0,
            clear = 0;
          for (let i = 2; i <= 18; i++) {
            const t = i / 20,
              x = a[0] + dx * t,
              y = a[1] + dy * t;
            if (!mark(x, y)) clear++;
            const h = side * depth * 2 * Math.min(t, 1 - t);
            for (let j = -3; j <= 3; j++)
              if (mark(x - dy * (h + j / L), y + dx * (h + j / L))) {
                hits++;
                break;
              }
          }
          if (hits >= 14 && clear >= 13) return side;
        }
    }
    // shorten one end of a wall by d pixels (its far end when last); not where an opening already stands
    function cut(end, d, last) {
      if (!d) return true;
      const w = end.of || end, atStart = end.of ? last : !last, L = segLen(w), [x, y] = dirOf(w);
      if (w.ops.some(o => (atStart ? o.s < d : o.e > L - d))) return false;
      if (atStart) { w.a = [w.a[0] + x * d, w.a[1] + y * d]; for (const o of w.ops) { o.s -= d; o.e -= d; } }
      else w.b = [w.b[0] - x * d, w.b[1] - y * d];
      return true;
    }
    const weakGlass = new Set();
    const ends = walls.flatMap((w) => [w, { a: w.b, b: w.a, ops: w.ops, of: w }]);
    for (const w of walls) {
      const u = dirOf(w),
        L = segLen(w),
        at = (t) => [w.a[0] + u[0] * t, w.a[1] + u[1] * t];
      for (const o of w.ops)
        if (o.k === 'd' && o.e - o.s < 0.45 * ppm) {
          for (let e = o.s + 0.8 * ppm; e <= Math.min(L + th, o.s + 2 * ppm); e += 3) {
            const side = fold(at(o.s), at(e));
            if (side) {
              Object.assign(o, { e: Math.min(L, e), side });
              break;
            }
          }
        }
      // Garage thresholds can be drawn as a single rail offset from the
      // centreline. Require a long blank span across the labelled bay.
      if (!w.ops.length && L > 2.4 * ppm)
        for (const word of words) {
          if (!/^garage$/i.test(word.text)) continue;
          const p = [(word.x0 + word.x1) / 2, (word.y0 + word.y1) / 2],
            mid = pos(p, w);
          if (mid <= 0 || mid >= L || mark(...at(mid))) continue;
          let s = mid,
            e = mid;
          while (s > 0 && !mark(...at(s))) s--;
          while (e < L && !mark(...at(e))) e++;
          if (e - s < 2.4 * ppm || e - s > 7 * ppm || s <= 0 || e >= L) continue;
          const rail = [-1, 1].some((side) => {
            for (let j = Math.round(th / 2); j <= th; j++) {
              let n = 0;
              for (let t = s; t < e; t++) {
                const [x, y] = at(t);
                if (mark(x - side * j * u[1], y + side * j * u[0])) n++;
              }
              if (n > 0.85 * (e - s)) return true;
            }
          });
          if (rail) w.ops.push({ k: 'd', s, e, side: 1, hinge: 0, doubt: true });
        }
      // Icon fragments thinner than half the stroke cannot by themselves
      // establish a window. Resolve mixed labels across the full wall width.
      if (seg?.icon && th > 0)
        w.ops = w.ops.filter((o) => {
          if (o.k === 'g') return true;
          let glass = 0,
            door = 0,
            first = Infinity,
            last = 0;
          for (let t = o.s; t < o.e; t++) {
            const [x, y] = at(t),
              before = glass;
            for (let j = -Math.floor(th / 2); j <= th / 2; j++) {
              const k = seg.icon[Math.round(y + j * u[0]) * W + Math.round(x - j * u[1])];
              if (k === 1) glass++;
              if (k === 2) door++;
            }
            if (glass - before > th * 0.55) {
              first = Math.min(first, t);
              last = t;
            }
          }
          const area = (o.e - o.s) * th;
          if (glass < area * 0.7) weakGlass.add(o);
          if (o.k === 'w' && glass < area * 0.45 && last - first > ppm * 0.45) {
            o.s = first;
            o.e = last;
            return true;
          }
          if (o.k === 'd' && glass > area * 0.45 && glass > door * 2) {
            if (L < 2 * ppm && last - first < (o.e - o.s) * 0.7) return false;
            o.k = 'w';
          }
          if (o.k !== 'w' || glass < area * 0.05) return true;
          // Require a substantial core, not a scattering of thin votes.
          if (last - first < (o.e - o.s) * 0.5) return false;
          return glass > area * 0.45;
        });
    }
    for (const w of ends) {
      const u = dirOf(w),
        L = segLen(w);
      for (const other of ends) {
        const b = other.a,
          t = pos(b, w);
        if (b[0] < w.b[0] || (b[0] === w.b[0] && b[1] <= w.b[1])) continue;
        if (t <= L || t > L + 2.3 * ppm || Math.abs((b[0] - w.b[0]) * u[1] - (b[1] - w.b[1]) * u[0]) > th / 2) continue;
        if (angDiff(angOf(w), angOf(other)) > 5 || pos(other.b, w) <= t) continue;
        let side = fold(w.b, b) || fold([w.b[0] + u[0] * th, w.b[1] + u[1] * th], b), from = w.b, to = b;
        // A jamb can be traced a little way into the doorway, over half of one leaf. Look back along each side:
        // the whole symbol must be there, on clear paper, and the wall is then cut back to it.
        // Wardrobes stand on inside walls; on the outline the same slanting strokes are a fireplace or a bay.
        const rim = [0, 1].some((j) => walls.every((q) => Math.min(q.a[j], q.b[j]) > w.b[j] - th * 1.5) || walls.every((q) => Math.max(q.a[j], q.b[j]) < w.b[j] + th * 1.5));
        for (let k = 3; !rim && !side && k <= 0.45 * ppm; k += 3)
          for (const [back, on] of [[k, 0], [0, k], [k, k]]) {
            const p = [w.b[0] - u[0] * back, w.b[1] - u[1] * back], q = [b[0] + u[0] * on, b[1] + u[1] * on];
            if (back > L - th || on > segLen(other) - th || !(side = fold(p, q))) continue;
            if (!(cut(w, back, true) && cut(other, on, false))) side = undefined;
            else { from = p; to = q; }
            break;
          }
        if (side) {
          walls.push({ a: from, b: to, ops: [{ k: 'd', s: 0, e: hyp(to[0] - from[0], to[1] - from[1]), side, hinge: 0, doubt: true }] });
          break;
        }
      }
    }
    // A cupboard may be outlined with pen-width returns that the model
    // ignores. Trace the two sides from a wall end, requiring the folded
    // symbol on the fourth side before restoring the enclosure.
    for (const w of ends) {
      const L = segLen(w),
        [x, y] = dirOf(w);
      if (L < ppm || Math.min(Math.abs(x), Math.abs(y)) > 0.05 || w.ops.length) continue;
      for (const sign of [-1, 1]) {
        const pt = (d, t) => [w.b[0] - x * d - y * t * sign, w.b[1] - y * d + x * t * sign];
        const lit = (d, t) => mark(...pt(d, t), ink.pale || ink);
        search: for (let d = Math.round(0.8 * ppm); d < Math.min(L - th, 2 * ppm); d += 2) {
          let t = Math.round(th);
          while (t < 2 * ppm && lit(d, t)) t++;
          if (t < 0.8 * ppm) continue;
          for (let r = t - 1; r >= 0.8 * ppm; r--) {
            let j = d;
            while (j > -0.2 * ppm && lit(j, r)) j--;
            if (j > 0.4 * ppm || d - j < 0.65 * ppm) continue;
            const b = pt(j, r),
              side = fold(w.b, b);
            if (!side || side * sign > 0) continue;
            const corner = pt(d, r);
            if (stairs.some((q) => corner[0] >= q.x && corner[0] <= q.x + q.w && corner[1] >= q.y && corner[1] <= q.y + q.h)) continue;
            walls.push(
              { a: pt(d, 0), b: corner, ops: [] },
              { a: corner, b, ops: [] },
              { a: w.b, b, ops: [{ k: 'd', s: 0, e: hyp(j, r), side, hinge: 0, doubt: true }] }
            );
            break search;
          }
        }
      }
    }
    // An entrance between the plan and a labelled porch identifies the
    // facade. Discard the outer line of posts only when it has no doors.
    for (const word of words)
      if (/^porch$/i.test(word.text)) {
        const p = [(word.x0 + word.x1) / 2, (word.y0 + word.y1) / 2];
        for (const w of walls) {
          if (!w.ops.some((o) => o.k === 'd') || pos(p, w) < 0 || pos(p, w) > segLen(w)) continue;
          const [x, y] = dirOf(w),
            normal = (q) => (q[1] - w.a[1]) * x - (q[0] - w.a[0]) * y;
          const d = normal(p),
            depth = (q) => normal(q) * Math.sign(d);
          if (Math.abs(d) < th || Math.abs(d) > 2 * ppm) continue;
          const outer = walls.filter((s) => Math.min(depth(s.a), depth(s.b)) > Math.abs(d));
          if (
            !outer.some((s) => s.ops.some((o) => o.k === 'w')) ||
            outer.some((s) => s.ops.some((o) => o.k === 'd') || Math.max(depth(s.a), depth(s.b)) > 4 * ppm)
          )
            continue;
          // A narrow strip immediately beside the entry can be its jamb.
          // Keep sidelights when the model spans the width of the frame.
          w.ops = w.ops.filter(
            (o) =>
              !(
                o.k === 'w' &&
                weakGlass.has(o) &&
                o.e - o.s <= 2 * th &&
                w.ops.some((q) => q.k === 'd' && Math.min(Math.abs(q.s - o.e), Math.abs(q.e - o.s)) < 1.5 * th)
              )
          );
          // Dashed roof lines can join two porch windows into one strip.
          // Look for matching narrow slots flanking it.
          const windows = w.ops.filter((o) => o.k === 'w').sort((a, b) => a.s - b.s);
          const blank = (t) => !mark(w.a[0] + x * t, w.a[1] + y * t);
          for (let i = 0; i < windows.length; i++) {
            let j = i;
            while (j + 1 < windows.length && windows[j + 1].s - windows[j].e < th) j++;
            if (j === i) continue;
            const a = Math.round(windows[i].s),
              b = Math.round(windows[j].e);
            const slots = [];
            for (let t = Math.max(1, Math.floor(a - 3 * th)); t < Math.min(segLen(w), b + 3 * th); t++) {
              if (!blank(t) || blank(t - 1)) continue;
              const s = t;
              while (t < segLen(w) && blank(t)) t++;
              if (t - s > ppm * 0.3 && t - s <= th * 2.5 && t < segLen(w)) slots.push({ s, e: t });
            }
            const left = slots.find((q) => Math.abs(q.e - a) < th);
            const right = slots.find((q) => Math.abs(q.s - b) < th);
            if (left && right && right.s > left.e && Math.abs(left.e - left.s - right.e + right.s) < th / 2) {
              w.ops = w.ops.filter((o) => !windows.slice(i, j + 1).includes(o));
              for (const q of [left, right]) w.ops.push({ ...q, k: 'w', doubt: true });
            }
            i = j;
          }
          const onPorch = (s) => [s.a, s.b].every((q) => pos(q, w) >= -ppm && pos(q, w) <= segLen(w) + ppm);
          walls = walls.filter((s) => !onPorch(s) || Math.min(depth(s.a), depth(s.b)) < Math.abs(d) * 0.6);
          // Stop a side wall at the facade when its last stub runs into
          // the posts and carries no opening beyond the corner.
          for (const s of walls)
            if (s !== w && onPorch(s) && !s.ops.length && angDiff(angOf(w), angOf(s)) > 85) {
              const corner = cross(w, s);
              if (!corner || Math.min(depth(s.a), depth(s.b)) >= 0) continue;
              if (depth(s.b) > th) s.b = corner;
              if (depth(s.a) > th) s.a = corner;
            }
          break;
        }
      }
    return walls;
  }
  function furnish(o) {
    if (o.ink?.dark && o.style === 'solid' && o.ppm > 0) {
      const copy = o.walls.map(w => ({ ...w, ops: (w.ops || []).map(q => ({ ...q })) }));
      o = { ...o, walls: blueprintWalls(o, copy) };
    }
    // openings far too narrow to walk or look through are flaws in the drawing, or where a piece touches the wall
    const { ppm } = o, walls = o.walls.map(w => ({ ...w, ops: (w.ops || []).filter(q => q.e - q.s > ppm * (q.k === 'w' ? 0.3 : q.k === 'd' || o.style !== 'line' ? 0.45 : 0)) })); if (o.style !== 'line') return { walls, items: fitted({ ...o, walls }) };
    const X = walls.flatMap(w => [w.a[0], w.b[0]]), Y = walls.flatMap(w => [w.a[1], w.b[1]]), B = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)], r = ppm * 0.22, rim = w => [[0, 0], [0, 1], [1, 2], [1, 3]].some(([i, k]) => Math.abs(w.a[i] - B[k]) < 3 + ppm * 0.05 && Math.abs(w.b[i] - B[k]) < 3 + ppm * 0.05);
    const loose = walls.filter(w => !(w.ops || []).some(o => o.k === 'd' && o.e - o.s > ppm * 0.55) && segLen(w) < ppm * 2.7 && !rim(w)), items = furniture({ ...o, walls: walls.filter(w => !loose.includes(w)) });
    const on = (w, q) => { const lv = Math.abs(w.b[1] - w.a[1]) < Math.abs(w.b[0] - w.a[0]), [i, j] = lv ? [0, 1] : [1, 0], [p0, p1, s0, s1] = lv ? [q.x, q.x + q.w, q.y, q.y + q.h] : [q.y, q.y + q.h, q.x, q.x + q.w], v = (w.a[j] + w.b[j]) / 2, lo = Math.min(w.a[i], w.b[i]), hi = Math.max(w.a[i], w.b[i]); if (v < s0 - r || v > s1 + r) return false; { const solid = segLen(w) - (w.ops || []).reduce((n, o) => n + o.e - o.s, 0), inn = Math.min(hi, p1 + r) - Math.max(lo, p0 - r); return inn > 0 && inn > solid * 0.55; } };
    return { walls: walls.filter(w => !loose.includes(w) || !items.some(q => on(w, q))), items };
  }

  const api = { read, stairs, drawings, titles, sideView, furniture, fixtures, furnish, textLines, parseMeasure, findScale,flatten, quad, invert3, apply3, inkOf, DIM, _: { parts, strokes, dist, segLen, off, pos, angOf, angDiff, cross, wallInk, unwall, tidy } };
  root.MapRead = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
