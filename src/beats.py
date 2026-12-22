"""Narration sync: for each scene, anchor points (narration fraction -> diagram time) so the animation
shows each item when the narrator speaks about it. Also an audit of narrated sentences that no visual element covers."""
import re

STOP = set("""about above after again against also among another because been before being below between both cannot could does doing down during each from further have having here hers herself himself into itself just more most once only other ought ours over same should some such than that their theirs them themselves then there these they this those through under until very what when where which while whom will with would your yours yourself yourselves every always never often first second third next last make made take takes used uses using like than even well only much many must need needs know knows keep keeps give gives gets into onto upon what whatever""".split())
NUM = {'one': '1', 'two': '2', 'three': '3', 'four': '4'}

def toks(s):
    out = set()
    for w in re.findall(r"[A-Za-z0-9']+", s.lower()):
        w = NUM.get(w, w)
        if w in STOP or (len(w) < 4 and not w.isdigit()): continue
        for suf in ('ing', 'es', 's', 'ed'):
            if len(w) > 5 and w.endswith(suf): w = w[:-len(suf)]; break
        out.add(w)
    return out

def sentences(n):
    return re.findall(r"[^.!?]+[.!?]+", n) or [n]

def align(items, sents):
    """Monotonic alignment of items to sentence indices maximising word overlap."""
    n, m = len(items), len(sents)
    if n == 0: return []
    st = [toks(s) for s in sents]; it = [toks(x) for x in items]
    sc = [[len(it[i] & st[j]) for j in range(m)] for i in range(n)]
    NEG = -1e9
    best = [[NEG] * m for _ in range(n)]; prev = [[0] * m for _ in range(n)]
    for j in range(m): best[0][j] = sc[0][j] - 0.01 * j
    for i in range(1, n):
        run, arg = NEG, 0
        for j in range(m):
            if best[i - 1][j] > run: run, arg = best[i - 1][j], j
            best[i][j] = run + sc[i][j]; prev[i][j] = arg
    j = max(range(m), key=lambda k: best[n - 1][k]); out = [j]
    for i in range(n - 1, 0, -1): j = prev[i][j]; out.append(j)
    out.reverse()
    total = sum(sc[i][out[i]] for i in range(n))
    if total == 0: out = [min(m - 1, round(i * m / n)) for i in range(n)]
    return out

def fracs(sents):
    tot = sum(len(s) for s in sents) or 1; acc = 0; f = []
    for s in sents: f.append(acc / tot); acc += len(s)
    return f

def items_of(sc):
    d, S = sc['d'], sc.get('s') or {}
    if d == 'cards':
        cyc = S.get('cycle', 2.4); n = len(S.get('items', []))
        return [f"{a} {b}" for a, b in S['items']], [k * cyc + 0.05 for k in range(n)], n * cyc - 0.05
    if d == 'timeline':
        cyc = S.get('cycle', 2.2); n = len(S.get('events', []))
        return [f"{a} {b}" for a, b in S['events']], [k * cyc + 0.05 for k in range(n)], n * cyc - 0.05
    if d == 'flow' and S.get('path'):
        st = S.get('step', 1.4); P = S['path']
        return [S['nodes'][k][2] for k in P], [k * st + 0.05 for k in range(len(P))], len(P) * st - 0.05
    if d == 'matrix':
        cyc = S.get('cycle', 2.2); n = len(S['cols'])
        return list(S['cols']), [k * cyc + 0.05 for k in range(n)], n * cyc - 0.05
    if d == 'sync':
        a, b = S['span']; L = S.get('loop', 12)
        notes = S.get('notes', [])
        return [x[1] for x in notes], [(x[0] - a) / (b - a) * L * 0.9 for x in notes], L * 0.9
    if d == 'plan':
        caps = S.get('caps', [])
        end = max([c[1] for c in caps] + [k[0] for a in S.get('actors', []) for k in a.get('p', [])] + [S.get('loop', 10) * 0.9])
        end = min(end, S.get('loop', 10) - 0.05)
        return [c[2] for c in caps], [c[0] for c in caps], end
    if d == 'bars':
        n = len(S.get('items', []))
        return [x[0] for x in S['items']], [k * 0.25 for k in range(n)], n * 0.25 + 1.2
    return [], [], None

def beats(sc, f=None):
    items, T, end = items_of(sc)
    if end is None: return None
    sents = sentences(sc['n']); f = f or fracs(sents)
    js = align(items, sents) if items else []
    pts = [[0.0, 0.0]]
    for k, j in enumerate(js):
        fk = f[j] + (0.02 if j > 0 else 0)
        if fk > pts[-1][0] + 0.01 and T[k] > pts[-1][1]: pts.append([round(fk, 3), round(T[k], 2)])
    pts.append([1.0, round(max(end, pts[-1][1] + 0.1), 2)])
    return pts

def audit(sc):
    """Sentences whose content words are not covered by any visual text in the scene."""
    S = sc.get('s') or {}
    vis = set()
    def add(x):
        if isinstance(x, str): vis.update(toks(x))
    add(sc.get('h', ''))
    for p in sc.get('p', []): add(p)
    for k in ('items', 'events'):
        for it in S.get(k, []):
            for x in it: add(x)
    for c in S.get('caps', []): add(c[2])
    for b in S.get('bubbles', []): add(b[4])
    for l in S.get('labels', []): add(l[4])
    for nd in (S.get('nodes') or {}).values(): add(nd[2])
    if isinstance(S.get('cols'), list):
        for x in S['cols']: add(x)
    for r in S.get('rows', []) if isinstance(S.get('rows'), list) else []:
        if isinstance(r, (list, tuple)) and r: add(r[0])
    for ln in S.get('lanes', []):
        add(ln[0])
        for bb in ln[2]: add(bb[2])
    for nt in S.get('notes', []): add(nt[1])
    add(S.get('title', ''))
    gaps = []
    for s in sentences(sc['n']):
        t = toks(s)
        if len(t) >= 3 and len(t & vis) / len(t) < 0.2: gaps.append(s.strip())
    return gaps
