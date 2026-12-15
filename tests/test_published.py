"""Tests for bringing published content into the build (tools/published.py). No network: the database is faked."""
import base64, json, os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
import build_content as bc
import published as pb


def q(id, **kw):
    base = {'id': id, 'type': 'trivia', 'kind': 'trivia', 'ages': ['4-6'], 'topic': 'animals', 'theme': None, 'place': None,
            'text': 'What sound does a cow make?', 'answer': 'Moo', 'accept': [], 'fact': 'Moo! Cows moo to say hello.',
            'choices': None, 'difficulty': None, 'collectible': None, 'status': 'published', 'origin': 'team', 'reviewed': [],
            'source': None, 'lang': 'en', 'version': 3, 'voice': None, 'data': {}}
    base.update(kw)
    return base


MANIFEST = {'schema': 1, 'source': 'groo-db', 'version': '2026-12-08-120000-abc123', 'built': '2026-12-08T12:00:00Z',
            'items': [q('t-db-cow'), q('t-db-owl', text='What do owls say?', fact=''), q('t-db-poll', kind='poll'),
                      q('t-db-link', fact='See https://example.com'), q('t-db-ai', origin='ai')]}
silent = lambda *a: None


def card(id, **kw):
    base = {'id': id, 'name': 'Red fox', 'category_id': 'wildlife', 'rarity': 'common', 'icon': '🦊', 'habitats': ['forest'], 'often': [],
            'unlock_conditions': {}, 'fact': 'Foxes have whiskers on their legs too.', 'question': 'What colour is a red fox?',
            'answer': 'Orange', 'hint': 'Lives in woods and towns', 'sound': None, 'origin': 'ai', 'reviewed': ['ai 2026-12-08'],
            'status': 'published', 'content_version': 2}
    base.update(kw)
    return base


class Cards(unittest.TestCase):
    def setUp(self):
        self.items, self.narration, problems = bc.compile_all()
        self.assertEqual(problems, [])

    def merge(self, cards, log=silent):
        return pb.merge(self.items, self.narration, dict(MANIFEST, catalog={'collectibles': cards}), bc, log=log)

    def test_published_cards_replace_the_file_cards_and_are_voiced(self):
        items, narration, info = self.merge([card('c-db-fox'), card('c-db-owl', name='Owl', rarity='rare', habitats=[], unlock_conditions={'night': True})])
        cards = [i for i in items if i['type'] == 'collectible']
        self.assertEqual(sorted(c['id'] for c in cards), ['c-db-fox', 'c-db-owl'])
        self.assertEqual(info['cards'], 2)
        fox = next(c for c in cards if c['id'] == 'c-db-fox')
        self.assertEqual((fox['data']['icon'], fox['data']['places'], fox['rarity']), ('🦊', ['forest'], 'common'))
        self.assertEqual(narration['c-db-fox_q'], 'What colour is a red fox?')
        self.assertNotIn('c-robin_q', narration)

    def test_a_card_with_problems_is_left_out_and_said(self):
        said = []
        items, _, info = self.merge([card('c-db-fox'), card('c-db-bad', hint='Drive to the woods'), card('c-db-cat', category_id='space'),
                                     card('c-db-unreviewed', reviewed=[])], log=said.append)
        self.assertEqual([i['id'] for i in items if i['type'] == 'collectible'], ['c-db-fox'])
        self.assertEqual(info['cards_skipped'], 3)
        self.assertTrue(any('c-db-bad' in s and 'never where to drive' in s for s in said))

    def test_no_good_published_card_keeps_the_file_cards(self):
        said = []
        items, narration, info = self.merge([card('c-db-bad', icon='')], log=said.append)
        self.assertEqual(sum(1 for i in items if i['type'] == 'collectible'), sum(1 for i in self.items if i['type'] == 'collectible'))
        self.assertIn('c-robin_q', narration)
        self.assertTrue(any('keeps the cards' in s for s in said))

    def test_no_catalog_keeps_the_file_cards(self):
        items, _, info = pb.merge(self.items, self.narration, MANIFEST, bc, log=silent)
        self.assertEqual(sum(1 for i in items if i['type'] == 'collectible'), sum(1 for i in self.items if i['type'] == 'collectible'))
        self.assertEqual(info['cards'], 0)


