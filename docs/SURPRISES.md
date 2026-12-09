# The surprise layer

Something fun happens all the time on a drive, and a question is only one beat in about five. Built in stages behind the
`surprises` flag (off in `flags.json`; try it with `?flags=surprises`).

| Stage | What | Status |
|---|---|---|
| a | Location status and the grown-ups' location line | built |
| b | Beat scheduler, gags (30), Silly sounds setting | built |
| c | Shout moments (12), dares (30), silly voices (15), would-you-rathers (25), world gags (12) | built |
| d | Hitchhikers (8), mystery boxes, chases, streaks | built |
| e | Map treasures (6 prize kinds) | built |

With the `chestGames` flag, every map treasure and mystery box opens into a chest mini-game instead (docs/MINIGAMES.md).

## How a drive is paced

The scheduler (`src/engine/beats/scheduler.ts`) is pure logic, unit tested in `tests/unit/beats.test.ts`, and the studio
simulates trips with the same code.

- **Gaps** are measured from the end of one beat to the start of the next, so time spent answering, laughing or doing a
  dare never counts as a gap. Calm 40 to 60 seconds, Lively 15 to 25, Non-stop 8 to 15 (the family's energy setting; the Studio can change them, 5 s at the least, through the content's `pacing`).
- **Mix.** A question keeps 20 of every 100 beats. The fun categories share the rest by weight: gag 35, shout 25, dare 10
  (dares, silly voices, would-you-rathers), reward 10 (hitchhikers, mystery boxes). Only categories with content take part,
  so with stage b's gags alone a drive is about four gags to one question.
- **No repeats.** Never the same category twice in a row when there is another to choose, never two questions in a row,
  and no item comes back until every item of its kind has had a turn. A beat's `weight` (0 to 10) makes it come up more or
  less often; 0 switches it off.
- **Golden.** Once a trip, the first fun beat after five minutes is golden: a gold card and Juniper's "golden surprise".
- **Holds.** A sharp turn (35 degrees or more within a few seconds, above 5 mph), a hard stop, or pulling away again holds
  the next beat for 5 to 8 seconds. A hold only delays; it never brings a beat sooner.
- **Everything counts.** I spy, discoveries and family games restart the gap when they end. Quiet time stops beats and
  questions alike.

## The kinds of beat

- **Gag**: a sound made on the device, a little puff behind the car for some, and one Juniper line. Nothing to answer.
- **World gag**: a slow scene across the map for about eight seconds (taco rain, a cow on a skateboard crossing, the trees
  doing handstands), a sound and one line. Falling and floating things keep out of the car's column; crossing things pass
  above it. Nothing flashes.
- **Shout moment**: "Everybody roar!" The microphone listens for 4 seconds, loudness only, with bars on the card. Any
  noise counts; quiet gets a kind line, never a sad one. With no microphone Juniper assumes the best.
- **Dare**: spoken only, no scoring, with a bar showing how long is left (10 to 90 seconds of game time). The build refuses
  any dare that mentions seat belts, the driver, the wheel, windows, doors, the screen, phones, or anyone outside the car.
- **Silly voice**: one rider (named on screen only) says a line as a pirate, a mouse, an opera singer. The microphone
  listens for 6 seconds; Juniper reacts with delight.
- **Would you rather**: two silly choices, everybody answers out loud (8 seconds of listening), then Juniper gives her own
  pick and why, on the card and out loud.

## Rewards (stage d)

One at a time: while something rides along or waits ahead, no other reward beat comes. Each finishes later as its own
short moment (the `surprise` encounter, priority 34, which counts as a beat for the gap).

- **Hitchhiker**: a creature hops on and rides beside the car (never on top of it) for 45 to 90 seconds of game time,
  with a new idle move every 15 seconds (bob, wave, hop), then hops off and leaves a small gift (2 gems).
- **Mystery box**: appears ahead on the road and comes closer as the car goes; it opens after 0.2 miles of driving. What
  is inside comes from the loot table (the `box` beats, by weight), with joke prizes (a rubber chicken, one sock) worth 0.
- **Chase**: something runs ahead and is caught after the car has gone a set distance further (0.2 to 0.3 miles).
  Distance, never speed: driving faster never helps. A box or chase not reached after 15 minutes (parked) quietly goes.
- **Streak**: three answers in a row (a shout, a silly voice, a would-you-rather or a question, heard by the microphone)
  make the car glow and add 3 bonus gems. Quiet breaks the streak; no microphone neither counts nor breaks it.

Gems only with the `economy` flag on, each with its own reward key (counted once only). A gift, a box prize or a chase
counts as a discovery; a streak as a mission. Nothing is ever given for speed.

## Map treasures (stage e)

6 to 10 treasures sit at real public places within about 2 miles of the car: parks, playgrounds, libraries and museums
by default (the studio chooses from places.json; schools, fire stations and airports are never used). More are placed
as the car moves on. Each looks like its rarity:

| Rarity | Looks | Name shown | Gems |
|---|---|---|---|
| Common | white circle, chest | no | 2 |
| Rare (0.4 miles or further) | blue ring, gem | the real place name | 5 |
| Golden (0.9 miles or further) | gold double ring, star | the real place name | 10 |

Only a place the map names can be rare or golden. The car collects one by passing within 50 metres, moving or parked;
a card names the prize (one of 6 prize kinds) and the gems (economy flag only, reward key `map:` plus the encounter).
When a rare or golden one comes into view, Juniper remarks on it once ("something shiny over by the park"). She never
says how to get there: no arrow, no timer, no countdown, and missing one costs nothing. Markers draw nothing over the car
and never flash.

Grown-ups choose **Map treasures**: Off, Nearby only (half a mile) or Everywhere (the default). The settings live under
`treasures` in `content/surprises.json`; the studio's Surprises page edits the place kinds, how many and how far. The
car's position is used as it comes and never kept; with no real position, nothing is placed.

## Safety and privacy

- The beat card sits at the bottom of the screen, never over the car, and has nothing to tap: it is safe while moving.
- Gag sounds are made on the device (WebAudio). Each fades in over 150 ms and is capped at 0.3, well under Juniper's
  voice. Grown-ups can turn **Silly sounds** off (For grown-ups, Juniper): toots and burps become boings and squeaks,
  and no green puff is drawn.
- A gag that blames a rider shows their first name on the screen only. Juniper says it only from the recorded names
  pack on this device, or says the rider's callsign; nothing is sent anywhere.
- Listening is loudness only: nothing is recorded, nothing is sent, and the bars show whenever the microphone is open.
- Gags never mock anyone: the joke is always on the car, the map or Juniper, or a playful "was that you?".

## Content

`content/surprises.json`, one entry per beat: `id` (names the recording), `kind` (gag, world, shout, dare, voice, wyr,
hitchhiker, box, chase, prize), `card` (on screen, at most 80 letters, `{who}` for a rider's name), `say` (Juniper, recorded by the build),
and for gags `sound`, `tame` (required for rude sounds), `puff` (green, grey or white) and `blame`. The words allowed are
in `src/content/beats.ts`, part of the content schema.

## Needs the owner's approval (not built)

- **Phone location sharing** as a fallback when the car's browser has no location: it would send a position from a
  phone to the car, which is new personal data (RULES.md section 17).
