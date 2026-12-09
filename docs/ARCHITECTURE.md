# Groo architecture

Groo is a browser-first, location-based game engine with progress that persists, built as one modular application (a "modular monolith"). Car Mode, Passenger Mode and Free Explore are three ways into **one** engine, not three games. The Tesla browser is a primary target but never a requirement.

This is the target. [AUDIT.md](AUDIT.md) describes today's code, and [MIGRATION.md](MIGRATION.md) explains how to get from one to the other without breaking the working game. `RULES.md` section 0 overrides anything here.

## The test of this design

Six months from now, "add 50 dinosaurs, a submarine, a new expedition and a multiplayer family challenge" should mean:

| Ask | What changes | What does not change |
|---|---|---|
| 50 dinosaurs | 50 files in `content/collectibles/`, their art, and an AI review pass | Collection engine, encounter engine |
| A submarine | `content/vehicles/submarine.json` plus layered sprites | Garage engine, map renderer |
| A new expedition | `content/expeditions/<id>.json` (theme, encounter weights, missions, map theme) | Encounter engine, mission engine |
| A multiplayer family challenge | A new challenge kind (one module that registers itself) plus content. Joining from several devices is a session engine feature built once. | Everything else |

## 1. System overview

```mermaid
flowchart TB
  subgraph Modes["Modes (screens only, no game rules)"]
    CAR[Car Mode<br/>audio-led, no touch while moving]
    PAS[Passenger Mode<br/>see decision D3]
    FREE[Free Explore<br/>anywhere, from home]
  end
  subgraph Engines["Engines (TypeScript, no UI framework)"]
    W[World] --> E[Encounters]
    S[Session] 
    C[Collections]
    EC[Economy]
    G[Garage]
    M[Missions]
    F[Family]
    A[Audio and AI]
  end
  BUS{{Typed event bus}}
  subgraph Providers["Providers (replaceable adapters)"]
    LOC[Location: BrowserGPS, RouteSimulator, VirtualExplorer, TeslaTelemetry later]
    MAP[Map: OpenFreeMap tiles, MapLibre renderer, Canvas fallback]
    STO[Storage: IndexedDB, cloud sync later]
    SPE[Speech: loudness only now, on-device or consented server later]
    AI[AI content: offline studio now, Claude or OpenAI adapter later]
  end
  CONTENT[(Content bundle<br/>validated, versioned, cached offline)]
  API[Vercel functions:<br/>rewards, purchases, sync, content]
  DB[(Supabase Postgres + Auth, Row Level Security)]
  Modes --> S
  Engines <--> BUS
  W --> LOC & MAP
  C & EC & M & F --> STO
  E & C & G & M --> CONTENT
  STO -.later.-> API --> DB
  A --> SPE & AI
```

Rules of the structure:
- **Modes** decide which screens show and which inputs are allowed. They contain no game rules.
- **Engines** never import a UI framework and never import each other's internals. They talk through the event bus and the interfaces below.
- **Providers** are the only code that touches the outside world (GPS, network, storage, microphone, AI). Each has a fake for tests.
- **Content** is data. Engines read it through the content system and never hardcode a dinosaur, a vehicle or a question.

## 2. Technology

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | Introduced gradually: existing `.js` files keep working (`allowJs`) |
| Build | Vite | Code splitting; the moving-car screen loads first and stays small |
| Screens | React | For setup, garage, collection, family and studio screens. The car view (map, card, Juniper) stays plain DOM and canvas: see D1 |
| State | Zustand | One store per area (session, profile, wallet). Engines own the logic; stores mirror state for screens |
| Validation | Zod | **One schema source** for content, events, saved data and API payloads, shared by the game, the build tools, the studio and the server functions |
| Map | MapLibre GL JS, pinned to the version in `vendor/` (5.24.1) until the diagnostics page proves another works in the Tesla | OpenFreeMap / OpenStreetMap data; attribution always visible |
| Sprites | Canvas 2D and MapLibre symbol/sprite layers | Rides are already painted on canvas |
| Geography | Turf.js modules (only the ones used) | Plus the existing tile decoder in `tiles.js` |
| Spatial cells | Map tiles at zoom 14 as cells (`z14/x/y`), H3 later only if needed | See D5 |
| Local storage | IndexedDB (small wrapper), versioned with migrations | Replaces the scattered localStorage keys. **Built in F3**: `src/engine/saved` |
| Backend | Vercel functions in `api/` | Only for things that must be trusted: rewards, purchases, sync |
| Database | Supabase Postgres, Auth, Storage; PostGIS if needed | **Phase 3, waiting for the owner's go-ahead** |
| Narration | Recorded at build time (Piper) and played with Web Audio | Generated TTS only through the audio provider, and never for a child's name (RULES 0) |
| Speech | Loudness detection now | See D4 |
| AI content | Written and AI-reviewed in Claude Code sessions now; API adapter later | See D6 |
| Tests | Vitest (unit), Playwright (browser and simulated drives) | Plus content validation in the build |
| Hosting | GitHub plus Vercel | One deployable app |

Not used: Next.js, Unity, Unreal, required 3D, microservices, Kubernetes.

## 3. Engines and their interfaces

The interfaces below are the contracts. Code grows behind them; changing one is an architecture change and gets written down here first.

