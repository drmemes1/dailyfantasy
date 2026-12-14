"""Compile Groo's content files into one validated bundle.

Usage (from the repository folder; plain Python, no packages needed):
    python3 tools/build_content.py            # writes .stage/content/bundle.json and narration.json
    python3 tools/build_content.py --check    # validate only

Everything Juniper can say or show becomes one item with the same fields (see docs/CONTENT.md and content/schema.json):
id, type, ages, topic, theme, place, text, answer, accept, fact, rarity, status, credit, source, lang, version,
created, updated, voice (the recordings it uses) and data (anything special to its type).

The authoring files stay easy to edit: content/*.txt, content/*.json, world.json (place lines) and places.json (place facts).
Any bad entry stops the build with a message saying which file and which entry, so nothing broken reaches a child.
Only items with status "published" go into the bundle.
"""
import hashlib, json, os, re, sys, datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import published  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
STAGE = '.stage'   # files copied into the site as they are; Vite builds the pages around them (see build.py)
SCHEMA = json.load(open(P('content', 'schema.json'), encoding='utf-8'))
BASELINE = '2026-12-07'          # created/updated date for entries that do not give one
AGES_WORDS = {'little': ['4-6'], 'big': ['7-10'], 'grown-up': ['grown-up'], 'grownup': ['grown-up'], 'all': ['all'], 'everyone': ['all']}
DIFF_AGES = SCHEMA['difficultyAges']   # easy -> 4-6, medium -> 7-10, hard -> grown-up (the database still keeps ages)
AGE_DIFF = {'4-6': 'easy', '7-10': 'medium', '11-13': 'medium', '14-17': 'hard', 'grown-up': 'hard'}
CONTACT = re.compile(SCHEMA['contactPattern'], re.I)   # links, emails, phone numbers, handles (from src/content/schema.ts)


class Bad(Exception):
    pass


def blocks(path):
    """Blocks of 'key: value' lines separated by blank lines. Lines starting with # are notes. Yields (line number, dict)."""
    cur, start = {}, 0
    for n, ln in enumerate(open(path, encoding='utf-8'), 1):
        s = ln.strip()
        if s.startswith('#'):
            continue
        if not s:
            if cur:
                yield start, cur
                cur = {}
            continue
        if not cur:
            start = n
        k, sep, v = s.partition(':')
        if not sep:
            raise Bad(f'{os.path.relpath(path, ROOT)} line {n}: expected "name: value", found "{s[:40]}"')
        cur[k.strip().lower()] = v.strip()
    if cur:
        yield start, cur


def lines_of(path):
    return [(n, ln.strip()) for n, ln in enumerate(open(path, encoding='utf-8'), 1) if ln.strip() and not ln.startswith('#')]


def slug(s, n=8):
    return hashlib.sha1(s.encode('utf-8')).hexdigest()[:n]


def ages_of(v, where):
    if not v:
        return ['all']
    out = []
    for w in re.split(r'[,\s]+', v.strip().lower()):
        if not w:
            continue
        out += AGES_WORDS.get(w, [w])
    return out


def difficulty_of(ages):
    """The difficulty an item's age bands mean (the youngest band wins), or None for 'all'."""
    for a in ('4-6', '7-10', '11-13', '14-17', 'grown-up'):
        if a in (ages or []):
            return AGE_DIFF[a]
    return None


def item(**kw):
    """A content item with every common field present."""
    base = {'id': None, 'type': None, 'ages': ['all'], 'difficulty': None, 'topic': None, 'theme': None, 'place': None, 'text': '', 'answer': None,
            'accept': [], 'fact': None, 'rarity': None, 'status': 'published', 'credit': None, 'source': None, 'lang': 'en',
            'version': 1, 'created': BASELINE, 'updated': BASELINE, 'origin': 'team', 'reviewed': [], 'voice': {}, 'data': {}}
    base.update({k: v for k, v in kw.items() if v is not None})
    if base['type'] == 'trivia' and not base['difficulty']:
        base['difficulty'] = difficulty_of(base['ages'])
    if base['updated'] == BASELINE and base['created'] != BASELINE:
        base['updated'] = base['created']
    return base


def common(b):
    """Optional common fields any block may carry."""
    acc = [a.strip() for a in b.get('accept', '').split(',') if a.strip()]
    place = {'kind': b['place'].lower()} if b.get('place') else None
    out = dict(topic=b.get('topic') or None, theme=b.get('theme') or None, place=place, accept=acc, rarity=b.get('rarity') or None,
               status=b.get('status') or 'published', credit=b.get('credit') or None, source=b.get('source') or None,
               lang=b.get('lang') or 'en', created=b.get('created') or BASELINE, updated=b.get('updated') or BASELINE,
               origin=b.get('origin') or 'team', reviewed=[r.strip() for r in b.get('reviewed', '').split(',') if r.strip()])
    if b.get('version'):
        out['version'] = int(b['version']) if b['version'].isdigit() else b['version']
    return out


# ---------------------------------------------------------------- readers: each authoring file becomes items

def read_trivia(path, where):
    for n, b in blocks(path):
        w = f'{where} line {n}'
        d = (b.get('difficulty') or '').strip().lower() or None
        ages = [DIFF_AGES[d]] if d in DIFF_AGES else ages_of(b.get('ages'), w)
        yield w, item(id=b.get('id'), type='trivia', ages=ages, difficulty=d, text=b.get('ask', ''), answer=b.get('answer'),
                      fact=b.get('say'), voice={'ask': f"{b.get('id')}_q", 'answer': f"{b.get('id')}_a"},
                      **common(b)), {f"{b.get('id')}_q": b.get('ask', ''), f"{b.get('id')}_a": b.get('say', '')}


