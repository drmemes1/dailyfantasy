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

6 to 10 chests sit at real public places within about 2 miles of the car: parks, playgrounds, libraries and museums
by default (the studio chooses from places.json; schools, fire stations and airports are never used). More are placed
as the car moves on; a chest stays where it is until it is found, and skipping one costs nothing.

| Rarity | Looks | Name shown | How many | Gems |
|---|---|---|---|---|
| Common | wooden chest | no | most of them, the nearest first (within 0.8 miles) | 2 |
| Rare (0.4 miles or further) | wooden chest with blue bands and a soft beam | the real place name | 1, sometimes 2 | 5 |
| Golden (0.9 miles or further) | golden chest with a taller beam | the real place name | at most 1, a detour | 10 |

Only a place the map names can be rare or golden. Commons are always the majority.

**In the world** (`src/surprises/chest3d.ts`): each chest is drawn in the map itself (MapLibre layers: a ground shadow,
an extruded body with bands, lock and lid, a glow on the ground and, for rare and golden, a light beam), so it tilts,
scales, rotates and moves exactly as the buildings do. Its glow shimmers slowly (2.6 s) and never flashes. A chest is
at least 24 metres (76 pixels) across, so it reads from the back seat.

**Beside the road** (`src/surprises/roadside.ts`): the place is moved to the nearest public road within 150 metres,
9 metres off its edge. Allowed: primary, secondary, tertiary and minor roads. Never a motorway, a slip road, an
expressway, a tunnel, a private road or a dead end (the road must reach a junction within 3 km). With no road near,
the place is skipped.

**Approach** (from 300 metres): a quiet sparkle (made on the device, at most 0.12) rises as the car nears, the glow
brightens and Juniper notices it once (`chest_near_1..4`). In the last 50 metres the chest wobbles. The car collects it
by passing within 30 metres, at any speed: the path between two positions is checked, so a fast car never skips one.

**Opening** (`src/surprises/opening.ts`, under 4 seconds before the game begins, measured about 3 s): the chest bursts
open with a bounce and 12 gems arc out and land around the car; a thunk, a chime and a short fanfare per rarity fade
in under Juniper's voice; a 2-second reveal in the middle of the screen (the lid flies, light spills out, the prize
rises with its name, such as "A Mystery Egg!") always stays above the car; the gems fly to the counter, which ticks
up; Juniper reacts (`chest_open_<rarity>_1..3`) and the chest's mini-game starts. On the simple map, a slow screen
(under 20 frames a second) or with reduced motion, a lighter version plays: no wobble and no gems in the map, the
same reveal. A missed chest has no sad line.

**On screen**: "N chests found today" (top right; top left on a phone). The driving zoom eases out (no further than
zoom 14) to keep at least 3 unfound chests within 1.6 miles in view.

**By voice** (Hey Groo, tester car): "Where's the golden one?" or "Where's the nearest chest?" gets the place name and a
rough side ("over to our left", "just ahead of us"), worked out on the device. Juniper never gives turn-by-turn
directions, an arrow, a timer or a countdown. With none out she says so (`chest_where_none`, `chest_where_none_golden`).

Gems only with the `economy` flag on, reward key `map:` plus the encounter (counted once only).

**Trying it**: the Simulator (Studio) has "Drive into a common / rare / golden chest", and the tester page has the same
three links (`/?sim=sample&chest=drive:<rarity>&flags=surprises,chestGames,economy`). A chest is placed about 420
metres ahead on the simulated route, and the car drives into it.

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

### Crew stamps and the end of a ride

In Adventure, the current decoded OpenMapTiles tile can offer Bridge builders, Tunnel echoes and Skyline scouts. These are generic activities. They never name a crossing, assume a route or ask people to look out the window. Two moving fixes must agree, with accuracy within 22 metres, a matching direction and plausible movement. Bridges require 70 metres of travel to filter out short overpasses. Tunnels and groups of five buildings at least 35 metres tall need 20 metres. Missing tags, a weak signal, a turn announcement or a busy session may mean no encounter. Nothing requests extra tiles or extrapolates a position underground.

Each type can run once in the ride. Offers expire in two minutes and wait at least 75 seconds after the previous stamp. A local English voice can introduce the scene. Existing recordings carry the questions and the bonus facts. If the question deck has already used the matching questions, Groo offers a fact instead.

While parked, choose Main menu and End ride and go home. Completed activities produce a one-time postcard on Home. The reload passes only counters and earned stamp types via session storage. Home clears the handoff. Saving the SVG is optional and depends on browser download support. No new trip archive or backend is involved.

For a vehicle check, confirm the map has a recent position before departure. Have a passenger listen for the introduction, the category, a full answer window and the answer. Try a turn announcement during a question. In a tunnel check that a lost fix never produces new location claims. When parked at the destination verify that the postcard opens and Done returns to the regular launch screen. Verify once with no route and once with directions enabled.

### Keeping the crew ride going through a signal gap

The #crew invitation prepares a fixed pack of published recordings after Play, including twelve questions, their answers, bonus facts and short reactions. The browser loads two files at a time and retains at most 3 MiB of compressed audio in memory. It skips preparation when Data Saver is reported. Every ride uses the same list, independent of map position or family speech. It does not generate recordings.

With a prepared pack, Adventure favors complete recorded question pairs while the browser reports offline. The regular mix returns automatically on reconnect. This is for brief interruptions after loading. Starting the site, navigation, map updates, downloading the recognition model and the full game library still require connectivity.

When parked, Main menu shows a downloadable preview as soon as there is a ride highlight. While the browser reports offline, Home waits for reconnection so a reload cannot drop the family onto an offline error page.

### Crew designs and conversations

Complete different crew games to unlock Jetstream (one), Harbor wave (three), and Skyline gold (five). Explain It to Groo, Bingo, Would You Rather, What’s in the Box and Guardian Challenge count. Existing crew stamps count too. Open the Garage and choose a Crew design to preview. Equip saves an earned design on the car, preserving the chosen paint underneath. Original paint removes it. No stars, purchases, location history or extra account are involved.

Bridge, tunnel and skyline illustrations move only in the parked view when reduced motion is off. They are stylized scenes, not a depiction of an identified bridge or neighborhood.

When local recognition understands a specific explanation or preference, supported games can answer with a short, prewritten follow-up read by an on-device English voice. Each new line plays at most once in a ride. If reading is unavailable the usual game audio still works. Passenger words never enter a script or the saved crew collection.
