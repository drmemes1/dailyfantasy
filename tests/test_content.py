"""Tests for the content compiler and validator (tools/build_content.py). Run: python3 -m unittest discover -s tests"""
import os, sys, tempfile, unittest, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
import build_content as bc

GOOD = """id: t-good1
difficulty: easy
ask: What sound does a cow make?
answer: Moo!
say: Moo! Cows moo to talk to each other.
"""


def trivia(text):
    f = tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, encoding='utf-8'); f.write(text); f.close()
    return bc.compile_all([(f.name, bc.read_trivia)])


class RealContent(unittest.TestCase):
    def test_all_content_passes(self):
        items, narration, problems = bc.compile_all()
        self.assertEqual(problems, [])
        self.assertGreater(len(items), 200)

    def test_every_item_has_the_common_fields(self):
        items, _, _ = bc.compile_all()
        need = {'id', 'type', 'ages', 'topic', 'theme', 'place', 'text', 'answer', 'accept', 'fact', 'rarity', 'status',
                'credit', 'source', 'lang', 'version', 'created', 'updated', 'voice', 'data'}
        for it in items:
            self.assertTrue(need <= set(it), it['id'])

    def test_every_recording_has_words(self):
        items, narration, _ = bc.compile_all()
        for it in items:
            for clip in it['voice'].values():
                self.assertTrue(narration.get(clip, '').strip(), f'{it["id"]} -> {clip}')

    def test_trivia_ids_are_written_in_the_file(self):
        # ids name the recordings, so they must not depend on position in the file
        for n, b in bc.blocks(bc.P('content', 'trivia.txt')):
            self.assertIn('id', b, f'question at line {n} has no id')


class Rejects(unittest.TestCase):
    def assertProblem(self, text, word):
        _, _, problems = trivia(text)
        self.assertTrue(any(word in p for p in problems), f'expected a problem about "{word}", got {problems}')

    def test_good_entry_passes(self):
        items, _, problems = trivia(GOOD)
        self.assertEqual(problems, [])
        self.assertEqual(items[0]['ages'], ['4-6'])

    def test_difficulty_sets_ages(self):
        for d, band in (('easy', '4-6'), ('medium', '7-10'), ('hard', 'grown-up')):
            items, _, problems = trivia(GOOD.replace('difficulty: easy', 'difficulty: ' + d))
            self.assertEqual(problems, [])
            self.assertEqual((items[0]['difficulty'], items[0]['ages']), (d, [band]))

    def test_old_age_lines_still_mean_a_difficulty(self):
        for ages, d in (('little', 'easy'), ('big', 'medium'), ('grown-up', 'hard')):
            items, _, problems = trivia(GOOD.replace('difficulty: easy', 'ages: ' + ages))
            self.assertEqual(problems, [])
            self.assertEqual(items[0]['difficulty'], d)

    def test_bad_difficulty(self):
        self.assertProblem(GOOD.replace('difficulty: easy', 'difficulty: tricky'), 'difficulty')

    def test_bad_age_band(self):
        self.assertProblem(GOOD.replace('difficulty: easy', 'ages: toddler'), 'age band')

    def test_every_question_has_a_difficulty(self):
        items, _, problems = bc.compile_all([(bc.P('content', 'trivia.txt'), bc.read_trivia)])
        self.assertEqual(problems, [])
        self.assertTrue(all(i['difficulty'] in ('easy', 'medium', 'hard') for i in items if i['type'] == 'trivia'))

    def test_missing_answer(self):
        self.assertProblem(GOOD.replace('answer: Moo!\n', ''), 'needs an answer')

    def test_long_answer(self):
        self.assertProblem(GOOD.replace('answer: Moo!', 'answer: ' + 'moo ' * 20), 'answer is longer')

    def test_duplicate_id(self):
        self.assertProblem(GOOD + '\n' + GOOD.replace('cow', 'sheep'), 'already used')

    def test_missing_id(self):
        self.assertProblem(GOOD.replace('id: t-good1\n', ''), 'needs an id')

    def test_link_in_text(self):
        self.assertProblem(GOOD.replace('to each other.', 'see www.example.com'), 'contact details')

    def test_email_in_credit(self):
        self.assertProblem(GOOD + 'credit: someone@example.com\n', 'contact details')

    def test_unknown_theme(self):
        self.assertProblem(GOOD + 'theme: pirates\n', 'theme')

    def test_unknown_place(self):
        self.assertProblem(GOOD + 'place: volcano\n', 'place')

    def test_bad_line(self):
        self.assertProblem(GOOD + 'this line has no colon\n', 'expected "name: value"')