def read_ask(path, where):
    for n, b in blocks(path):
        w = f'{where} line {n}'
        says = [b[k] for k in ('say', 'say2', 'say3', 'say4', 'say5') if b.get(k)]
        aid = b.get('id', '')
        voice = {f'say{j + 1}': f'ask_{aid}{j + 1}' for j in range(len(says))}
        yield w, item(id='ask-' + aid if aid else None, type='ask', text=b.get('ask', ''), ages=ages_of(b.get('ages'), w), voice=voice,
                      data={'key': aid, 'icon': b.get('icon'), 'says': says, 'special': b.get('icon') if b.get('icon') in ('road', 'look') else None},
                      **common(b)), {f'ask_{aid}{j + 1}': t for j, t in enumerate(says)}


def read_kindness(path, where):
    for n, text in lines_of(path):
        kid = 'k-' + slug(text)
        yield f'{where} line {n}', item(id=kid, type='kindness', topic='kindness', text=text, voice={'say': kid}), {kid: 'Kindness mission! ' + text}


def read_juniper(path, where):
    for n, b in blocks(path):
        lid = b.get('id')
        yield f'{where} line {n}', item(id=lid, type='line', text=b.get('say', ''), ages=ages_of(b.get('ages'), where), voice={'say': lid},
                                        **common(b)), {lid: b.get('say', '')}


def read_welcome(path, where):
    """Juniper's greetings and how-to lines (content/welcome.json, docs/WELCOME.md): one line item each, with its tier."""
    tiers = ('first', 'howto', 'newcomer', 'short', 'early', 'tip', 'returning', 'regular', 'last_stars', 'last_cards', 'last_places')
    for n, b in enumerate(json.load(open(path, encoding='utf-8')).get('lines') or []):
        lid, tier = b.get('id'), b.get('tier')
        if tier not in tiers:
            raise SystemExit(f'{where} line {n + 1}: tier must be one of {", ".join(tiers)}')
        yield f'{where} line {n + 1}', item(id=lid, type='line', text=b.get('say', ''), topic='fun', voice={'say': lid}, data={'tier': tier}), {lid: b.get('say', '')}


def read_world_places(path, where):
    w = json.load(open(path, encoding='utf-8'))
    for kind, info in w.get('places', {}).items():
        lid = f'p_{kind}'
        yield f'{where} places.{kind}', item(id=lid, type='line', text=info.get('say', ''), place={'kind': kind}, topic='places',
                                              voice={'say': lid}), {lid: info.get('say', '')}


def read_places(path, where):
    pl = json.load(open(path, encoding='utf-8'))
    for t in pl.get('types', []):
        tid = t.get('id', '')
        voice = {'fact': f'poi_{tid}_fact', 'spot': f'poi_{tid}_spot'} | ({'more': f'poi_{tid}_more'} if t.get('more') else {})   # more: the rest of a longer fact
        data = {k: v for k, v in t.items() if k not in ('fact', 'spot', 'more')}
        yield f'{where} type {tid}', item(id='place-' + tid.replace('_', '-'), type='place_fact', text=t.get('plain', ''), fact=t.get('fact'),
                                          topic='places', voice=voice, data=data), {voice['fact']: t.get('fact', ''), voice['spot']: t.get('spot', '')} | ({voice['more']: t['more']} if t.get('more') else {})


def read_callsigns(path, where):
    for n, name in lines_of(path):
        cid = 'cs-' + re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')
        yield f'{where} line {n}', item(id=cid, type='callsign', text=name, voice={'say': cid}), {cid: name + '!'}


ORIGINS = tuple(SCHEMA['origins'])
GAME_KINDS = tuple(SCHEMA['gameKinds'])


def read_games(path, where):
    g = json.load(open(path, encoding='utf-8'))
    for game in g.get('games', []):
        gid = game.get('id') or ''
        w = f'{where} game {gid or "?"}'
        voices = {f'{gid}_intro': game.get('intro', '')}
        prompts = []
        for p in game.get('prompts', []):
            pid = f"{gid}-{p.get('id', '')}"
            pr = {'id': pid, 'text': p.get('text', ''), 'ages': p.get('ages') or ['all'], 'voice': pid}
            voices[pid] = p.get('text', '')
            if game.get('kind') == 'story_chain':
                pr['ending'] = p.get('ending', '')
                pr['endVoice'] = pid + '_end'
                voices[pid + '_end'] = p.get('ending', '')
            prompts.append(pr)
        data = {'kind': game.get('kind'), 'listen': int(game.get('listen') or 12000), 'reward': game.get('reward'), 'prompts': prompts}
        yield w, item(id=gid or None, type='game', text=game.get('title', ''), ages=game.get('ages') or ['all'],
                      voice={'intro': f'{gid}_intro'}, data=data, **common({k: str(v) for k, v in game.items() if k in ('status', 'credit', 'created', 'updated')})), voices


CATEGORIES = tuple(SCHEMA['categories'])
UNLOCKS = tuple(SCHEMA['unlocks'])


def read_collectibles(path, where):
    """Collectible cards. File-level origin, status and reviewed apply to every card unless the card has its own."""
    f = json.load(open(path, encoding='utf-8'))
    for c in f.get('cards', []):
        cid = c.get('id') or ''
        w = f'{where} card {cid or "?"}'
        name, answer = c.get('name', ''), c.get('answer', '')
        voices = {f'{cid}_found': f"{name}! {c.get('fact', '')}", f'{cid}_q': c.get('question', ''), f'{cid}_a': f'The answer is: {answer}.'}
        data = {'category': c.get('category'), 'icon': c.get('icon'), 'places': c.get('places') or [], 'often': c.get('often') or [],
                'unlock': c.get('unlock') or {}, 'question': c.get('question', ''), 'hint': c.get('hint', ''), 'sound': c.get('sound')}
        meta = {k: str(c.get(k, f.get(k, ''))) for k in ('status', 'origin', 'reviewed', 'credit', 'created', 'updated', 'rarity') if c.get(k, f.get(k))}
        yield w, item(id=cid or None, type='collectible', text=name, answer=answer, fact=c.get('fact'),
                      voice={'found': f'{cid}_found', 'ask': f'{cid}_q', 'answer': f'{cid}_a'}, data=data, **common(meta)), voices


