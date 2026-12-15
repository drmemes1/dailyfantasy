"""Bring published content from the database into the build (decision D10, revised).

The car never talks to the database. Instead, when GROO_CONTENT_SOURCE=published, the build reads the live publication
(current_content_manifest(), readable by anyone with the publishable key) and the feature flags, checks every question
with the same rules as the content files, and ships what passes. Juniper then records the new lines as usual (build.py).

    GROO_CONTENT_SOURCE=published   use the published questions in place of content/trivia.txt
    GROO_REQUIRE_PUBLISHED=1        fail the build if the publication can't be read (otherwise fall back to the files)
    VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY   where to read it (the publishable key only; a secret key is refused)

Trivia and collectible cards are taken from the database (cards only when at least one published card passes the
checks, so an empty or broken catalog never empties the card book); the other kinds stay in the content files. A question with a problem is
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
    level = q.get('level')   # Studio Library: level replaced age bands (an unknown level fails the check below)
    it = bc.item(id=q.get('id'), type='trivia', ages=[bc.DIFF_AGES[level]] if level in bc.DIFF_AGES else q.get('ages') or ['all'], difficulty=level,
                 topic=q.get('topic'), theme=q.get('theme'),
                 place=q.get('place'), text=q.get('text') or '', answer=q.get('answer'), accept=q.get('accept') or [],
                 fact=q.get('fact'), source=q.get('source'), lang=q.get('lang') or 'en', version=q.get('version') or 1,
                 origin=q.get('origin') or 'team', reviewed=q.get('reviewed') or [], status='published',
                 created=built, updated=built, voice={'ask': f"{q.get('id')}_q", 'answer': f"{q.get('id')}_a"}, data=data)
    return it, {f"{q.get('id')}_q": it['text'], f"{q.get('id')}_a": it['fact'] or ''}


def to_card(c, built, bc):
    """A published collectible (a collectibles row) in the shape read_collectibles gives."""
    cid, name, answer = c.get('id') or '', c.get('name') or '', c.get('answer') or ''
    data = {'category': c.get('category_id'), 'icon': c.get('icon') or '', 'places': c.get('habitats') or [], 'often': c.get('often') or [],
            'unlock': c.get('unlock_conditions') or {}, 'question': c.get('question') or '', 'hint': c.get('hint') or '', 'sound': c.get('sound')}
    it = bc.item(id=cid or None, type='collectible', text=name, answer=answer or None, fact=c.get('fact') or None, rarity=c.get('rarity'),
                 origin=c.get('origin') or 'team', reviewed=c.get('reviewed') or [], status='published', created=built, updated=built,
                 version=c.get('content_version') or 1, voice={'found': f'{cid}_found', 'ask': f'{cid}_q', 'answer': f'{cid}_a'}, data=data)
    return it, {f'{cid}_found': f"{name}! {c.get('fact') or ''}", f'{cid}_q': data['question'], f'{cid}_a': f'The answer is: {answer}.'}


def merge_cards(items, narration, manifest, built, bc, log=print):
    """Replace the file cards with the published cards, if any published card passes. Returns (items, narration, counts)."""
    rows = ((manifest.get('catalog') or {}).get('collectibles')) or []
    if not rows:
        return items, narration, {'cards': 0, 'cards_skipped': 0}
    keep = [i for i in items if i['type'] != 'collectible']
    taken = {i['id'] for i in keep}
    added, voices_all, skipped = [], {}, []
    for c in rows:
        it, voices = to_card(c, built, bc)
        problems = []
        bc.check(it, f"published {manifest.get('version')}", problems)
        if it['id'] in taken:
            problems.append(f'id "{it["id"]}" is already used by the content files')
        if problems:
            skipped.append((c.get('id'), '; '.join(p.split(': ', 1)[-1] for p in problems)))
            continue
        taken.add(it['id'])
        added.append(it)
        voices_all.update(voices)
    for cid, why in skipped:
        log(f'  ! left out card {cid}: {why}')
    if not added:
        log('  ! no published card passed the checks: the card book keeps the cards from content/collectibles.json')
        return items, narration, {'cards': 0, 'cards_skipped': len(skipped)}
    old = {v for i in items if i['type'] == 'collectible' for v in (i.get('voice') or {}).values()}
    narration = {k: v for k, v in narration.items() if k not in old}
    narration.update(voices_all)
    return keep + added, narration, {'cards': len(added), 'cards_skipped': len(skipped)}


def library_item(row, bc, current):
    """A published Library row as (content item, recordings), shaped like the content files give it; None if its type
    has no place in the build. current is the item with the same id from the files, if any."""
    t, d, rid = row.get('type'), dict(row.get('data') or {}), row.get('id') or ''
    meta = {'origin': row.get('origin') or 'team', 'reviewed': ', '.join(row.get('reviewed') or []), 'status': 'published'}
    ages = [bc.DIFF_AGES[row['level']]] if row.get('level') in bc.DIFF_AGES else ['all']
    if t in bc.LIBRARY_BEATS:
        _, it, voices = bc.beat_item({**d, 'id': rid, 'kind': t, 'ages': ages, **meta}, 'published')
        return it, voices
    if t == 'line':
        it = dict(current, text=d.get('say') or '') if current and current['type'] == 'line' else \
            bc.item(id=rid or None, type='line', text=d.get('say') or '', ages=ages, voice={'say': rid}, origin=meta['origin'])
        return it, {rid: it['text']}
    if t in bc.CHEST_TYPES:
        # the chest games' content (docs/MINIGAMES.md): the same shape as content/chests.json
        _, it, voices = bc.chest_item({**row, 'status': 'published'}, 'published')
        return it, voices
    if t == 'fact' and current and current['type'] == 'place_fact':
        # A place fact keeps how the map finds it (data.match, icon); the Library changes its words.
        it = dict(current, text=d.get('plain') or current['text'], fact=d.get('fact') or current.get('fact'))
        voice = current.get('voice') or {}
        out = {voice['fact']: it['fact']} if voice.get('fact') else {}
        if voice.get('spot') and d.get('spot'):
            out[voice['spot']] = d['spot']
        return it, out
    return None


def merge_library(items, narration, manifest, bc, log=print):
    """Lay the published Library over the content files, by id: surprise beats and Juniper's lines are changed or
    added, place facts get new words, and archived beats are taken out. Anything that fails the content check keeps
    the file version. Returns (items, narration, counts)."""
    cat = manifest.get('catalog') or {}
    rows, archived = cat.get('library') or [], set(cat.get('libraryArchived') or [])
    if not rows and not archived:
        return items, narration, {'library': 0, 'library_skipped': 0}
    by_id = {i['id']: n for n, i in enumerate(items)}
    out, used, skipped = list(items), 0, []
    for row in rows:
        rid = row.get('id')
        current = items[by_id[rid]] if rid in by_id else None
        made = library_item(row, bc, current)
        if made is None:
            skipped.append((rid, f'a {row.get("type")} the build has no place for'))
            continue
        it, voices = made
        problems = []
        bc.check(it, f"published {manifest.get('version')}", problems)
        if current and current['type'] != it['type']:
            problems.append(f'id "{rid}" is already used by a {current["type"]} in the content files')
        if problems:
            skipped.append((rid, '; '.join(p.split(': ', 1)[-1] for p in problems)))
            continue
        if current:
            out[by_id[rid]] = it
        else:
            by_id[rid] = len(out)
            out.append(it)
        narration = {**narration, **voices}
        used += 1
    gone = {i['id'] for i in out if i['type'] == 'beat' and i['id'] in archived}
    out = [i for i in out if i['id'] not in gone]
    for rid, why in skipped:
        log(f'  ! kept the file version of {rid}: {why}')
    return out, narration, {'library': used, 'library_skipped': len(skipped), 'library_archived': len(gone)}


def merge(items, narration, manifest, bc, log=print):
    """Replace the file trivia with the published trivia. Returns (items, narration, publication info)."""
    built = str(manifest.get('built') or '')[:10]
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', built):
        built = bc.BASELINE
    # Only borrow a reviewed topic for the exact same script. A Studio edit wins.
    topics = {(i['id'], i['text']): i.get('topic') for i in items if i['type'] == 'trivia'}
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
        if not it.get('topic') and isinstance(it.get('id'), str) and isinstance(it.get('text'), str):
            it['topic'] = topics.get((it['id'], it['text']))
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
    out, narration, cards = merge_cards(keep + added, narration, manifest, built, bc, log)
    out, narration, library = merge_library(out, narration, manifest, bc, log)
    info = {'source': 'database', 'version': manifest.get('version'), 'built': manifest.get('built'),
            'questions': len(added), 'skipped': len(skipped), **cards, **library}
    if manifest.get('republished_from'):
        info['republished_from'] = manifest['republished_from']
    return out, narration, info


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


def public_config(env=os.environ, fetch=None):
    """The game's public settings (get_public_config): {key: value}. Empty if they can't be read."""
    try:
        c = (fetch or http_fetch(env))('POST', '/rest/v1/rpc/get_public_config', {})
        return c if isinstance(c, dict) else {}
    except Unavailable:
        return {}


def load(env=os.environ, fetch=None):
    """Returns (manifest, flag rows), or raises Unavailable."""
    fetch = fetch or http_fetch(env)
    manifest = fetch('POST', '/rest/v1/rpc/current_content_manifest', {})
    if not isinstance(manifest, dict) or not isinstance(manifest.get('items'), list):
        raise Unavailable('nothing has been published yet')
    flags = fetch('GET', '/rest/v1/feature_flags?select=key,enabled,rollout_percent', None)
    return manifest, flags if isinstance(flags, list) else []


# ---------------------------------------------------------------- landmark art (Stage 2, docs/LANDMARKS.md)

LANDMARK_ID = re.compile(r'[a-z0-9][a-z0-9_-]{1,48}')
ART_MAX = 600_000   # bytes; approved art is 256 px


def check_landmark(l):
    """A published landmark from current_landmarks(), checked like content: returns the problem, or None."""
    if not isinstance(l, dict):
        return 'not a record'
    lid = l.get('id') or ''
    if not LANDMARK_ID.fullmatch(lid):
        return 'bad id'
    if not isinstance(l.get('name'), str) or not 0 < len(l['name']) <= 80:
        return 'bad name'
    if not re.fullmatch(r'[a-z][a-z_]{1,31}', str(l.get('kind') or '')):
        return 'bad kind'
    try:
        lat, lon = float(l['lat']), float(l['lon'])
    except (KeyError, TypeError, ValueError):
        return 'no position'
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return 'bad position'
    for k in ('day', 'night'):
        if not re.fullmatch(rf'landmarks/{re.escape(lid)}/[a-z0-9-]+\.png', str(l.get(k) or '')):
            return f'no approved {k} art'
    return None


def load_landmarks(stage, env=os.environ, fetch=None, download=None, log=print):
    """Published landmarks with their art copied into the build (stage/art/landmarks/), so they work offline.
    A landmark with a problem, or whose art can't be fetched, is left out; it never stops the build."""
    fetch = fetch or http_fetch(env)
    rows = fetch('POST', '/rest/v1/rpc/current_landmarks', {})
    if not isinstance(rows, list):
        raise Unavailable('current_landmarks() did not answer with a list')
    base = env.get('VITE_SUPABASE_URL', '').rstrip('/') + '/storage/v1/object/public/public-assets/'
    download = download or (lambda path: urllib.request.urlopen(base + path, timeout=TIMEOUT).read(ART_MAX + 1))
    out = []
    for l in rows:
        why = check_landmark(l)
        if not why:
            try:
                files = {}
                for k in ('day', 'night'):
                    data = download(l[k])
                    if len(data) > ART_MAX or not data.startswith(b'\x89PNG'):
                        raise ValueError(f'{k} art is not a small PNG')
                    files[k] = data
            except Exception as e:
                why = f'art not fetched ({e})'
        if why:
            log(f"  ! landmark {l.get('id') if isinstance(l, dict) else '?'} left out: {why}")
            continue
        os.makedirs(os.path.join(stage, 'art', 'landmarks'), exist_ok=True)
        for k, data in files.items():
            open(os.path.join(stage, 'art', 'landmarks', f"{l['id']}-{k}.png"), 'wb').write(data)
        anchor = l.get('anchor') if isinstance(l.get('anchor'), list) and len(l['anchor']) == 2 else [0.5, 0.86]
        out.append({'id': l['id'], 'name': l['name'], 'kind': l['kind'], 'lat': round(float(l['lat']), 5), 'lon': round(float(l['lon']), 5),
                    'rot': l.get('rot'), 'notability': l.get('notability') or 0, 'anchor': anchor,
                    'day': f"art/landmarks/{l['id']}-day.png", 'night': f"art/landmarks/{l['id']}-night.png"})
    return out
