# Groo content model

Everything Juniper can say or show is one kind of thing: a **content item**. Trivia, Ask Groo answers, kindness missions, Juniper's own lines and place facts all share it today; riddles, mystery sounds, mysteries, discoveries, family games and collectible cards will use it too.

## Fields every item has

| Field | Meaning |
|---|---|
| `id` | Short unique name, like `t-4abfd108`. Never change it once published: it names the recording. |
| `type` | `trivia`, `ask`, `kindness`, `line`, `treasure`, `place_fact`, `callsign`, `game`; planned: `riddle`, `sound`, `mystery`, `discovery`, `collectible` |
| `ages` | Age bands it suits: `4-6`, `7-10`, `grown-up`, or `all` |
| `topic` | One of the topics in `src/content/schema.ts` |
| `theme` | Expedition: `jurassic`, `space`, `deepblue`, `wild`, `history`, `engineers` |
| `place` | `{ "kind": "bridge" }` for a kind of place, or later an exact place `{ "lat", "lon", "radius", "name" }` |
| `text` | What is shown or asked |
| `answer`, `accept` | Short answer shown on screen, and other answers that count (for voice understanding later) |
| `fact` | The fun fact (for trivia, the full line Juniper says after the answer) |
| `more` | Places and landmarks only, optional: the rest of a longer fact. Juniper says `fact` straight away, then asks "Want to hear more?" and says `more` on a yes. A landmark keeps it in `kid.more` |
| `rarity` | `common`, `uncommon`, `rare`, `legendary` |
| `status` | `draft`, `review`, `published`, `retired`. Only `published` reaches the game. |
| `credit`, `source` | Who wrote it, and where the fact can be checked |
| `lang`, `version`, `created`, `updated` | Language, revision and dates |
| `origin` | Who wrote it: `team` (default), `ai` (written by AI) or `community` (sent in by someone outside the team) |
| `reviewed` | Who has checked it and when, like `ai 2026-12-08, human 2026-12-09` |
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
| `content/family.txt` | `line` (roll call, turns, quiet time, games, little lines) |
| `content/callsigns.txt` | `callsign` |
| `content/games.json` | `game` |
| `content/names.txt` | not in the bundle: the names pack (`public/names/pack.json`) |
| `world.json` (places) | `line` (what Juniper says at a treasure spot) |
| `places.json` | `place_fact` |

**One schema.** What an item may hold is defined once, with Zod, in `src/content/schema.ts`: the word lists (types, ages, topics, themes, places, rarities…), the limits, and the rules for each type and for review. `content/schema.json` is generated from it (`node tools/content_schema.mts write`) for the Python build and the studio, and a unit test fails if it is out of date. The build checks the compiled bundle with the Zod schema as well (`node tools/content_schema.mts check`), and the game checks every bundle it loads, dropping any item that fails. To add a topic, theme or kind of place, add it to `src/content/schema.ts` and regenerate.

The build fails, saying which file and entry, if anything is wrong: a missing id or answer, an unknown age band, topic, theme or place, an answer too long to show, a duplicate id or recording, or a link, email address, phone number or handle anywhere in the text (content never carries contact details).

## Writing and reviewing content

There is no API key and no AI inside the game. New content is written in a Claude Code session and checked before it ships:

1. **Written:** new questions are added to the content files with `origin: ai` and `status: review`, so they stay out of the game.
2. **AI review:** a separate reviewer agent, which did not write them, checks every item for accuracy, one clear answer, age fit, anything upsetting or unsafe for children (and anything that rewards speed), how it sounds read aloud, place fit and duplicates. It reports PASS, FIX or REJECT for each.
3. **Fixed and published:** fixes are applied, rejects are removed, and passed items get `reviewed: ai <date>` and `status: published`.
4. **A person, for outside content:** anything with `origin: community` also needs a person's approval in the studio (`reviewed: ai <date>, human <date>`).

The build enforces this: an AI-written item cannot be published without the AI review, and a community item cannot be published without both.

The first batch (2026-12-08) added 86 questions: grown-up questions, farm, coast and mountain questions, more questions for each kind of place, and questions for each expedition. The reviewer passed 60, fixed 26 and rejected 2 (a place name that is politically disputed, and a third beaver question).

## Reviewing in Groo Studio

**Review** (the second section of the Studio, made for a phone first) shows the questions waiting in `review`, newest nightly run first, one at a time. Fix anything where it stands: the level (when the writer's difficulty and the level disagree, the card says so), the question, the answer, the other answers Juniper accepts, what she says after, the category and the places it suits; **Hear it** reads the card aloud with the phone's own voice. Then:

- **Approve** adds `human <date>` to its reviews. It is published at once if nothing blocks it; AI-written items still need the AI review, so until then they wait as `approved`.
- **Send back** returns it to `draft` with the reason in its tags (`back: <reason>`) for the next writer.
- **Reject** archives it (nothing is deleted) with the reason in its tags (`rejected: <reason>`).

The last decision can be undone. The database checks the review rules and permissions again on every save.

## The content studio

```
python3 tools/studio.py
```

Then open http://localhost:8700. It runs on your computer only and is never part of the public game. It shows:

- the review queue, with what each item is waiting for (the AI review or a person), and Approve and Reject buttons;
- all content, with filters and a button to hear Juniper's recording (after `bash build.sh`);
- coverage tables showing where content is thin (by kind of place, expedition, age and topic);
- a form to add or edit trivia questions;
- the feature flags.

Every change goes through the same check as the build; a change that fails is not saved. Changes are written to the content files: commit them to publish.

## How the game gets it

`content.js` loads `content/bundle.json` (made by the build, with a version that changes whenever the content does) and keeps the last good bundle in the browser, so the game keeps working offline. Later a second source will fetch published bundles from the Groo server; the game never queries a database itself.

`flags.json` switches features that are built but not live. Add `?flags=name` to the address to try one, or `?flags=-name` to turn one off.

## Tests

`./test.sh` runs the content validation tests (Python) and the content provider and flag tests (Node). The build runs the validation tests too.