### Shared: events, randomness and time

```ts
// src/engine/events.ts: every event is a typed object (validated with Zod once events cross a boundary: saved, synced or sent)
// Built in F2a: ADVENTURE_STARTED, ADVENTURE_READY, ENCOUNTER_STARTED, CHALLENGE_COMPLETED, PANEL_CHANGED, EXPLORE_CHANGED, ADVENTURE_ENDED.
// Built in F2b: LOCATION_UPDATED, MOTION_CHANGED.
// Built in F4a: COLLECTIBLE_DISCOVERED (with `duplicate` and `at` added). Built in F4b: KINDNESS_DONE, GEMS_CHANGED.
// The others arrive with the engines that emit them.
type GameEvent =
  | { type: 'ADVENTURE_STARTED'; sessionId: string; mode: Mode; seed: number; at: number }
  | { type: 'ADVENTURE_READY'; sessionId: string; at: number }          // the welcome is over; encounters may start
  | { type: 'PANEL_CHANGED'; panel: 'ask' | 'poi' | null; at: number }  // a parked-only panel opened or closed
  | { type: 'EXPLORE_CHANGED'; exploring: boolean; at: number }
  | { type: 'LOCATION_UPDATED'; usable: boolean; fix: Fix | null; moved: number; hardStop: boolean; at: number }  // moved: miles counted since the last fix
  | { type: 'MOTION_CHANGED'; state: 'parked' | 'moving' | 'unknown'; at: number }
  | { type: 'BIOME_CHANGED'; biome: Biome; placeName?: string }
  | { type: 'ENCOUNTER_STARTED'; encounterId: string; kind: EncounterKind; for: Audience }
  | { type: 'CHALLENGE_COMPLETED'; encounterId: string; outcome: 'answered' | 'quiet' | 'skipped' }
  | { type: 'COLLECTIBLE_DISCOVERED'; collectibleId: string; profileIds: string[]; rewardKey: string; duplicate: boolean; at: number }
  | { type: 'KINDNESS_DONE'; rewardKey: string; at: number }
  | { type: 'GEMS_CHANGED'; rewardKey: string; amount: number; reason: string; balance: number; at: number }
  | { type: 'GEMS_AWARDED'; amount: number; reason: string; rewardKey: string }
  | { type: 'MISSION_PROGRESS'; missionId: string; progress: number }
  | { type: 'MISSION_COMPLETED'; missionId: string; rewardKey: string }
  | { type: 'VEHICLE_UNLOCKED'; vehicleId: string }
  | { type: 'QUIET_CHANGED'; quiet: boolean }
  | { type: 'ADVENTURE_ENDED'; sessionId: string; at: number };

interface EventBus { emit(e: GameEvent): void; on<T extends GameEvent['type']>(t: T, fn: (e: Extract<GameEvent, { type: T }>) => void): () => void; onAny(fn): () => void; log(): readonly GameEvent[] }
interface Clock { now(): number; speed: number }           // real, or sped up for simulated drives
interface Rng { seed: number; next(): number; int(n: number): number; pick<T>(a: T[]): T; chance(p: number): boolean; fork(label: string): Rng }
// seeded (?seed=…); fork(label) gives each feature its own stream, so one feature drawing more never changes another's choices
```

Every reward carries a `rewardKey` (for example `session:<id>:encounter:<n>`), used as an idempotency key. The same reward can never be counted twice: not locally, not on retry, and not on the server.

### A. World engine (`src/engine/world`)

It owns position, motion, the surroundings and spawning.

```ts
interface LocationProvider { readonly kind: 'gps' | 'simulator' | 'virtual' | 'vehicle'; start(onFix: (f: RawFix) => void, onTrouble?: (t: LocationTrouble) => void): void; stop(): void }
type LocationTrouble = 'denied' | 'unsupported' | 'insecure' | 'unavailable' | 'timeout' | 'no-route'   // why a provider gives no fixes
type RawFix = { lat: number; lon: number; accuracy: number; speed: number | null; heading: number | null; at: number }   // as the provider gives it
type Fix = { lat: number; lon: number; heading: number | null; mph: number | null; accuracy: number; at: number }     // after motion: speed and heading worked out when missing
interface Motion { update(raw: RawFix): { usable; fix; moved; hardStop }; parked(now): boolean }   // pure logic, unit tested
interface World { start(); stop(); push(raw: RawFix); tick(); fix(): Fix | null; parked(): boolean; motion(): 'parked' | 'moving' | 'unknown' }  // unknown always counts as moving
interface World { /* ... */ status(): LocationStatus }   // built in surprise stage a: what the grown-ups' line and the map pickups read
type LocationStatus = { source: 'live' | 'simulated' | 'denied' | 'unavailable' | 'waiting' | 'lost';   // live/simulated: a fix in the last 15 s
  usable: boolean; accuracyM: number | null; ageS: number | null; reason: string }                       // reason: one plain sentence for grown-ups
interface Surroundings { here(lat: number, lon: number): Promise<Place> }   // today: tiles.js (fromTiles); places of interest move behind it later
interface Spawner { cellFor(f: Fix): CellId; candidates(cell: CellId, ctx: SpawnContext): Spawn[] }  // procedural, section 6
```

