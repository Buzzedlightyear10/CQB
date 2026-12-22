import os, sys, time, subprocess, hashlib, importlib, soundfile as sf
sys.path.insert(0, '.')
from kokoro_onnx import Kokoro
k = Kokoro("/home/claude/tts/kokoro-v1.0.int8.onnx", "/home/claude/tts/voices-v1.0.bin")
SH, N = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1))
def jobs():
    j = []
    import glob as _g
    fs = sorted([os.path.basename(p)[:-3] for p in _g.glob('hi*.py') if os.path.basename(p)[2:-3].isdigit()], key=lambda x: int(x[2:])) + (['hiE'] if os.path.exists('hiE.py') else [])
    for f in fs:
        m = importlib.import_module(f); importlib.reload(m)
        if hasattr(m, 'HI_WELCOME'): j.append(('welcome', m.HI_WELCOME))
        j += sorted(m.HI.items())
    return j
while not os.path.exists("STOPH"):
    did = False
    for idx, (name, text) in enumerate(jobs()):
        if idx % N != SH: continue
        out = f"audio_hi/{name}_{hashlib.md5(text.encode()).hexdigest()[:8]}.mp3"
        if os.path.exists(out): continue
        s, sr = k.create(text, voice="hm_psi", speed=1.0, lang="hi")
        sf.write(f"tmph{SH}.wav", s, sr)
        subprocess.run(["ffmpeg","-loglevel","error","-y","-i",f"tmph{SH}.wav","-ac","1","-ar","24000","-b:a","32k",out], check=True)
        print("done", name, round(len(s)/sr, 1), flush=True); did = True; break
    if not did: time.sleep(20)
