# Chest mini-games

Short games that start when a chest opens. Played by voice or noise only, under two minutes, and nobody can lose.
Behind the `chestGames` flag (off), inside the surprise layer (`surprises` flag), so they load only with it.
Built in stages; the owner tests each one before the next.

| Stage | What | Status |
|---|---|---|
| 1 | Engine: the shared game contract, loot tables, turns, listening and the fallback, commands, holds, prizes, sets on the device. First game: Goblin's Dice | built |
| 2 | Locked Box, Echo Shell, Mystery Egg, Music Box (Goblin's Dice is in stage 1) | built |
| 3 | Studio: Library types, the Mini-games page, "Open a chest" in the Simulator, seed content (in review) | built |
| 4 | Treasure map scrap, Magic compass, Story stone, Potion bottle, Rubber chicken | built |

## Trying it

**In the Studio** (the easiest way): Simulator, tick "Chest games" (off by default, as for families today), load the game, start the trip in the frame,
then use **Open a chest**: any game with any Library item, including items still in review, and how the pretend riders
answer (right, wrong, quiet, or words that can't be understood, which plays the two-choice fallback). The frame has no
microphone, so the riders are pretend.

**In a simulated drive** with published content only, open a chest straight away:

`/?sim=sample&flags=surprises,chestGames,economy&chest=common`

- `chest=common`, `rare` or `golden` picks a game from that chest's loot table; `chest=common:dice` plays one game.
- Riders: add `&riders=Mia:4-6,Leo:7-10,Dad:grown-up:driver` (Mia gets easy rounds, Leo medium; the driver isn't asked).
- Answers: `&say=8|unsure|skip` is what the players "say" (scripted, on the device). Without it, the game has no speech
  recognizer yet and plays the two-choice fallback (see below).

On a real drive with the flags on, every map treasure and mystery box opens into a game instead of its usual prize.
Only published content is played: a game with nothing live is skipped (Goblin's Dice and the rubber chicken need none).

## How a game runs (src/minigames/engine.ts)

A game is a definition (`GameDef`) plus content. The engine runs every one the same way:

1. **Open.** Juniper opens the chest (common, rare or golden line) and says the game's intro.
2. **Rounds.** Turns rotate through the riders who play (not away, never the driver unless "the driver plays along"),
   each named first: from the names pack on this device, or their callsign. Riders are Explorers (children) or
   Grown-ups. An Explorer gets the easy round (the medium one when Grown-ups chose "harder" questions); a grown-up
   passenger gets the hard one (medium with "easier"). With nobody set up, everybody plays together.
3. **Listening.** Each round is `answer` (words), `noise` (any sound counts), `sustain` (a meter fills with
   sustained sound, like humming; it never empties and can't be failed) or `vote` (a cheer for each of two choices;
   the louder wins, a tie is Juniper's pick; nobody is wrong). A round can be `together` (everyone at once, no names). Words use the game's existing listening window
   and the on-device matcher. Three outcomes:
   - **right**: a cheer (or the round's own line);
   - **not sure** (a close answer, or speech that couldn't be understood): always a kind line and a hint, never "wrong";
   - **wrong**: "nice try" and the next hint. At the bottom of the hint ladder Juniper reveals the answer with praise.
4. **Fallback.** When words can't be understood (no recognizer, or it fails twice in a row), Juniper says "Make a noise
   for the right one! Was it seven… or nine?" and listens after each choice. A noise after the right one only counts as
   right; otherwise she reveals the answer with praise. With no microphone at all, she reveals each answer with praise.
5. **Commands, any time.** "skip" skips the round; "again" repeats it; "pause" pauses (30 seconds, then "Ready to carry
   on? Make a noise!"; quiet wraps up kindly). "Stop the game" (or "skip" twice in one game) ends it kindly, with the
   small prize. The device can't tell who is speaking, so this works for anyone; it is how a grown-up ends a game.
6. **Two minutes at most.** No new round starts after 100 seconds (real time); the game then finishes kindly.
7. **Holds.** The same sharp turns, hard stops and pulling away that hold surprise beats pause the game ("Hold on a
   moment…"), and it carries on afterwards. Held more than 45 seconds in total (traffic), or quiet time starts: it wraps
   up kindly.
8. **Prize.** Gems by right answers: all right gets the rarity's `all`, none right still gets `none` (at least 1). Never
   anything for speed. A game may also give a card or a set piece; a duplicate piece turns into gems, and the piece that
   finishes a set (five creatures from one egg, three map scraps) adds `setBonus`. One reward key per chest (`chest:`
   plus the encounter), so it is never counted twice. Gems need the `economy` flag.

The map, the car, the route and the map credit stay visible: the game is in the surprise card at the bottom, which has
nothing to tap. Sounds are made on the device (`src/minigames/sfx.ts`), fade in, stay below Juniper's voice and follow
Silly sounds.

## Choosing the game

`pickGame()`: the chest's rarity table (`config.loot` in `content/minigames.json`) gives the games and weights; games
that are off (`config.enabled`) or have no content are left out, and never the same game twice in a row (the last game
is saved on the device). Common chests drop the quick games, rare and golden the bigger ones.

## Kept on the device

`GrooEngine.saved`, key `minigames`: the last game, how many were played, and the set pieces found (egg creatures by
egg, map scraps). Nothing about who played or what anyone said. Story stone keeps nothing at all.

## Privacy and safety

- Listening only in the game's short windows, with the bars on the card. Words go through the voice engine with "who is
  listening" unknown, so the privacy gate never lets audio leave the device. Nothing is recorded or stored.
- Riders' names are shown on the card only; Juniper says them from the names pack or as callsigns.
- No touch, no text entry, no timers on screen. No losing lines, no comparing riders (Goblin's Dice is the family
  against the goblin, who is a good loser and a silly winner).
- Nothing asks the driver to look or do anything; the driver isn't given turns. The spotting games (map scrap, magic
  compass) say so out loud, and the build refuses a clue that mentions the driver, seat belts, windows or getting out.
- The magic compass uses public places near the car (the same map places as map treasures) only at that moment, with
  their side worked out from the last two positions. Nothing is kept.
- Tunes are public-domain nursery rhymes and folk songs, synthesized from note data in the browser. No recordings, no
  copyrighted songs.

## Content

`content/minigames.json`:

- `lines`: everything Juniper says in the games, `{id: {card, say}}`. Ids name the recordings (never change one once
  published). The build records `say` and shows `card`.
- `config`: `enabled`, `loot` (weights 0 to 10 per rarity), `gems` (`all` and `none` per rarity), `duplicateGems`,
  `setBonus`. The build checks it. The Studio's **Mini-games** page edits the same settings as `minigames.config`
  (versions, notes and rollback; the database checks it too); a build with `GROO_CONTENT_SOURCE=published` uses it.

`content/chests.json`: each game's content, one item per row, shaped like a Studio Library row (`id`, `type`, `level`,
`status`, `origin`, `reviewed`, `data`). The Library edits the same types; published Library items are laid over the
file by id at build time (`tools/published.py`). The types and their fields (`src/content/chests.ts`):

| Type | Game | data |
|---|---|---|
| `riddle` | Locked Box | `card`, `say`, `answer`, `accept`, `hints` (three, each easier) |
| `soundpack` | Echo Shell | `card`, `say`, `sounds` (`moo=cow`: a sound made on the device, then its name) |
| `egg` | Mystery Egg | `card`, `say`, `creatures` (five: `🐉 Ember`), `hatch` (five lines, same order) |
| `tune` | Music Box | `card` (title), `say`, `accept`, `notes` (`C4 D4 E4:2`, R for a rest), `bpm` |
| `scrap` | Map scrap | `card`, `say`, `clues` (three things to spot) |
| `spy` | Magic compass | `card` (the word), `say`, `hint`, `kind` (a map place kind, or none) |
| `story` | Story stone | `card`, `say` (the opening), `ending` |
| `potion` | Potion bottle | `card`, `say` (the question), `a` and `b` (tiny, bouncy or ghost) |

Recordings are named from the item's id: `id` (say), `id_h1`… (hints), `id_a` (answer), `id_1`… (sounds, clues),
`id_c1`… (hatch lines), `id_h` (spy hint), `id_end` (story ending). `chestClips` and the build's `chest_clips` agree.

**The seed** (30 riddles, 4 sound packs, 3 eggs with 5 creatures each, 25 tunes, 5 map scraps, 22 things to spy,
6 story stones, 5 potions) was written by an AI (`origin: ai`) and is **in review**: it isn't in the game until it is
published in the Studio Library, after the AI review, like every AI item. Try any of it in the Simulator meanwhile.

## The games

### Goblin's Dice (`dice`, quick)

Juniper rattles the dice and says the numbers; riders call the total. Best of five. Easy: two dice added. Medium:
three dice added, or the small one taken from the big one. Hard: two dice multiplied. Made by code from the seeded
generator; answers count as words or digits. About 6 seconds to answer, with no countdown on screen; then the goblin
counts on his fingers and says it (quiet goes straight to that, with no extra clue). The fallback offers the total and a near miss. The family wins against the goblin
with at least half right; either way everyone gets a prize.

### Locked Box (`riddle`, quick)

Juniper reads a riddle; two riddles a game, one per turn at the rider's level. After each miss a hint makes it easier,
and the third nearly gives it away; then she reveals the answer, and the box opens either way.

### Echo Shell (`echo`, quick)

Juniper plays a few sounds from a pack and names them; the rider says them back in order. It starts at two and grows by
one each round (four rounds), up to five for easy riders, six for medium and seven for hard; never one sound three times
in a row. A miss plays it once more, then gives the first one as a hint. The fallback offers the right order and one
with two neighbours swapped.

### Mystery Egg (`egg`, big)

Everybody hums or sings together; the warmth meter fills with about 20 seconds of sustained sound (any voices, it never
empties). It hatches into one of the egg's five creatures, with its hatch line. Five creatures make the egg's set
(bonus gems); a duplicate turns into gems. An egg whose set isn't finished is chosen first.

### Music Box (`tune`, big)

The first four notes, then seven, eleven and the whole tune after each miss (three more reveals); two tunes a game, at
the rider's level. The fallback offers the title and another tune's.

### Map scrap (`scrap`, quick)

Three things to spot outside, for everyone together; any shout ("found it!") moves on, and a quiet one moves on kindly.
Three different scraps make the whole map (the `map` set, bonus gems). Juniper says spotting is for passengers.

### Magic compass (`compass`, quick)

"I spy with my magic compass something on the left that starts with the letter P": a real public place near the car
(park, playground, bridge, lake, lighthouse, museum, library) on its side, when the map knows one; otherwise something
seen on most drives ("outside"). Three a game, with a hint, then the answer.

### Story stone (`story`, quick)

Juniper starts a story; each rider adds a bit (any sound counts: the words are never needed, kept or sent); a quiet turn
gets a silly bit from Juniper. She ends it with the story's ending. With no speech recognizer she can't repeat the
riders' own words, so the retelling is her opening, "and so…", and her ending.

### Potion bottle (`potion`, quick)

A would-you-rather: a cheer for each choice, the louder wins (a tie, Juniper picks). The car on the map turns tiny,
bouncy or see-through for about a mile (ten minutes at most).

### Rubber chicken (`chicken`, quick)

The joke item: a squeak, one silly line and a honk. No game; the small prize.
