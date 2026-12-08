# Backend and admin plan (step F7 and onwards)

This plan covers the Supabase backend and GROO ADMIN brief of December 8, 2026. It fits that brief into the rules that already govern the project: `RULES.md` section 0, the decisions in [ARCHITECTURE.md](ARCHITECTURE.md) and the step-by-step approach in [MIGRATION.md](MIGRATION.md).

## 1. Audit findings for the backend

| Area | What exists today | Consequence |
|---|---|---|
| Architecture | A static game: `index.html` plus plain scripts, Vite since F1, TypeScript allowed under `src/` (still empty) | New backend code goes in `src/backend/` and `supabase/`; the car screen doesn't change |
| Authentication | None | Built from scratch. Adults only (RULES 0) |
| Supabase | None: no client, no project, no migrations | Everything here is new. The owner has since created the development project `dnqjezjodmebenlpjryb`; all migrations are applied there |
| Saved data | About 15 `localStorage` keys (`tr_*`, `groo_*`), no IndexedDB except the diagnostics probe. Content and the names pack are cached in Cache Storage | Guest progress is small. Moving `tr_*` into IndexedDB is step F3, kept separate |
| Content | 194 trivia, 146 lines, 24 callsigns, 11 place facts, 10 treasures, 10 ask, 6 kindness, 5 games in `content/*.txt` and `*.json`, compiled and validated by `tools/build_content.py` into a versioned bundle | The bundle format (`schema: 1`, `items[]`) is what the game reads. Published database content uses **the same format**, so the game needs no new reader |
| Vehicles | 8 rides in `rides.json` (sedan, hatch, suv, pickup, van, atv, jetski, plane), with side/top sprites and paint masks in `assets/cars/` | Seeded into the `vehicles` table; all free and owned by default, as today |
| Collectibles | 30 draft cards in `cards-draft.md`, not in the game | Collectible table built now; the cards become content at F4a |
| Economy | None. A local `tr_score` counts calm, hearts and spots. Flags `economy` and `collection` exist and are off | Server ledger designed now; nothing is live for players |
| API endpoints | None in production. `tools/studio.py` serves a local-only API on this computer | Database functions (RPC) carry the trusted operations; Vercel functions only where a secret is needed |
| Hosting | Vercel, `bash build.sh`, output `public/`; GitHub Actions runs tests on every push | Environment variables per Vercel environment |
| Environment variables | None | `.env.example` added |
| Tesla | Untested for this build; diagnostics page exists. OAuth redirects and pop-ups are unreliable in in-car browsers | Sign-in by **emailed six-digit code**, typed on the same screen. OAuth is optional, never the only way |
| Risks | Breaking the car screen; child data leaving the device before the owner decides D2; double rewards on retry; admin authority enforced only in the browser | Each has a guard below |

## 2. How the brief fits the project's rules

| Brief asks | Project rule | Resolution |
|---|---|---|
| Child profiles and progress in the cloud | RULES 0: child data stays on the device until the owner decides **D2** | The schema supports cloud child profiles, but the database **refuses** any child profile while the setting `privacy.child_cloud_sync` is off (it is off). It can only be turned on by a migration, never from the dashboard, and then only with an active parental consent record. Adult profiles sync now |
| Catalog in database tables, edited in the dashboard | **D7**: catalogs in content files | Revised as **D10** (below): the database becomes the authoring source for the dashboard; the game still never queries tables. Publishing writes one versioned manifest in today's bundle format |
| AI generation with providers | **D6**: no AI at runtime; paid API needs approval | Provider interface plus a mock now; a real provider waits for the approval of a paid key |
| Create Supabase, staging, production | Infrastructure needs approval | Migrations are tested on a local Postgres first, then applied to the development project the owner created. Staging and production are the owner's to create (steps in `DEPLOYMENT.md`) |
| Voice processing, location features | D4, no location history | Consent purposes exist in the schema; no audio or location table is created |

## 3. Phases

Each phase is a set of commits on the working branch, deployable at every commit. Merging to main is the owner's call.

