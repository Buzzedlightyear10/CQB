// The home page's scroll scenes: a live 3D drill driven by scrolling, and a floor plan that rises into a building.
// Both ease toward the scroll position by the clock, so they stay smooth whatever the wheel or finger does, and
// nothing is drawn while it is off the screen. Scroll.home(root, options) starts them; Scroll.stop() ends them.
(function () {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = u => u * u * (3 - 2 * u);
  let off = null;

  // ---- the drill's camera ----
  // [time, turn, height, distance, how far it follows the team]: level behind the stack, up over the wall, then round.
  const PATH = [[0, -1.9, 0.34, 5.2, 1], [2.4, -1.35, 0.62, 8, 0.6], [5.2, -0.62, 0.92, 12.5, 0.15], [7.5, -0.3, 1.02, 12.5, 0], [10.8, 0.35, 0.72, 11.5, 0]];
  function camera(t, home, team, aspect) {
    let i = 0; while (i < PATH.length - 2 && t >= PATH[i + 1][0]) i++;
    const a = PATH[i], b = PATH[i + 1], e = ease(clamp((t - a[0]) / (b[0] - a[0]), 0, 1)), v = j => a[j] + (b[j] - a[j]) * e, f = v(4);
    return { az: v(1), el: v(2), r: v(3) * (aspect < 1 ? 1.75 - 0.4 * f : 1.02), tx: home.tx + (team.x - home.tx) * f, ty: 0.6 + 0.3 * f - (aspect < 1 ? 0.5 : 0), tz: home.tz + (team.z - home.tz) * f };
  }

  // ---- the plan that stands up ----
  // Our own sample house: each wall from a to b, with doors (d), windows (w) and openings (g) along it.
  const WALLS = [[[1234, 528], [188, 528], [['d', 352, 443], ['g', 500, 639]]], [[589, 528], [589, 875], [['d', 19, 110]]], [[740, 528], [740, 875], [['g', 6, 112]]], [[903, 528], [903, 875], [['d', 19, 106]]],
    [[188, 875], [1234, 875], [['w', 120, 270], ['d', 429, 530], ['w', 794, 939]]], [[1234, 161], [188, 161], [['w', 137, 291], ['w', 527, 674], ['w', 781, 931]]], [[188, 161], [188, 875], [['w', 106, 296], ['w', 457, 605]]],
    [[785, 161], [785, 528], [['d', 34, 125], ['d', 259, 350]]], [[1234, 161], [1234, 875], [['w', 72, 180], ['w', 221, 330], ['w', 457, 606]]], [[740, 646], [903, 646], [['d', 14, 97]]]];
  const ROOMS = [['Living room', 480, 345], ['Kitchen', 1010, 345], ['Bedroom 1', 390, 700], ['Hall', 664, 620], ['Bath', 822, 770], ['Bedroom 2', 1068, 700]];
  const FACE = ['#F2F4F4', '#8D9396', '#5C6164', '#B3B8BA'];
  function house(c, u, turn) {
    const k = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    const e = ease(u), yaw = e * 0.62 + turn, pit = (90 - e * 56) * Math.PI / 180, S = Math.min(w / 1230, h / 960) * (1 - 0.04 * e), T = 16, Z = 150 * e;
    const P = (x, y, z) => { const X = x - 711, Y = y - 518, a = X * Math.cos(yaw) - Y * Math.sin(yaw), b = X * Math.sin(yaw) + Y * Math.cos(yaw), near = b * Math.cos(pit) + z * Math.sin(pit), d = 1 / (1 - near * 0.00022); return [w / 2 + a * S * d, h / 2 + (b * Math.sin(pit) - z * Math.cos(pit)) * S * d, near]; };
    const blocks = [], sum = p => p.reduce((s, q) => s + q[2], 0);
    const add = (a, b, z0, z1) => {
      if (z1 - z0 < 0.5 && e > 0.02) return;
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, n = [-dy / L * T / 2, dx / L * T / 2], q = [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], sides = [];
      if (z1 > z0 + 0.5) for (let i = 0; i < 4; i++) { const o = q[i], r = q[(i + 1) % 4]; sides.push([[P(...o, z0), P(...r, z0), P(...r, z1), P(...o, z1)], i % 2 ? 2 : Math.abs(dx) > Math.abs(dy) ? 1 : 3]); }
      blocks.push({ top: q.map(p => P(...p, z1)), sides, d: P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (z0 + z1) / 2)[2] });
    };
    for (const [A, B, ops] of WALLS) {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), at = s => [A[0] + (B[0] - A[0]) * s / L, A[1] + (B[1] - A[1]) * s / L]; let s = 0;
      const cut = (a, b, z0, z1) => { const n = Math.max(1, Math.ceil((b - a) / 110)); for (let i = 0; i < n; i++) add(at(a + (b - a) * i / n), at(a + (b - a) * (i + 1) / n), z0, z1); };
      for (const [o, a, b] of ops) { if (a > s) cut(s - (s ? 0 : T / 2), a, 0, Z); if (o === 'w') { cut(a, b, 0, Z * 0.38); cut(a, b, Z * 0.82, Z); } else if (o === 'd') cut(a, b, Z * 0.84, Z); s = b; }
      cut(s, L + T / 2, 0, Z);
    }
    const poly = (p, f) => { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fillStyle = g.strokeStyle = f; g.fill(); g.lineWidth = 1.2; g.stroke(); };
    g.globalAlpha = e; poly([[180, 153], [1242, 153], [1242, 883], [180, 883]].map(p => P(...p, 0)), '#26292B'); g.globalAlpha = 1;
    blocks.sort((a, b) => a.d - b.d).forEach(b => { b.sides.sort((m, n) => sum(m[0]) - sum(n[0])).forEach(([p, c]) => poly(p, FACE[c])); poly(b.top, FACE[0]); });
    g.globalAlpha = clamp(1 - e * 1.6, 0, 1); g.fillStyle = '#C3C7C9'; g.font = '600 14px Archivo, sans-serif'; g.textAlign = 'center';
    for (const [t, x, y] of ROOMS) { const p = P(x, y, 0); g.fillText(t, p[0], p[1]); } g.globalAlpha = 1;
  }

  // o: { scene, film, reduce, view3d }. root holds .sc (the drill) and .rise (the plan).
  function home(root, o) {
    stop();
    const drill = root.querySelector('.sc'), stage = drill.querySelector('.sc-v'), lines = [...drill.querySelectorAll('.sc-t')], rail = [...drill.querySelectorAll('.rail i')];
    const rise = root.querySelector('.rise'), cv = rise.querySelector('canvas');
    const LEN = 10.6, SPLIT = [0, 1.7, 4.9, 7], through = el => { const r = el.getBoundingClientRect(), n = r.height - innerHeight; return n > 0 ? clamp(-r.top / n, 0, 1) : 1; };
    let want = 0, now = 0, rest = 90, seen = false, mounted = false, raf = 0, last = 0, up = 0, upWant = 0, turn = 0, turnWant = 0, riseSeen = false, line = -1, dead = false;
    const words = () => { const t = want * LEN, n = SPLIT.filter(s => t >= s).length - 1; if (n === line) return; line = n; lines.forEach((l, i) => l.classList.toggle('on', i === n)); rail.forEach((l, i) => l.classList.toggle('on', i <= n)); };
    const read = () => {
      const a = o.reduce ? 0.97 : through(drill), b = o.reduce ? 1 : clamp((through(rise) - 0.06) / 0.62, 0, 1);
      if (Math.abs(a - want) > 1e-5) { want = a; rest = 40; } upWant = b; words(); if (riseSeen && !raf) { last = 0; raf = requestAnimationFrame(lift); }
    };
    // the plan
    function lift(t) {
      raf = 0; if (dead) return; const f = o.reduce ? 1 : 1 - Math.exp(-Math.min(60, last ? t - last : 16) / 110); last = t;
      up += (upWant - up) * f; turn += (turnWant - turn) * f; house(cv, up, turn);
      if (riseSeen && Math.abs(upWant - up) + Math.abs(turnWant - turn) > 4e-4) raf = requestAnimationFrame(lift);
    }
    let drag = null;
    cv.addEventListener('pointerdown', e => { drag = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (er) { } });
    cv.addEventListener('pointermove', e => { if (drag === null) return; turnWant += (e.clientX - drag) * 0.008; drag = e.clientX; read(); });
    for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { drag = null; });
    // the drill: live 3D where the device can, otherwise the rendered film
    function mount() {
      if (mounted || dead || !drill.isConnected) return; mounted = true;
      try {
        if (!o.view3d) throw 0;
        window.CQB3D.mount(stage, o.scene, { stage: { light: 'nvg', live: () => seen && rest > 0, at: dt => { now = o.reduce ? want : now + (want - now) * (1 - Math.exp(-dt * 7)); if (Math.abs(want - now) < 4e-4) rest--; return now * LEN; }, view: camera } });
        stage.classList.add('ready');
      } catch (e) {
        window.CQB3D && window.CQB3D.unmount(); stage.innerHTML = ''; if (!o.film) return;
        const v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.src = o.film; stage.append(v); stage.classList.add('ready', 'flat');
        if (seen && !o.reduce) v.play().catch(() => { });
      }
    }
    const watch = new IntersectionObserver(L => L.forEach(x => {
      if (x.target === drill) { seen = x.isIntersecting; rest = Math.max(rest, 40); if (seen) mount(); const v = stage.querySelector('video'); if (v && !o.reduce) seen ? v.play().catch(() => { }) : v.pause(); }
      else { riseSeen = x.isIntersecting; if (riseSeen) read(); }
    }));
    watch.observe(drill); watch.observe(rise);
    // get it ready while the menu is being read, so the first scroll does not stutter
    const idle = window.requestIdleCallback || (f => setTimeout(f, 60)), early = setTimeout(() => idle(mount, { timeout: 2500 }), 1400);

    // Turning the phone keeps your place: the same section, the same part of the way through it.
    let width = innerWidth, spot = null; const parts = () => [...root.children].filter(x => x.offsetHeight);
    const mark = () => { const s = parts().find(x => x.getBoundingClientRect().bottom > 2); if (!s) return; const r = s.getBoundingClientRect(), n = r.height - innerHeight; spot = [s, clamp(-r.top / (n > 0 ? n : r.height), 0, 1)]; };
    const scrolled = () => { if (innerWidth !== width) return; mark(); read(); };
    const sized = () => { if (innerWidth !== width) { width = innerWidth; if (spot && spot[1] + spot[0].offsetTop > 0) { const s = spot[0], n = s.offsetHeight - innerHeight; window.scrollTo(0, s.getBoundingClientRect().top + scrollY + spot[1] * (n > 0 ? n : s.offsetHeight)); } } rest = 40; read(); if (riseSeen) house(cv, up, turn); };
    addEventListener('scroll', scrolled, { passive: true }); addEventListener('resize', sized);
    if (document.fonts) document.fonts.ready.then(() => { if (!dead && riseSeen) house(cv, up, turn); });
    read(); mark();
    off = () => { dead = true; clearTimeout(early); cancelAnimationFrame(raf); watch.disconnect(); removeEventListener('scroll', scrolled); removeEventListener('resize', sized); };
  }
  function stop() { if (off) { off(); off = null; } }
  window.Scroll = { home, stop };
})();
