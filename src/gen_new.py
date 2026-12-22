# One-shot narration for any scene that has no clip yet. LANG=en or hi.
import os, sys, hashlib, subprocess, importlib, glob, soundfile as sf
sys.path.insert(0, '.')
from kokoro_onnx import Kokoro
k = Kokoro("/home/claude/tts/kokoro-v1.0.int8.onnx", "/home/claude/tts/voices-v1.0.bin")
LANG = os.environ.get('LANG_', 'en')
jobs = []
if LANG == 'en':
    import lessons_all
    ph, cases, _ = lessons_all.load()
    for n in sorted(ph):
        for l in ph[n][0]:
            for i, s in enumerate(l['scenes']): jobs.append((f"{l['id']}_{i}", s['n']))
    outdir, voice, lang = 'audio_d', 'bm_daniel', 'en-gb'
else:
    HI = {}
    for f in sorted(glob.glob('hi*.py')):
        b = os.path.basename(f)[:-3]
        if b[2:].isdigit(): HI.update(importlib.import_module(b).HI)
    jobs = sorted(HI.items()); outdir, voice, lang = 'audio_hi', 'hm_psi', 'hi'
todo = [(n, t) for n, t in jobs if not os.path.exists(f"{outdir}/{n}_{hashlib.md5(t.encode()).hexdigest()[:8]}.mp3")]
print(LANG, 'to do', len(todo), flush=True)
for name, text in todo:
    out = f"{outdir}/{name}_{hashlib.md5(text.encode()).hexdigest()[:8]}.mp3"
    s, sr = k.create(text, voice=voice, speed=1.0, lang=lang)
    sf.write(f"tmp_{LANG}.wav", s, sr)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", f"tmp_{LANG}.wav", "-ac", "1", "-ar", "24000", "-b:a", "40k", out], check=True)
    print("done", name, round(len(s) / sr, 1), flush=True)
print('finished', LANG, flush=True)
