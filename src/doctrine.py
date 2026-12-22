"""Doctrine pass: rebuilds room-entry movement in plan animations.

For every plan scene where numbered operators enter a room through a door, the entry is regenerated:
  - number 1 slices the pie at the door from outside before the entry (one-sided stacks, when time allows)
  - each man clears his hard corner on the entry wall first
  - numbers 1 and 2 finish with sectors at right angles (the L): 1 deep along a side wall looking across,
    2 at the far corner of the entry wall looking deep
  - 3 and 4 take shallow points of domination either side of the door
Shots, sightings, captions and other actors are shifted to keep the story in step.
"""
import math, copy

SKIP = {('2.4', 1), ('2.5', 1), ('2.9', 1)}          # scenes that teach a deliberate variation or mistake
HOOK = {('2.3', 1)}                                    # buttonhook scenes
NOPIE = {('2.3', 0), ('2.3', 1), ('2.3', 2), ('7.3', 0), ('7.1', 2)}  # fast dynamic entries where pie would mislead
PIE_DT = 2.8
M = 26  # metre-ish margin from walls (px)

def doors_of(s):
    o = []
    for d in (s or '').split(','):
        if not d: continue
        sd, r = d.split(':'); a, b = map(float, r.split('-')); o.append((sd, min(a, b), max(a, b)))
    return o

def inside(r, p, m=0):
    return r[0] + m < p[0] < r[0] + r[2] - m and r[1] + m < p[1] < r[1] + r[3] - m

def frame(r, d):
    """Local frame for a door: origin C (door centre on the wall), n inward, u along the wall."""
    x, y, w, h = r[:4]; sd, a, b = d; c = (a + b) / 2
    if sd == 'l': C, n, u, D, lo, hi = (x, c), (1, 0), (0, 1), w, y - c, y + h - c
    elif sd == 'r': C, n, u, D, lo, hi = (x + w, c), (-1, 0), (0, 1), w, y - c, y + h - c
    elif sd == 't': C, n, u, D, lo, hi = (c, y), (0, 1), (1, 0), h, x - c, x + w - c
    else: C, n, u, D, lo, hi = (c, y + h), (0, -1), (1, 0), h, x - c, x + w - c
    return dict(C=C, n=n, u=u, D=D, lo=lo, hi=hi, hd=(b - a) / 2)

def W(F, uu, nn):
    return (F['C'][0] + F['u'][0] * uu + F['n'][0] * nn, F['C'][1] + F['u'][1] * uu + F['n'][1] * nn)

def Lc(F, p):
    dx, dy = p[0] - F['C'][0], p[1] - F['C'][1]
    return (dx * F['u'][0] + dy * F['u'][1], dx * F['n'][0] + dy * F['n'][1])

def ang(a, b):
    return round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])), 1)

def pos(p, t):
    if t <= p[0][0]: return p[0][1:3]
    for i in range(len(p) - 1):
        if t <= p[i + 1][0]:
            k = (t - p[i][0]) / max(1e-6, p[i + 1][0] - p[i][0])
            return (p[i][1] + (p[i + 1][1] - p[i][1]) * k, p[i][2] + (p[i + 1][2] - p[i][2]) * k)
    return p[-1][1:3]

def side_len(F, d):
    return F['hi'] if d > 0 else -F['lo']

def shift_scene(S, T, dt, keep=()):
    sh = lambda t: t + dt if t >= T else t
    for a in S.get('actors', []):
        if id(a) in keep: continue
        for k in a['p']: k[0] = sh(k[0])
        for key in ('nocone', 'down', 'hide', 'unseen', 'seen'):
            if key in a: a[key] = [[sh(x), sh(y)] for x, y in a[key]]
        if 'from' in a: a['from'] = sh(a['from'])
    for key in ('caps', 'bubbles'):
        for c in S.get(key, []): c[0], c[1] = sh(c[0]), sh(c[1])
    for c in S.get('shots', []): c[0] = sh(c[0])
    for c in S.get('marks', []): c[0] = sh(c[0])
    for c in S.get('labels', []):
        if c[0] is not None: c[0] = sh(c[0])
        if c[1] and c[0] is not None: c[1] = sh(c[1])
    for f in S.get('fills', []):
        if 't' in f: f['t'] = [sh(f['t'][0]), sh(f['t'][1])]
    S['loop'] = (S.get('loop') or 10) + dt