Providers:
- `BrowserGPS` (built in F2b);
- `RouteSimulator` (built in F2b, from routes/ files; `?sim=…&speed=…&nospeed=1`);
- `VirtualExplorer` (F9, Free Explore). Today's explore mode only lets a parked family drag the map; it never moves the car, so it stays a map feature;
- `TeslaTelemetry` (later, optional, never required).

Place kinds: bridge, coast, lake, river, forest, park, farm, town. Mountains are not detected: OpenFreeMap's zoom-14 tiles carry no mountain peaks (checked at Mount Tamalpais and Mount Diablo). Mountain questions are general, so they are asked anywhere.

The gameplay code never knows which provider is running.

**Location status (surprise stage a).** `world.status()` says whether the position is real right now. `usable` is true only for a fix less than 15 seconds old (`live` from the device, `simulated` from a route file). Otherwise the game keeps playing on the timer (treasures by time, as before), the map stays hidden, and anything that needs a real position (spotting, places, and later map treasures and mystery boxes) waits; `reason` says why in one sentence. A refused permission is remembered for the trip (`denied`), so the line never pretends it is still looking. The driving screen shows it in the status line: "Location: live · ±8 m · 2 s ago".

### B. Encounter engine (`src/engine/encounters`)

It decides what happens next. Given the same inputs and seed, it always decides the same thing.

```ts
interface EncounterContext { place: Place; biome: Biome; timeOfDay: 'morning' | 'day' | 'evening' | 'night'; audience: Audience; expedition?: string; recent: RecentLog; owned: Set<string>; energy: Energy; quiet: boolean; mode: Mode }
interface EncounterKindModule {               // one module per kind; adding a kind = adding a module + content
  kind: EncounterKind;                         // 'trivia' | 'treasure' | 'mystery_sound' | 'wildlife' | 'story' | 'family_challenge' | ...
  eligible(ctx: EncounterContext, content: ContentIndex): Candidate[];
  run(c: Candidate, io: EncounterIO): Promise<EncounterResult>;   // speaks, listens, shows; never awards rewards itself
}
interface EncounterEngine { register(m: EncounterKindModule): void; next(ctx: EncounterContext, rng: Rng): Candidate | null }
```

**Built in F2c** (`src/engine/encounters`), the first version of this contract:

```ts
interface EncounterModule<C> {
  kind: EncounterKind; priority: number;      // lower goes first: passing things (spy 10, discovery 20), then treasure 30, surprise beat 35, family game 40, little line 50
  check(now): C | falsy;                      // ready? must not change anything
  take?(c: C): void;                          // picked: take it out of its queue
  run(c: C, encounter: { id, kind }): Promise<Outcome | void>;   // never starts or ends the encounter, never awards rewards
}
interface EncounterEngine { register(m): void; step(now): EncounterKind | null; trigger(kind, c): Promise<boolean> }
```

`step` runs once a second and starts at most one encounter, only when the session is free. `trigger` runs one on demand (a family game button, a place fact asked for, the quiet-time notice) and waits only for nothing else to be talking. The modules for treasure, I spy, discoveries and place facts are in `index.html`; family games, little lines and the quiet-time notice are in `together.js`. They still use the page's helpers (clip, card, listen); the richer context above (place, audience, owned collectibles) arrives as those helpers move into engines.

**Surprise beats (surprise stage b).** One more encounter kind, `beat` (priority 35), registered by the surprise layer (`src/surprises`, built into `surprises.js` and fetched by `GrooEngine.loadSurprises()` only with the `surprises` flag on, like `ai.js`). The beat scheduler (`src/engine/beats/scheduler.ts`, pure and unit tested) decides when the next beat comes and which category: gaps are measured from the end of one beat to the start of the next (Calm 40 to 60 s, Lively 15 to 25 s, Non-stop 8 to 15 s); a question keeps 20 % of beats and the fun categories (gag 35, shout 25, dare 10, reward 10) share the rest over what has content; never the same category twice in a row when there is a choice; one golden beat a trip after five minutes; sharp turns, hard stops and pulling away hold the next beat for 5 to 8 seconds. A second kind, `surprise` (priority 34), runs the follow-ups: a hitchhiker leaving, a mystery box or chase reached, a streak, a map treasure found or noticed; it counts as a beat for the gap. When the slot is a question, the page's `treasure` module asks it (`GrooSurprises.question(now)` replaces `Together.encounterOk`), and Together's little lines stand down. Every encounter that ends restarts the gap. See docs/SURPRISES.md.

```ts
interface BeatScheduler { due(now): Slot | null; started(category | null, now): void; ended(now): void; hold(until): void;
  setAvailable(cats): void; setEnergy(e): void; nextAt(): number }   // Slot = { category, golden, at }
// GrooSurprises (surprises.js): start(host), question(now), timeline(), scheduler(), active(), simulate(...), playSound(ctx, name)
```

- **Choosing:** it weights candidates by place fit, expedition, rarity and what hasn't been seen lately. It enforces the three layers and the quiet periods (today's `Pace`), and it needs no AI call.
- **Results:** `EncounterResult` lists the rewards the session should grant. Only the session engine emits reward events.

### C. Session engine (`src/engine/session`)

There is one adventure state machine. Only one thing talks at a time, and only one reward is granted per encounter.

