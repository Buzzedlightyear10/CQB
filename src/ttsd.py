import os, sys, time, subprocess, hashlib, soundfile as sf
sys.path.insert(0, '.')
import lessons_all, tts_text
from kokoro_onnx import Kokoro
import onnxruntime
k = Kokoro("/home/claude/tts/kokoro-v1.0.int8.onnx", "/home/claude/tts/voices-v1.0.bin")
def jobs():
    ph, cases, _ = lessons_all.load()
    j = [("welcome", tts_text.WELCOME)]
    for n in sorted(ph):
        for l in ph[n][0]:
            for i, s in enumerate(l['scenes']): j.append((f"{l['id']}_{i}", s['n']))
    for l in cases or []:
        for i, s in enumerate(l['scenes']): j.append((f"{l['id']}_{i}", s['n']))
    return j
SH, N = int(os.environ.get('SHARD', 0)), int(os.environ.get('SHARDS', 1))
while not os.path.exists("STOP"):
    did = False
    for idx, (name, text) in enumerate(jobs()):
        if idx % N != SH: continue
        h = hashlib.md5(text.encode()).hexdigest()[:8]
        out = f"audio_d/{name}_{h}.mp3"
        if os.path.exists(out): continue
        s, sr = k.create(text, voice="bm_daniel", speed=1.0, lang="en-gb")
        sf.write(f"tmpd{SH}.wav", s, sr)
        subprocess.run(["ffmpeg","-loglevel","error","-y","-i",f"tmpd{SH}.wav","-ac","1","-ar","24000","-b:a","40k",out], check=True)
        print("done", name, round(len(s)/sr,1), flush=True); did = True
        break
    if not did:
        print("idle", flush=True); time.sleep(20)
