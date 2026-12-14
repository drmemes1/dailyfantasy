"""Ship the same public art and sound to everyone. No per-place fetches during a ride."""
import base64
import json
from pathlib import Path

stage = Path('.stage')
places = json.loads((stage / 'content/landmarks.json').read_text())['places']
rows = []
for p in places:
    art = (stage / p['day']).resolve()
    if not art.is_relative_to((stage / 'assets/landmarks').resolve()) or art.suffix != '.png':
        raise ValueError('Unexpected landmark artwork')
    rows.append(dict(id=p['id'], name=p['name'], lat=p['lat'], lon=p['lon'], fact=p.get('fact', ''),
                     image='data:image/png;base64,' + base64.b64encode(art.read_bytes()).decode()))
voice = stage / 'audio/star_won.mp3'
audio = base64.b64encode(voice.read_bytes()).decode() if voice.exists() else ''
(stage / 'private-pack.js').write_text('window.privatePack=' + json.dumps(dict(places=rows, audio=audio)) + ';')