class Library(unittest.TestCase):
    """Studio Library: questions by level, and published facts, beats and lines laid over the files by id."""
    def setUp(self):
        self.items, self.narration, problems = bc.compile_all()
        self.assertEqual(problems, [])

    def merge(self, library, archived=(), items=None, log=silent):
        m = dict(MANIFEST, items=items or [q('t-db-cow')], catalog={'library': library, 'libraryArchived': list(archived)})
        return pb.merge(self.items, self.narration, m, bc, log=log)

    def test_a_level_sets_the_difficulty_and_age_band(self):
        items, _, _ = self.merge([], items=[{k: v for k, v in q('t-db-cow', level='hard').items() if k != 'ages'}])
        cow = next(i for i in items if i['id'] == 't-db-cow')
        self.assertEqual((cow['difficulty'], cow['ages']), ('hard', ['grown-up']))

    def test_changes_a_beat_and_a_line_and_adds_a_new_beat(self):
        gag = next(i for i in self.items if i['type'] == 'beat' and i['data']['kind'] == 'gag')
        line = next(i for i in self.items if i['type'] == 'line')
        rows = [{'id': gag['id'], 'type': 'gag', 'level': None, 'data': {**gag['data'], 'card': 'A brand new card!', 'say': 'New words!'}},
                {'id': line['id'], 'type': 'line', 'data': {'say': 'Hello from the Studio.'}},
                {'id': 'dare-new-one', 'type': 'dare', 'level': 'easy', 'data': {'card': 'Wiggle your nose.', 'say': 'Dare! Wiggle your nose.', 'seconds': 20}}]
        items, narration, info = self.merge(rows)
        got = {i['id']: i for i in items}
        self.assertEqual(got[gag['id']]['text'], 'A brand new card!')
        self.assertEqual(narration[gag['id']], 'New words!')
        self.assertEqual(narration[line['id']], 'Hello from the Studio.')
        self.assertEqual(got['dare-new-one']['ages'], ['4-6'])
        self.assertEqual(info['library'], 3)
        self.assertEqual(len(items), len(self.items) - sum(i['type'] == 'trivia' for i in self.items) + 2)

    def test_a_bad_row_keeps_the_file_version(self):
        dare = next(i for i in self.items if i['type'] == 'beat' and i['data']['kind'] == 'dare')
        logs = []
        items, narration, info = self.merge([{'id': dare['id'], 'type': 'dare', 'data': {'card': 'Unbuckle your seat belt.', 'say': 'No.', 'seconds': 30}}], log=logs.append)
        self.assertEqual(next(i for i in items if i['id'] == dare['id'])['text'], dare['text'])
        self.assertEqual(info['library_skipped'], 1)
        self.assertTrue(any(dare['id'] in m for m in logs))

    def test_archived_beats_leave_and_place_facts_keep_their_map_rules(self):
        gag = next(i for i in self.items if i['type'] == 'beat' and i['data']['kind'] == 'gag')
        fact = next(i for i in self.items if i['type'] == 'place_fact')
        items, narration, _ = self.merge([{'id': fact['id'], 'type': 'fact', 'data': {'plain': fact['text'], 'fact': 'A new fact about this place.'}}],
                                         archived=[gag['id']])
        got = {i['id']: i for i in items}
        self.assertNotIn(gag['id'], got)
        self.assertEqual(got[fact['id']]['fact'], 'A new fact about this place.')
        self.assertEqual(got[fact['id']]['data'], fact['data'])
        self.assertEqual(narration[fact['voice']['fact']], 'A new fact about this place.')