def apply(S, key):
    if key in SKIP: return False
    S0 = copy.deepcopy(S)
    changed = False
    rooms = [r for r in S.get('rooms', []) if doors_of(r[4] if len(r) > 4 else '')]
    for r in rooms:
        if r[2] * r[3] > 300 * 200: continue  # compounds and courtyards are not room clearances
        ops = [a for a in S.get('actors', []) if a.get('k', 'o') == 'o' and str(a.get('n')) in ('1', '2', '3', '4')
               and not a.get('drone') and not a.get('dog') and not a.get('heli')]
        ent = []
        for a in ops:
            P = a['p']
            first_in = next((i for i, k in enumerate(P) if inside(r, k[1:3])), None)
            if first_in is None or first_in == 0: continue
            if not all(inside(r, k[1:3], -2) for k in P[first_in:]): continue  # leaves again: handled by hand
            ent.append((a, first_in - 1))
        if not ent: continue
        ent.sort(key=lambda e: str(e[0]['n']))
        groups = {}
        for e in ent:
            po = e[0]['p'][e[1]][1:3]
            dd = min(doors_of(r[4]), key=lambda d: math.dist(frame(r, d)['C'], po))
            groups.setdefault(dd, []).append(e)
        for dd, ent in groups.items():
          if entry_group(S, r, dd, ent, key): changed = True
    if not changed: return False
    return finish_shots(S, S0)


def wall_segs(S):
    import wallcheck_lib as wl
    return wl.segs_of(S)

