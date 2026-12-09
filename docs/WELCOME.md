# Welcome: not repeating what families have already heard

Behind the `welcomeTiers` flag (off; on in the owner's tester mode, and with `?flags=welcomeTiers`). The owner tests it
in the car before it goes on for everyone.

## What is remembered

The saved value `seen` (`src/engine/saved/schemas.ts`), per rider profile, on this device only:

- the introduction heard, the how-to heard (when);
- each mini-game's rules heard (a count);
- the garage and card-book tours (the first time each was opened);
- the number of trips and the last trip's date.

A car with nobody set up counts as one profile, `family`. It holds rider ids only: never a name, a place or a voice.
The family keeps the last line of each tier (so none repeats back to back), the next tip, and a count of this trip's
stars, new cards and places heard (for "last time" on the next trip). Syncing `seen` to the family account waits for
sign-in and the owner's approval, like every child's progress (RULES.md section 0); it is not in the cloud sync list.

## Greetings in tiers

The rules are in `src/engine/welcome` (pure, unit-tested in `tests/unit/welcome.test.ts`); `welcome.js`
(`src/welcome`) plays them, fetched at the start of a trip, never at start-up.

| Tier | When | Juniper says |
|---|---|---|
| first | nobody in the car has heard the introduction | the full introduction, then how to play |
| newcomer | a new rider joins a family that has played before | the new rider's name (when it is recorded on the device), a short welcome, the short how-to; not the long version for everyone |
| early | trips 2 to 5 | a short greeting and one new tip each time, in order |
| returning | 30 days or more since the last trip | a short refresher |
| regular | after that | a rider's first name (when it is recorded) and a line, then something from last time (places, cards or stars) |

The lines are content (`content/welcome.json`, recorded at build), not code. Every tier has two or more lines, and a
line never plays twice in a row.

## Mini-game rules

Each game's rules line (`mg_<game>_intro`) plays the first two times every rider playing hears it. After that the
game starts with a one-line reminder (`mg_<game>_remind1`, then `remind2`, taking turns). A new rider in the car hears
the full rules again. A game without a reminder written keeps its full rules.

## Asking again

- Saying "How do I play?", "How does this work?" or just "Help" during a question plays the how-to again, then the
  question. During a mini-game it plays that game's full rules again. ("Help me" still asks for a hint.)
- Grown-ups: **Replay the introduction** makes the next trip start with the full introduction for everyone (trips
  are kept).
- Tester mode: **Reset what I've seen** forgets everything on this device, as if the family had never played.