### Phase 1: backend foundation (this session)
- Versioned SQL migrations under `supabase/migrations/`: schemas, admin roles and permissions, audit log, feature flags, versioned game configuration, identity (user profiles, families, memberships, player profiles, preferences, consent, deletion requests), the core catalog (categories, collectibles, vehicles, accessories, questions, expeditions, asset library, revision history), storage buckets and policies.
- Row Level Security on every table, with security-definer functions for everything that must be trusted.
- Seed data: roles, permissions, configuration defaults, currencies, reward definitions, the 8 rides and the 194 published trivia questions.
- A test harness that runs every migration on a throwaway local Postgres with a Supabase-compatible `auth` and `storage` shim, and security tests against it.
- Browser client foundation: configuration, emailed-code sign-in, an IndexedDB outbox with idempotency keys and a sync engine, all off unless Supabase is configured and the `cloudSync` flag is on.

### Phase 2: player progression
- Ledger (append-only), wallets, discoveries with duplicate rewards, purchases, admin adjustments, reconciliation, guest import: the database functions are built in Phase 1 because the security tests depend on them.
- Remaining: missions and expeditions tables (with F6), wiring the local engines (F4a, F4b) to the outbox, the account page.

### Phase 3: admin foundation (built December 8, 2026)
- `/admin` page (lazy-loaded, never part of the car screen), the design in the owner's reference screenshot (dark, lime accent, sidebar).
- Admin sign-in with a second factor (the database requires `aal2` for every admin permission), roles screen, overview with real metrics only, collection, garage and question studios, asset library with upload validation.
- Vercel functions in `api/admin/` only for actions that need the service key (inviting admins, bulk import).

### Phase 4: game management
- Encounter and expedition builders, world manager (regions and environment rules, no player locations), economy manager with simulation, configuration and flags with history and rollback, publishing with preview, validation, scheduled publication and rollback. The game reads the published manifest through the existing `remoteContent` flag.
- **Done (Phase 4, first part):** publishing preview with warnings and a diff, rollback by republishing, the build shipping published questions and flags (D10 revised: through the build, not `remoteContent`, so Juniper can voice them), the World coverage page and the economy simulator. **Still to do:** encounter and expedition builders, region rules, scheduled publication, more kinds than trivia from the database.

### Phase 5: intelligence and operations
- AI content studio (provider interface, mock, real provider after approval; everything enters review), audio studio (keeps the Piper/Juniper build pipeline), analytics from aggregate counts, system health, privacy administration (export, deletion), consented Tesla diagnostics.

## 4. Deferred tables

Designed but not created until the feature that needs them is built, so nothing exists without code that uses it:

| Table | Phase | Responsibility |
|---|---|---|
| `family_invitations` | 2 | Invite a second adult to a family by email code |
| `collectible_variants` | 3 | Shiny or seasonal versions of one collectible |
| `avatar_items`, `companions`, `player_avatar_items`, `player_companions`, `player_loadouts` | 3 | Avatar and companion catalogs and ownership |
| `encounter_definitions` | 4 | Encounter kind, eligibility, weights, cooldowns, rewards |
| `expedition_steps`, `missions`, `achievements`, `player_missions`, `player_achievements`, `player_expeditions` | 2 and 4 | Mission goals written over events; server-side completion checks |
| `content_packs`, `content_pack_items` | 4 | Regional and seasonal bundles |
| `world_regions`, `world_event_definitions` | 4 | Environment rules and hand-placed events (no player data) |
| `game_sessions`, `session_participants`, `encounter_instances`, `encounter_completions`, `discovery_events`, `player_statistics` | 5 | Aggregate play statistics, never a route or a location |
| `ai_generation_jobs`, `generated_content`, `content_review_queue`, `ai_usage_records`, `prompt_templates` | 5 | AI studio |
| `audio_assets` | 5 | Narration files and their scripts (the asset library covers the files until then) |
| `system_events`, `feedback_reports` | 5 | Error and consented diagnostic reports |
| `shop_items`, `purchase_transactions` | not planned | Prices live on the catalog row and purchases are ledger entries, so separate tables would duplicate them |
| `reward_events` | not planned | `processed_operations` plus the ledger give deduplication and audit |
