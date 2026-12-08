# Migration plan, backlog and testing

How Groo moves from today's code ([AUDIT.md](AUDIT.md)) to the target ([ARCHITECTURE.md](ARCHITECTURE.md)) **without a rewrite**. Every step below ships on its own: the game is deployable after each one, and features that aren't finished stay behind flags.

## Principles

1. **Move, don't rewrite.** Each existing module (`tiles.js`, `map.js`, `cars.js`, `family.js`, `together.js`, `content.js`) moves behind an engine interface and keeps its proven code. Code is rewritten only when a test shows it can't meet the interface.
2. **Strangle `index.html` piece by piece.** New engines take over one responsibility at a time; the old code for that responsibility is deleted in the same change, never left running alongside.
3. **Tests before moves.** A simulated drive records what fires and when *before* a step, and the same drive must give an equivalent log *after* it.
4. **One step, one merge.** Each step is a branch merged to main only with the owner's approval.
5. **Nothing in section 0 of RULES.md changes without the owner's explicit decision** (see D2, D3 and D4 in the architecture).

## The steps

Priorities from the owner: the world engine, the collection engine and the encounter engine. Steps F0 and F1 are groundwork those three need; F2 to F4 deliver them.

| Step | What | Done when | Size |
|---|---|---|---|
| **F0. Safety net** (done) | Move the Playwright drive scripts into `tests/browser/` and `tests/simulated-drives/` (the routes in `routes/` already exist). Run `test.sh` and the drives in GitHub Actions on every push. Add a `/diagnostics` page (plain HTML, no build step). Add `CLAUDE.md`. | CI is green on the branch; the diagnostics page opens on desktop and on a phone | Small |
| **F1. Tooling, no behaviour change** (done) | `package.json`, Vite, TypeScript with `allowJs`, Vitest. Vite builds the same pages; the existing scripts load unchanged. `build.sh` runs Vite after the Python content and audio steps. The Node tests move to Vitest. | Same game, same simulated-drive log, Vercel deploy works, bundle size recorded | Small to medium |
| **F2a. Events, clock, random, session** (done) | `src/engine/events.ts` (the event union and bus), `clock.ts`, `rng.ts` (seeded), and the session state machine. The session engine takes over `busy` / `round` / `askOpen` / `exploring` / `poiOpen`. Add `?seed=` so a simulated drive can be replayed exactly. | Those five variables are gone from `index.html`; the same seed gives the identical event log twice | Medium |
| **F2b. World engine** (done; `VirtualExplorer` moved to F9, mountains not detectable from our tiles) | `LocationProvider` with `BrowserGPS`, `RouteSimulator` (today's `simulate()`), `VirtualExplorer` (today's explore mode). `Surroundings` wraps `tiles.js`. `MotionDetector` wraps today's parked logic. The map listens for `LOCATION_UPDATED`. Add coast and mountain detection to `tiles.js` (the audit found those questions currently play with no place). | No GPS code is left in `index.html`; each provider passes the same drive test | Medium |
| **F2c. Encounter engine** (done) | The engine and one module per kind: trivia, treasure, I spy, place discovery, little line, family game. It uses the seeded random generator and absorbs `Pace`, `treasure()`, `checkSpies` and `checkPois`. `Together` keeps turn-taking and audiences as the family engine. | `tick()` in `index.html` only calls the session engine; adding a kind needs no edit outside its module | Medium to large |
| **F3. Saved data** (done; the localStorage mirror goes in the release after) | An IndexedDB wrapper with a schema version and migrations. A one-time migration reads every `tr_*` and `groo_*` key, writes it into the new store, and keeps the old keys for one release in case of rollback. Zod schemas for saved data. | Upgrading a browser with old data keeps the family, rides, moments and progress (tested with a saved snapshot) | Medium |
| **F4a. Collection engine** (done, behind the flag: 29 cards published; the mountain peak waits for peak data) | The collectible schema; the 30 cards in `cards-draft.md` become content files with art placeholders and an AI review. Discoveries come from encounters (`COLLECTIBLE_DISCOVERED`), with duplicates handled. A parked-only collection screen. Behind the `collection` flag. | 30 published collectibles; a simulated drive discovers them as expected; the same seed gives the same discoveries | Medium |
| **F4b. Economy and garage** (done, behind the `economy` flag; accessories wait for the garage engine) | The local gem ledger (append-only, with reward keys) shaped exactly like the future server ledger. Gems for discoveries, duplicates and kindness; rides and accessories bought with gems in the garage. Behind the `economy` flag. | Replaying the same reward key never adds gems twice; the balance always equals the ledger | Medium |
| **F5. React screens** (done: the garage, roll call, family moments and the card book; the in-car Tesla check is still to do) | Setup, garage, collection, family and moments move to React, loaded only when parked. The car view stays plain DOM (D1). | The car screen's start-up JavaScript doesn't grow; parked screens load on demand | Medium |
| **F6. Missions and expeditions** | The mission engine over events; expeditions as content (theme, encounter weights, map theme, missions). | A new expedition is only content files | Medium |
| **F7. Accounts (Phase 3)** | D2 decided: option B ([ARCHITECTURE.md](ARCHITECTURE.md) section 5). Parent-only sign-in, nameless player profiles, a shared family profile, progress sync behind `GrooEngine.saved`, device pairing, privacy settings, all behind the flags `accounts`, `cloudSync`, `childCloudSync` and `devicePairing` (off). **Built:** F7a, the database (migrations, Row Level Security tests that read and write across families for every family table); F7b, cloud sync as a storage provider (`src/backend/cloud`, `cloud.js` loaded only behind the flags); F7c, the car's "Link this car" screen (parked only, code and QR) and the account page (link a car, privacy settings, cars, consents, export, deletion). **Next:** gems through the server ledger. Children's cloud sync stays off until the privacy review and verifiable parental consent. | Row Level Security tests pass; nothing syncs with the flags off; guests play exactly as before | Large |
| **F8. Voice and AI** (D4 decided; building now behind flags) | The voice interaction engine: provider-agnostic speech-to-text, text-to-speech and bounded conversation; answer matching, hints, commands, family challenges. Paid providers are turned on only after the owner sees costs. Children's voices go out only after the privacy review and consent. | The game still works fully with both turned off | Medium |
| **F9. Free Explore mode** | `VirtualExplorer` anywhere in the world, from home, with the same engines. | Free Explore plays the same encounters and collections as Car Mode | Medium |

