import json, base64, glob, hashlib, os, sys
sys.path.insert(0, '.')
import content as c, lessons_all, tts_text
b64 = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
fonts = {
 '__SAIRA600__': glob.glob('fontsource-saira*/files/saira-condensed-latin-600-normal.woff2')[0],
 '__SAIRA700__': glob.glob('fontsource-saira*/files/saira-condensed-latin-700-normal.woff2')[0],
 '__PLEX400__': glob.glob('fontsource-ibm*/files/ibm-plex-sans-latin-400-normal.woff2')[0],
 '__PLEX500__': glob.glob('fontsource-ibm*/files/ibm-plex-sans-latin-500-normal.woff2')[0],
 '__PLEX600__': glob.glob('fontsource-ibm*/files/ibm-plex-sans-latin-600-normal.woff2')[0],
 '__ARCHIVO__': 'font-archivo.woff2',
}
ph, cases, refs = lessons_all.load()
only = [int(x) for x in os.environ.get('PHASES', '').split(',') if x] or sorted(ph)
phases = []
for p in c.PHASES:
    p = dict(p)
    if p['n'] in ph and p['n'] in only: p['full'] = ph[p['n']][0]
    phases.append(p)
tests = {str(n): ph[n][1] for n in ph if n in only}
# Shown lesson numbers follow the order in each phase; the id stays the key for audio, films and progress.
for p in phases:
    for i, l in enumerate(p.get('full') or []): l['num'] = f"{p['n']}.{i + 1}"
import m3 as _m3
for (lid, si), spec in c.S3.items():
    for l in next(p for p in phases if p['n'] == 1)['full']:
        if l['id'] == lid: l['scenes'][si]['s3'] = spec
for p in phases:
    for l in p.get('full') or []:
        for i, sc in enumerate(l['scenes']):
            if (l['id'], i) in _m3.M3:
                sc['m3'] = _m3.M3[(l['id'], i)]
                if sc.get('s') is not None: sc['s']['sec'] = True
# Card scenes staged in 3D (scenes3d_cards.py). The cards stay available behind the view switch.
import scenes3d_cards as _s3c
_s3 = dict(_s3c.SC)
for p in phases:
    for l in p.get('full') or []:
        for i, sc in enumerate(l['scenes']):
            if f"{l['id']}/{i}" in _s3:
                assert sc['d'] == 'cards', (l['id'], i)
                sc['m3'] = _s3.pop(f"{l['id']}/{i}")
if _s3 and not os.environ.get('PHASES'): print('3D scenes without a lesson:', sorted(_s3))
# Doctrine pass: proper room entries (pie, corners, the L) in every entry animation.
import doctrine, fixes
FIXED = []
for p in phases:
    for l in p.get('full') or []:
        for i, sc in enumerate(l['scenes']):
            if fixes.apply(l['id'], i, sc): FIXED.append(f"{l['id']}_{i}")
for l in (cases or []):
    for i, sc in enumerate(l['scenes']):
        if fixes.apply(l['id'], i, sc): FIXED.append(f"{l['id']}_{i}")
print('hand fixes:', FIXED)
DOC = []
for p in phases:
    for l in p.get('full') or []:
        for i, sc in enumerate(l['scenes']):
            if sc['d'] == 'plan' and sc.get('s') and doctrine.apply(sc['s'], (l['id'], i)): DOC.append(f"{l['id']}_{i}")
for l in (cases or []):
    for i, sc in enumerate(l['scenes']):
        if sc['d'] == 'plan' and sc.get('s') and doctrine.apply(sc['s'], (l['id'], i)): DOC.append(f"{l['id']}_{i}")
print('doctrine pass:', len(DOC), DOC)
json.dump({'L': [l for p in phases for l in (p.get('full') or [])] + (cases or [])}, open('proc.json', 'w'))
# Narration sync anchors and callouts for narrated points not otherwise drawn.
import beats as _beats, callouts as _call
def _sync(lid, i, sc):
    if sc['d'] in ('cards', 'plan', 'flow', 'timeline', 'matrix', 'sync', 'bars'):
        try: sc['beats'] = _beats.beats(sc)
        except Exception as e: print('beats fail', lid, i, e)
    C = _call.CALL.get(f"{lid}_{i}")
    if C:
        sents = _beats.sentences(sc['n']); fr = _beats.fracs(sents) + [1.0]; out = []
        for pre, txt in C:
            j = next((k for k, s in enumerate(sents) if s.strip().startswith(pre)), None)
            if j is None: print('callout miss', lid, i, pre); continue
            out.append([round(fr[j], 3), round(min(1.0, fr[j + 1] + 0.03), 3), txt])
        sc['callouts'] = out
