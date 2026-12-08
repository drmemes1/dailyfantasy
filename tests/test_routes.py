"""routes/long.json and routes/index.json are current (tools/make_routes.py)."""
import json, os, subprocess, sys, unittest
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import make_routes as mr


class Routes(unittest.TestCase):
    def test_files_are_current(self):
        r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'make_routes.py'), '--check'], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_long_route_is_about_half_an_hour_and_testable_in_about_a_minute(self):
        miles, minutes = mr.measure(json.load(open(os.path.join(ROOT, 'routes', 'long.json')))['points'])
        self.assertTrue(28 <= minutes <= 36, minutes)
        self.assertLessEqual(minutes / 30, 1.25)   # at 30 times speed: about a minute

    def test_index_lists_every_route(self):
        names = {r['name'] for r in json.load(open(os.path.join(ROOT, 'routes', 'index.json')))['routes']}
        files = {f[:-5] for f in os.listdir(os.path.join(ROOT, 'routes')) if f.endswith('.json') and f != 'index.json'}
        self.assertEqual(names, files)


if __name__ == '__main__':
    unittest.main()
