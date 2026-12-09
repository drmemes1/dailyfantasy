# Database

Groo's backend is one Supabase project per environment (Postgres, Auth, Storage). Its whole shape lives in `supabase/migrations/`, applied in filename order. Nothing is ever changed by hand in the dashboard: a change is a new migration, proved on the local test database first.

The design and the reasons for it are in [ARCHITECTURE.md](ARCHITECTURE.md) section 5 and [BACKEND_PLAN.md](BACKEND_PLAN.md). This page is the map.

## Environments

| Environment | Supabase project | State |
|---|---|---|
| Development | `dnqjezjodmebenlpjryb` | All migrations applied (through `library`), 194 questions (with levels) and 300 Library items seeded. No players |
| Staging | not created | Owner's decision (see [DEPLOYMENT.md](DEPLOYMENT.md)) |
| Production | not created | Owner's decision |

The migration filenames carry the version each was recorded under on the development project, so `supabase db push` sees them as applied.

## Migrations

| File | What it adds |
|---|---|
| `…023456_foundation.sql` | `private` schema and helpers; versioned game configuration (`game_config_keys`, `game_config_versions`); admin roles, permissions and assignments; `admin_audit_logs`; `feature_flags` |
| `…023657_identity.sql` | `user_profiles` (made by a trigger on sign-up), `families`, `family_memberships`, `player_profiles`, `player_preferences`, `consent_records`, `account_deletion_requests` |
| `…023823_catalog.sql` | `asset_library`, categories, `expeditions`, `collectibles`, `vehicles`, `vehicle_accessories`, `questions`, `content_revisions`, and the review and publishing rules |
| `…024003_economy.sql` | `currency_types`, `reward_definitions`, `player_wallets`, `wallet_transactions` (the ledger), `processed_operations`, ownership tables, and the economy functions |
| `…024308_storage_publishing_privacy.sql` | Storage buckets and policies, `content_publications` (the published manifests), data export, the support summary |
| `…024339_reference_data.sql` | Roles, permissions, configuration keys, flags, the currency, rewards, categories, expeditions, the 8 rides |
| `…030328_foreign_key_indexes.sql` | An index for every foreign key |
| `…122629_admin_dashboard.sql` | The dashboard's read functions: overview totals, staff list, grant by email, family lookup, deletion queue |
| `…123947_publishing.sql` | Publishing preview (changes and warnings) and going back to an earlier version |
| `…145324_draft_requests.sql` | `draft_requests`: drafts asked for from a coverage gap, written only through `admin_request_drafts` and `admin_close_draft_request` |
| `…152834_f7_shared_profiles.sql` | Adds the `shared` profile kind (its own migration: a new enum value can't be used in the same transaction) |
| `…153009_f7_accounts.sql` | F7: profiles without names, a shared profile per family, `profile_progress` and `sync_push` / `sync_pull`, `family_settings`, device pairing (`pair_*`, `device_call`), one access check for parents and linked cars |
| `…153011_voice_lines.sql` | `voice_lines`: per-item hints, "tell me more", closing lines and reactions for Juniper (F8), as catalog content: drafts, review, publishing, history; AI lines need a human review |
| `…164142_admin_allowlist.sql` | Studio access: only emails on `private.admin_allowed_emails` (kept in the database, not here) may hold or use admin roles; `admin_access()` for the sign-in page; the authenticator requirement turned off for password sign-in (owner's choice) |
| `…175956_collection_studio.sql` | B4, the Collection Studio: cards gain icon, question, answer, hint, often and sound; only known unlocks; a hint never says where to drive; publications keep cards' review record; the duplicate `dinosaurs` and `landmarks` categories archived in favour of the game's `fossil` and `landmark`. The seed loads the 30 game cards |
| `…220406_tesla_link.sql` | The family's Tesla (docs/TESLA.md), behind `teslaLink`: `private.tesla_links` holds one sealed blob per family (tokens sealed by the server, unreadable here), reached only through `tesla_link_save` / `_get` / `_status`, `tesla_unlink` and `device_call` ops `tesla_get` / `tesla_save` / `tesla_spend`; `tesla_spend` stops paid requests at the `tesla.daily_requests` cap (300 a day); `tesla_usage_today()` for the Studio |
| `…020755_tesla_car_link.sql` | A car's own one-tap Tesla link, no family or account (docs/TESLA.md, "Connecting from the car"): `private.tesla_car_links` keyed by the hash of a secret only the car holds; `tesla_car_create` (capped by `tesla.car_links_per_hour`), `_get`, `_save`, `_spend` (same daily cap), `_forget`, callable signed out with the secret; unused links lapse after 90 days; `tesla_usage_today()` adds `cars_linked` |
| `…030000_tesla_car_create_server_only.sql` | `tesla_car_create` is for our server only (`service_role`, called with `SUPABASE_SERVICE_ROLE_KEY`), so nobody signed out can fill `private.tesla_car_links` or use up the hourly cap |
| `…043349_library.sql` | Studio Library, stage 1 (docs/ADMIN.md): questions get `level` (easy, medium or hard), moved from their age bands, and `ages` is dropped; `content_items` holds facts, gags, dares, silly voices, would-you-rathers, shout moments and Juniper's lines with the catalog's guard, revisions, no-delete and policies, required fields per type and a duplicate guard; the manifest carries `level`, `catalog.library` and `catalog.libraryArchived`; publish counts and the Overview count the library. The seed loads 300 items |

`supabase/seed.sql` holds the 194 published trivia questions. It is generated from `content/` by `npm run seed:export` and never edited by hand; `./test.sh` fails if it is out of date. Rows that already exist are left alone, so dashboard edits survive a re-run.

## Rules every table follows

- **Row Level Security is on for every table in `public`.** A test fails if one is added without it.
- **Browsers never write money, ownership or progress directly.** Those tables have no insert or update policy; only the functions below write them.
- **Every trusted function is `SECURITY DEFINER` with `search_path = ''`** and names every object with its schema. A test enforces this.
- **History is append-only.** `admin_audit_logs`, `wallet_transactions`, `content_revisions`, `game_config_versions` and `content_publications` refuse updates and deletes, even from staff.
- **Every foreign key has an index.** A test enforces this too.
- **Published catalog rows are never deleted**, only archived.

## The functions the app calls

Browsers reach the database only through the Supabase API with the publishable key; every write below checks who is calling.

| Function | Who | What |
|---|---|---|
| `current_content_manifest()` | anyone | The latest published content, in the game's bundle format |
| `get_public_config()` | anyone | Configuration marked public |
| `create_family(name)` | signed-in adult | A family with the caller as owner (at most 10) |
| `record_consent`, `revoke_consent` | family manager | Consent records per purpose and notice version |
| `discover_collectible(profile, collectible, key)` | family member | First discovery or duplicate, with its reward |
| `claim_reward(profile, reward, ref, key)` | family member | Only rewards marked claimable |
| `purchase_item(profile, type, id, key)` | family member | Vehicle or accessory for gems; never charges twice |
| `import_guest_progress(profile, payload, key)` | family member | A guest's device progress, gems capped |
| `export_my_data()` | signed-in adult | Everything held about the caller |
| `request_account_deletion()`, `cancel_account_deletion()` | signed-in adult | Deletion request |
| `my_admin_permissions()` | staff | The caller's permissions |
| `admin_*` | staff with the permission and a second factor | See [ADMIN.md](ADMIN.md) |
| `feature_flags` (table, read) | anyone | Read by the build with `current_content_manifest()` ([DEPLOYMENT.md](DEPLOYMENT.md)) |
| `current_landmarks()` | anyone | Published landmarks and the paths of their approved art, read by the build ([LANDMARKS.md](LANDMARKS.md)) |
| `admin_landmarks_load`, `admin_landmark_drafted`, `admin_landmark_decide`, `admin_landmark_publish` | staff with `content.edit` / `assets.manage` / `content.publish` | Landmark art review ([LANDMARKS.md](LANDMARKS.md)) |
| `bootstrap_super_admin(email)` | service role only | The first super admin; refused once one exists |

### Idempotency

Every economy function takes a key (8 to 200 characters) made on the device when the action happens. The first call does the work and stores its result in `processed_operations`; a repeat with the same key returns the stored result and changes nothing. The same key used for a different operation is refused. Each call locks the profile's wallet row first, so two calls for one profile never interleave.

### The economy

- The balance is the sum of the profile's ledger entries. `player_wallets` caches it and `admin_reconcile_wallets()` checks the cache against the ledger.
- Gameplay earnings are capped per profile per UTC day (`economy.daily_earn_cap`, 300). Rewards never depend on speed or distance (RULES 0).
- Gems can't be bought with money. There is no real-money table, and adding one needs the owner's separate approval.

## Running the tests

```bash
npm run test:db
```

This starts a throwaway Postgres in a temporary folder, applies `tests/db/supabase-shim.sql` (a small stand-in for Supabase's `auth` and `storage` schemas and its roles), every migration and the seed, then runs `tests/db/*.test.ts` as the real roles (`anon`, `authenticated` with chosen claims, `service_role`). It needs the PostgreSQL 16+ server binaries: on Ubuntu `sudo apt install postgresql`, on macOS `brew install postgresql@16`, or set `PG_BIN` to their folder. `./test.sh` runs it when Postgres is present; CI requires it.

## Making a change

1. Write a new migration file named `supabase/migrations/<UTC timestamp>_<what>.sql`. Never edit one that has been applied anywhere.
2. Add or change tests in `tests/db/`, and run `npm run test:db`.
3. Apply it to development (Supabase CLI `supabase db push`, or the SQL editor), then run Supabase's security and performance advisors.
4. Staging, then production, only after the owner approves.
