# Working on Groo

Groo is a voice-led family car game for the Tesla browser, phones and tablets. Read these before changing anything:

1. `RULES.md`. **Section 0 never bends.** Section 17 lists what needs the owner's explicit approval.
2. `docs/ARCHITECTURE.md`: the target design and its decisions (D1 to D9). Changing an engine interface means updating that file first.
3. `docs/MIGRATION.md`: which step we are on, and what "done" means for it.
4. `docs/AUDIT.md`, `docs/CONTENT.md` and `docs/FAMILY.md`, as needed.

## Hard rules

- Nobody touches the screen while the car is moving. Unknown speed counts as moving.
- Nothing rewards speed. Praise only.
- Children never have accounts; only parents sign in. Children are pseudonymous profiles under the family account. Never collect a child's email, full name or date of birth; nicknames and age bands stay on the device (D2).
- Children's cloud sync and sending children's voices to a speech service stay behind flags, off, until the privacy review and verifiable parental consent are done. Develop with synthetic profiles, adult testers and synthetic audio.
- The microphone listens only in short windows with a visible indicator. Never stream cabin audio; send only the clip one gameplay moment needs, to an approved provider (D4).
- Juniper's AI stays inside gameplay and age-appropriate learning, never an open chatbot. Check its replies before a child hears them; never send a child's nickname to an AI or voice service.
- No precise location history is stored.
- Nothing written by the public reaches a child without review (`origin: community` needs both an AI and a human review).
- Keep the map attribution visible.
- No secrets in the repository or the browser. Keys go only in environment variables.
- Never try to get around Tesla's or any manufacturer's restrictions.

## Approval needed (ask first, every time)

Merging to main; making the repository public; launching publicly; anything that collects or sends new personal data; anything paid (including turning on an AI or speech API key); changing domains or infrastructure (including creating a Supabase project); anything that can't be undone on user data.

## How to work

- Move existing code behind interfaces rather than rewriting it. Delete the old path in the same change.
- Keep the app deployable after every commit. Unfinished features go behind a flag in `flags.json`.
- Game rules live in engines and content, never in screens. Engines talk through the event bus.
- Parked screens are React, in `src/screens/`, built into `screens.js` and loaded with `GrooEngine.loadScreens()` only when one is drawn. Never list `screens.js` in `index.html` or import React into the engine or the car view (D1).
- Content is data: never hardcode a question, collectible or vehicle in code. What content may hold is defined once in `src/content/schema.ts`; after changing it, run `node tools/content_schema.mts write`.
- A new kind of encounter is one module registered with the encounter engine (`E.encounters.register`). Never start one from the game loop or set the session yourself.
- Randomness goes through the seeded generator (from step F2a), so a drive can be replayed.
- Every reward has a reward key, so it can never be counted twice.
- Never write a new file over an existing test: add your tests under a new name, or change the file with Edit. A hook (`.claude/hooks/no-test-overwrite.py`) refuses it, and `tools/check_tests.sh` (in `./test.sh` and CI) fails a branch that deletes or rewrites an existing test unless a commit says `Test-rewrite: <path>` or `Test-delete: <path>`.
- Anything kept on the device goes through the saved-data store (`GrooEngine.saved`), with a Zod schema in `src/engine/saved/schemas.ts`. Never call localStorage directly. A new shape for saved data needs a migration and a version bump.

## Commands

```bash
npm ci
```

```bash
./test.sh
```

```bash
npm run test:db
```

```bash
npm run seed:export
```

```bash
bash build.sh
```

```bash
node tests/browser/run.js --quick
```

```bash
node tests/browser/run.js
```

```bash
python3 tools/studio.py
```

`npm ci` installs Vite, TypeScript, Vitest and Playwright. `./test.sh` runs the content tests (Python), the logic tests (Vitest, in `tests/unit/`), the type check, the seed check and the database tests. `npm run test:db` runs only the database tests: every migration in `supabase/migrations/` on a throwaway local Postgres (needs the PostgreSQL 16+ server binaries; see `docs/DATABASE.md`). `npm run seed:export` regenerates `supabase/seed.sql` from `content/`. The backend is in `supabase/` and `src/backend/`; read `docs/DATABASE.md` and `docs/SECURITY.md` before changing it, and never put a secret key in a `VITE_` variable. `node tests/browser/run.js --quick` runs the screen, location and safety tests against `public/` (build first; add a word to run only matching tests); this is what GitHub Actions runs on every push, with `./test.sh`, and what to run before pushing. `node tests/browser/run.js` adds the simulated drives (about 40 minutes): run it only when the owner asks (in CI: Actions, tests, "Run workflow"). Don't wait on it to push or merge. `build.sh` needs `python3.12` for the voice step. It runs the tests, puts the content, scripts and recordings in `.stage/` (Python), then Vite builds the pages into `public/`. New engine code goes in `src/` as TypeScript. Serve the build with `cd public && python3 -m http.server 8123` and try a simulated drive with `?sim=sample`. The studio runs on this computer only, at http://localhost:8700.
