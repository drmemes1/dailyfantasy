"""Juniper's cloud recordings in the build (owner's decision, December 2026; docs/VOICE.md).

The Studio records lines with ElevenLabs into the public-assets bucket, filed by sha256("text|voice|model") in the
voice_clips table (src/server/record.ts). The build does no recording of its own with a cloud voice: for each line it
takes the best recording that exists for the line's exact words, and keeps Piper only for lines nobody has recorded yet.

    1. the line's own model in the current voice (final lines: the best model; drafts: the fast model)
    2. the other model in the current voice (a final line waiting for its upgrade, or a draft that was final before)
    3. the same words in an earlier voice or model (until the full re-record after a change is done)
    4. otherwise nothing: the line is "unrecorded" (owner, December 2026: never the old Piper voice). The game says it
       live with the fast model on the owner's tester car, cached there, and skips it everywhere else
       (voice/unrecorded.json lists them, names excepted: a name is never sent anywhere).

Piper stays only for desk builds that cannot read the project at all (no Supabase settings, not on Vercel: the tests
and local runs), so they still have a voice. A Vercel build never ships Piper.

Downloads are kept in .cache/voice-clips/<hash>.mp3 (Vercel and GitHub Actions keep .cache between builds), so a
rebuild downloads only recordings it has never seen. The old-voice check: the build prints, and writes into
voice/report.json, how many lines are still in Piper or in an old voice, with their ids.

isfinal() and the hash mirror src/voice/plan.ts: change both together (tests/unit/voice.test.ts runs both).
"""
import hashlib, json, math, os, re, sys, urllib.request

sys.path.insert(0, os.path.dirname(__file__))
import published   # noqa: E402  the publishable-key reader, which refuses a secret key

CACHE = '.cache/voice-clips'
DEFAULTS = {'voice': '', 'best': 'eleven_v3', 'fast': 'eleven_flash_v2_5'}
MODEL = re.compile(r'^[a-z0-9_]{3,40}$')
VOICE = re.compile(r'^[A-Za-z0-9]{10,40}$')


def sha(s):
    return hashlib.sha256(s.encode('utf-8')).hexdigest()


def clip_hash(text, voice, model):
    return sha(f'{text}|{voice}|{model}')


def line_key(key, kind):
    return 'name:' + key if kind == 'name' else key


def isfinal(key, kind, rules, marks):
    m = marks.get(line_key(key, kind))
    if m in ('final', 'draft'):
        return m == 'final'
    if kind == 'name':
        return True
    return any(re.search(r['match'], key) for r in rules['final'])


def km(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


def voice_lines(narration, landmarks, weights=None):
    """Every recorded line with its kind; landmarks near home are marked `near` (only they are recorded in batches).
    weights: {beat id: weight} from content/surprises.json, so the Studio records the beats the game picks most first."""
    home = landmarks.get('home') or {}
    near = set()
    for p in landmarks.get('places', []):
        if home and p.get('lat') is not None and km(home['lat'], home['lon'], p['lat'], p['lon']) <= home.get('radiusKm', 16.09):
            near.add(f"lm_{p['id'].replace('-', '_')}_")
    out = []
    for k, t in narration['lines'].items():
        if k.startswith('lm_'):
            out.append({'key': k, 'text': t, 'kind': 'landmark', 'near': any(k.startswith(n) for n in near)})
        else:
            line = {'key': k, 'text': t, 'kind': 'line'}
            w = next((v for b, v in (weights or {}).items() if k == b or k.startswith(b + '_')), None)
            if w is not None and w != 1:
                line['weight'] = w   # how often the game picks this beat: recorded sooner when it's higher
            out.append(line)
    for k, name in narration.get('names', {}).items():
        out.append({'key': k, 'text': name + '!', 'kind': 'name'})
    return out


def settings(fetch):
    """The current voice and models from the Studio's narration settings."""
    c = fetch('POST', '/rest/v1/rpc/get_public_config', {}) or {}
    pick = lambda k, d, rx: c.get('narration.' + k) if isinstance(c.get('narration.' + k), str) and rx.match(c['narration.' + k]) else d
    return {'voice': pick('voice_juniper', '', VOICE), 'best': pick('model_recorded', DEFAULTS['best'], MODEL), 'fast': pick('model_live', DEFAULTS['fast'], MODEL)}


def choose(line, m, rules, marks, by_line):
    """The recording to ship for this line, or None (Piper). Returns (row, why)."""
    past = [r for r in by_line.get(line_key(line['key'], line['kind']), []) if r['text_hash'] == sha(line['text'])]
    if not past:
        return None, 'unrecorded'
    final = isfinal(line['key'], line['kind'], rules, marks)
    want, other = (m['best'], m['fast']) if final else (m['fast'], m['best'])
    for model, why in ((want, 'current'), (other, 'current')):
        for r in past:
            if r['voice_id'] == m['voice'] and r['model'] == model:
                return r, why
    return past[-1], 'old voice'


def gather(lines, rules, env=os.environ, fetch=None, download=None):
    """{key -> mp3 bytes} for lines with a cloud recording, and the report. Empty when the project can't be read."""
    keys = [line_key(l['key'], l['kind']) for l in lines]
    report = {'cloud': 0, 'old_voice': 0, 'unrecorded': len(lines), 'unrecorded_keys': keys[:100], 'piper': 0, 'piper_keys': [],
              'old_voice_keys': [], 'desk': False, 'note': ''}
    try:
        fetch = fetch or published.http_fetch(env)
        m = settings(fetch)
        recorded = fetch('POST', '/rest/v1/rpc/voice_recorded', {}) or []
        marks = fetch('POST', '/rest/v1/rpc/voice_line_statuses', {}) or {}
    except published.Unavailable as e:
        desk = not env.get('VERCEL')
        report.update(note=f'cloud recordings not read: {e}' + ('; a desk build, so Piper speaks' if desk else '; no line is spoken in Piper'),
                      desk=desk, piper=len(lines) if desk else 0, piper_keys=keys[:100] if desk else [])
        return {}, report
    base = (env.get('VITE_SUPABASE_URL') or '').rstrip('/')
    download = download or (lambda h: urllib.request.urlopen(f'{base}/storage/v1/object/public/public-assets/voice/{h}.mp3', timeout=30).read())
    by_line = {}
    for r in recorded:
        by_line.setdefault(r['line_key'], []).append(r)
    os.makedirs(CACHE, exist_ok=True)
    clips, unrec, old = {}, [], []
    for l in lines:
        r, why = choose(l, m, rules, marks, by_line)
        lk = line_key(l['key'], l['kind'])
        if r is None:
            unrec.append(lk)
            continue
        path = os.path.join(CACHE, r['hash'] + '.mp3')
        if not os.path.exists(path):
            try:
                # Only re-fetch an existing object. Never regenerate a paid recording.
                for attempt in range(3):
                    try:
                        data = download(r['hash'])
                        if not data:
                            raise OSError('empty voice object')
                        break
                    except OSError:
                        if attempt == 2:
                            raise
            except Exception as e:
                print('voice: could not download', lk, e)
                unrec.append(lk)
                continue
            with open(path, 'wb') as f:
                f.write(data)
        with open(path, 'rb') as f:
            clips[lk] = f.read()
        if why == 'old voice':
            old.append(lk)
    report.update(cloud=len(clips) - len(old), old_voice=len(old), unrecorded=len(unrec), unrecorded_keys=unrec[:100], old_voice_keys=old[:100],
                  voice=m['voice'], models={'best': m['best'], 'fast': m['fast']})
    return clips, report
