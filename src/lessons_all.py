import importlib, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
def load():
    out = {}
    import content; importlib.reload(content); out[1] = (content.LESSONS, content.PHASE_TEST)
    for n in range(2, 12):
        if os.path.exists(f"p{n}.py"):
            m = importlib.import_module(f"p{n}"); importlib.reload(m)
            out[n] = (getattr(m, f"P{n}"), getattr(m, f"TEST{n}"))
    cases = refs = None
    if os.path.exists("cases.py"):
        m = importlib.import_module("cases"); importlib.reload(m); cases = m.CASES
    if os.path.exists("refs.py"):
        m = importlib.import_module("refs"); importlib.reload(m); refs = m.REFS
    return out, cases, refs