BEAT_KINDS = dict(SCHEMA.get('beatKinds', {}))
SOUNDS = tuple(SCHEMA.get('sounds', []))
RUDE_SOUNDS = tuple(SCHEMA.get('rudeSounds', []))
EFFECTS = tuple(SCHEMA.get('effects', []))
DARE_BANNED = re.compile(SCHEMA.get('dareBanned', '(?!)'), re.I)


def read_surprises(path, where):
    """Surprise beats (docs/SURPRISES.md). The card text is shown on screen; say is what Juniper says (recorded)."""
    f = json.load(open(path, encoding='utf-8'))
    for b in f.get('beats', []):
        yield beat_item(b, where)


def beat_item(b, where):
    """One surprise beat as a content item and its recordings. Also used for beats published from the Studio Library."""
    bid = b.get('id') or ''
    data = {k: b[k] for k in ('kind', 'sound', 'tame', 'puff', 'blame', 'weight', 'sub', 'seconds', 'effect', 'emoji', 'gift', 'gems', 'miles') if k in b}
    meta = {k: str(b[k]) for k in ('status', 'origin', 'reviewed', 'credit', 'created', 'updated') if b.get(k)}
    # say is the beat itself; yes and no answer a shout (noise, or quiet); pick is Juniper's own would-you-rather choice
    # bye: a hitchhiker leaving; caught: a chase caught
    lines = {'say': bid, 'yes': f'{bid}_yes', 'no': f'{bid}_no', 'pick': f'{bid}_pick', 'bye': f'{bid}_bye', 'caught': f'{bid}_caught'}
    voice = {k: v for k, v in lines.items() if b.get(k)}
    return f'{where} beat {bid or "?"}', item(id=bid or None, type='beat', text=b.get('card', ''), ages=b.get('ages') or ['all'],
                                              fact=b.get('pick'), voice=voice, data=data, **common(meta)), {v: b[k] for k, v in voice.items()}


def read_minigames(path, where):
    """Chest mini-games (docs/MINIGAMES.md): Juniper's lines in the games. card is shown on the surprise card, say is spoken."""
    f = json.load(open(path, encoding='utf-8'))
    for lid, b in (f.get('lines') or {}).items():
        yield f'{where} line {lid}', item(id=lid, type='line', text=b.get('card') or b.get('say', ''), voice={'say': lid}, topic='fun'), {lid: b.get('say', '')}


CHEST_TYPES = tuple(SCHEMA['chestTypes'])
PLACE_TYPES = {t['id'] for t in json.load(open(P('places.json'), encoding='utf-8'))['types']}
PACK_SOUNDS = tuple(SCHEMA['packSounds'])
POTION_EFFECTS = tuple(SCHEMA['potionEffects'])
NOTE = re.compile(SCHEMA['note'])
CHEST_FIELDS = ('card', 'say', 'answer', 'accept', 'hints', 'sounds', 'creatures', 'hatch', 'notes', 'bpm', 'clues', 'hint', 'kind', 'ending', 'a', 'b')


def chest_clips(iid, typ, d):
    """An item's recordings (the same names as chestClips in src/content/chests.ts): {clip: words}."""
    L = lambda v: [str(x).strip() for x in (v if isinstance(v, list) else []) if str(x or '').strip()]
    out = {iid: str(d['say'])} if d.get('say') else {}
    if typ == 'riddle':
        out.update({f'{iid}_h{i + 1}': h for i, h in enumerate(L(d.get('hints')))})
        if d.get('answer'):
            out[f'{iid}_a'] = str(d['answer'])
    if typ == 'soundpack':
        for i, x in enumerate(L(d.get('sounds'))):
            name = x.split('=', 1)[1].strip() if '=' in x else ''
            if name:
                out[f'{iid}_{i + 1}'] = name
    if typ == 'egg':
        out.update({f'{iid}_c{i + 1}': h for i, h in enumerate(L(d.get('hatch')))})
    if typ == 'scrap':
        out.update({f'{iid}_{i + 1}': c for i, c in enumerate(L(d.get('clues')))})
    if typ == 'spy' and d.get('hint'):
        out[f'{iid}_h'] = str(d['hint'])
    if typ == 'story' and d.get('ending'):
        out[f'{iid}_end'] = str(d['ending'])
    return out


def chest_item(row, where):
    """One chest-game content item from a Library-shaped row ({id, type, level, data, origin, reviewed, status}):
    (where, item, recordings). Used for content/chests.json and for items published from the Studio Library."""
    iid, typ, d = row.get('id') or '', row.get('type'), {k: v for k, v in (row.get('data') or {}).items() if k in CHEST_FIELDS}
    level = row.get('level') if row.get('level') in DIFF_AGES else None
    reviewed = row.get('reviewed') or []
    status = {'archived': 'retired', 'approved': 'review'}.get(row.get('status'), row.get('status') or 'draft')
    voices = chest_clips(iid, typ, d)
    it = item(id=iid or None, type=typ, text=str(d.get('card') or ''), answer=(str(d['answer']) if d.get('answer') else None),
              accept=[str(a) for a in d.get('accept') or []], difficulty=level, ages=[DIFF_AGES[level]] if level else ['all'],
              voice={'say': iid} if iid in voices else {}, data=d, origin=row.get('origin') or 'team', status=status,
              reviewed=[reviewed] if isinstance(reviewed, str) else list(reviewed),
              created=row.get('created') or BASELINE, updated=row.get('updated') or BASELINE)
    return f'{where} {typ} {iid or "?"}', it, voices


