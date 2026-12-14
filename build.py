import json, os, sys, tarfile, urllib.request, wave, io, shutil, subprocess
subprocess.check_call([sys.executable, "tools/build_content.py"])   # validates the content; a bad entry stops the build
# (it also writes .stage/flags.json, with the database flags when GROO_CONTENT_SOURCE=published: tools/published.py)
D = json.load(open("narration.json"))
# Everything that is copied as it is (scripts, data, recordings) goes into .stage/. Vite then builds the pages
# (index.html, diagnostics.html, test.html) into public/ and copies .stage/ alongside them.
S = ".stage"
shutil.rmtree(S + "/audio", ignore_errors=True)   # no stale recordings from earlier builds
os.makedirs(S + "/audio", exist_ok=True)
for f in ("tiles.js", "map.js", "cars.js", "garage.js", "world.json", "rides.json", "places.json", "content.js", "family.js", "together.js", "book.js", "front.js", "overlay.js", "heygroo.js"):
    shutil.copy(f, f"{S}/{f}")
for d in ("routes", "vendor", "assets", ".well-known", "bench"):   # .well-known: the Tesla public key (docs/TESLA.md)
    if os.path.isdir(d):   # assets/cars is optional: without it the game draws a simple car
        shutil.copytree(d, f"{S}/{d}", dirs_exist_ok=True)
# On-device listening (docs/LISTENING.md): the speech models and the browser runtime, served from our own domain.
subprocess.check_call([sys.executable, "tools/fetch_models.py"])
os.makedirs(S + "/vendor/ort", exist_ok=True)
for f in ("ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"):
    shutil.copy("node_modules/onnxruntime-web/dist/" + f, S + "/vendor/ort/" + f)
# Juniper's voice (chosen by the owner from the samples, 9 December 2026): Piper's Southern English female voice.
NAME, PACE = "en-gb-southern_english_female-low", 1.05
URL = f"https://github.com/rhasspy/piper/releases/download/v0.0.2/voice-{NAME}.tar.gz"
# Juniper's voice and the recordings already made live in .cache/, which Vercel keeps between builds of a project
# (and GitHub Actions caches), so a build downloads the voice once and only records lines whose words changed.
VOICE, CACHE = ".cache/voice", ".cache/audio"
os.makedirs(VOICE, exist_ok=True)
tgz = os.environ.get("VOICE_TGZ", f"{VOICE}/{NAME}.tar.gz")
if not os.path.exists(tgz):
    urllib.request.urlretrieve(URL, tgz)
with tarfile.open(tgz) as t:
    for m in t.getmembers():
        if m.isfile() and os.path.basename(m.name).startswith(NAME + ".onnx"):
            m.name = os.path.basename(m.name)
            t.extract(m, VOICE)
from piper import PiperVoice
try:
    from piper import SynthesisConfig
    cfg = SynthesisConfig(length_scale=PACE)
except Exception:
    cfg = None
voice = PiperVoice.load(f"{VOICE}/{NAME}.onnx")
try:
    import lameenc
except Exception as e:
    lameenc = None
    print("no mp3 encoder:", e)
import base64, hashlib
os.makedirs(CACHE, exist_ok=True)
made = {"recorded": 0, "cached": 0}


def record(text, rate=64):
    """Juniper saying the text, as mp3 bytes (or wav without the encoder)."""
    key = os.path.join(CACHE, hashlib.sha1(f"{text}|{rate}|{PACE}|{NAME}|{bool(lameenc)}".encode()).hexdigest())
    if os.path.exists(key):
        made["cached"] += 1
        return open(key, "rb").read()
    made["recorded"] += 1
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        if cfg is not None:
            voice.synthesize_wav(text, w, syn_config=cfg)
        else:
            voice.synthesize_wav(text, w)
    data = buf.getvalue()
    if lameenc:
        with wave.open(io.BytesIO(data)) as r:
            pcm = r.readframes(r.getnframes()); sr = r.getframerate()
        enc = lameenc.Encoder(); enc.set_bit_rate(rate); enc.set_in_sample_rate(sr); enc.set_channels(1); enc.set_quality(2)
        data = enc.encode(pcm) + enc.flush()
    open(key, "wb").write(data)
    return data


# The Studio's ElevenLabs recordings, where a line has one for its exact words (tools/voice_clips.py); Piper otherwise.
# voice/lines.json is what the Studio's Voice page plans from; voice/report.json is the old-voice check.
sys.path.insert(0, "tools")
import voice_clips
_beats = json.load(open("content/surprises.json"))
_weights = {b["id"]: b.get("weight", 1) for v in _beats.values() if isinstance(v, list) for b in v if isinstance(b, dict) and "id" in b}
LINES = voice_clips.voice_lines(D, json.load(open("content/landmarks.json")), _weights)
clips, report = voice_clips.gather(LINES, json.load(open("content/recording.json")))
DESK = report.get("desk", False)   # the project can't be read and this isn't Vercel: Piper keeps desk builds talking
ext = "mp3" if lameenc or not DESK else "wav"

os.makedirs(f"{S}/voice", exist_ok=True)
json.dump({"lines": LINES, "rules": json.load(open("content/recording.json"))}, open(f"{S}/voice/lines.json", "w"), separators=(",", ":"))
json.dump(report, open(f"{S}/voice/report.json", "w"), indent=1)
print(f"voice: {report.get('cloud', 0)} lines in the cloud voice, {report.get('old_voice', 0)} in an earlier cloud voice, "
      f"{report.get('unrecorded', 0)} unrecorded, {report.get('piper', 0)} in Piper. {report.get('note', '')}")
# A line with no ElevenLabs recording ships no audio (never the old Piper voice): the game says it live on the
# owner's tester car, or skips it. voice/unrecorded.json is its words, for that live line; names are never in it.
n, unrecorded = 0, {}
for k, text in D["lines"].items():
    data = clips.get(k) or (record(text) if DESK else None)
    if data is None:
        unrecorded[k] = text
        continue
    open(f"{S}/audio/{k}.{ext}", "wb").write(data)
    n += 1
json.dump(unrecorded, open(f"{S}/voice/unrecorded.json", "w"), separators=(",", ":"))
available = D["lines"].keys() - unrecorded.keys()
spoken = sorted(k for k in available if k.endswith("_q") and k[:-2]+"_a" in available)
json.dump({"ext": ext, "spokenQuestions": spoken, "recordings": sorted(available), "voice": report.get("voice", ""), "model": (report.get("models") or {}).get("fast", "")}, open(f"{S}/audio/format.json", "w"))
print("built", n, "clips;", len(unrecorded), "lines unrecorded (live on the tester car, skipped elsewhere)")

# The names pack: every name on Juniper's list in one file. A family that turns it on downloads the whole list,
# so the name they typed is looked up on their own device and never sent anywhere.
os.makedirs(f"{S}/names", exist_ok=True)
# Only recorded names (or Piper on a desk build): a name nobody recorded is left out, and Juniper doesn't say it.
pack = {k: base64.b64encode(d).decode() for k, name in D.get("names", {}).items()
        if (d := clips.get("name:" + k) or (record(name + "!", 32) if DESK else None))}
json.dump({"schema": 1, "ext": ext, "names": pack}, open(f"{S}/names/pack.json", "w"), separators=(",", ":"))
print("names pack:", len(pack), "names,", os.path.getsize(f"{S}/names/pack.json") // 1024, "KB")
print(f"recordings: {made['recorded']} new, {made['cached']} from the cache in {CACHE}")
