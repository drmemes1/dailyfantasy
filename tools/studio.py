"""Groo content studio: browse, check, edit and review content on your own computer.

    python3 tools/studio.py          then open http://localhost:8700

It only listens on this computer (127.0.0.1) and is never part of the public game. It reads the content files, shows
every item with its status, shows where content is thin, and lets you add or edit trivia questions and review them.
Every change is run through the same check as the build; a change that fails the check is not saved.
Changes are written to the files in content/. Commit them with git to publish them.
"""
import datetime, hashlib, json, os, re, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_content as bc

ROOT = bc.ROOT
TRIVIA = bc.P('content', 'trivia.txt')
FLAGS = bc.P('flags.json')
FIELDS = ['id', 'ages', 'ask', 'answer', 'say', 'topic', 'theme', 'place', 'accept', 'source', 'credit', 'origin', 'reviewed', 'status', 'created', 'updated']
EDITABLE = {'ages', 'ask', 'answer', 'say', 'topic', 'theme', 'place', 'accept', 'source', 'credit'}
today = lambda: datetime.date.today().isoformat()


def chunks(text):
    """The trivia file as a list of chunks separated by blank lines. Question chunks keep their order; notes stay as they are."""
    return re.split(r'\n\s*\n', text.strip('\n'))


def parse(chunk):
    d = {}
    for ln in chunk.split('\n'):
        if ln.startswith('#') or ':' not in ln:
            return None
        k, v = ln.split(':', 1)
        d[k.strip().lower()] = v.strip()
    return d if 'id' in d else None


def render(d):
    return '\n'.join(f'{k}: {d[k]}' for k in FIELDS if d.get(k)) + ''.join(f'\n{k}: {v}' for k, v in d.items() if k not in FIELDS and v)


def write_checked(new_text, item_id):
    """Writes the trivia file, runs the content check, and puts the old file back if this item (or anything) fails."""
    old = open(TRIVIA, encoding='utf-8').read()
    open(TRIVIA, 'w', encoding='utf-8').write(new_text)
    _, _, problems = bc.compile_all()
    if problems:
        open(TRIVIA, 'w', encoding='utf-8').write(old)
        return problems
    return []


def update_trivia(item_id, change):
    text = open(TRIVIA, encoding='utf-8').read()
    cs = chunks(text)
    for i, c in enumerate(cs):
        d = parse(c)
        if d and d['id'] == item_id:
            change(d)
            if d.get('created', bc.BASELINE) != today():
                d['updated'] = today()
            cs[i] = render(d)
            return write_checked('\n\n'.join(cs) + '\n', item_id)
    return [f'{item_id} is not in content/trivia.txt (only trivia can be edited here for now)']


def save_question(body):
    f = {k: str(v).strip() for k, v in (body.get('fields') or {}).items() if k in EDITABLE}
    item_id = body.get('id')
    if item_id:
        def change(d):
            for k, v in f.items():
                if v:
                    d[k] = v
                else:
                    d.pop(k, None)
        return item_id, update_trivia(item_id, change)
    origin = body.get('origin') if body.get('origin') in bc.ORIGINS else 'team'
    item_id = 't-' + hashlib.sha1(f.get('ask', '').encode('utf-8')).hexdigest()[:8]
    d = dict(f, id=item_id, origin=origin, created=today(), status='published' if origin == 'team' else 'review')
    text = open(TRIVIA, encoding='utf-8').read().rstrip('\n') + '\n\n' + render(d) + '\n'
    return item_id, write_checked(text, item_id)


def set_status(body):
    item_id, status = body.get('id'), body.get('status')
    if status not in bc.SCHEMA['statuses']:
        return [f'unknown status {status}']

    def change(d):
        d['status'] = status
        if body.get('person') and status == 'published':
            seen = [r.strip() for r in d.get('reviewed', '').split(',') if r.strip()]
            if not any(r.startswith('human') for r in seen):
                seen.append(f'human {today()}')
            d['reviewed'] = ', '.join(seen)
    return update_trivia(item_id, change)


def content():
    items, _, problems = bc.compile_all(everything=True)
    audio = os.path.isdir(bc.P('public', 'audio'))
    try:
        flags = json.load(open(FLAGS, encoding='utf-8')).get('flags', {})
    except Exception:
        flags = {}
    return {'items': items, 'problems': problems, 'schema': bc.SCHEMA, 'flags': flags, 'audio': audio}


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, kind='application/json'):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path in ('/', '/index.html'):
            return self.send(200, open(bc.P('tools', 'studio.html'), 'rb').read(), 'text/html; charset=utf-8')
        if self.path == '/api/content':
            return self.send(200, content())
        m = re.fullmatch(r'/audio/([a-z0-9_-]{1,80})\.(mp3|wav)', self.path)
        if m:
            f = bc.P('public', 'audio', f'{m.group(1)}.{m.group(2)}')
            if os.path.exists(f):
                return self.send(200, open(f, 'rb').read(), 'audio/mpeg' if m.group(2) == 'mp3' else 'audio/wav')
        self.send(404, {'error': 'not found'})

    def do_POST(self):
        # Only pages served by this studio may change files (a page on another site cannot post here).
        if self.headers.get('Origin') not in (None, f'http://localhost:{PORT}', f'http://127.0.0.1:{PORT}'):
            return self.send(403, {'error': 'forbidden'})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        except Exception:
            return self.send(400, {'error': 'bad request'})
        if self.path == '/api/question':
            item_id, problems = save_question(body)
            return self.send(400 if problems else 200, {'id': item_id, 'problems': problems})
        if self.path == '/api/status':
            problems = set_status(body)
            return self.send(400 if problems else 200, {'problems': problems})
        if self.path == '/api/flag':
            d = json.load(open(FLAGS, encoding='utf-8'))
            if body.get('name') not in d.get('flags', {}):
                return self.send(400, {'problems': ['unknown flag']})
            d['flags'][body['name']] = bool(body.get('on'))
            json.dump(d, open(FLAGS, 'w', encoding='utf-8'), indent=2)
            open(FLAGS, 'a').write('\n')
            return self.send(200, {'problems': []})
        self.send(404, {'error': 'not found'})

    def log_message(self, *a):
        pass


PORT = int(os.environ.get('STUDIO_PORT', '8700'))
if __name__ == '__main__':
    print(f'Groo content studio: http://localhost:{PORT}  (this computer only; press Ctrl+C to stop)')
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
