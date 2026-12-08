# The surprise layer

Something fun happens all the time on a drive, and a question is only one beat in about five. Built in stages behind the
`surprises` flag (off in `flags.json`; try it with `?flags=surprises`).

| Stage | What | Status |
|---|---|---|
| a | Location status and the grown-ups' location line | built |
| b | Beat scheduler, gags (30), Silly sounds setting | built |
| c | Shout moments (12), dares (30), silly voices (15), would-you-rathers (25), world gags (12) | built |
| d | Hitchhikers (8), mystery boxes, chases, streaks | |
| e | Map treasures | |

## How a drive is paced

The scheduler (`src/engine/beats/scheduler.ts`) is pure logic, unit tested in `tests/unit/beats.test.ts`, and the studio
simulates trips with the same code.

- **Gaps** are measured from the end of one beat to the start of the next, so time spent answering, laughing or doing a
  dare never counts as a gap. Calm 40 to 60 seconds, Lively 15 to 25, Non-stop 8 to 15 (the family's energy setting).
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
hitchhiker), `card` (on screen, at most 80 letters, `{who}` for a rider's name), `say` (Juniper, recorded by the build),
and for gags `sound`, `tame` (required for rude sounds), `puff` (green, grey or white) and `blame`. The words allowed are
in `src/content/beats.ts`, part of the content schema.

## Needs the owner's approval (not built)

- **Phone location sharing** as a fallback when the car's browser has no location: it would send a position from a
  phone to the car, which is new personal data (RULES.md section 17).