for p in phases:
    for l in p.get('full') or []:
        for i, sc in enumerate(l['scenes']): _sync(l['id'], i, sc)
for l in (cases or []):
    for i, sc in enumerate(l['scenes']): _sync(l['id'], i, sc)
# Keep new-phase plan figures clear of the caption strip at the bottom.
for p in phases:
    if p['n'] not in (8, 9, 10): continue
    for l in p.get('full') or []:
        for sc in l['scenes']:
            S = sc.get('s') or {}
            if sc['d'] != 'plan' or not S.get('caps'): continue
            for bb in S.get('bubbles', []):
                if bb[3] >= 250: bb[3] = 22
                if bb[2] > 380: bb[2] = 380
            for lb in S.get('labels', []):
                if lb[3] >= 266: lb[3] = 256
            for a in S.get('actors', []):
                for k in a['p']:
                    if k[2] >= 276 and not a.get('heli'): k[2] = 262
data = {"title": c.COURSE_TITLE, "sub": c.COURSE_SUB, "phases": phases, "ladder": c.LADDER, "annexes": c.ANNEXES,
        "tests": tests, "cases": cases if os.environ.get('CASES', '1') == '1' else None, "refs": refs or {}, "kit": __import__("kit").KIT, "videos": (__import__("videos").VIDEOS if os.path.exists("videos.py") else {}), "grade": (__import__("grade").GRADE if os.path.exists("grade.py") else None)}
LANGS = os.environ.get('LANGS', 'en,hi').split(',')
KBPS = os.environ.get('KBPS')  # e.g. 24 for the phone edition
import subprocess, importlib
def enc(p):
    if not KBPS: return p
    os.makedirs(f'audio_m{KBPS}', exist_ok=True)
    q = f"audio_m{KBPS}/" + p.replace('/', '__')
    if not os.path.exists(q):
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', p, '-ac', '1', '-ar', '22050', '-b:a', f'{KBPS}k', q], check=True)
    return q
def find(name, text, d='audio_d'):
    p = f"{d}/{name}_{hashlib.md5(text.encode()).hexdigest()[:8]}.mp3"
    return enc(p) if os.path.exists(p) else None
AFILES = os.environ.get('AUDIO_FILES')  # folder: write clips as files beside the page instead of embedding
_b64 = b64
def b64(p):
    if not AFILES or p == 'silent.mp3': return _b64(p)
    import shutil
    os.makedirs(os.path.join(AFILES, 'a'), exist_ok=True)
    base = os.path.basename(p); lang = 'h' if 'audio_hi' in p else 'e'
    key = base.split('__')[-1].rsplit('_', 1)[0]
    os.makedirs(os.path.join(AFILES, 'a', lang), exist_ok=True)
    name = f"{lang}/{key}.mp3"
    shutil.copyfile(p, os.path.join(AFILES, 'a', name))
    return 'URL:a/' + name
# Hindi text
HI, HIW = {}, None
for f in sorted(p for p in glob.glob('hi*.py') if os.path.basename(p)[2:-3].isdigit()):
    m = importlib.import_module(os.path.basename(f)[:-3]); HI.update(getattr(m, 'HI', {}))
    if hasattr(m, 'HI_WELCOME'): HIW = m.HI_WELCOME
audio = {}; missing = []; mh = []
if 'en' in LANGS:
    p = find('welcome', tts_text.WELCOME)
    if p: audio['welcome'] = 'data:audio/mpeg;base64,' + b64(p)
if 'hi' in LANGS and HIW:
    p = find('welcome', HIW, 'audio_hi')
    if p: audio['hi:welcome'] = 'data:audio/mpeg;base64,' + b64(p)
audio['silent'] = 'data:audio/mpeg;base64,' + b64('silent.mp3')
L = [l for q in phases if q.get('full') for l in q['full']] + (data['cases'] or [])
for l in L:
    for i, s in enumerate(l['scenes']):
        k = f"{l['id']}_{i}"
        if 'hi' in LANGS and k in HI:
            s['nh'] = HI[k]
            p = find(k, HI[k], 'audio_hi')
            if p: audio['hi:' + k] = 'data:audio/mpeg;base64,' + b64(p)
            else: mh.append(k)
        if 'en' in LANGS:
            p = find(k, s['n'])
            if p: audio[k] = 'data:audio/mpeg;base64,' + b64(p)
            else: missing.append(k)
