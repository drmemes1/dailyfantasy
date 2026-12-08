"""Bring published content from the database into the build (decision D10, revised).

The car never talks to the database. Instead, when GROO_CONTENT_SOURCE=published, the build reads the live publication
(current_content_manifest(), readable by anyone with the publishable key) and the feature flags, checks every question
with the same rules as the content files, and ships what passes. Juniper then records the new lines as usual (build.py).

    GROO_CONTENT_SOURCE=published   use the published questions in place of content/trivia.txt
    GROO_REQUIRE_PUBLISHED=1        fail the build if the publication can't be read (otherwise fall back to the files)
    VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY   where to read it (the publishable key only; a secret key is refused)

Only trivia is taken from the database so far: the other kinds stay in the content files. A question with a problem is
left out with a warning; it never stops the build, so one bad edit can't take the game down.
"""
import base64, json, os, re, urllib.request

TIMEOUT = 20


class Unavailable(Exception):
    pass


def enabled(env=os.environ):
    return env.get('GROO_CONTENT_SOURCE', '').strip().lower() == 'published'


def required(env=os.environ):
    return env.get('GROO_REQUIRE_PUBLISHED', '').strip() in ('1', 'true', 'yes')


def is_secret_key(key):
    """True for anything that is not safe to use from a build log: secret keys and service-role JWTs."""
    if key.startswith('sb_secret_'):
        return True
    parts = key.split('.')
    if len(parts) == 3:
        try:
            body = json.loads(base64.urlsafe_b64decode(parts[1] + '=' * (-len(parts[1]) % 4)))
            return body.get('role') not in ('anon', None)
        except Exception:
            return True
    return False


def http_fetch(env=os.environ):
    """Returns a function (method, path, body) -> parsed JSON, reading the project with the publishable key."""
    url = env.get('VITE_SUPABASE_URL', '').rstrip('/')
    key = env.get('VITE_SUPABASE_PUBLISHABLE_KEY', '')
    if not url or not key:
        raise Unavailable('VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are not set')
    if not re.fullmatch(r'https://[a-z0-9.-]+(:\d+)?', url) and not url.startswith('http://127.0.0.1') and not url.startswith('http://localhost'):
        raise Unavailable('VITE_SUPABASE_URL should look like https://<project>.supabase.co')
    if is_secret_key(key):
        raise Unavailable('VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key; the build only ever uses the publishable key')

    def fetch(method, path, body=None):
        req = urllib.request.Request(url + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                     headers={'apikey': key, 'Content-Type': 'application/json', 'Accept': 'application/json'})
        if not key.startswith('sb_publishable_'):
            req.add_header('Authorization', 'Bearer ' + key)   # legacy anon JWT
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                return json.loads(r.read().decode('utf-8') or 'null')
        except Exception as e:
            raise Unavailable(f'could not read {path}: {e}') from None
    return fetch


def to_item(q, built, bc):
    """A published question in the shape of a content item (the same fields read_trivia gives)."""
    data = {k: q[k] for k in ('kind', 'choices', 'difficulty', 'collectible') if q.get(k) is not None}
    it = bc.item(id=q.get('id'), type='trivia', ages=q.get('ages') or ['all'], topic=q.get('topic'), theme=q.get('theme'),
                 place=q.get('place'), text=q.get('text') or '', answer=q.get('answer'), accept=q.get('accept') or [],
                 fact=q.get('fact'), source=q.get('source'), lang=q.get('lang') or 'en', version=q.get('version') or 1,
                 origin=q.get('origin') or 'team', reviewed=q.get('reviewed') or [], status='published',
                 created=built, updated=built, voice={'ask': f"{q.get('id')}_q", 'answer': f"{q.get('id')}_a"}, data=data)
    return it, {f"{q.get('id')}_q": it['text'], f"{q.get('id')}_a": it['fact'] or ''}


def merge(items, narration, manifest, bc, log=print):
    """Replace the file trivia with the published trivia. Returns (items, narration, publication info)."""
    built = str(manifest.get('built') or '')[:10]
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', built):
        built = bc.BASELINE
    keep = [i for i in items if i['type'] != 'trivia']
    taken = {i['id'] for i in keep}
    clips = {c for i in keep for c in (i.get('voice') or {}).values() if isinstance(c, str)}
    dropped_clips = {c for i in items if i['type'] == 'trivia' for c in (i.get('voice') or {}).values()}
    narration = {k: v for k, v in narration.items() if k not in dropped_clips or k in clips}
    added, skipped = [], []
    for q in manifest.get('items') or []:
        where = f"published {manifest.get('version')}"
        if (q.get('kind') or 'trivia') != 'trivia':
            skipped.append((q.get('id'), 'the game only plays trivia so far'))
            continue
        it, voices = to_item(q, built, bc)
        problems = []
        bc.check(it, where, problems)
        if it['id'] in taken:
            problems.append(f'id "{it["id"]}" is already used by the content files')
        for clip, text in voices.items():
            if not str(text).strip():
                problems.append(f'recording "{clip}" has no words')
        if problems:
            skipped.append((q.get('id'), '; '.join(p.split(': ', 1)[-1] for p in problems)))
            continue
        taken.add(it['id'])
        added.append(it)
        narration.update(voices)
    for qid, why in skipped:
        log(f'  ! left out {qid}: {why}')
    info = {'source': 'database', 'version': manifest.get('version'), 'built': manifest.get('built'),
            'questions': len(added), 'skipped': len(skipped)}
    if manifest.get('republished_from'):
        info['republished_from'] = manifest['republished_from']
    return keep + added, narration, info


def merge_flags(local, rows, log=print):
    """The database's feature flags over flags.json. Only flags this build knows about; partial rollouts stay off,
    because the game has no identity to roll out by (children never have accounts)."""
    out = dict(local)
    for r in rows or []:
        k = r.get('key')
        if k not in out:
            log(f'  ! flag {k} is in the database but this build has no such feature: ignored')
            continue
        on = bool(r.get('enabled'))
        if on and int(r.get('rollout_percent', 100)) < 100:
            log(f'  ! flag {k} is rolled out to {r.get("rollout_percent")}%: the game turns flags on for everyone or no one, so it stays off')
            on = False
        out[k] = on
    return out


def load(env=os.environ, fetch=None):
    """Returns (manifest, flag rows), or raises Unavailable."""
    fetch = fetch or http_fetch(env)
    manifest = fetch('POST', '/rest/v1/rpc/current_content_manifest', {})
    if not isinstance(manifest, dict) or not isinstance(manifest.get('items'), list):
        raise Unavailable('nothing has been published yet')
    flags = fetch('GET', '/rest/v1/feature_flags?select=key,enabled,rollout_percent', None)
    return manifest, flags if isinstance(flags, list) else []