class Merge(unittest.TestCase):
    def setUp(self):
        self.items, self.narration, problems = bc.compile_all()
        self.assertEqual(problems, [])

    def test_categories_only_backfill_the_same_question(self):
        for row, topic in [(q('t-bdb59f23', topic=None), 'animals'),
                           (q('t-bdb59f23', topic='science'), 'science'),
                           (q('t-bdb59f23', topic=None, text='What is this?'), None)]:
            items, _, _ = pb.merge(self.items, self.narration, dict(MANIFEST, items=[row]), bc, log=silent)
            self.assertEqual(next(i for i in items if i['id'] == row['id'])['topic'], topic)

    def test_replaces_file_trivia_with_published_trivia_and_voices_it(self):
        items, narration, info = pb.merge(self.items, self.narration, MANIFEST, bc, log=silent)
        trivia = [i for i in items if i['type'] == 'trivia']
        self.assertEqual([i['id'] for i in trivia], ['t-db-cow'])
        cow = trivia[0]
        self.assertEqual(cow['voice'], {'ask': 't-db-cow_q', 'answer': 't-db-cow_a'})
        self.assertEqual(narration['t-db-cow_q'], 'What sound does a cow make?')
        self.assertEqual(narration['t-db-cow_a'], 'Moo! Cows moo to say hello.')
        self.assertEqual(cow['updated'], '2026-12-08')
        # Every other kind still comes from the files, with its recordings.
        others = [i for i in self.items if i['type'] != 'trivia']
        self.assertEqual(len(items) - 1, len(others))
        file_trivia = next(i for i in self.items if i['type'] == 'trivia')
        self.assertNotIn(file_trivia['voice']['ask'], narration)
        for i in others:
            for clip in (i.get('voice') or {}).values():
                if isinstance(clip, str) and clip in self.narration:
                    self.assertIn(clip, narration)
        self.assertEqual(info, {'source': 'database', 'version': MANIFEST['version'], 'built': MANIFEST['built'], 'questions': 1, 'skipped': 4, 'cards': 0, 'cards_skipped': 0,
                                'library': 0, 'library_skipped': 0})

    def test_leaves_out_questions_with_problems_and_says_why(self):
        said = []
        pb.merge(self.items, self.narration, MANIFEST, bc, log=said.append)
        text = '\n'.join(said)
        self.assertIn('t-db-owl', text)          # nothing for Juniper to say
        self.assertIn('only plays trivia', text)  # a poll
        self.assertIn('contact details', text)    # a link
        self.assertIn('AI review', text)          # AI-written without the AI review

    def test_the_published_items_pass_the_same_check_as_files(self):
        items, _, _ = pb.merge(self.items, self.narration, MANIFEST, bc, log=silent)
        problems = []
        for i in items:
            bc.check(i, 'test', problems)
        self.assertEqual(problems, [])

    def test_a_republished_version_says_where_it_came_from(self):
        _, _, info = pb.merge(self.items, self.narration, dict(MANIFEST, republished_from='old-1'), bc, log=silent)
        self.assertEqual(info['republished_from'], 'old-1')


class Flags(unittest.TestCase):
    def test_database_flags_override_known_flags_only(self):
        said = []
        out = pb.merge_flags({'collection': False, 'economy': True, 'energy': False},
                             [{'key': 'collection', 'enabled': True, 'rollout_percent': 100},
                              {'key': 'economy', 'enabled': False, 'rollout_percent': 100},
                              {'key': 'energy', 'enabled': True, 'rollout_percent': 30},
                              {'key': 'mystery', 'enabled': True, 'rollout_percent': 100}], log=said.append)
        self.assertEqual(out, {'collection': True, 'economy': False, 'energy': False})
        self.assertTrue(any('mystery' in s for s in said))
        self.assertTrue(any('30%' in s for s in said))


def jwt(role):
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    return enc({'alg': 'HS256'}) + '.' + enc({'role': role}) + '.sig'


class Keys(unittest.TestCase):
    def test_refuses_secret_keys(self):
        self.assertTrue(pb.is_secret_key('sb_secret_abc'))
        self.assertTrue(pb.is_secret_key(jwt('service_role')))
        self.assertFalse(pb.is_secret_key('sb_publishable_abc'))
        self.assertFalse(pb.is_secret_key(jwt('anon')))
        env = {'VITE_SUPABASE_URL': 'https://x.supabase.co', 'VITE_SUPABASE_PUBLISHABLE_KEY': 'sb_secret_abc'}
        with self.assertRaises(pb.Unavailable):
            pb.http_fetch(env)

    def test_needs_the_address_and_key(self):
        with self.assertRaises(pb.Unavailable):
            pb.http_fetch({})


