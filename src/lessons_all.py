import importlib, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
def load():
    out = {}
    import content; importlib.reload(content); out[1] = (content.LESSONS, content.PHASE_TEST)
    for n in [0] + list(range(2, 12)):
        if os.path.exists(f"p{n}.py"):
            m = importlib.import_module(f"p{n}"); importlib.reload(m)
            out[n] = (getattr(m, f"P{n}"), getattr(m, f"TEST{n}"))
    # Lessons added later go in additions.py with the lesson they follow, so existing ids never change.
    if os.path.exists("additions.py"):
        m = importlib.import_module("additions"); importlib.reload(m)
        for after, les in m.ADD:
            n = int(after.split('.')[0]); L = out[n][0]
            ids = [l['id'] for l in L]
            if les['id'] in ids: continue
            L.insert(ids.index(after) + 1 if after in ids else len(L), les)
        for n, qs in getattr(m, 'TEST_ADD', {}).items():
            out[n][1].extend(q for q in qs if q not in out[n][1])
    cases = refs = None
    if os.path.exists("cases.py"):
        m = importlib.import_module("cases"); importlib.reload(m); cases = m.CASES
    if os.path.exists("refs.py"):
        m = importlib.import_module("refs"); importlib.reload(m); refs = m.REFS
    return out, cases, refs
