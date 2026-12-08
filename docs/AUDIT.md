# Groo codebase audit (December 8, 2026)

What exists today, what works, and what stands in the way of the target architecture in [ARCHITECTURE.md](ARCHITECTURE.md).

## Summary

Groo is a working static web game of about 2,400 lines of JavaScript plus a 830-line `index.html`, built with Python and deployed to Vercel as plain files. It has no framework, no bundler, no TypeScript and no `package.json`.

The good news: several pieces already behave like the engines in the target design and can be moved rather than rewritten. These are the content model and validator, map data decoding, map rendering, the ride system, turn-taking and pacing, and the simulated drives.

The main debt is in `index.html`. Its inline script holds the game loop and about 60 shared variables. Every feature (treasures, I spy, place discoveries, Ask Groo, explore mode, the family layer) starts and stops itself through flags like `busy`, `round`, `askOpen`, `exploring` and `poiOpen`. That is the "every feature manages its own timers" problem the session engine is meant to solve.

## What works (verified on desktop Chromium; not yet verified in a Tesla)

| Area | What it does | Where |
|---|---|---|
| Location | Browser GPS with heading and speed, and "parked" detection (under 1.2 mph and still for 3 s; unknown speed counts as moving). Simulated drives come from route files, and there is a fallback for no location. | `index.html` (`fix`, `parked`, `simulate`), `routes/*.json` |
| Map data | Fetches OpenFreeMap vector tiles at zoom 14 and decodes them with no library. It caches up to 2,000 tiles, follows the road the car is on, names the place the car is at (bridge, river, lake, forest, park, farm, town) with real names, and finds points of interest near the road. | `tiles.js` |
| Map rendering | A tilted, heading-up storybook map on MapLibre GL 5.24.1, with themes in `world.json`, Nunito label glyphs and an FPS check that falls back to a simpler style. If no map can be shown, the game continues by voice. Explore mode lets you drag and zoom while parked. | `map.js`, `world.json`, `vendor/` |
| Encounters | Five separate triggers: treasures every 0.6 miles (at least 60 s apart, at most 3 min) with place-matched trivia, I spy moments, place discoveries, little lines between treasures, and family games. | `index.html`, `together.js`, `family.js` |
| Voice | Juniper's voice is recorded at build time (Piper TTS to MP3) and played through Web Audio. The microphone only measures loudness to tell that someone answered; no audio leaves the device. | `build.py`, `index.html` (`clip`, `listen`) |
| Content | One content item model (13 types) with a schema and a build-time validator that rejects bad or unsafe content. It records who wrote each item and who reviewed it. The bundle is versioned and cached offline. There is a local content studio. | `content/`, `tools/build_content.py`, `content.js`, `tools/studio.py` |
| Rides | Rides defined in `rides.json`, painted from a grey base picture plus a mask, plus a parent-approved drawing. Shown in a garage screen and on the map. | `cars.js`, `garage.js`, `assets/cars/` |
| Family | Roll call, turn-taking, energy levels, pacing for the three layers, five family games, moment cards and a names pack, all behind flags. | `family.js`, `together.js` |
| Feature flags | `flags.json` plus a `?flags=` override. | `content.js` |
| Tests | 31 Python content tests and 18 Node tests (content provider, flags, turn-taking, pacing). | `tests/`, `test.sh` |

## Module seams that already exist

Every script is a self-contained object on the page (`Tiles`, `WorldMap`, `Cars`, `Garage`, `Content`, `Flags`, `Family`, `Pace`, `makeTurns`, `Together`). These map onto the target engines:

| Today | Target engine |
|---|---|
| `Tiles` (place detection, places of interest) + `WorldMap` + GPS code in `index.html` | World engine + location providers |
| `treasure()`, `checkSpies`, `checkPois`, `Together.tick`, `Pace` | Encounter engine |
| `busy` / `round` / `askOpen` / `exploring` / `poiOpen` flags | Session engine |
| `Content`, `Flags`, `build_content.py` | Content system (already close to target) |
| `Cars`, `Garage` | Garage engine |
| `Family`, `makeTurns` | Family engine |
| `clip`, `listen`, `chime` | Audio engine |
| Not built | Collection, economy and mission engines |

## Technical debt and risks

1. **Shared variables in `index.html`.** Features coordinate through about 60 shared variables and one 1-second `tick()`. Adding an encounter type means editing the loop. This is the main thing to fix.
2. **No types, bundler or package manager.** Everything is hand-ordered `<script>` tags. Without a bundler there is no tree-shaking and no lazy loading.
3. **Saved data has no structure.** Progress lives in about 15 `localStorage` keys (`tr_*`, `groo_*`) with no schema version and no migrations.
4. **Encounter logic is scattered and not repeatable.** It uses `Math.random()` directly, so a drive can't be replayed exactly. Each kind of encounter has its own trigger and cooldown.
5. **Browser tests live outside the repository.** The Playwright drive scripts used so far are scratch files, not in `tests/`. There is no CI.
6. **The schema is defined twice.** The content rules are in Python (`build_content.py`, `schema.json`), while the game reads the bundle with no validation of its own. *(Fixed after F4: one Zod schema in `src/content/schema.ts`, used by the build, the studio and the game.)*
7. **Slow builds.** Every Vercel build installs Piper and records about 1,160 clips (645 lines plus 515 names). The recording cache helps locally but does not survive between Vercel builds.
8. **The Tesla is untested for this build.** There is no diagnostics page. GPS, timers and microphone behaviour in the background, and the map frame rate, are unknown in the car.
9. **Outside services the game depends on:** OpenFreeMap tiles (no fallback provider), the MapLibre version in `vendor/`, and the Piper voice download at build time.

## Things already in place that the target design asks for

- Content-driven design, with validation that catches duplicate ids, bad references, missing recordings and unsafe text.
- Simulated drives with a log of what fired when.
- Feature flags for unfinished work.
- Rules that never bend (`RULES.md` section 0), privacy notes in the README, and no secrets in the repository.