```
idle → starting → exploring ⇄ encounter(intro → asking → listening → resolving → rewarding) → exploring … → ending → idle
                     ↘ paused (quiet time, app hidden, Tesla minimised) ↗
```

It owns the audio channel, the single game loop and the checkpoint. It saves a checkpoint after each step, so a closed browser resumes where it left off.

Built in F2a (`src/engine/session.ts`): the phases `idle → starting → watching ⇄ encounter → ended`, with parked-only panels and explore mode beside the phase. It replaced `busy`, `round`, `askOpen`, `exploring` and `poiOpen`:

```ts
interface Session {
  busy(): boolean; round(): boolean; panel(): 'ask' | 'poi' | 'book' | 'garage' | null; exploring(): boolean; free(): boolean;   // 'garage': opened from the menu button while parked
  begin(mode, seed): void; ready(): void;
  startEncounter(kind): string | null;   // null if something else is on; the id is the base for reward keys
  endEncounter(id, outcome?): void;
  openPanel(panel, data?): void; closePanel(): void; setExploring(on): void; end(): void;
}
```

The sub-steps of an encounter (intro, asking, listening…), pausing and the checkpoint come with the encounter engine (F2c) and saved data (F3).

### D. Collection engine (`src/engine/collections`)

Collectibles are content:

```json
{ "id": "wildlife_red_fox", "name": "Red Fox", "category": "wildlife", "rarity": "uncommon",
  "habitats": ["forest", "park"], "timeOfDay": ["evening", "night"], "art": "collectibles/red-fox.webp",
  "fact": "Foxes have excellent hearing.", "questionPack": "red_fox", "duplicateReward": 5,
  "origin": "ai", "reviewed": ["ai 2026-12-08"], "status": "published", "contentVersion": 1 }
```

The engine records what each profile owns, handles duplicates (gems instead of a second copy) and exposes sets for missions ("all 8 planets"). Adding 100 collectibles is a content task. The validator checks that the art exists, references resolve and the fact passed review.

**Built in F4a** (`src/engine/collections`, `book.js`, cards in `content/collectibles.json`), behind the `collection` flag:

```ts
collection.eligible(where)                      // where = { places: ['farm', 'railway'], night: false }
collection.choose(where)                        // seeded (rng.fork('collection')): new cards 3x as likely, a card's `often` places 2x
collection.discover(cardId, rewardKey, profileIds)   // null if the key was already counted; emits COLLECTIBLE_DISCOVERED
collection.owned(), collection.progress()
```

- **Rarity is earned, never random odds.** Common cards turn up at one of their places (none means anywhere). Uncommon cards also need 3 cards of the same category (`UNCOMMON_AFTER`). Rare cards need their unlock: `night`, `allCommon` (every common card of the category) or `found: n`.
- **Where cards turn up.** The area's place kind from `describe`, plus landmarks within reach from `Tiles.landmarks`: railways (150 m), road tunnels (40 m), castles (800 m, not ruins) and lookout points (400 m). Checked on real tiles at Vista Point, Twin Peaks, Hearst Castle, Castello di Amorosa, Caltrain and two San Francisco tunnels. Mountain peaks and cliffs are not in our tiles: the mountain card stays in review, and the sea cliff card turns up at the coast.
- **When.** Every treasure chest holds a card: the `collectible` encounter module runs at the next free moment after a treasure. A new card is told with its fact; a duplicate keeps one copy, counts the find, and asks the card's question. Reward key: `card:<encounter id>`, so a find is never counted twice, even after a reload.
- **The book.** One book per device for the family (`saved.collection`); per-child books wait for D2. The book opens from Ask Groo and on the start screen, only while parked, and closes when the car moves. Grey cards show a hint about where they live, never where to drive.
- **Art.** Placeholder emoji until the card pictures are drawn.

### E. Economy engine (`src/engine/economy`)

There is one currency, **stars** (renamed from Groo Gems, December 2026; the saved key and some field names still say `gems`). Gemstone cards are collectibles, not money.

```ts
type Tx = { id: string; rewardKey: string; profileId: string; amount: number; reason: 'answer' | 'calm' | 'discovery' | 'duplicate' | 'mission' | 'kindness' | 'purchase'; ref: string; at: number }
interface Wallet { balance(profileId: string): number; apply(tx: Tx): Result; history(profileId: string): Tx[] }  // append-only ledger
```

- The balance is always the sum of the ledger, never a stored number that a screen can edit.
- Locally the ledger is in IndexedDB. Once cloud sync exists, the server function applies each transaction atomically, with `rewardKey` unique per profile, and the browser only reflects it.
- Stars are never earned for speed or distance driven fast: only right answers, discovery, kindness, curiosity and calm.

**Built in F4b** (`src/engine/economy`). Earning and the star count are on for everyone; spending (the shop) stays behind the `economy` flag until prizes and upgrades are built out:

