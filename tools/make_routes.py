"""Write routes/long.json and routes/index.json for simulated drives and the Studio simulator.

Usage (from the repository folder; plain Python, no packages needed):
    python3 tools/make_routes.py            # writes the files
    python3 tools/make_routes.py --check    # fails if they are out of date

long.json drives the sample route there and back until it lasts about half an hour, so a long drive can be tested
in about a minute at 30 times speed. index.json lists every route with its length and duration for the Studio.
Routes are made from roads already traced in routes/sample.json: no one's real trip, and nothing is fetched.
"""
import json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = lambda *a: os.path.join(ROOT, 'routes', *a)
TARGET_MINUTES = 30


def measure(points):
    """(miles, minutes), the way the route simulator drives it: mph applies from its point on, 30 by default."""
    miles = minutes = 0.0
    mph = 30
    for a, b in zip(points, points[1:]):
        if len(a) > 2 and a[2] is not None:
            mph = a[2]
        x = math.radians(b[1] - a[1]) * math.cos(math.radians((a[0] + b[0]) / 2))
        y = math.radians(b[0] - a[0])
        d = 3958.8 * math.hypot(x, y)
        miles += d
        minutes += d / mph * 60 if mph else 0
    return miles, minutes


def long_route():
    sample = json.load(open(R('sample.json'), encoding='utf-8'))['points']
    _, leg = measure(sample)
    legs = max(1, math.ceil(TARGET_MINUTES / leg))
    points, back = [], [list(p) for p in reversed(sample)]
    # Going back, each point's speed has to apply to the segment after it, so shift the speeds by one.
    speeds = [p[2] if len(p) > 2 else None for p in sample]
    for i, p in enumerate(back):
        src = len(sample) - 2 - i
        p[2:] = [speeds[src]] if src >= 0 and speeds[src] is not None else []
    for n in range(legs):
        leg_points = sample if n % 2 == 0 else back
        points += [list(p) for p in (leg_points if n == 0 else leg_points[1:])]
    return {'about': f'The sample route driven there and back {legs} times (about {TARGET_MINUTES} minutes), for timing long drives in the '
                     'Studio simulator and the simulated-drive tests. Made by tools/make_routes.py from routes/sample.json. Not anyone\'s real trip.',
            'points': points}


def index(files):
    out = []
    for name in sorted(files):
        d = files[name]
        miles, minutes = measure(d['points'])
        out.append({'name': name, 'about': d['about'], 'miles': round(miles, 1), 'minutes': round(minutes, 1),
                    'parks': any(len(p) > 2 and p[2] == 0 for p in d['points'])})
    return {'about': 'Every route in routes/, for the Studio simulator. Made by tools/make_routes.py.', 'routes': out}


def render():
    files = {f[:-5]: json.load(open(R(f), encoding='utf-8')) for f in os.listdir(R()) if f.endswith('.json') and f not in ('index.json', 'long.json')}
    files['long'] = long_route()
    dump = lambda d: json.dumps(d, ensure_ascii=False, indent=1) + '\n'
    return {'long.json': dump(files['long']), 'index.json': dump(index(files))}


def main():
    out = render()
    if '--check' in sys.argv:
        stale = [n for n, text in out.items() if not os.path.exists(R(n)) or open(R(n), encoding='utf-8').read() != text]
        if stale:
            raise SystemExit(f'routes/{", routes/".join(stale)} out of date: run python3 tools/make_routes.py')
        print('routes are up to date')
        return
    for n, text in out.items():
        open(R(n), 'w', encoding='utf-8').write(text)
    print('wrote', ', '.join('routes/' + n for n in out))


if __name__ == '__main__':
    main()