class Bundle(unittest.TestCase):
    def test_drafts_stay_out(self):
        items, narration, problems = trivia(GOOD + 'status: draft\n')
        self.assertEqual(problems, [])
        self.assertEqual(items, [])
        self.assertEqual(narration, {})

    def test_version_follows_the_content(self):
        items, _, _ = bc.compile_all()
        a, b = bc.bundle(items), bc.bundle(copy.deepcopy(items))
        self.assertEqual(a['version'][11:], b['version'][11:])
        changed = copy.deepcopy(items); changed[0]['text'] += ' Changed.'
        self.assertNotEqual(a['version'][11:], bc.bundle(changed)['version'][11:])


if __name__ == '__main__':
    unittest.main()


def tmp(text, suffix):
    f = tempfile.NamedTemporaryFile('w', suffix=suffix, delete=False, encoding='utf-8'); f.write(text); f.close()
    return f.name


def games(obj):
    import json
    return bc.compile_all([(tmp(json.dumps(obj), '.json'), bc.read_games)])


GAME = {'id': 'g-x', 'kind': 'would_you_rather', 'title': 'Would you rather', 'intro': 'Choose!',
        'prompts': [{'id': 'a', 'text': 'Would you rather fly or swim?'}]}


class Family(unittest.TestCase):
    def test_five_family_games_each_with_prompts_and_recordings(self):
        items, narration, _ = bc.compile_all()
        g = [i for i in items if i['type'] == 'game']
        self.assertEqual(sorted(i['data']['kind'] for i in g), sorted(bc.GAME_KINDS))
        for i in g:
            self.assertTrue(narration.get(i['voice']['intro']))
            for p in i['data']['prompts']:
                self.assertTrue(narration.get(p['voice']), p['id'])
                if i['data']['kind'] == 'story_chain':
                    self.assertTrue(narration.get(p['endVoice']), p['id'])

    def test_lines_the_family_layer_needs_are_recorded(self):
        _, narration, _ = bc.compile_all()
        for clip in ['crew_intro', 'hello1', 'hello2', 'hello3', 'hello_driver', 'hello_all', 'to_you1', 'to_you2', 'to_you3', 'to_kids',
                     'to_grownups', 'to_car', 'first_person', 'next_person', 'your_turn', 'quiet_on', 'quiet_off', 'ask_ask', 'ask_anyone',
                     'story_next', 'memory_next', 'wyr_next', 'moment_saved', 'game_end'] + [f'praise{i}' for i in range(1, 7)]:
            self.assertTrue(narration.get(clip), clip)
        self.assertGreaterEqual(sum(1 for k in narration if k.startswith('amb_')), 20)

    def test_good_game_passes(self):
        self.assertEqual(games({'games': [GAME]})[2], [])

    def test_unknown_game_kind_fails(self):
        self.assertTrue(any('kind' in p for p in games({'games': [dict(GAME, kind='race')]})[2]))

    def test_game_without_prompts_fails(self):
        self.assertTrue(any('prompt' in p for p in games({'games': [dict(GAME, prompts=[])]})[2]))

    def test_game_prompt_with_bad_age_or_link_fails(self):
        bad = dict(GAME, prompts=[{'id': 'a', 'text': 'Visit www.example.com', 'ages': ['teen']}])
        problems = games({'games': [bad]})[2]
        self.assertTrue(any('age band' in p for p in problems))
        self.assertTrue(any('contact' in p for p in problems))

    def test_story_needs_an_ending(self):
        story = dict(GAME, kind='story_chain', prompts=[{'id': 'a', 'text': 'Once upon a time.'}])
        self.assertTrue(any('ending' in p for p in games({'games': [story]})[2]))

    def test_callsigns_become_recorded_items(self):
        items, narration, problems = bc.compile_all([(tmp('Captain Comet\nStar Scout\n', '.txt'), bc.read_callsigns)])
        self.assertEqual(problems, [])
        self.assertEqual([i['id'] for i in items], ['cs-captain-comet', 'cs-star-scout'])
        self.assertEqual(narration['cs-captain-comet'], 'Captain Comet!')

    def test_names_list_is_clean_and_keys_ignore_accents(self):
        names, problems = bc.read_names()
        self.assertEqual(problems, [])
        self.assertGreaterEqual(len(names), 400)
        self.assertEqual(bc.name_key('Zoë'), 'zoe')
        _, problems = bc.read_names(tmp('Mia\nmia\nR2D2\nhttp://x\n', '.txt'))
        self.assertEqual(len(problems), 3)