class Chests(unittest.TestCase):
    """Chest mini-games (docs/MINIGAMES.md): content published from the Studio reaches the build, with its recordings."""
    def setUp(self):
        self.items, self.narration, _ = bc.compile_all()

    def test_a_published_riddle_joins_the_game_with_its_lines(self):
        row = {'id': 'rd-studio-one', 'type': 'riddle', 'level': 'easy', 'origin': 'ai', 'reviewed': ['ai 2026-12-09', 'human 2026-12-09'],
               'data': {'card': 'What has a face but no eyes?', 'say': 'What has a face but no eyes?', 'answer': 'a clock', 'hints': ['It ticks.', 'It hangs on a wall.', 'It tells the time.']}}
        m = dict(MANIFEST, items=[q('t-db-cow')], catalog={'library': [row]})
        items, narration, info = pb.merge(self.items, self.narration, m, bc, log=silent)
        got = next(i for i in items if i['id'] == 'rd-studio-one')
        self.assertEqual((got['type'], got['status'], got['difficulty'], got['answer']), ('riddle', 'published', 'easy', 'a clock'))
        self.assertEqual([narration[k] for k in ('rd-studio-one_h1', 'rd-studio-one_h3', 'rd-studio-one_a')], ['It ticks.', 'It tells the time.', 'a clock'])
        self.assertEqual(info['library'], 1)

    def test_an_ai_item_without_the_ai_review_or_a_broken_one_is_left_out(self):
        rows = [{'id': 'rd-unreviewed', 'type': 'riddle', 'origin': 'ai', 'reviewed': [], 'data': {'card': 'A riddle?', 'say': 'A riddle?', 'answer': 'yes', 'hints': ['a', 'b', 'c']}},
                {'id': 'tn-broken', 'type': 'tune', 'data': {'card': 'Broken', 'say': 'Broken', 'notes': 'C4 X9'}}]
        m = dict(MANIFEST, items=[q('t-db-cow')], catalog={'library': rows})
        items, _, info = pb.merge(self.items, self.narration, m, bc, log=silent)
        self.assertFalse({'rd-unreviewed', 'tn-broken'} & {i['id'] for i in items})
        self.assertEqual(info['library_skipped'], 2)

    def test_reads_the_studio_settings(self):
        self.assertEqual(pb.public_config(fetch=lambda *a: {'minigames.config': {'setBonus': 5}}), {'minigames.config': {'setBonus': 5}})
        self.assertEqual(pb.public_config(fetch=lambda *a: (_ for _ in ()).throw(pb.Unavailable('down'))), {})
        cfg, bad = bc.minigame_config({'loot': {'common': {'dice': 11}}, 'gems': {}})
        self.assertTrue(bad)


class Load(unittest.TestCase):
    def test_reads_the_manifest_and_flags(self):
        calls = []
        def fetch(method, path, body):
            calls.append((method, path))
            return MANIFEST if 'rpc' in path else [{'key': 'collection', 'enabled': True, 'rollout_percent': 100}]
        m, f = pb.load(fetch=fetch)
        self.assertEqual(m['version'], MANIFEST['version'])
        self.assertEqual(calls, [('POST', '/rest/v1/rpc/current_content_manifest'), ('GET', '/rest/v1/feature_flags?select=key,enabled,rollout_percent')])

    def test_nothing_published_is_unavailable(self):
        with self.assertRaises(pb.Unavailable):
            pb.load(fetch=lambda *a: None)

    def test_switches(self):
        self.assertTrue(pb.enabled({'GROO_CONTENT_SOURCE': 'published'}))
        self.assertFalse(pb.enabled({}))
        self.assertTrue(pb.required({'GROO_REQUIRE_PUBLISHED': '1'}))
        self.assertFalse(pb.required({}))


if __name__ == '__main__':
    unittest.main()