def read_chests(path, where):
    """The chest games' content (docs/MINIGAMES.md): riddles, sound packs, eggs, tunes, map scraps, spy things,
    story stones and potions, each shaped like a Studio Library row."""
    f = json.load(open(path, encoding='utf-8'))
    for row in f.get('items', []):
        yield chest_item(row, where)


def chest_problems(it):
    """What is wrong with a chest-game item, in words (the Studio shows the same)."""
    t, d, out = it['type'], it['data'], []
    L = lambda k: [str(x).strip() for x in (d.get(k) if isinstance(d.get(k), list) else []) if str(x or '').strip()]
    if not str(d.get('say') or '').strip():
        out.append('needs what Juniper says (say)')
    if len(it['text']) > 80:
        out.append('card text is longer than 80 letters')
    if t == 'riddle':
        if not it['answer']:
            out.append('needs an answer')
        if len(L('hints')) != 3:
            out.append('needs three hints, each easier than the last')
    if t == 'soundpack':
        snd = L('sounds')
        if len(snd) < 3 or len(snd) > 8:
            out.append('needs 3 to 8 sounds, each written sound=name (moo=cow)')
        for x in snd:
            s, _, n = x.partition('=')
            if s.strip() not in PACK_SOUNDS or not n.strip():
                out.append(f'sound "{x}" must be one of {", ".join(PACK_SOUNDS)} with a name after =')
    if t == 'egg':
        cr, ha = L('creatures'), L('hatch')
        if len(cr) != 5 or len(ha) != 5:
            out.append('needs five creatures (an emoji and a name: "🐉 Ember") and five hatch lines')
        for c in cr:
            if len(c.split(None, 1)) != 2:
                out.append(f'creature "{c}" needs an emoji, a space and a name')
    if t == 'tune':
        notes = str(d.get('notes') or '').split()
        if len(notes) < 6 or len(notes) > 40 or not all(NOTE.match(n) for n in notes):
            out.append('notes must be 6 to 40 notes like C4 D4 E4:2 (R for a rest)')
        if d.get('bpm') is not None and not (isinstance(d['bpm'], int) and 60 <= d['bpm'] <= 180):
            out.append('bpm must be a whole number from 60 to 180')
    if t == 'scrap' and len(L('clues')) != 3:
        out.append('needs three clues')
    if re.search(r'\bdriver\b|steering|unbuckl|seat ?belt|window down|get out', ' '.join(L('clues') + [str(d.get('say') or ''), str(d.get('hint') or '')]), re.I):
        out.append('spotting is for passengers: never the driver, seat belts, windows or getting out')
    if t == 'spy':
        if not str(d.get('hint') or '').strip():
            out.append('needs a hint')
        if not re.match(r'[a-z]', it['text'], re.I):
            out.append('the thing to spy must start with a letter')
        if d.get('kind') and d['kind'] not in PLACE_TYPES:
            out.append(f'kind "{d["kind"]}" is not a kind of place on the map (places.json)')
    if t == 'story' and not str(d.get('ending') or '').strip():
        out.append('needs an ending')
    if t == 'potion' and (d.get('a') not in POTION_EFFECTS or d.get('b') not in POTION_EFFECTS or d.get('a') == d.get('b')):
        out.append(f'a and b must be two different effects: {", ".join(POTION_EFFECTS)}')
    for k in CHEST_FIELDS:
        for v in (d.get(k) if isinstance(d.get(k), list) else [d.get(k)]):
            if isinstance(v, str) and CONTACT.search(v):
                out.append(f'{k} contains a link, email, phone number or handle')
    return out


def include_new_games(cfg):
    """Old Studio settings predate new games. Explicit switches and weights always win."""
    defaults = minigame_config()[0]
    enabled = cfg.setdefault('enabled', {})
    loot = cfg.setdefault('loot', {})
    for game in ('hands', 'chat', 'box', 'sound', 'fact', 'teams', 'rather', 'alien', 'bingo', 'mystery', 'guardian', 'invent', 'finish', 'twenty'):
        if game in enabled or any(game in table for table in loot.values()):
            continue
        enabled[game] = defaults['enabled'][game]
        for rarity, table in defaults['loot'].items():
            if game in table:
                loot.setdefault(rarity, {})[game] = table[game]
    return cfg


def minigame_config(c=None):
    """The mini-games' settings (which games are on, loot tables, gems): the "config" in content/minigames.json, or the
    Studio's published minigames.config when given. Checked. Returns (config, problems)."""
    if c is None:
        c = json.load(open(P('content', 'minigames.json'), encoding='utf-8')).get('config') or {}
    bad = []
    for r, table in (c.get('loot') or {}).items():
        if r not in ('common', 'rare', 'golden') or not isinstance(table, dict) or any(not isinstance(w, (int, float)) or not 0 <= w <= 10 for w in table.values()):
            bad.append('config.loot must be common, rare and golden, each with game weights from 0 to 10')
    for r, g in (c.get('gems') or {}).items():
        if r not in ('common', 'rare', 'golden') or not all(isinstance(g.get(k), int) and 0 <= g.get(k) <= 30 for k in ('all', 'none')) or g['none'] < 1 or g['none'] > g['all']:
            bad.append('config.gems needs whole numbers all and none for each rarity, with none at least 1 (a miss still gets a prize) and at most all')
    if not (isinstance(c.get('setBonus', 10), int) and 0 <= c.get('setBonus', 10) <= 50):
        bad.append('config.setBonus must be a whole number of gems from 0 to 50')
    return c, ['content/minigames.json: ' + b for b in bad]


def read_names(path=None):
    """Juniper's names list for the names pack: {key: name}. The key is the name in lower case without accents."""
    path = path or P('content', 'names.txt')
    out, problems = {}, []
    for n, name in lines_of(path):
        if not re.fullmatch(r"[^\W\d_][^\W\d_' -]{0,19}", name):
            problems.append(f'content/names.txt line {n}: "{name}" is not a plain first name')
            continue
        key = name_key(name)
        if key in out:
            problems.append(f'content/names.txt line {n}: "{name}" is already in the list')
        out[key] = name
    return out, problems


