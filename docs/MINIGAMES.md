# Chest mini-games

Short games that start when a chest opens. Played by voice or noise only, under two minutes, and nobody can lose.
Behind the `chestGames` flag (off), inside the surprise layer (`surprises` flag), so they load only with it.
Built in stages; the owner tests each one before the next.

| Stage | What | Status |
|---|---|---|
| 1 | Engine: the shared game contract, loot tables, turns, listening and the fallback, commands, holds, prizes, sets on the device. First game: Goblin's Dice | built |
| 2 | Locked Box, Echo Shell, Mystery Egg, Music Box (Goblin's Dice is in stage 1) | |
| 3 | Studio: Library types, the Mini-games page, "Open a chest" in the Simulator, seed content | |
| 4 | Treasure map scrap, Magic compass, Story stone, Potion bottle, Rubber chicken | |

## Trying it

In a simulated drive, open a chest straight away:

`/?sim=sample&flags=surprises,chestGames,economy&chest=common`

- `chest=common`, `rare` or `golden` picks a game from that chest's loot table; `chest=common:dice` plays one game.
- Riders: add `&riders=Mia:4-6,Leo:7-10,Dad:grown-up:driver` (Mia gets easy rounds, Leo medium; the driver isn't asked).
- Answers: `&say=8|unsure|skip` is what the players "say" (scripted, on the device). Without it, the game has no speech
  recognizer yet and plays the two-choice fallback (see below).

On a real drive with the flags on, every map treasure and mystery box opens into a game instead of its usual prize.

## How a game runs (src/minigames/engine.ts)

A game is a definition (`GameDef`) plus content. The engine runs every one the same way:

1. **Open.** Juniper opens the chest (common, rare or golden line) and says the game's intro.
2. **Rounds.** Turns rotate through the riders who play (not away, never the driver unless "the driver plays along"),
   each named first: from the names pack on this device, or their callsign. Riders are Explorers (children) or
   Grown-ups. An Explorer gets the easy round (the medium one when Grown-ups chose "harder" questions); a grown-up
   passenger gets the hard one (medium with "easier"). With nobody set up, everybody plays together.
3. **Listening.** Each round is `answer` (words), `noise` (any sound counts) or `sustain` (a meter fills with
   sustained sound, like humming; it never empties and can't be failed). Words use the game's existing listening window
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
   anything for speed. A game may also give a card or a set piece; a duplicate piece turns into gems. One reward key per
   chest (`chest:` plus the encounter), so it is never counted twice. Gems need the `economy` flag.

The map, the car, the route and the map credit stay visible: the game is in the surprise card at the bottom, which has
nothing to tap. Sounds are made on the device (`src/minigames/sfx.ts`), fade in, stay below Juniper's voice and follow
Silly sounds.

## Choosing the game

`pickGame()`: the chest's rarity table (`config.loot` in `content/minigames.json`) gives the games and weights; games
that are off (`config.enabled`) or have no content are left out, and never the same game twice in a row (the last game
is saved on the device). Common chests drop the quick games, rare and golden the bigger ones.

## Kept on the device

`GrooEngine.saved`, key `minigames`: the last game, how many were played, and the set pieces found. Nothing about who
played or what anyone said.

## Privacy and safety

- Listening only in the game's short windows, with the bars on the card. Words go through the voice engine with "who is
  listening" unknown, so the privacy gate never lets audio leave the device. Nothing is recorded or stored.
- Riders' names are shown on the card only; Juniper says them from the names pack or as callsigns.
- No touch, no text entry, no timers on screen. No losing lines, no comparing riders (Goblin's Dice is the family
  against the goblin, who is a good loser and a silly winner).
- Nothing asks the driver to look or do anything; the driver isn't given turns.

## Content

`content/minigames.json`:

- `lines`: everything Juniper says in the games, `{id: {card, say}}`. Ids name the recordings (never change one once
  published). The build records `say` and shows `card`.
- `config`: `enabled`, `loot` (weights 0 to 10 per rarity), `gems` (`all` and `none` per rarity), `duplicateGems`.
  The build checks it.

## The games

### Goblin's Dice (`dice`, quick)

Juniper rattles the dice and says the numbers; riders call the total. Best of five. Easy: two dice added. Medium:
three dice added, or the small one taken from the big one. Hard: two dice multiplied. Made by code from the seeded
generator; answers count as words or digits. About 6 seconds to answer, with no countdown on screen; then the goblin
counts on his fingers and says it (quiet goes straight to that, with no extra clue). The fallback offers the total and a near miss. The family wins against the goblin
with at least half right; either way everyone gets a prize.