# Measured narration timing: anchor the animation to when each sentence is really spoken.
import timing as _tm
def _paths(l, i, s):
    k = f"{l['id']}_{i}"
    pe = f"audio_d/{k}_{hashlib.md5(s['n'].encode()).hexdigest()[:8]}.mp3"
    ph = f"audio_hi/{k}_{hashlib.md5(s['nh'].encode()).hexdigest()[:8]}.mp3" if s.get('nh') else None
    return pe, ph
_tm.probe_all([p for l in L for i, s in enumerate(l['scenes']) for p in _paths(l, i, s)])
def _calls(lid, i, fr):
    C = _call.CALL.get(f"{lid}_{i}"); sents = _beats.sentences(L_by[lid]['scenes'][i]['n']); fr = fr + [1.0]; out = []
    for pre, txt in C or []:
        j = next((q for q, x in enumerate(sents) if x.strip().startswith(pre)), None)
        if j is not None: out.append([round(fr[j], 3), round(min(1.0, fr[j + 1] + 0.03), 3), txt])
    return out or None
L_by = {l['id']: l for l in L}; _tmn = [0, 0]
for l in L:
    for i, s in enumerate(l['scenes']):
        pe, ph = _paths(l, i, s); ne = len(_beats.sentences(s['n']))
        r = _tm.starts(pe, s['n'])
        if r and len(r[0]) == ne:
            s['dur'] = round(r[1], 2); _tmn[0] += 1
            if s.get('beats'): s['beats'] = _beats.beats(s, r[0])
            if s.get('callouts'): s['callouts'] = _calls(l['id'], i, r[0])
        if ph:
            rh = _tm.starts(ph, s['nh'])
            if rh:
                s['durH'] = round(rh[1], 2)
                if len(rh[0]) == ne:
                    _tmn[1] += 1
                    if s.get('beats'): s['beatsH'] = _beats.beats(s, rh[0])
                    if s.get('callouts'): s['calloutsH'] = _calls(l['id'], i, rh[0])
print('measured timing: en', _tmn[0], 'hi', _tmn[1])
audio = {k: (v.split('base64,URL:', 1)[1] if 'base64,URL:' in v else v) for k, v in audio.items()}
# Cinematic films rendered in Blender (website and desktop builds only)
_fmb = 0
FD = os.environ.get('FILMS_DIR', 'films')
if AFILES and os.path.isdir(FD):
    import shutil as _sh
    os.makedirs(os.path.join(AFILES, 'f'), exist_ok=True)
    for l in L:
        for i, s in enumerate(l['scenes']):
            src = os.path.join(FD, f"{l['id']}_{i}.mp4")
            if os.path.exists(src):
                dst = os.path.join(AFILES, 'f', f"{l['id']}_{i}.mp4")
                if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src): _sh.copy2(src, dst)
                s['film'] = f"f/{l['id']}_{i}.mp4"; _fmb += os.path.getsize(src)
data['filmMB'] = round(_fmb / 1e6) if _fmb else 0
print('films', sum(1 for l in L for s in l['scenes'] if s.get('film')), data['filmMB'], 'MB')
data['mobile'] = os.environ.get('MOBILE') == '1'
data['web'] = bool(AFILES) and not os.environ.get('DESKTOP')
data['desktop'] = bool(os.environ.get('DESKTOP'))
data['langs'] = LANGS
# Pictures: pic/<phase>.webp fills the screen, pic/t<phase>.webp is its tile on the phase strip. Files beside the
# page on the website and in the desktop app, inside it in the single-file edition.
pics = {}
for p in sorted(glob.glob('pic/*.webp')):
    n = os.path.basename(p)
    if AFILES:
        import shutil as _sh2
        os.makedirs(os.path.join(AFILES, 'p'), exist_ok=True); _sh2.copyfile(p, os.path.join(AFILES, 'p', n))
        pics[n[:-5]] = f"p/{n}?{hashlib.md5(open(p, 'rb').read()).hexdigest()[:6]}"
    else: pics[n[:-5]] = 'data:image/webp;base64,' + _b64(p)