def name_key(name):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFD', name.strip().lower()) if not unicodedata.combining(c))


SOURCES = [
    ('content/trivia.txt', read_trivia),
    ('content/ask.txt', read_ask),
    ('content/kindness.txt', read_kindness),
    ('content/juniper.txt', read_juniper),
    ('content/family.txt', read_juniper),
    ('content/callsigns.txt', read_callsigns),
    ('content/games.json', read_games),
    ('content/collectibles.json', read_collectibles),
    ('content/surprises.json', read_surprises),
    ('content/minigames.json', read_minigames),
    ('content/welcome.json', read_welcome),
    ('content/chests.json', read_chests),
    ('world.json', read_world_places),
    ('places.json', read_places),
]


# ---------------------------------------------------------------- validation

def check(it, where, problems):
    S, lim = SCHEMA, SCHEMA['limits']
    say = lambda msg: problems.append(f'{where} ({it.get("id") or "no id"}): {msg}')
    if not it['id'] or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{1,48}', it['id']):
        say('needs an id of lower-case letters, numbers, - or _ (it names the recording)')
    if it['type'] not in S['types']:
        say(f'type "{it["type"]}" is not one of {", ".join(S["types"])}')
    if it.get('difficulty') and it['difficulty'] not in S['difficulties']:
        say(f'difficulty "{it["difficulty"]}" is not one of {", ".join(S["difficulties"])}')
    if it['type'] == 'trivia' and not it.get('difficulty'):
        say('needs a difficulty: easy, medium or hard')
    for a in it['ages']:
        if a not in S['ages']:
            say(f'age band "{a}" is not one of {", ".join(S["ages"])} (or little / big)')
    if it['topic'] and it['topic'] not in S['topics']:
        say(f'topic "{it["topic"]}" is not in content/schema.json')
    if it['theme'] and it['theme'] not in S['themes']:
        say(f'theme "{it["theme"]}" is not one of {", ".join(S["themes"])}')
    if it['place'] and it['place'].get('kind') and it['place']['kind'] not in S['placeKinds']:
        say(f'place "{it["place"]["kind"]}" is not one of {", ".join(S["placeKinds"])}')
    if it['rarity'] and it['rarity'] not in S['rarities']:
        say(f'rarity "{it["rarity"]}" is not one of {", ".join(S["rarities"])}')
    if it['status'] not in S['statuses']:
        say(f'status "{it["status"]}" is not one of {", ".join(S["statuses"])}')
    if not it['text'].strip():
        say('has no text')
    if len(it['text']) > lim['text']:
        say(f'text is longer than {lim["text"]} letters')
    if it['type'] == 'trivia':
        if len(it['text']) > lim['question']:
            say(f'question is longer than {lim["question"]} letters; keep it short enough to say in one breath')
        if not it['answer']:
            say('needs an answer')
        elif len(it['answer']) > lim['answer']:
            say(f'answer is longer than {lim["answer"]} letters')
        if not it['fact']:
            say('needs a say line (the answer and a fun fact)')
    if it['type'] == 'ask' and not it['voice'] and not it['data'].get('special'):
        say('needs a say line')
    if it['type'] == 'place_fact' and not (it['fact'] and it['data'].get('icon') and it['data'].get('match')):
        say('needs icon, match, fact and spot')
    for k in ('text', 'answer', 'fact', 'credit'):
        if it.get(k) and CONTACT.search(str(it[k])):
            say(f'{k} contains a link, email, phone number or handle; content may not carry contact details')
    for s in it['data'].get('says', []) if isinstance(it['data'], dict) else []:
        if CONTACT.search(s):
            say('a say line contains contact details')
    if it['type'] == 'game':
        d = it['data']
        if d.get('kind') not in GAME_KINDS:
            say(f'kind "{d.get("kind")}" is not one of {", ".join(GAME_KINDS)}')
        if not d.get('prompts'):
            say('needs at least one prompt')
        if not it['voice'].get('intro') or not it['id']:
            say('needs an id and an intro')
        for p in d.get('prompts', []):
            if not re.fullmatch(r'[a-z0-9][a-z0-9_-]{1,60}', p['id']):
                say(f'prompt id "{p["id"]}" needs lower-case letters and numbers')
            if not p['text'].strip():
                say(f'prompt {p["id"]} has no text')
            if len(p['text']) > lim['text']:
                say(f'prompt {p["id"]} is longer than {lim["text"]} letters')
            for a in p['ages']:
                if a not in S['ages']:
                    say(f'prompt {p["id"]}: age band "{a}" is not one of {", ".join(S["ages"])}')
            for k in ('text', 'ending'):
                if p.get(k) and CONTACT.search(p[k]):
                    say(f'prompt {p["id"]} contains contact details')
            if d.get('kind') == 'story_chain' and not p.get('ending', '').strip():
                say(f'story prompt {p["id"]} needs an ending')
    if it['type'] == 'collectible':
        d = it['data']
        if d.get('category') not in CATEGORIES:
            say(f'category "{d.get('category')}" is not one of {", ".join(CATEGORIES)}')
        if not it['rarity']:
            say('needs a rarity')
        for k in d.get('places', []) + d.get('often', []):
            if k not in S['placeKinds'] + S['landmarkKinds']:
                say(f'place "{k}" is not one of {", ".join(S["placeKinds"] + S["landmarkKinds"])}')
        for k in d.get('unlock', {}):
            if k not in UNLOCKS:
                say(f'unlock "{k}" is not one of {", ".join(UNLOCKS)}')
        if it['rarity'] == 'rare' and not d.get('unlock') and not d.get('places'):
            say('a rare card needs an unlock or a place')
        if not (it['fact'] and it['answer'] and d.get('question') and d.get('hint') and d.get('icon')):
            say('needs a fact, a question, an answer, a hint and an icon')
        elif len(it['answer']) > lim['answer'] or len(d['question']) > lim['question'] or len(it['fact']) > lim['text']:
            say('question, answer or fact is too long')
        if re.search(r'\b(drive|go) to\b', d.get('hint', ''), re.I):
            say('a hint says where a card lives, never where to drive')
        for k in ('question', 'hint', 'sound'):
            if d.get(k) and CONTACT.search(d[k]):
                say(f'{k} contains contact details')
    if it['type'] in CHEST_TYPES:
        for p in chest_problems(it):
            say(p)
    if it['type'] == 'beat':
        d = it['data']
        if d.get('kind') not in BEAT_KINDS:
            say(f'beat kind "{d.get("kind")}" is not one of {", ".join(BEAT_KINDS)}')
        if not it['voice']:
            say('needs a say line')
        if len(it['text']) > 80:
            say('card text is longer than 80 letters; keep it short enough to read at a glance')
        w = d.get('weight')
        if w is not None and not (isinstance(w, (int, float)) and not isinstance(w, bool) and 0 <= w <= 10):
            say('weight must be a number from 0 to 10')
        if d.get('kind') in ('gag', 'world'):
            if d.get('sound') not in SOUNDS:
                say(f'sound "{d.get("sound")}" is not one of {", ".join(SOUNDS)}')
            if d.get('sound') in RUDE_SOUNDS and (d.get('tame') not in SOUNDS or d.get('tame') in RUDE_SOUNDS):
                say('a rude sound needs a tame sound (tame) for when Silly sounds is off')
        if d.get('kind') == 'world' and d.get('effect') not in EFFECTS:
            say(f'effect "{d.get("effect")}" is not one of {", ".join(EFFECTS)}')
        if d.get('kind') in ('dare', 'voice') and DARE_BANNED.search(it['text'] + ' ' + str(d.get('sub') or '')):
            say('a dare may never involve seat belts, the driver, windows, doors, the screen or anyone outside the car')
        if d.get('kind') == 'shout' and not ('yes' in it['voice'] and 'no' in it['voice']):
            say('a shout moment needs yes (somebody made noise) and no (it was quiet: say something kind)')
        if d.get('kind') == 'wyr' and 'pick' not in it['voice']:
            say("a would-you-rather needs Juniper's own pick")
        if d.get('seconds') is not None and not (isinstance(d['seconds'], int) and 10 <= d['seconds'] <= 90):
            say('seconds must be a whole number from 10 to 90')
        if d.get('kind') == 'hitchhiker' and not ('bye' in it['voice'] and d.get('emoji')):
            say('a hitchhiker needs an emoji and a goodbye line (bye)')
        if d.get('kind') == 'chase' and not ('caught' in it['voice'] and isinstance(d.get('miles'), (int, float)) and 0.1 <= d['miles'] <= 1):
            say('a chase needs miles (0.1 to 1, measured by distance, never speed) and a caught line')
        if d.get('kind') == 'box' and not (isinstance(d.get('gems'), int) and not isinstance(d.get('gems'), bool) and 0 <= d['gems'] <= 10):
            say('a mystery box prize needs gems from 0 to 10 (0 is a joke prize)')
        if d.get('puff') not in (None, 'green', 'grey', 'white'):
            say('puff must be green, grey or white')
        if d.get('kind') == 'prize' and not d.get('emoji'):
            say('a map-treasure prize needs an emoji')
    # Who wrote it, and who has checked it. AI-written items need the AI reviewer's pass before they are published.
    # Items from outside the team (community) also need a person's review: nothing written by the public reaches a child without it.
    if it['origin'] not in ORIGINS:
        say(f'origin "{it["origin"]}" is not one of {", ".join(ORIGINS)}')
    for r in it['reviewed']:
        if not re.fullmatch(r'(ai|human) \d{4}-\d{2}-\d{2}', r):
            say(f'reviewed "{r}" should look like "ai 2026-12-08" or "human 2026-12-08"')
    if it['status'] == 'published':
        kinds = {r.split()[0] for r in it['reviewed']}
        if it['origin'] in ('ai', 'community') and 'ai' not in kinds:
            say('is published without the AI review (add "reviewed: ai <date>" once the reviewer has passed it, or set status: review)')
        if it['origin'] == 'community' and 'human' not in kinds:
            say('comes from outside the team and is published without a person\'s review (needs "reviewed: ai <date>, human <date>")')
    for d in ('created', 'updated'):
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(it[d])):
            say(f'{d} must be a date like 2026-12-07')


