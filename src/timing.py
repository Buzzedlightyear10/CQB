"""Measure when each narration sentence actually starts in its audio clip, so the animation can
follow the real narration rather than an estimate from sentence length. Results are cached."""
import json, os, re, subprocess
from concurrent.futures import ThreadPoolExecutor

CACHE = 'timing.json'
_c = json.load(open(CACHE)) if os.path.exists(CACHE) else {}

def split(text):
    return re.findall(r"[^.!?।]+[.!?।]+", text) or [text]

def _probe(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'silencedetect=noise=-38dB:d=0.1', '-f', 'null', '-'],
                       capture_output=True, text=True).stderr
    d = re.search(r'Duration: (\d+):(\d+):([\d.]+)', r)
    dur = int(d[1]) * 3600 + int(d[2]) * 60 + float(d[3])
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r)]
    en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r)]
    gaps = [(a, b) for a, b in zip(st, en) if a > 0.15 and b < dur - 0.15]
    return {'dur': dur, 'gaps': gaps}

def probe_all(paths):
    todo = [p for p in set(paths) if p and os.path.exists(p) and (p not in _c or _c[p].get('m') != os.path.getmtime(p))]
    with ThreadPoolExecutor(4) as ex:
        for p, r in zip(todo, ex.map(_probe, todo)):
            r['m'] = os.path.getmtime(p); _c[p] = r
    if todo: json.dump(_c, open(CACHE, 'w'))

def starts(path, text):
    """Fraction of the clip at which each sentence starts, or None if the clip can't be measured."""
    info = _c.get(path)
    if not info: return None
    sents = split(text); m = len(sents)
    if m == 1: return [0.0], info['dur']
    dur = info['dur']; gaps = info['gaps']
    tot = sum(len(s) for s in sents); acc = 0; exp = []
    for s in sents[:-1]: acc += len(s); exp.append(acc / tot * dur)
    if len(gaps) < m - 1: return None
    # choose m-1 pauses in order: long pauses near where each sentence break is expected
    n = len(gaps); NEG = -1e9
    sc = [[(b - a) * 4 - abs((a + b) / 2 - exp[k]) / max(1.0, dur * 0.12) for (a, b) in gaps] for k in range(m - 1)]
    best = [[NEG] * n for _ in range(m - 1)]; prev = [[-1] * n for _ in range(m - 1)]
    for j in range(n): best[0][j] = sc[0][j]
    for k in range(1, m - 1):
        run, arg = NEG, -1
        for j in range(n):
            if j > 0 and best[k - 1][j - 1] > run: run, arg = best[k - 1][j - 1], j - 1
            if arg >= 0: best[k][j] = run + sc[k][j]; prev[k][j] = arg
    j = max(range(n), key=lambda q: best[m - 2][q])
    if best[m - 2][j] <= NEG / 2: return None
    pick = [j]
    for k in range(m - 2, 0, -1): j = prev[k][j]; pick.append(j)
    pick.reverse()
    return [0.0] + [round(gaps[q][1] / dur, 4) for q in pick], dur