data['pics'] = pics
html = open('template.html').read()
for k, v in fonts.items(): html = html.replace(k, _b64(v))
html = html.replace('__THEME__', open('theme.css').read() + open('map.css').read())
import base64 as _b64
_nph = len([p for p in phases if p.get('full')]); _nls = sum(len(p.get('full') or []) for p in phases)
html = html.replace('__COVER__', pics['cover']).replace('__NPH__', str(_nph)).replace('__NLS__', str(_nls))
html = html.replace('__DATA__', json.dumps(data, ensure_ascii=False).replace('</', '<\\/'))
if os.environ.get('INERT', '1') == '1' and not AFILES:
    # Keep clips out of the JavaScript parser: inert text blocks at the end of the page, decoded only when played.
    blocks = []; small = {}
    for n, (k, v) in enumerate(audio.items()):
        if v.startswith('data:') and k != 'silent':
            small[k] = f'el:au{n}'; blocks.append(f'<script type="text/plain" id="au{n}">{v.split(",", 1)[1]}</script>')
        else: small[k] = v
    html = html.replace('__AUDIO__', json.dumps(small))
    _h, _sep, _t = html.rpartition('</body>'); html = _h + '\n'.join(blocks) + '\n</body>' + _t
else:
    html = html.replace('__AUDIO__', json.dumps(audio))
html = html.replace('__THREE__', open('vendor/three.iife.min.js').read())
# Surface photos for the 3D view (Poly Haven, CC0), embedded so the view works offline.
_tex = {k: 'data:image/jpeg;base64,' + _b64.b64encode(open(f'tex/{f}.jpg', 'rb').read()).decode() for k, f in dict(
    wall='painted_plaster_wall', floor='concrete_floor_worn_001', ground='gravel_concrete_03', wood='wood_cabinet_worn_long').items()}
html = html.replace('__THREE3D__', 'window.CQB_TEX = ' + json.dumps(_tex) + ';\n' + open('motion.js').read() + '\n' + open('three3d.js').read())
# Build a map: reads drawings and turns them into places to walk round.
html = html.replace('__MAP__', '\n'.join(open(f'{f}.js').read() for f in ('mapread', 'mapgeo', 'mapscene', 'mapkit', 'mapplay', 'mapui')))
html = html.replace('__DIAGRAMS__', open('diagrams.js').read())
html = html.replace('__APP__', open('scroll.js').read() + open('guide.js').read() + open('app.js').read())
out = sys.argv[1] if len(sys.argv) > 1 else 'preview.html'
if AFILES:
    # Website mode: home-screen app with offline support.
    import shutil, hashlib as _hl
    head = ('<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png">'
            '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">'
            '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="CQB">')
    html = html.replace('<meta name="theme-color"', head + '<meta name="theme-color"', 1)
    ver = _hl.md5(html.encode()).hexdigest()[:10]
    open(os.path.join(AFILES, 'sw.js'), 'w').write(open('sw_template.js').read().replace('__VER__', ver).replace('__PICS__', json.dumps(sorted(v.split('?')[0] for v in pics.values()))))
    json.dump({"name": "CQB Training Package", "short_name": "CQB", "start_url": "./index.html", "scope": "./", "display": "standalone",
               "background_color": "#000000", "theme_color": "#000000",
               "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]},
              open(os.path.join(AFILES, 'manifest.webmanifest'), 'w'))
    # PDF and text readers for Build a map: separate files, fetched when first needed
    shutil.copytree('vendor/mapkit', os.path.join(AFILES, 'mk'), dirs_exist_ok=True)
    for s in (180, 192, 512): shutil.copy(f'icon-{s}.png', os.path.join(AFILES, f'icon-{s}.png'))
if AFILES:
    html = html.replace('<p><b>iPhone:</b> the Files preview cannot run it. Use the online version link instead, or open the file on a computer.</p>', '<p><b>iPhone:</b> open this link in Safari, not inside another app.</p>')
    html = html.replace("your phone has opened the file in a preview that cannot run the course (WhatsApp, the iPhone Files preview and Android's basic HTML viewer all do this).", "the page has been opened inside an app that cannot run the course.")
    html = html.replace("<p><b>Android:</b> save the file, open your Files app, tap and hold the file, choose <i>Open with</i>, then <i>Chrome</i>.</p>", "<p><b>Android:</b> open this link in Chrome.</p>")
open(out, 'w').write(html)
print(out, round(len(html)/1e6, 2), 'MB', 'clips', len(audio), 'missing en', len(missing), missing[:4], 'hindi text', len(HI), 'missing hi audio', len(mh))