def compile_all(sources=SOURCES, everything=False):
    """Returns (items, narration, problems). With everything=True, items also holds drafts and items in review (for the studio)."""
    items, narration, problems, seen_ids, seen_voice = [], {}, [], {}, {}
    for rel, reader in sources:
        path = P(rel)
        if not os.path.exists(path):
            problems.append(f'{rel}: file is missing')
            continue
        try:
            for where, it, voices in reader(path, rel):
                check(it, where, problems)
                if it['id'] in seen_ids:
                    problems.append(f'{where}: id "{it["id"]}" is already used at {seen_ids[it["id"]]}')
                seen_ids.setdefault(it['id'], where)
                for clip, text in voices.items():
                    if not text or not str(text).strip():
                        problems.append(f'{where}: recording "{clip}" has no words')
                    elif clip in seen_voice and narration.get(clip) != text:
                        problems.append(f'{where}: recording "{clip}" is also used at {seen_voice[clip]}')
                    seen_voice.setdefault(clip, where)
                if it['status'] == 'published':
                    items.append(dict(it, file=rel) if everything else it)
                    narration.update(voices)
                elif everything:
                    items.append(dict(it, file=rel))
        except Bad as e:
            problems.append(str(e))
    problems += treasure_config()[1] + minigame_config()[1]
    return items, narration, problems


