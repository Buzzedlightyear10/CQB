// How a figure moves between its keyframes: one flowing path instead of a stop at every point, and a real walk on it
// (feet that stay where they land, weight shifting from leg to leg, hips turning into the step, head leading the turn).
// Everything is a function of the time alone, so a scene can be scrubbed backwards. No page or 3D code in here.
(function (root) {
  const DT = 1 / 60, hyp = Math.hypot, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const soft = u => u * u * (3 - 2 * u), CUT = 11; // faster than CUT metres a second is a jump in the scene, not a run
  const wrap = a => ((a % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;

  // smooth monotone curve through (T, Y): passes every key, never overshoots, stands still where two keys are equal
  function curve(T, Y, damp) {
    const n = T.length, h = [], d = [], m = Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) { h[i] = Math.max(1e-4, T[i + 1] - T[i]); d[i] = (Y[i + 1] - Y[i]) / h[i]; }
    for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]) * (damp ? damp[i] : 1); }
    return t => {
      if (t <= T[0]) return Y[0]; if (t >= T[n - 1]) return Y[n - 1];
      let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
      const u = clamp((t - T[i]) / h[i]), u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * Y[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (3 * u2 - 2 * u3) * Y[i + 1] + (u3 - u2) * h[i] * m[i + 1];
    };
  }

  // p: keyframes [t, x, y, degrees, level?]; k: metres for one unit; fh: height of a level
  function path(p, k, fh) {
    const T = p.map(q => q[0]), P = p.map(q => [q[1] * k, q[2] * k, (q[4] || 0) * fh]), S = [0], A = [p[0][3] || 0];
    for (let i = 1; i < p.length; i++) { S[i] = S[i - 1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]); A[i] = A[i - 1] + (((p[i][3] || 0) - A[i - 1]) % 360 + 540) % 360 - 180; }
    // slow down for a corner, stop to turn back
    const damp = P.map((q, i) => { if (!i || i === P.length - 1) return 1; const a = P[i - 1], b = P[i + 1], l = hyp(q[0] - a[0], q[1] - a[1]) * hyp(b[0] - q[0], b[1] - q[1]); return l < 1e-9 ? 0 : Math.sqrt(clamp((1 + ((q[0] - a[0]) * (b[0] - q[0]) + (q[1] - a[1]) * (b[1] - q[1])) / l) / 2)); });
    const s = curve(T, S, damp), ang = curve(T, A), holds = S.filter((v, i) => !i || i === S.length - 1 || S[i + 1] - v < 1e-6 || v - S[i - 1] < 1e-6 || damp[i] < 0.35);
    const on = d => { d = clamp(d, 0, S[S.length - 1]); let i = 0; while (i < S.length - 2 && d > S[i + 1]) i++; const l = S[i + 1] - S[i] || 1, u = S.length > 1 ? clamp((d - S[i]) / l) : 0, a = P[i], b = P[i + 1] || a; return [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)]; };
    return t => { // round the corners a little, but not where the figure stands
      const d = s(t); let r = 0.24; for (const h of holds) r = Math.min(r, Math.abs(d - h)); const o = [0, 0, 0];
      if (r < 1e-4) return [...on(d), ang(t)];
      for (const q of [-1, -0.5, 0, 0.5, 1]) { const v = on(d + q * r); for (let j = 0; j < 3; j++) o[j] += v[j] / 5; } return [...o, ang(t)];
    };
  }

  // o.seed: which man this is, so a team doesn't step in lockstep or sway as one (stride a few per cent longer or shorter, own idle rhythm)
  function make(p, k = 1, fh = 3, o = {}) {
    if (!p || !p.length) p = [[0, 0, 0, 0]];
    const rnd = j => { if (o.seed === undefined) return 0.5; const v = Math.sin((o.seed + 1) * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
    const stride = 1 + 0.1 * (rnd(1) - 0.5), sway = 2 * Math.PI / (4.2 + 1.8 * rnd(2)), look = 2 * Math.PI / (6.5 + 3 * rnd(3)), ph1 = 6.283 * rnd(4), ph2 = 6.283 * rnd(5), lag = 1.1 * (rnd(6) - 0.5);
    const at = path(p, k, fh), N = Math.ceil((p[p.length - 1][0] + 0.6) / DT) + 1, X = [], Z = [], Y = [], A = [], V = [], F = [0], rad = Math.PI / 180;
    for (let i = 0; i < N; i++) { const q = at(i * DT); X[i] = q[0]; Z[i] = q[1]; Y[i] = q[2]; A[i] = q[3] * rad; }
    const g = (B, i) => B[clamp(i, 0, N - 1)], get = (B, t) => { const f = clamp(t / DT, 0, N - 1), i = Math.floor(f); return i >= N - 1 ? B[N - 1] : mix(B[i], B[i + 1], f - i); };
    const cut = i => hyp(X[i] - X[i - 1], Z[i] - Z[i - 1]) > CUT * DT, mean = (B, t, a, b) => { let s = 0; for (let j = 0; j < 7; j++) s += get(B, t + a + (b - a) * j / 6); return s / 7; };
    const go = [0]; for (let i = 1; i < N; i++) go[i] = cut(i) ? 0 : hyp(X[i] - X[i - 1], Z[i] - Z[i - 1]) + 0.2 * Math.abs(A[i] - A[i - 1]); // turning on the spot takes steps too
    for (let i = 0; i < N; i++) { let s = 0; for (let j = -8; j <= 8; j++) s += g(go, i + j); V[i] = s / 17 / DT; }
    // hips turn part of the way into the direction of travel
    const B = []; for (let i = 0; i < N; i++) { const a = clamp(i - 1, 0, N - 1), b = clamp(i + 1, 0, N - 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = hyp(dx, dz), c = Math.cos(A[i]), s = Math.sin(A[i]); B[i] = l < 1e-5 || l > CUT * DT * 2 ? 0 : 0.85 * ((-dx * s + dz * c) / l) * Math.tanh(3 * (dx * c + dz * s) / l) * clamp(V[i] / 0.7); }
    const H = B.map((_, i) => { let s = 0; for (let j = -10; j <= 10; j++) s += g(B, i + j); return s / 21; });

    // steps: whole ones between two halts, so nobody freezes with a foot in the air
    const feet = [[], []], order = []; let phase = 0;
    const land = (f, ph, i, rest, d, from, base = ph) => { const yaw = A[i] + H[i] * (rest ? 0 : 1), side = f ? 1 : -1, w = 0.115; const q = { f, ph, from, base, rest, x: X[i] - Math.sin(yaw) * side * w, z: Z[i] + Math.cos(yaw) * side * w, y: Y[i], yaw: yaw + side * (rest ? 0.2 : 0.07) }; feet[f].push(q); return q; };
    const halt = i => { for (const f of [0, 1]) land(f, phase, i, 1, 0, phase); };
    halt(0); order.push(1);
    for (let i = 1; i < N; i++) {
      F[i] = phase; if (cut(i)) { phase += 1; F[i] = phase; halt(i); order.push(order[order.length - 1]); continue; }
      if (go[i] < 0.03 * DT) continue;
      let e = i, still = 0, dist = 0, raw = 0; const R = [];
      while (e < N && !cut(e) && still < 7) { still = go[e] < 0.03 * DT ? still + 1 : 0; dist += go[e]; raw += go[e] / (stride * clamp(0.32 + 0.15 * V[e], 0.32, 0.92)); R.push(raw); e++; }
      if (dist < 0.13) { for (let j = i; j < e; j++) F[j] = phase; i = e - 1; continue; } // a shift of weight, no step
      const n = Math.max(2, Math.round(raw)), base = phase, last = e - 1; for (let j = i; j < e; j++) { const u = R[j - i] / raw; F[j] = base + (u + lag * clamp(((e - i) * DT / n - 0.2) / 0.12) * Math.sin(2 * Math.PI * u) / (2 * Math.PI)) * n; } // each man's own rhythm inside the move
      const when = ph => { let a = i, b = last; while (a < b) { const m = (a + b) >> 1; if (F[m] < ph) a = m + 1; else b = m; } return a; };
      // the foot on the side of the move goes first, otherwise the rear one
      const q = when(base + 0.6), sx = -(X[q] - X[i]) * Math.sin(A[i]) + (Z[q] - Z[i]) * Math.cos(A[i]), fx = (X[q] - X[i]) * Math.cos(A[i]) + (Z[q] - Z[i]) * Math.sin(A[i]);
      let f = base ? 1 - order[base] : Math.abs(sx) > Math.abs(fx) ? (sx > 0 ? 1 : 0) : fx < 0 ? 0 : 1; // after that they alternate
      order[base] = 1 - f;
      for (let j = 1; j <= n; j++, f = 1 - f) { const t = when(base + j), d = mix(0.16, -0.34, clamp((V[t] - 1.1) / 2.4)), rest = j >= n - 1 ? 1 : 0; land(f, base + j, rest ? last : when(base + j + (1 + d) / 2), rest, d, Math.max(base, base + j - 1 + d), base); order[base + j] = f; }
      phase = base + n; for (let j = e; j < N; j++) F[j] = phase; i = e - 1;
    }

    // one foot at a phase: where the sole is, how high, and its pitch (+ toes up)
    function foot(f, ph, v) {
      const L = feet[f]; let i = L.length - 1; while (i > 0 && L[i].ph > ph) i--;
      const a = L[i], b = L[i + 1], amp = clamp(v / 1.3, 0.3, 1), up = q => q.rest ? 0 : 0.24 * amp; let pitch = 0, lift = 0, u = 0, e = 0;
      if (b && ph > b.from) {
        u = clamp((ph - b.from) / Math.max(0.05, b.ph - b.from)); e = u < 0.5 ? 2.1 * u * u * (1 - 0.095238 * u) : 1 - 2.1 * (1 - u) ** 2 * (1 - 0.095238 * (1 - u));
        lift = (0.05 + 0.075 * clamp(v / 2.2)) * Math.sin(Math.PI * Math.pow(u, 0.8)); const r = clamp((b.from - b.base) / 0.16); pitch = mix(-0.62 * amp * r, up(b), soft(clamp(u * 1.25))) - 0.45 * amp * (1 - r) * Math.sin(Math.PI * u);
      } else {
        if (b && ph > b.base) { const w = clamp(1 - (b.from - ph) / 0.42) * clamp((ph - b.base) / 0.16); pitch = -0.62 * amp * w * w; }
        if (!pitch) pitch = up(a) * clamp(1 - (ph - a.ph) / 0.2);
      }
      const q = e ? b : a; return { x: e ? mix(a.x, b.x, e) : a.x, z: e ? mix(a.z, b.z, e) : a.z, y: (e ? mix(a.y, b.y, e) : a.y) + lift, yaw: e ? a.yaw + wrap(b.yaw - a.yaw) * e : a.yaw, pitch, rest: e ? mix(a.rest, b.rest, e) : a.rest, air: u > 0 && u < 1 ? 1 : 0 };
    }

    function state(t) {
      const ph = get(F, t), v = get(V, t), yaw = get(A, t), n = Math.floor(ph + 1e-6), fr = clamp(ph - n), side = (order[Math.min(n, order.length - 1)] ? 1 : -1), w = clamp(v / 0.9), c = Math.cos(yaw), s = Math.sin(yaw), h = 0.12;
      const vel = q => [(get(X, q + h) - get(X, q - h)) / (2 * h), (get(Z, q + h) - get(Z, q - h)) / (2 * h)], a = vel(t - 0.09), b = vel(t + 0.09), lim = q => clamp(q, -14, 14), ax = lim((b[0] - a[0]) / 0.18), az = lim((b[1] - a[1]) / 0.18), vx = clamp((a[0] + b[0]) / 2, -5, 5), vz = clamp((a[1] + b[1]) / 2, -5, 5);
      const hips = mean(H, t, -0.05, 0.05) - clamp(yaw - mean(A, t, -0.3, 0.02), -0.4, 0.4);
      // standing: weight drifts slowly from foot to foot and the eyes scan a little, each man in his own rhythm (fades out as he walks)
      const rest = (1 - w) * (1 - w), sw = Math.sin(sway * t + ph1), sc = Math.sin(look * t + ph2) + 0.35 * Math.sin(2.3 * look * t + ph1);
      return {
        x: get(X, t), y: get(Y, t), z: get(Z, t), yaw, v, w, phase: ph, hips: hips + rest * 0.045 * Math.sin(sway * t + ph1 - 0.6) + side * 0.09 * w * Math.cos(Math.PI * fr) * -(0.4 + 0.6 * Math.abs(vx * c + vz * s) / Math.max(0.2, hyp(vx, vz))),
        lean: clamp(0.05 * w + 0.045 * (vx * c + vz * s) + 0.016 * (ax * c + az * s), -0.07, 0.27), roll: clamp(0.02 * (vz * c - vx * s) + 0.012 * (az * c - ax * s), -0.12, 0.12) + rest * 0.018 * sw,
        head: clamp(mean(A, t, 0.1, 0.3) - yaw, -0.6, 0.6) + rest * 0.055 * sc, bob: -0.016 * w * Math.cos(2 * Math.PI * ph) - 0.022 * w - 0.014 * Math.max(0, v - 1.5), lat: side * 0.026 * w * Math.sin(Math.PI * fr) + rest * 0.016 * sw, swing: side * Math.cos(Math.PI * fr) * w,
        feet: [foot(0, ph, v), foot(1, ph, v)],
      };
    }
    return { state, steps: feet, end: (N - 1) * DT, top: Math.max(...V), pos: t => [get(X, t), get(Z, t), get(Y, t)] };
  }
  const api = { make, curve, path };
  root.CQBMotion = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
