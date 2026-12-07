"""Tests for the content compiler and validator (tools/build_content.py). Run: python3 -m unittest discover -s tests"""
import os, sys, tempfile, unittest, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
import build_content as bc

GOOD = """id: t-good1
ages: little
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

    def test_bad_age_band(self):
        self.assertProblem(GOOD.replace('ages: little', 'ages: toddler'), 'age band')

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