# Map treasures sit only at real public places. These kinds are never used: nobody is sent to a school, a fire station or an airport.
TREASURE_NEVER = {'school', 'fire_station', 'airport', 'ice_cream', 'toy_store'}   # treasures never lead to a school, a shop and so on


def treasure_config():
    """The "treasures" settings in content/surprises.json (the studio edits them), checked. Returns (config, problems)."""
    c = json.load(open(P('content', 'surprises.json'), encoding='utf-8')).get('treasures') or {}
    kinds = {t['id'] for t in json.load(open(P('places.json'), encoding='utf-8'))['types']}
    bad = []
    pl = c.get('places', [])
    if not pl or any(p not in kinds or p in TREASURE_NEVER for p in pl):
        bad.append('treasures.places must list public place kinds from places.json (never ' + ', '.join(sorted(TREASURE_NEVER)) + ')')
    n = c.get('count', [6, 10])
    if not (isinstance(n, list) and len(n) == 2 and all(isinstance(x, int) for x in n) and 1 <= n[0] <= n[1] <= 12):
        bad.append('treasures.count must be [fewest, most], from 1 to 12')
    if not (0.25 <= c.get('radiusMiles', 2) <= 3 and 0.1 <= c.get('nearbyMiles', 0.5) <= c.get('radiusMiles', 2)):
        bad.append('treasures.radiusMiles must be 0.25 to 3, and nearbyMiles 0.1 up to radiusMiles')
    if not (20 <= c.get('collectMetres', 30) <= 100):
        bad.append('treasures.collectMetres must be 20 to 100')
    if any(not 0 <= c.get(k, 0.5) <= 1 for k in ('rareChance', 'goldenChance')):
        bad.append('treasures.rareChance and goldenChance must be 0 to 1')
    g = c.get('gems', {})
    if any(not isinstance(g.get(r, 0), int) or not 0 <= g.get(r, 0) <= 20 for r in ('common', 'rare', 'golden')):
        bad.append('treasures.gems must be whole numbers from 0 to 20')
    return c, ['content/surprises.json: ' + b for b in bad]


PACING = {'calm': (40, 60), 'lively': (15, 25), 'nonstop': (8, 15)}   # seconds between beats; the database's defaults too


def pacing_config(settings=None):
    """Seconds of quiet between Juniper's beats for each chattiness (owner's decision, December 2026): the Studio's
    encounters.* settings when the build reads the database, otherwise the defaults. Each pair is checked: 5 to 600
    seconds, shortest first; a pair that fails falls back to the default."""
    s, out = settings or {}, {}
    for e, (lo, hi) in PACING.items():
        pre = 'encounters.quiet' if e == 'lively' else f'encounters.{e}'
        a, b = s.get(pre + '_min_seconds', lo), s.get(pre + '_max_seconds', hi)
        ok = all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (a, b)) and 5 <= a <= b <= 600
        out[e] = [a, b] if ok else [lo, hi]
    return out


def bundle(items, minigames=None, pacing=None):
    body = json.dumps(items, sort_keys=True, ensure_ascii=False)
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    far = sorted(int(i['id'][4:]) for i in items if i['type'] == 'line' and re.fullmatch(r'far_\d+', i['id']) and i['id'] != 'far_0')
    places = json.load(open(P('places.json'), encoding='utf-8'))
    return {
        'schema': 1,
        'version': now[:10] + '-' + slug(body),   # changes whenever the content changes
        'built': now,
        'counts': {t: sum(1 for i in items if i['type'] == t) for t in sorted({i['type'] for i in items})},
        'config': {'far': far, 'placeLimits': places.get('limits', {}), 'treasures': treasure_config()[0], 'minigames': minigames or minigame_config()[0],
                   'pacing': pacing or pacing_config()},
        'items': items,
    }


# The surprise kinds the Studio Library edits (the others stay in content/surprises.json, edited with tools/studio.py).
LIBRARY_BEATS = ('gag', 'dare', 'voice', 'wyr', 'shout')
BEAT_META = ('id', 'kind', 'status', 'origin', 'reviewed', 'credit', 'created', 'updated', 'ages')


def library_seed(items, narration):
    """The Studio Library's rows from the content files: place facts, surprise beats and Juniper's lines. The seed
    (tools/export_seed.py) puts them in the database; the Studio's demo reads them from content/library.json."""
    out = []
    def row(iid, typ, level, data, origin='team', reviewed=(), status='published'):
        out.append({'id': iid, 'type': typ, 'level': level, 'data': data, 'origin': origin, 'reviewed': list(reviewed), 'status': status})
    for it in sorted((i for i in items if i['type'] == 'place_fact'), key=lambda i: i['id']):
        row(it['id'], 'fact', None, {'plain': it['text'], 'fact': it.get('fact') or '', 'spot': narration.get((it.get('voice') or {}).get('spot'), '')})
    f = json.load(open(P('content', 'surprises.json'), encoding='utf-8'))
    for b in sorted((b for b in f.get('beats', []) if b.get('kind') in LIBRARY_BEATS), key=lambda b: b['id']):
        reviewed = b.get('reviewed') or []
        row(b['id'], b['kind'], difficulty_of(b.get('ages') or ['all']), {k: v for k, v in b.items() if k not in BEAT_META},
            b.get('origin') or 'team', [reviewed] if isinstance(reviewed, str) else reviewed,
            'archived' if b.get('status') == 'retired' else 'draft' if b.get('status') in ('draft', 'review') else 'published')
    for it in sorted((i for i in items if i['type'] == 'line'), key=lambda i: i['id']):
        row(it['id'], 'line', None, {'say': it['text']})
    # the chest games' content, as it is written in content/chests.json (items in review included: the Studio reviews them)
    for r in sorted(json.load(open(P('content', 'chests.json'), encoding='utf-8')).get('items', []), key=lambda r: (r['type'], r['id'])):
        row(r['id'], r['type'], r.get('level'), r.get('data') or {}, r.get('origin') or 'team', r.get('reviewed') or [], r.get('status') or 'draft')
    return out


