import json, os, sys, tarfile, urllib.request, wave, io, shutil, subprocess
subprocess.check_call([sys.executable, "tools/build_content.py"])   # validates the content; a bad entry stops the build
D = json.load(open("narration.json"))
shutil.rmtree("public/audio", ignore_errors=True)   # no stale recordings from earlier builds
os.makedirs("public/audio", exist_ok=True)
for f in ("index.html", "test.html", "tiles.js", "map.js", "cars.js", "garage.js", "world.json", "rides.json", "places.json", "content.js", "flags.json"):
    shutil.copy(f, "public/" + f)
for d in ("routes", "vendor", "assets"):
    if os.path.isdir(d):   # assets/cars is optional: without it the game draws a simple car
        shutil.copytree(d, "public/" + d, dirs_exist_ok=True)
URL = "https://github.com/rhasspy/piper/releases/download/v0.0.2/voice-en-us-lessac-medium.tar.gz"
os.makedirs("_voice", exist_ok=True)
tgz = os.environ.get("VOICE_TGZ", "_voice/v.tar.gz")
if not os.path.exists(tgz):
    urllib.request.urlretrieve(URL, tgz)
with tarfile.open(tgz) as t:
    for m in t.getmembers():
        if m.isfile() and os.path.basename(m.name).startswith("en-us-lessac-medium.onnx"):
            m.name = os.path.basename(m.name)
            t.extract(m, "_voice")
from piper import PiperVoice
try:
    from piper import SynthesisConfig
    cfg = SynthesisConfig(length_scale=1.12)
except Exception:
    cfg = None
voice = PiperVoice.load("_voice/en-us-lessac-medium.onnx")
try:
    import lameenc
except Exception as e:
    lameenc = None
    print("no mp3 encoder:", e)
n = 0
for k, text in D["lines"].items():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        if cfg is not None:
            voice.synthesize_wav(text, w, syn_config=cfg)
        else:
            voice.synthesize_wav(text, w)
    raw = buf.getvalue()
    if lameenc:
        with wave.open(io.BytesIO(raw)) as r:
            pcm = r.readframes(r.getnframes()); rate = r.getframerate()
        enc = lameenc.Encoder(); enc.set_bit_rate(64); enc.set_in_sample_rate(rate); enc.set_channels(1); enc.set_quality(2)
        open(f"public/audio/{k}.mp3", "wb").write(enc.encode(pcm) + enc.flush())
    else:
        open(f"public/audio/{k}.wav", "wb").write(raw)
    n += 1
json.dump({"ext": "mp3" if lameenc else "wav"}, open("public/audio/format.json", "w"))
print("built", n, "clips")