class SharedRules(unittest.TestCase):
    """The build and the Studio's readiness page decide the same way (tests/fixtures/readiness.json)."""
    def test_cases(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        cases = json.load(open(os.path.join(root, 'tests', 'fixtures', 'readiness.json')))['cases']
        for case in cases:
            r = case['row']
            q = {'id': r['id'], 'kind': r['kind'], 'level': r['level'], 'topic': r['category_id'], 'theme': None,
                 'place': {'kind': r['place_kinds'][0]} if r['place_kinds'] else None, 'text': r['prompt'], 'answer': r['answer'],
                 'accept': [], 'fact': r['explanation'], 'origin': r['origin'], 'reviewed': r['reviewed'], 'source': None, 'version': 1}
            items, _, info = pb.merge([], {}, {'version': 'v', 'built': '2026-12-08T00:00:00Z', 'items': [q]}, bc, log=silent)
            self.assertEqual(info['questions'] == 1, case['playable'], case['name'])


class Landmarks(unittest.TestCase):
    """Published landmark art (Stage 2): checked, copied into the build for offline use, never stopping the build."""
    PNG = b'\x89PNG\r\n\x1a\n' + b'0' * 100

    def row(self, id='chrysler-building', **kw):
        base = {'id': id, 'qid': 'Q11274', 'name': 'Chrysler Building', 'kind': 'skyscraper', 'lat': 40.751434, 'lon': -73.975719,
                'rot': None, 'notability': 0.75, 'anchor': [0.5, 0.86], 'day': f'landmarks/{id}/abc-day.png', 'night': f'landmarks/{id}/abc-night.png'}
        base.update(kw)
        return base

    def test_copies_art_and_leaves_out_bad_records(self):
        import tempfile
        rows = [self.row(), self.row('elsewhere', day='landmarks/other/x.png'), self.row('no-name', name=''), self.row('big-art'), self.row('lost-art')]
        def download(path):
            if 'big-art' in path: return self.PNG + b'0' * pb.ART_MAX
            if 'lost-art' in path: raise OSError('404')
            return self.PNG
        with tempfile.TemporaryDirectory() as stage:
            out = pb.load_landmarks(stage, env={'VITE_SUPABASE_URL': 'https://x.supabase.co'}, fetch=lambda m, p, b: rows, download=download, log=silent)
            self.assertEqual([l['id'] for l in out], ['chrysler-building'])
            self.assertEqual(out[0]['day'], 'art/landmarks/chrysler-building-day.png')
            self.assertEqual(out[0]['lat'], 40.75143)
            self.assertTrue(os.path.exists(os.path.join(stage, 'art', 'landmarks', 'chrysler-building-night.png')))
            self.assertFalse(os.path.exists(os.path.join(stage, 'art', 'landmarks', 'big-art-day.png')))

    def test_checks(self):
        self.assertIsNone(pb.check_landmark(self.row()))
        self.assertEqual(pb.check_landmark(self.row(id='../x')), 'bad id')
        self.assertEqual(pb.check_landmark(self.row(lat=95)), 'bad position')
        self.assertEqual(pb.check_landmark(self.row(night=None)), 'no approved night art')

    def test_published_landmarks_add_to_the_files(self):
        """With GROO_CONTENT_SOURCE=published the files' hand-drawn landmarks still ship; the database's are added,
        and a place in both uses the database's record."""
        files = [p for p in json.load(open(bc.P('content', 'landmarks.json'), encoding='utf-8'))['places']
                 if p.get('art') and p.get('status') == 'published']
        if not files:
            self.skipTest('no published landmarks in the files')
        same = files[0]['id']
        live = [{'id': same, 'name': 'From the database', 'kind': 'museum', 'lat': 1.0, 'lon': 2.0, 'rot': None, 'notability': 1,
                 'anchor': [0.5, 0.86], 'day': f'art/landmarks/{same}-day.png', 'night': f'art/landmarks/{same}-night.png'},
                {'id': 'only-in-the-database', 'name': 'New', 'kind': 'museum', 'lat': 1.0, 'lon': 2.0, 'rot': None, 'notability': 1,
                 'anchor': [0.5, 0.86], 'day': 'art/landmarks/only-in-the-database-day.png', 'night': 'art/landmarks/only-in-the-database-night.png'}]
        old = (pb.enabled, pb.load_landmarks)
        pb.enabled, pb.load_landmarks = (lambda env=os.environ: True), (lambda stage, **k: live)
        try:
            import contextlib, io
            with contextlib.redirect_stdout(io.StringIO()):
                pack = bc.landmark_pack()
        finally:
            pb.enabled, pb.load_landmarks = old
        ids = [p['id'] for p in pack['places']]
        self.assertEqual(len(ids), len(files) + 1)
        self.assertEqual(len(set(ids)), len(ids))
        self.assertEqual(next(p for p in pack['places'] if p['id'] == same)['name'], 'From the database')
        self.assertIn('only-in-the-database', ids)

    def test_the_pack_from_files_holds_only_approved_art(self):
        pack = bc.landmark_pack() if not pb.enabled() else {'places': []}
        self.assertTrue(all(p.get('day') and p.get('night') for p in pack['places']))