def use_published(items, narration, flags):
    """GROO_CONTENT_SOURCE=published: the live publication's questions and the database's flags (tools/published.py)."""
    print('Reading the published content from the database')
    try:
        manifest, flag_rows = published.load()
    except published.Unavailable as e:
        if published.required():
            print('Published content is required (GROO_REQUIRE_PUBLISHED) but', e)
            sys.exit(1)
        print('  ! using the content files instead:', e)
        return items, narration, {'source': 'files', 'fallback': str(e)}, flags
    new_items, new_narration, info = published.merge(items, narration, manifest, sys.modules[__name__])
    if info['questions'] == 0:
        if published.required():
            print('Published content is required (GROO_REQUIRE_PUBLISHED) but no published question passed the check')
            sys.exit(1)
        print('  ! no published question passed the check: using the content files instead')
        return items, narration, {'source': 'files', 'fallback': 'no published question passed the check'}, flags
    print(f"  publication {info['version']}: {info['questions']} questions, {info['skipped']} left out")
    flags = dict(flags, flags=published.merge_flags(flags.get('flags', {}), flag_rows))
    return new_items, new_narration, info, flags


def landmark_clip(lid, part):
    return f"lm_{lid.replace('-', '_')}_{part}"


def landmark_words(p):
    """A landmark's fact and its discovered line, and the recordings Juniper says them with."""
    kid = p.get('kid') or {}
    return {'fact': kid.get('fact', ''), 'spot': kid.get('spot', ''), 'more': kid.get('more', ''),   # more: the rest of a longer fact, after "Want to hear more?"
            'clips': {k: landmark_clip(p['id'], k) for k in ('fact', 'spot', 'more') if kid.get(k)}}


def landmark_narration():
    """Juniper's lines for every landmark with art: recorded with the rest of the narration, so they work offline."""
    doc = json.load(open(P('content', 'landmarks.json'), encoding='utf-8'))
    return {landmark_clip(p['id'], k): v for p in doc.get('places', []) if p.get('art') for k, v in (p.get('kid') or {}).items() if v}


def landmark_pack():
    """The landmark art the game draws (flag landmark_art): published landmarks with approved art, and the Tier B
    illustrations per kind. From the database when GROO_CONTENT_SOURCE=published; otherwise only what
    content/landmarks.json holds with art already in the repository (none until art is approved)."""
    doc = json.load(open(P('content', 'landmarks.json'), encoding='utf-8'))
    kinds = [k for k in doc.get('kinds', []) if k.get('art')]
    places = [{k: p[k] for k in ('id', 'name', 'kind', 'lat', 'lon', 'rot', 'notability')} | {'anchor': p['art'].get('anchor', [0.5, 0.86]),
              'day': p['art']['day'], 'night': p['art']['night']} | landmark_words(p) for p in doc.get('places', []) if p.get('art') and p.get('status') == 'published']
    if published.enabled():
        # The files' hand-drawn landmarks always ship; the database's published landmarks are added, and a place
        # published in both uses the database's record and art (the Studio's edit wins).
        try:
            words = {p['id']: landmark_words(p) for p in doc.get('places', [])}
            live = [l | words.get(l['id'], {}) for l in published.load_landmarks(P(STAGE))]
            ids = {l['id'] for l in live}
            places = [p for p in places if p['id'] not in ids] + live
            print(f'  {len(live)} published landmarks with art, {len(places)} in all with the files')
        except published.Unavailable as e:
            print('  ! landmarks from the files only:', e)
    return {'about': 'Landmark art for the game (docs/LANDMARKS.md). Generated by tools/build_content.py.', 'places': places, 'kinds': kinds}


def main():
    items, narration, problems = compile_all()
    names, name_problems = read_names()
    problems += name_problems
    if problems:
        print(f'Content check failed: {len(problems)} problem(s)')
        for p in problems:
            print('  -', p)
        sys.exit(1)
    flags = json.load(open(P('flags.json'), encoding='utf-8'))
    publication = {'source': 'files'}
    minigames, pacing = None, None
    if published.enabled() and '--check' not in sys.argv:
        items, narration, publication, flags = use_published(items, narration, flags)
        # the Studio's Mini-games page (minigames.config), when it is set and passes the same check as the file
        settings = published.public_config()
        pacing = pacing_config(settings)   # the Studio's pacing (encounters.*), checked
        c = settings.get('minigames.config')
        if isinstance(c, dict):
            cfg, bad = minigame_config(c)
            if bad:
                print("  ! the Studio's minigames.config has a problem, so the file's settings are used:", bad[0])
            else:
                minigames, publication['minigames'] = include_new_games(cfg), 'studio'
    b = bundle(items, minigames, pacing)
    b['publication'] = publication
    print('Content check passed:', ', '.join(f'{n} {t}' for t, n in b['counts'].items()), '· version', b['version'])
    if '--check' in sys.argv:
        return
    os.makedirs(P(STAGE, 'content'), exist_ok=True)
    json.dump(flags, open(P(STAGE, 'flags.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    json.dump(b, open(P(STAGE, 'content', 'bundle.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(landmark_pack(), open(P(STAGE, 'content', 'landmarks.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # For the Studio's demo only (the game never reads it): the Library rows the seed puts in the database.
    json.dump({'items': library_seed(*compile_all()[:2])}, open(P(STAGE, 'content', 'library.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))
    narration = {**narration, **landmark_narration()}
    json.dump({'lines': narration, 'names': names}, open(P('narration.json'), 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    main()
