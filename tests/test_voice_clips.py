"""The build's choice of Juniper's cloud recordings (tools/voice_clips.py): the same hash and rules as src/voice/plan.ts."""
import hashlib, json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'tools'))
import voice_clips as vc   # noqa: E402

with open(os.path.join(os.path.dirname(__file__), '..', 'content', 'recording.json')) as _f:
    RULES = json.load(_f)
V, OLD = '2OEeJcYw2f3bWMzzjVMU', 'OldVoice123456'
sha = lambda s: hashlib.sha256(s.encode()).hexdigest()


def row(key, text, voice, model):
    return {'hash': sha(f'{text}|{voice}|{model}'), 'line_key': key, 'text_hash': sha(text), 'voice_id': voice, 'model': model}


class VoiceClips(unittest.TestCase):
    def test_hash_matches_the_studio(self):
        # The same value tests/unit/voice.test.ts expects from clipHash('Moo!', 'v1234567890', 'm1').
        self.assertEqual(vc.clip_hash('Moo!', 'v1234567890', 'm1'), sha('Moo!|v1234567890|m1'))

    def test_final_rules(self):
        for k in ('w_hello', 'praise3', 'to_left', 'mg_n_12', 'cs-alpha', 'mg_quiz_intro', 'first_person'):
            self.assertTrue(vc.isfinal(k, 'line', RULES, {}), k)
        for k in ('t-bdb59f23_q', 'gag-1', 'lm_statue_of_liberty_fact'):
            self.assertFalse(vc.isfinal(k, 'line', RULES, {}), k)
        self.assertTrue(vc.isfinal('olivia', 'name', RULES, {}))
        self.assertFalse(vc.isfinal('olivia', 'name', RULES, {'name:olivia': 'draft'}))
        self.assertTrue(vc.isfinal('gag-1', 'line', RULES, {'gag-1': 'final'}))

    def test_landmarks_near_home(self):
        lm = {'home': {'lat': 40.7549, 'lon': -73.984, 'radiusKm': 16.09},
              'places': [{'id': 'statue-of-liberty', 'lat': 40.689, 'lon': -74.044}, {'id': 'far-away', 'lat': 42.0, 'lon': -71.0}]}
        ls = vc.voice_lines({'lines': {'lm_statue_of_liberty_fact': 'a', 'lm_far_away_fact': 'b', 'gag-1': 'c'}, 'names': {'olivia': 'Olivia'}}, lm)
        self.assertEqual([(l['key'], l['kind'], l.get('near')) for l in ls], [
            ('lm_statue_of_liberty_fact', 'landmark', True), ('lm_far_away_fact', 'landmark', False), ('gag-1', 'line', None), ('olivia', 'name', None)])
        self.assertEqual(ls[-1]['text'], 'Olivia!')

    def test_picks_the_best_recording_for_the_exact_words(self):
        lines = [{'key': 'praise1', 'text': 'Brilliant!', 'kind': 'line'},      # final: best model exists
                 {'key': 'gag-1', 'text': 'A cow winked.', 'kind': 'line'},     # draft: fast model exists
                 {'key': 'praise2', 'text': 'Wow!', 'kind': 'line'},            # final waiting for upgrade: fast for now
                 {'key': 'gag-2', 'text': 'A pig flew, again.', 'kind': 'line'},  # edited: old words don't count -> Piper
                 {'key': 'gag-3', 'text': 'Old voice.', 'kind': 'line'},        # only an earlier voice
                 {'key': 'olivia', 'text': 'Olivia!', 'kind': 'name'}]
        rec = [row('praise1', 'Brilliant!', V, 'fast'), row('praise1', 'Brilliant!', V, 'best'), row('gag-1', 'A cow winked.', V, 'fast'),
               row('praise2', 'Wow!', V, 'fast'), row('gag-2', 'A pig flew.', V, 'fast'), row('gag-3', 'Old voice.', OLD, 'best'),
               row('name:olivia', 'Olivia!', V, 'best')]
        config = {'narration.voice_juniper': V, 'narration.model_recorded': 'best', 'narration.model_live': 'fast'}
        answers = {'/rest/v1/rpc/get_public_config': config, '/rest/v1/rpc/voice_recorded': rec, '/rest/v1/rpc/voice_line_statuses': {}}
        got = []
        with tempfile.TemporaryDirectory() as d:
            old, vc.CACHE = vc.CACHE, d
            try:
                clips, report = vc.gather(lines, RULES, env={}, fetch=lambda m, p, b=None: answers[p], download=lambda h: (got.append(h), h.encode())[1])
                again, _ = vc.gather(lines, RULES, env={}, fetch=lambda m, p, b=None: answers[p], download=lambda h: self.fail('downloaded twice'))
            finally:
                vc.CACHE = old
        self.assertEqual(clips['praise1'], rec[1]['hash'].encode())
        self.assertEqual(clips['gag-1'], rec[2]['hash'].encode())
        self.assertEqual(clips['praise2'], rec[3]['hash'].encode())
        self.assertNotIn('gag-2', clips)
        self.assertEqual(clips['gag-3'], rec[5]['hash'].encode())
        self.assertEqual(clips['name:olivia'], rec[6]['hash'].encode())
        self.assertEqual(again, clips)
        self.assertEqual((report['cloud'], report['old_voice'], report['unrecorded'], report['piper']), (4, 1, 1, 0))
        self.assertEqual((report['unrecorded_keys'], report['old_voice_keys']), (['gag-2'], ['gag-3']))

    def test_no_project_means_piper_and_a_note(self):
        clips, report = vc.gather([{'key': 'a', 'text': 'b', 'kind': 'line'}], RULES, env={})
        self.assertEqual(clips, {})
        self.assertIn('not read', report['note'])
        self.assertTrue(report['desk'])

    def test_a_vercel_build_never_falls_back_to_piper(self):
        # Owner, December 2026: a line with no ElevenLabs recording never plays in the old voice.
        clips, report = vc.gather([{'key': 'a', 'text': 'b', 'kind': 'line'}], RULES, env={'VERCEL': '1'})
        self.assertEqual(clips, {})
        self.assertFalse(report['desk'])
        self.assertEqual((report['piper'], report['unrecorded']), (0, 1))


if __name__ == '__main__':
    unittest.main()
