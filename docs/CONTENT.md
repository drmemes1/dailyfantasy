# Groo content model

Everything Juniper can say or show is one kind of thing: a **content item**. Trivia, Ask Groo answers, kindness missions, Juniper's own lines, treasure names and place facts all share it today; riddles, mystery sounds, mysteries, discoveries, family games and collectible cards will use it too.

## Fields every item has

| Field | Meaning |
|---|---|
| `id` | Short unique name, like `t-4abfd108`. Never change it once published: it names the recording. |
| `type` | `trivia`, `ask`, `kindness`, `line`, `treasure`, `place_fact`, `callsign`, `game`; planned: `riddle`, `sound`, `mystery`, `discovery`, `collectible` |
| `ages` | Age bands it suits: `4-6`, `7-10`, `grown-up`, or `all` |
| `topic` | One of the topics in `content/schema.json` |
| `theme` | Expedition: `jurassic`, `space`, `deepblue`, `wild`, `history`, `engineers` |
| `place` | `{ "kind": "bridge" }` for a kind of place, or later an exact place `{ "lat", "lon", "radius", "name" }` |
| `text` | What is shown or asked |
| `answer`, `accept` | Short answer shown on screen, and other answers that count (for voice understanding later) |
| `fact` | The fun fact (for trivia, the full line Juniper says after the answer) |
| `rarity` | `common`, `uncommon`, `rare`, `legendary` |
| `status` | `draft`, `review`, `published`, `retired`. Only `published` reaches the game. |
| `credit`, `source` | Who wrote it, and where the fact can be checked |
| `lang`, `version`, `created`, `updated` | Language, revision and dates |
| `voice` | The recordings it uses, for example `{ "ask": "t-4abfd108_q", "answer": "t-4abfd108_a" }` |
| `data` | Anything special to the type (an icon, map matching rules, a game's turn rules) |

## Where it is written

The authoring files stay easy to edit. `tools/build_content.py` compiles them into the same model:

| File | Becomes |
|---|---|
| `content/trivia.txt` | `trivia` |
| `content/ask.txt` | `ask` |
| `content/kindness.txt` | `kindness` |
| `content/juniper.txt` | `line` |
| `content/treasures.txt` | `treasure` |
| `content/family.txt` | `line` (roll call, turns, quiet time, games, little lines) |
| `content/callsigns.txt` | `callsign` |
| `content/games.json` | `game` |
| `content/names.txt` | not in the bundle: the names pack (`public/names/pack.json`) |
| `world.json` (places) | `line` (what Juniper says at a treasure spot) |
| `places.json` | `place_fact` |

The build fails, saying which file and entry, if anything is wrong: a missing id or answer, an unknown age band, topic, theme or place, an answer too long to show, a duplicate id or recording, or a link, email address, phone number or handle anywhere in the text (content never carries contact details).

## How the game gets it

`content.js` loads `content/bundle.json` (made by the build, with a version that changes whenever the content does) and keeps the last good bundle in the browser, so the game keeps working offline. Later a second source will fetch published bundles from the Groo server; the game never queries a database itself.

`flags.json` switches features that are built but not live. Add `?flags=name` to the address to try one, or `?flags=-name` to turn one off.

## Tests

`./test.sh` runs the content validation tests (Python) and the content provider and flag tests (Node). The build runs the validation tests too.