- `wallet.apply({ rewardKey, amount, reason, ref, profileId })` appends one transaction, or refuses it: a reward key already used (`already`), a balance that would go below zero (`not_enough`), or an earning that subtracts, a purchase that adds, zero or a fraction (`bad`). It emits `GEMS_CHANGED`.
- The ledger is `saved.gems`, never trimmed; the balance is always its sum. A tampered ledger fails its schema and is dropped as a whole.
- Earning rules (`earnStars`, table `STARS`): 1 star for a right answer (`ANSWER_RIGHT`, reward key `star:answer:<encounter id>`; never for a wrong one), 1 for a calm leg (`CALM_LEG`, the driver's star), 5 for a new card, 2 for a card found again, 3 for a kindness mission (`KINDNESS_DONE`). Card reward keys are `gems:<the find's reward key>`. Nothing about speed or distance earns stars, and a unit test checks that. Old kindness hearts and calm points become stars once (`convert.js`, fetched only when old counts exist; reward keys `convert:hearts`, `convert:calm`), and the old counts are cleared.
- The star shop (`createShop`, in `shop.js`, fetched when the garage opens): items of kind `ride`, `upgrade` or `prize`, each with a price and an optional `soon` status. `buy(kind, id)` is one wallet transaction with reward key `buy:<kind>:<id>`, so a double tap never buys twice; `owns` reads the ledger. Rides come from `rides.json` (the ATV 15, the jet ski 25, the plane 40), bought in the garage with a second tap to confirm. Upgrades and prizes plug into the same shop as content when they are built. The ride the family has chosen is never taken away, and with the flag off every ride is free, as before.
- One wallet for the family on this device (profile `family`); per-child wallets wait for D2. Accessories wait for the garage engine.

### F. Garage engine (`src/engine/garage`)

Vehicles and accessories are content.
- **Each vehicle provides:** a side sprite and a top sprite, a fixed orientation, colour masks, and points where accessories attach.
- **Drawing:** the engine composes the layers on canvas, as `cars.js` does today. No picture is made per combination.
- **Ownership:** unlocking a vehicle is a purchase transaction through the economy engine.

### G. Mission engine (`src/engine/missions`)

Missions are content: a goal written over events ("discover 10 animals", "every planet", "5 fossils on the Jurassic expedition"). The engine listens to the bus and keeps progress. It never calls the map or the collection code directly.

### H. Family engine (`src/engine/family`)

- **Accounts and profiles are separate.** The **parent account** is authenticated, adult only and Phase 3. Each **player profile** belongs to a family on the device.
- **Today's features stay:** turn-taking, audiences (one person, the kids, the grown-ups, the whole car), the driver flag and energy (from `family.js`).
- **Several devices later:** passenger devices joining one session is a session engine feature: one session, several devices, one leader device.
- **How child profiles are stored** depends on decision D2.

### I. Audio and AI engine (`src/engine/audio`)

**Voice (step F8, decision D4): `src/engine/voice`.** `createVoice({ bus, mic, stt, gate, now })` runs one listening window: it emits `VOICE_LISTENING` (open, then closed) for the microphone indicator, asks the privacy gate (`createGate`) whether the clip may leave the device, transcribes through a `SpeechToText` provider (or not at all), and understands the result on the device (`understand`: commands, topic wishes, answers by meaning). It emits `VOICE_UNDERSTOOD` with the kind of thing understood, never the words. Every failure falls back to loudness. Providers, costs and the flags are in `docs/VOICE.md`.

Juniper works in five steps: choose the content, narrate it, listen, interpret, respond. Each step has a provider:

| Step | Now | Later, optional |
|---|---|---|
| Content | Reviewed bank (content bundle) | AI-generated, validated with Zod, reviewed, then cached |
| Narration | Recordings made at build time | Generated TTS for adult-facing text only; never a child's name |
| Listening | Loudness ("someone answered") | See D4 |
| Interpretation | None (Juniper reveals the answer) | Constrained matching against the `accept` lists, plus simple commands like "quiet time" |
| Response | Praise, the fact, rewards | The same |

The game must always be fully playable with no AI and no connection.

### Saved data on the device (`src/engine/saved`)

**Built in F3.** One store, `GrooEngine.saved`, holds everything the game keeps on the device. It replaced the 15 separate `tr_*` and `groo_*` localStorage keys.

```ts
saved.get(name)            // a copy of the value, or its empty default; synchronous, from memory
saved.set(name, value)     // checked against its Zod schema first; a value that doesn't fit is refused
saved.remove(name)
saved.ready                // resolves when IndexedDB is open, migrated and read; never rejects
saved.backend()            // 'indexeddb', or 'localstorage' / 'memory' where IndexedDB can't be used
```

- **Where.** IndexedDB database `groo`, object store `saved`, one record per name, and `_version` for the schema version. The names and schemas are in `src/engine/saved/schemas.ts`: found, asked, score, disc, journal, journalOn, map, nick, mapstyle, tileurl, ride, drawing, family, moments, used.
- **Versions.** `VERSION` is 1. `MIGRATIONS[n]` turns version n into n + 1; version 0 to 1 imports the old localStorage keys. A new field or shape means a new migration and a version bump, with a unit test.
- **Checked.** Values are checked with Zod when read and when written. Bad or old data is dropped for that one value, never for the rest.
- **Rollback.** For one release, every write also goes to the old localStorage key, and a value found there wins when the store opens, because it was written by this version or by a rolled-back one. The release after F3 removes the mirror and `fromLocal`.
- **Start-up.** Reads are synchronous so the game code stays simple. The store starts from localStorage at once, then `ready` brings in IndexedDB; the game reads its saved values again after `ready`, and a trip waits for it.
- **Cost.** `zod/mini` added about 25 KB to `engine.js` (8 KB gzipped): from 6.8 KB to 31.6 KB.
- **Privacy.** Nothing here leaves the device. The only child data is `family` (first names or nicknames, age bands, avatars), as before.

### How the parked screens load (step F5)

- **Two scripts.** `src/screens/` (React) builds into its own script, `screens.js`, which sets `window.GrooScreens`. `index.html` never lists it.
- **The loader.** `GrooEngine.loadScreens()` adds `screens.js` the first time a parked screen is drawn, and returns the same promise after that. The engine knows the screens only by type (`import type`), so React is not part of `engine.js`.
- **The interface.** Each screen is one function, `GrooScreens.<screen>(box, props)`, that draws into a box at once (`flushSync`), so the caller can rely on what is on screen. Screens only draw what they are given. The rules stay in the engines; the game scripts pass in the engines' answers (for the card book, `cards()`, `owned()` and `progress()` from the collection engine).
- **Which screens.** The garage (`Garage.tsx`), roll call (`Crew.tsx`), family moments (`Moments.tsx`) and the card book (`CardBook.tsx`). The garage draws before every trip, so in practice `screens.js` is fetched once per visit, parked, before the car moves. Nothing in the car view's once-a-second loop is React.
- **The test.** A browser test checks that the start screen with nothing to show doesn't fetch `screens.js`, that the garage fetches it, that the card book later uses the same copy (one fetch in all), and that the start-up scripts stay at or under their size before F5 (164,672 bytes, MapLibre aside). Each screen has its own browser test.
- **Cost.** React 19 makes `screens.js` about 220 KB (69 KB gzipped), fetched only when parked. The loader added 0.4 KB to `engine.js`; the drawing code that left `book.js`, `together.js`, `garage.js` and `index.html` more than made up for it.
- **Zustand** waits until a screen needs shared state. So far each screen gets everything it shows from its caller.

## 4. Repository structure (target)

```
CLAUDE.md                 rules for Claude Code sessions (read first)
RULES.md                  product rules; section 0 never bends
docs/                     VISION, ARCHITECTURE, AUDIT, MIGRATION, CONTENT, FAMILY, later SAFETY, PRIVACY, TESLA_COMPATIBILITY
src/
  app/                    start-up, routing between modes, the service worker
  modes/car/ passenger/ free-explore/
  engine/                 world/ encounters/ session/ collections/ economy/ garage/ missions/ family/ audio/  events.ts rng.ts clock.ts
  providers/              location/ maps/ storage/ speech/ ai/
  schemas/                Zod schemas: content, events, saved data, API (shared with tools/ and api/)
  components/ screens/ stores/ utilities/
  diagnostics/            the /diagnostics page
content/                  questions/ collectibles/ vehicles/ accessories/ expeditions/ encounters/ missions/ lines/ games/
public/assets/            vehicles/ collectibles/ avatars/ map-sprites/  (audio is generated into the build output)
api/                      rewards/ purchases/ sync/ content/  (Phase 3+)
supabase/                 migrations/ policies/ seed.sql      (Phase 3+)
tests/                    unit/ integration/ browser/ simulated-drives/ content/
tools/                    content build and validation, studio, audio generation, sprite processing, route simulator
```

Today's `content/*.txt` and `content/*.json` authoring formats stay. The content build compiles them into the bundle, so writers keep easy files.

## 5. Data and database (step F7; see [BACKEND_PLAN.md](BACKEND_PLAN.md), [DATABASE.md](DATABASE.md), [SECURITY.md](SECURITY.md))

Supabase provides Postgres, Auth and Storage. The schema lives in versioned migrations under `supabase/migrations/` and is tested on a local Postgres in `tests/db/`. One Supabase project exists (development); staging and production wait for the owner.

**D2 is decided: option B.** Families can sign in and sync, behind flags that are all off by default (`accounts`, `cloudSync`, `childCloudSync`, `devicePairing` in `flags.json`). It is built now and switched on later, not at public launch. Testing uses synthetic profiles and adult testers only.

### What is stored, and what is not

| Kept in the cloud | Stays on the device |
|---|---|
| Parent accounts (email, for signing in) | Every name: riders' first names, nicknames, callsigns |
| Families, memberships (owner, guardian, member) | Age bands (they choose the questions on the device) |
| Player profiles: a random id, `adult`, `child` or `shared`, an avatar id, the chosen ride | Drawings, the travel journal, family moments (they hold names or places) |
| The shared family collection (one `shared` profile per family) and each child's own | Map and display settings for this screen |
| Gems: the ledger, with the game's reward keys as idempotency keys | Anything about where the car is or was |
| Collections, rides and accessories owned, avatars, missions, achievements, question progress | Audio (D4) |
| Parental consent records, privacy settings, paired devices, deletion requests | |

Never asked for, anywhere: a child's email, full name or birth date. No precise location history: places are never stored with a time.

### Tables (F7 adds the ones in bold)

- `families`, `family_memberships`, `user_profiles`: as before. Accounts are adults only.
- `player_profiles`: the **nickname and age band columns are removed**; a profile is a random id, a kind, an avatar and a ride. **A `shared` profile** is made with every family and holds the family book and the family wallet (the device's profile `family`).
- **`profile_progress`** (profile, name, value, version): the saved values that sync, from an allow-list: `collection`, `found`, `asked`, `disc`, `score`, `ride`, `used`, `avatar`, `missions`, `achievements`. Values are size-limited JSON. A write names the version it started from; if the server has moved on, the write is refused and the device merges (below).
- **`family_settings`** (privacy settings, one row per family): sync on or off, pairing allowed, and children's cloud sync. Off is the default for children; it also needs the locked database setting `privacy.child_cloud_sync` and a parental consent record.
- **`paired_devices`** and **`pairing_codes`**: a car linked to a family. Only a hash of the device's secret is stored.
- Wallets, the ledger, ownership, consent and deletion requests: as before.

### Who can do what (Row Level Security on every table)

- A family's rows are visible only to the adults in it. Another family's rows are invisible, and writes to them are refused; `tests/db/` tries both for every table.
- Nothing family-owned is written directly from the browser except renaming a family and choosing an avatar or ride. Gems, ownership, progress, pairing and settings go through database functions that check the caller, run in one transaction, and are idempotent.
- **Children's profiles are refused by the database** unless all three hold: the locked setting `privacy.child_cloud_sync` (off until the privacy review and verifiable parental consent are in place, and changed only by a migration), the family's own setting, and an unrevoked `child_cloud_sync` consent record. Revoking that consent deletes the family's child profiles from the cloud.
- Staff have no access to family tables. Support reads go through audited functions that never return names.

### Device pairing (the car never signs in)

1. The car, parked, calls `pair_start()` and shows a six-character code and a QR code for `/account#pair=CODE`. The code expires after 10 minutes. The car keeps a random device secret; the database keeps only its SHA-256 hash.
2. A parent, signed in on a phone, approves the code for one family with `pair_approve(code, family)`. Wrong codes are counted, and an account that keeps guessing is stopped for an hour.
3. The car learns it is linked with `pair_status(secret)`. From then on it calls `device_call(secret, operation, arguments)`, which checks the secret and acts for that family only, with the same functions and checks a signed-in parent uses.
4. A parent unlinks a car from the account page (`pair_unlink(device)`), or the car unlinks itself. An unlinked car falls back to guest play with what it has saved.

### Sync (offline first)

- The game keeps reading and writing `GrooEngine.saved` exactly as today. Sync is a storage provider behind it (`src/backend/`): it watches writes to the allow-listed names, queues them in the outbox, and sends them when there is a connection. The game never waits for it.
- Gems and cards keep their reward keys. The server ledger uses the same key as its idempotency key, so a reward replayed by the outbox, a second device or a guest import counts once.
- Conflicts: the server keeps a version per value. Card books and question lists merge as sets (union); counts take the larger value; the chosen ride and avatar take the latest write. Gems are never merged: the server ledger is the balance.
- **Built (F7b):** `src/backend/cloud/` (merge rules, the provider, the car's link), built into `cloud.js`, which `engine.js` adds to the page only when `cloudSync` or `devicePairing` is on. The saved store gained two hooks for it, `onChange` and `receive`; the game calls neither. Gems through the server ledger come next: the local ledger's reward keys become the outbox's idempotency keys.
- **Built (F7c):** the car's "Link this car" panel on the start screen (`src/backend/cloud/pair.ts`, behind `devicePairing`): shown only while parked, closed the moment the car moves. It shows a six-character code and a QR code of `/account#pair=CODE`, asks every 3 seconds whether a parent approved it, then keeps the secret and starts sync. A linked car can unlink itself (two presses). The account page (behind `accounts`): link a car by code (filled in from the QR, kept through sign-in, removed from the address bar), per-family privacy settings, linked cars with unlink, consents with withdraw, export and deletion. Children's switch is shown disabled until `privacy.child_cloud_sync` is opened, and then records consent before turning on.
- **Guest mode is unchanged.** A car's first sync after linking sends everything it has, and the merge rules only add (union of cards and finds, the higher score), so a guest's progress joins the family without anything being lost or asked. Gems join when they move to the server ledger (next step), through `import_guest_progress` with the existing gem cap.

### Privacy controls

Export (`export_my_data`), account deletion (requested by the parent, processed with the audit log), consent records and revoking them, privacy settings, and unlinking devices are all on the account page from the first release.

- **Keys:** only the publishable (anon) key reaches the browser, and RLS is what makes it safe. The service role key lives only in server environment variables, and nothing in the browser or the car needs it.

## 6. Procedural world

The world is divided into cells; at first these are the zoom-14 map tiles the game already uses (`z14/x/y`, about a square mile each). What can spawn in a cell is a pure function:

```
spawns(cell) = f(cell id, world seed, what the map says is there, expedition, content version, what this player already has)
```

- **The same cell gives the same world**, so a fox den by the river is still there next week, while the session seed varies which encounter comes up. That works the same in New Jersey, Tokyo or rural Alaska, with nothing designed by hand.
- **Facts about a real place** come only from map data or reviewed content. When nothing reliable is known, Juniper gives a general fact ("rivers…") and never invents one about the place.

## 7. Tesla compatibility module

A `/diagnostics` page shows:
- browser and version;
- WebGL 1 and 2;
- MapLibre start and frame rate;
- GPS fixes, accuracy, speed and heading;
- audio unlock and playback;
- microphone permission and level;
- IndexedDB and Cache Storage;
- online or offline;
- memory, where reported;
- what happens when the browser is minimised.

Every capability has a fallback:

| Capability | First choice | Fallback |
|---|---|---|
| Map | MapLibre | Simpler style, then a canvas mini-map, then audio only |
| Location | Browser GPS | Distance by time (today's no-location mode) |
| Voice answers | Loudness detection | No answer checking; Juniper reveals the answer |
| Narration | Recorded clips | Recorded clips bundled with the game (always available) |
| Connection | Live content | Cached content bundle and tiles |
| Saving | IndexedDB (plus cloud later) | Memory for the session |
| Motion | Speed from GPS | Unknown counts as moving: the strict car mode |
| Interruption | Checkpoint after each step | Resume when reopened |

Groo never tries to get around a manufacturer's restrictions (video lockouts, background limits).

## 8. Decisions, and where this differs from the proposal it came from

Each decision is either made here (with the reason), or waits for the owner.

| # | Decision | Status |
|---|---|---|
| D1 | **React for screens, not for the moving-car view.** The car view (map, question card, Juniper's status) stays plain DOM and canvas, driven by the session engine. It updates every second for hours on a car computer, and keeping React out of that loop keeps it light. React, Zustand and the screens load on demand when parked. | Made |
| D2 | **Child data in the cloud.** Options were (a) keep child progress on the device, or (b) sync profiles that carry no name after verifiable parental consent and a legal review. | **Made (December 2026): option (b).** Parent-only accounts; children are pseudonymous profiles under a family account, with their own and shared family collections. Nicknames and age bands stay on the device; no child email, full name or birth date; no precise location history. RLS, consent records, export, deletion and privacy controls from the start. Guest mode stays. Device pairing (the car shows a code, the parent approves on the phone). Built now behind flags; children's sync switched on only after the privacy review and verifiable consent. Development uses synthetic profiles and adult testers. Step F7. |
| D3 | **Passenger Mode while moving.** The proposal allows richer touch interaction for passengers. RULES 0 says nobody touches the screen while the car is moving, and the game cannot tell a passenger's phone from the driver's. Options: keep the rule (Passenger Mode is richer only when parked, and voice while moving), or allow touch on a device a grown-up has set up as a passenger device, never on the car's screen. | **Owner decides** |
| D4 | **Speech and AI conversation.** Options were loudness only, on-device recognition, or consented server recognition. | **Made (December 2026): full voice interaction.** Speech-to-text, answer matching by meaning, hints, follow-ups, voice commands and choices, family challenges, natural text-to-speech, and bounded, age-appropriate AI conversation. Provider-agnostic interfaces; providers chosen on Tesla compatibility, children's speech, cabin noise, latency, privacy and cost, and shown to the owner with costs before any key is turned on. Short listening windows with a visible indicator; only the needed clip is sent; minimal retention, no training, no voiceprints. Children's voices go to a provider only after the privacy review and consent; development uses adult testers and synthetic audio. Recordings and loudness stay as the fallback offline. Step F8. |
| D5 | **Map tiles as cells before H3.** The game already works in zoom-14 tiles. They are stable, free and need no extra library. H3 is added only if hexagon cells give a measured benefit. | Made |
| D6 | **AI content through an offline studio first.** It's written and AI-reviewed in Claude Code sessions, with no API key and no AI at runtime. An API adapter (Claude or OpenAI) comes later, behind the same review rules, once the owner approves a paid service (RULES 17). | Made (owner's choice) |
| D7 | **Catalogs in content files, not database tables.** One reviewed, versioned source that works offline and is validated in the build. The database stores only ownership. | Replaced by D10 (owner's backend brief, December 2026) |
| D8 | **Keep the Python audio step.** Piper is a Python tool; recording stays a build step. Content validation moves to TypeScript and Zod, so the game, the tools and the server share one schema. | Made |
| D9 | **Two map renderers stay separate.** `tiles.js` decodes map data for game logic (what kind of place this is), and MapLibre draws the map. This keeps game logic working when no map can be drawn. | Made |
| D10 | **The database is the authoring source; the game reads a published manifest.** The owner wants to add content from a dashboard without code. Catalog tables (`collectibles`, `vehicles`, `questions`, ...) hold drafts, reviews and history. Publishing writes one versioned manifest in the existing bundle format (`schema: 1`, `items[]`) to `content_publications`; the game never queries tables. *Revised in Phase 4:* the game only speaks recorded lines, so published content reaches it **through the build**, not at runtime. With `GROO_CONTENT_SOURCE=published` the build reads `current_content_manifest()` and the feature flags with the publishable key (`tools/published.py`), checks every question with the same rules as the content files, leaves out any with problems (with a warning), and Juniper records the rest. If the database can't be read the build uses the content files, unless `GROO_REQUIRE_PUBLISHED=1`. The bundle records which publication it carries. The car never calls the database; `remoteContent` stays off. The content files in `content/` stay the source for the built-in bundle and seed the database. Review rules (AI review for `origin: ai`, AI and human review for `origin: community`) are enforced by the database when an item is published. | Made |