class Review(unittest.TestCase):
    BASE = GOOD.replace('id: t-good1', 'id: t-rev1')

    def problems(self, extra):
        return trivia(self.BASE + extra)[2]

    def test_team_questions_need_no_review_line(self):
        self.assertEqual(self.problems(''), [])

    def test_ai_question_cannot_publish_without_ai_review(self):
        self.assertTrue(any('AI review' in p for p in self.problems('origin: ai\n')))
        self.assertEqual(self.problems('origin: ai\nreviewed: ai 2026-12-08\n'), [])

    def test_ai_question_in_review_stays_out_of_the_game(self):
        items, _, problems = trivia(self.BASE + 'origin: ai\nstatus: review\n')
        self.assertEqual(problems, [])
        self.assertEqual(items, [])

    def test_community_question_needs_a_person_as_well(self):
        self.assertTrue(any("person" in p for p in self.problems('origin: community\nreviewed: ai 2026-12-08\n')))
        self.assertEqual(self.problems('origin: community\nreviewed: ai 2026-12-08, human 2026-12-09\n'), [])

    def test_unknown_origin_or_badly_written_review_fails(self):
        self.assertTrue(any('origin' in p for p in self.problems('origin: robot\n')))
        self.assertTrue(any('reviewed' in p for p in self.problems('origin: ai\nreviewed: yes\n')))


def cards(obj):
    import json
    return bc.compile_all([(tmp(json.dumps(obj), '.json'), bc.read_collectibles)])


CARD = {'id': 'c-x', 'category': 'wildlife', 'name': 'Fox', 'rarity': 'common', 'icon': 'F', 'places': ['forest'],
        'fact': 'Foxes hear very well.', 'question': 'Do foxes hear well?', 'answer': 'Yes', 'hint': 'Lives in the woods'}


class Collectibles(unittest.TestCase):
    def test_published_cards_have_recordings_and_mountain_peak_waits(self):
        items, narration, _ = bc.compile_all()
        c = [i for i in items if i['type'] == 'collectible']
        self.assertEqual(len(c), 29)
        self.assertNotIn('c-peak', [i['id'] for i in c])
        for i in c:
            for v in i['voice'].values():
                self.assertTrue(narration.get(v), v)
            self.assertIn('ai', ' '.join(i['reviewed']))
        for clip in ('card_new', 'card_again'):
            self.assertTrue(narration.get(clip))

    def test_good_card_passes(self):
        self.assertEqual(cards({'cards': [CARD]})[2], [])

    def test_ai_cards_need_the_review_to_be_published(self):
        p = cards({'origin': 'ai', 'cards': [CARD]})[2]
        self.assertTrue(any('AI review' in x for x in p))
        self.assertEqual(cards({'origin': 'ai', 'status': 'review', 'cards': [CARD]})[0], [])

    def test_bad_cards_fail(self):
        for bad, word in [({'category': 'robots'}, 'category'), ({'places': ['moon']}, 'place'), ({'unlock': {'magic': 1}}, 'unlock'),
                          ({'hint': 'Drive to the woods'}, 'never where to drive'), ({'answer': ''}, 'needs a fact'),
                          ({'rarity': 'rare', 'places': []}, 'rare card')]:
            self.assertTrue(any(word in x for x in cards({'cards': [dict(CARD, **bad)]})[2]), word)