def entry_group(S, r, dd, ent, key):
        a1, i1 = ent[0]; p_out = a1['p'][i1][1:3]
        F = frame(r, dd)
        sides = [1 if Lc(F, a['p'][i][1:3])[0] > 0 else -1 for a, i in ent]
        split = len(set(sides)) > 1
        s = sides[0]
        if split: dirs = sides[:]
        else:
            if key in HOOK: d1 = s
            else:
                d1 = -s
                if side_len(F, -s) < side_len(F, s) * 0.6: d1 = s if side_len(F, s) > side_len(F, -s) else -s
            dirs = [d1 if k % 2 == 0 else -d1 for k in range(len(ent))]
        D = F['D']
        # pie slicing by number 1 before entry
        t0 = a1['p'][i1][0]
        has_breacher = any(str(x.get('n')) == 'B' for x in S.get('actors', []))
        pie = (not split and not has_breacher and key not in NOPIE and math.dist(p_out, F['C']) < 95 and len(ent) >= 2)
        pie_r = None
        if pie:
            import wallcheck_lib as wl
            WS = wl.segs_of(S); u0, n0 = Lc(F, p_out)
            for rr in (max(50, min(80, math.hypot(u0, n0))), 44, 36):
                ph0 = math.atan2(-n0, abs(u0)); ph1 = math.radians(98)
                pts = [p_out] + [W(F, s * rr * math.cos(ph0 + (ph1 - ph0) * k / 4), -rr * math.sin(ph0 + (ph1 - ph0) * k / 4)) for k in range(1, 5)]
                ok = all(min(wl.dist(q, w0, w1) for w0, w1 in WS) > 12 for q in pts[1:]) and not any(wl.inter(pts[k], pts[k + 1], w0, w1) for k in range(4) for w0, w1 in WS)
                if ok: pie_r = rr; break
            pie = pie_r is not None
        if pie:
            shift_scene(S, t0 + 0.01, PIE_DT, keep={id(a) for a, _ in ent})
            for a, i in ent:
                for k in a['p'][i + 1:]: k[0] += PIE_DT
                for key2 in ('nocone', 'down', 'unseen', 'seen', 'hide'):
                    if key2 in a: a[key2] = [[x + PIE_DT if x > t0 else x, y + PIE_DT if y > t0 else y] for x, y in a[key2]]
        prev_ts = -1
        used_first = {}
        L_time = None
        for idx, ((a, i), d) in enumerate(zip(ent, dirs)):
            P = a['p'][:i + 1]
            ts = P[-1][0] + (PIE_DT if pie else 0)
            if idx == 0 and pie:
                u0, n0 = Lc(F, P[-1][1:3]); rr = pie_r
                ph0 = math.atan2(-n0, abs(u0)); ph1 = math.radians(98); tt = P[-1][0]
                aim = W(F, 0, 40)
                for k in range(1, 5):
                    ph = ph0 + (ph1 - ph0) * k / 4
                    q = W(F, s * rr * math.cos(ph), -rr * math.sin(ph))
                    P.append([round(tt + 0.5 * k, 2), round(q[0], 1), round(q[1], 1), ang(q, aim)])
                back = P[i][1:3]
                P.append([round(tt + PIE_DT - 0.3, 2), back[0], back[1], ang(back, F['C'])])
                P.append([round(tt + PIE_DT, 2), back[0], back[1], ang(back, F['C'])])
            ts = max(ts, prev_ts + 0.3); prev_ts = ts
            if P[-1][0] < ts: P.append([round(ts, 2)] + list(P[-1][1:3]) + [P[-1][3]])
            start = P[-1][1:3]
            role = 'deep' if d not in used_first else None
            if role is None: role = 'shallow'
            if d not in used_first: used_first[d] = idx
            if idx == 1: role = 'L'
            sl = side_len(F, d)
            # threshold
            th = W(F, d * F['hd'] * (0.4 if d == (1 if Lc(F, start)[0] > 0 else -1) else 0.0), 8)
            su, sn = Lc(F, start)
            if sn < -4 and abs(su) > F['hd'] * 0.7:
                # step in front of the door from the stack before crossing the threshold
                ap = W(F, math.copysign(F['hd'] * 0.55, su), -12)
                ta = ts + max(0.2, math.dist(start, ap) / 160)
                P.append([round(ta, 2), round(ap[0], 1), round(ap[1], 1), ang(ap, W(F, 0, D))])
                start, ts = ap, ta
            t1 = ts + max(0.3, math.dist(start, th) / 150)
            face_in = W(F, 0, D) if (idx == 0 and role == 'deep') else W(F, d * sl, 6)
            P.append([round(t1, 2), round(th[0], 1), round(th[1], 1), ang(th, face_in)])
            # hard corner
            cu = d * max(F['hd'] * 0.5, min(sl - M, 64)); c2 = W(F, cu, 30)
            corner = W(F, d * sl, 0)
            t2 = t1 + 0.45
            P.append([round(t2, 2), round(c2[0], 1), round(c2[1], 1), ang(c2, corner)])
            P.append([round(t2 + 0.25, 2), round(c2[0], 1), round(c2[1], 1), ang(c2, corner)])
            # point of domination
            if role == 'deep':
                pod = W(F, d * max(F['hd'] * 0.5, sl - M), max(40, min(D * 0.62, D - M)))
                look = W(F, -d * side_len(F, -d) * 0.5, D * 0.85)
            elif role == 'L':
                pod = W(F, d * max(F['hd'] * 0.5 + 6, sl - M), min(34, D * 0.3))
                look = W(F, d * sl * 0.15, D - M)
            else:
                uu = d * min(F['hd'] + 34, max(F['hd'] * 0.5, sl - M - 30)); nn = min(46, D * 0.4)
                if abs(abs(uu) - max(F['hd'] * 0.5 + 6, sl - M)) < 36: nn = min(D - M, nn + 34)  # keep clear of the L man
                pod = W(F, uu, nn)
                look = W(F, -d * 10, D * 0.9)
            t3 = t2 + 0.25 + max(0.5, math.dist(c2, pod) / 110)
            P.append([round(t3, 2), round(pod[0], 1), round(pod[1], 1), ang(pod, look)])
            if role == 'L': L_time = t3
            if idx == 0 and pie: S.setdefault('bubbles', []).append([round(t0 + 0.2, 2), round(t0 + PIE_DT - 0.2, 2), round(min(400, max(80, F['C'][0])), 1), round(max(22, min(250, F['C'][1] - 40)), 1), "Number 1 slices the pie", "b"])
            a['p'] = P
            a['nocone'] = [[0, round(t0, 2)]] if (idx == 0 and pie) else [[0, round(t1 - 0.05, 2)]]
            a.pop('down', None)
            if a.get('cone', 0) < 90: a['cone'] = 120
            a['spread'] = a.get('spread') or 40
        if L_time is not None:
            bx = round(r[0] + r[2] / 2, 1); by = round(r[1] - 12 if r[1] > 34 else r[1] + 16, 1)
            S.setdefault('bubbles', []).append([round(L_time + 0.2, 2), round(L_time + 3.2, 2), bx, by, "1 and 2: sectors form an L", "b"])
        return True

def finish_shots(S, S0):
    # Re-aim shots from the operator who fired them.
    ops0 = [a for a in S0.get('actors', []) if a.get('k', 'o') == 'o' and a.get('p')]
    ops1 = [a for a in S.get('actors', []) if a.get('k', 'o') == 'o' and a.get('p')]
    for j, sh in enumerate(S.get('shots', [])):
        t_new = sh[0]; t_old = S0['shots'][j][0]
        best = min(range(len(ops0)), key=lambda k: math.dist(pos(ops0[k]['p'], t_old), (sh[1], sh[2])))
        a = ops1[best]; p = pos(a['p'], t_new)
        sh[1], sh[2] = round(p[0], 1), round(p[1], 1)
        aim = ang(p, (sh[3], sh[4]))
        for tt in (t_new - 0.2, t_new + 0.5):
            q = pos(a['p'], tt); a['p'].append([round(tt, 2), round(q[0], 1), round(q[1], 1), aim])
        a['p'].sort(key=lambda k: k[0])
        if a.get('nocone'): a['nocone'] = [[x, min(y, t_new - 0.3)] for x, y in a['nocone']]
    S['doctrine'] = True
    return True