The Tesla FPS reading and the in-car check happen at F0 (diagnostics) and again after F1, F2b and F5, because those steps change what loads and runs.

## Prioritized backlog

**Now (needs only the owner's go-ahead to start):**
1. F0: CI, drives in the repository, diagnostics page, `CLAUDE.md`.
2. F1: Vite, TypeScript, Vitest with no change in behaviour.
3. F2a: event bus, seeded random, clock, session engine, `?seed=` replay.
4. F2b: location providers and surroundings; coast and mountain detection.
5. F2c: encounter engine and kind modules.

**Next:**
6. F3: IndexedDB and migration of saved data (done).
7. Remove the localStorage mirror and `fromLocal` from `src/engine/saved` one release after F3.
8. F4a: collection engine with the 30 draft cards (done: 29 published, the mountain peak card held in review).
9. F4b: gems ledger, garage purchases (done; rides only, accessories later).
10. Cache recordings between Vercel builds (or commit the generated audio to a separate store) so builds stay fast as content grows. *(In progress: the voice and recordings now live in `.cache/`, the folder Vercel restores between builds; the build prints how many clips it recorded. Whether Vercel restores it is being checked by build times.)*
11. A Zod content schema that replaces `content/schema.json`, used by the game, the studio and the build (done: `src/content/schema.ts`; `content/schema.json` is generated from it).

**Later (waiting on decisions or approvals):**
12. F5: React screens (done: `screens.js` loaded on demand, with the garage, roll call, family moments and the card book). The Tesla checklist runs again after F5.
13. F6: missions and expeditions.
14. F7: accounts and sync (D2 decided; in a separate chat, behind flags).
15. F8: voice and AI (D4 decided; in progress, behind flags; paid providers after the owner sees costs).
16. F9: Free Explore.
17. Passenger devices joining one session (D3).
18. `TeslaTelemetry` provider, only if Tesla offers an approved way.

**Content (can run in parallel at any time, through the studio and review rules):** more questions for thin places (the studio's coverage tab shows them), collectible facts, expedition packs.

## Testing strategy

| Level | What it checks | Tool | When |
|---|---|---|---|
| Content | Every item: schema, references, review rules, unsafe text, missing recordings or art | Python today, Zod later | Every build (the build fails) |
| Unit | Engines with a fake clock and a fixed seed: pacing, turn-taking, encounter choice, ledger, duplicate handling, migrations | Vitest (Node test runner until F1) | Every push |
| Integration | Engines talking over the bus: an encounter leads to exactly one reward; a reward key replayed adds nothing; quiet time blocks encounters | Vitest | Every push |
| Simulated drives | The real game in Chromium on `routes/*.json` at high speed with a seed. Compares the event log with expectations: what fired, gaps between encounters, no two things talking at once, nothing while quiet, never more than one reward per encounter | Playwright | Every push (short routes), nightly (long routes) |
| Browser | Setup flow, parked-only screens are blocked while moving, the map falls back when WebGL is missing, offline after the first visit | Playwright | Every push |
| Performance budgets | Start-up JavaScript for the car screen, time to first map frame, memory after a 30-minute simulated drive, frames per second on a throttled CPU | Playwright plus Chromium tracing | Every merge to main |
| Tesla | The diagnostics page, then a checklist in the car (below) | Manual | After F0, F1, F2b and F5, and before any public launch |

### Tesla checklist (`docs/TESLA_COMPATIBILITY.md`, written at F0)

Parked first, then on a short drive with a passenger operating the screen. Nobody touches the screen while moving: the checklist is run by a passenger or while parked.

1. The diagnostics page: browser version, WebGL 1 and 2, MapLibre start, frame rate, IndexedDB, Cache Storage.
2. Audio unlock after one tap, and playback through the car speakers.
3. GPS: fixes arrive, with accuracy, speed and heading; parked detection switches correctly at a stop.
4. Microphone permission and level (loudness only).
5. The map holds an acceptable frame rate for 20 minutes; the simpler style takes over if it doesn't.
6. Leaving and returning to the browser: the game resumes from its checkpoint.
7. Going offline (a garage or a tunnel): content and tiles already seen keep working.
8. When the car starts moving, the touch screens that are only for parked use lock.

Results are recorded with the date, car model and software version in `docs/TESLA_COMPATIBILITY.md`.

## Deployments

One Vercel project, `dailyfantasy-q689` (car-groo.vercel.app), deploys `main` to production and working branches as previews (the other chat tests previews against the development database). The two duplicate projects were disconnected in December 2026, after three projects building every push spent the free plan's daily deployment limit. Owner's decision: stay on the free plan while testing; move to Pro if one project hits the limit again, once Groo is tested with other families, or when it becomes commercial (the free plan is for non-commercial use).

## Rollback

- Every step is one merge to main, so reverting it is one revert commit; Vercel's previous deployment can be promoted at once.
- Saved-data migrations (F3) keep the old keys for one release, so a rollback finds the data it expects.
- Flags turn off unfinished features without a deploy.
