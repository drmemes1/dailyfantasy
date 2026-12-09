# Groo Studio (/admin)

Where staff create, balance, test and publish the game. It was called GROO ADMIN before December 8, 2026. Light by default in Groo's colours (off-white, deep navy, purple, a little gold; Fredoka and Figtree, bundled with the Studio, never fetched from a font service); dark mode is the moon button, remembered on that computer. The Studio is its own bundle: nothing in it loads on the game page.

The staff dashboard, at `/admin`. Built in Phase 3 (`admin.html`, `src/admin/`). It follows the owner's reference design: dark, lime accent, sidebar with Overview, World, Collections, Garage, Questions, Expeditions, Economy, Families, AI Studio and Settings, and an environment badge.

It is never part of the car screen and is loaded only on its own page.

## Getting in

1. Sign in with your email and password. The first time (or if you forget it), choose "Email me a code instead"; after the code, the page offers to set a password (at least 10 characters). "Password" in the top bar changes it later.
2. The account's email must be on the admin allow-list (`private.admin_allowed_emails`). The owner decided (December 2026) that only the owner's own email is on it for now; another email is added only when the owner says so, with one insert in the Supabase SQL editor: `insert into private.admin_allowed_emails (email, note) values ('name@example.com', 'why');`. The list is not in the repository and the API cannot read it. An account taken off the list loses every admin permission at once, even with a role.
3. At least one admin role, given only to allowed accounts. Without one, the page says so and shows nothing else.

An authenticator code is not required while the locked setting `admin.require_mfa` is off (the owner's choice, with password sign-in and the allow-list). Turning it back on is one new version of that setting in a migration; the sign-in code for it is still in place.

The sidebar shows only the sections your permissions allow. The database still checks every request, so a hidden button is a convenience, not the protection.

The environment badge comes from `VITE_GROO_ENV` (`Development` by default; `Staging` shows amber and `Production` red).

## Demo mode

With no Supabase variables set, `/admin` says it is not connected and offers `?demo`: the same dashboard on the game's own content, in memory, in that tab only. Nothing is saved or sent. `?demo=analytics.read,content.read` opens it with only those permissions. The browser tests use it.

## Pages

| Section | What it does | Needs |
|---|---|---|
| Overview | Catalog counts by status (questions, Library items, cards, rides, expeditions), families, accounts, gems in the last 7 days, deletion requests, the live content version | `analytics.read` |
| Collections | The card book's cards as a picture grid (or a table), drawn with the game's own card style. The editor has no JSON: the card book page, rarity, unlock (night, every common card, or a number found), places ticked from a list, the fact, the repeat-find question and answer, the grey card's hint, and a live preview of the found and not-found card that redraws as you type. A new card starts with no gems for a repeat find, so editors without `economy.manage` can create one | `content.read` to see, `content.edit` to change |
| Garage, Expeditions | Lists with search and status filters; an editor with history | `content.read` to see, `content.edit` to change |
| World | The places the map recognises, their storybook names and Juniper's lines, and question counts per place | `content.read` |
| Library | Every kind of content on one page, by type: Questions, Facts, Gags, Dares, Silly voices, Would you rather, Shout moments and Juniper lines. A grid edited like a spreadsheet (see [The Library](#the-library)); Coverage by place, category or encounter type against level, with gaps; Requests: drafts asked for from a gap, written from the request, and closed. The old Knowledge address opens it | `content.read` to see, `content.edit` to change and to ask |
| Publishing | What this deployment carries, a preview with changes and warnings, publish, history and going back | `content.read`, `content.publish` |
| Economy | Earning simulator, limits, reward definitions, wallet check, wallet adjustment | `content.read`, `economy.read`, `economy.adjust` |
| Simulator | Drives the real built game along a route in `routes/` at up to 60× speed (the half-hour `long` route takes about a minute at 30×) and shows its events, Juniper's clips, distance, the game's tallies, and offline behaviour. Riders and chattiness are set in the game's own setup screen in the frame. The frame gets no microphone or location, and this browser's game data is backed up first and put back afterwards | `content.read` |
| Families | Find a parent's families by email (with a reason), family summary, deletion requests | `families.read`, `privacy.manage` |
| Settings | Configuration with history and rollback, feature flags, staff and roles, audit log | per tab |

## The Library

Stage 1 of the content workshop (the owner's brief, 9 December 2026). Questions live in `public.questions`; facts, gags, dares, silly voices, would-you-rathers, shout moments and Juniper's lines in `public.content_items`, one row each with its type's fields in `data`. Both follow the same rules: drafts until published, review rules for AI and community content, a revision for every change, archive instead of delete, and only Publishing puts anything in the game.

- **Level replaced age bands** everywhere in the Studio and the data: easy, medium or hard. Existing questions were moved across (4-6 easy; 7-10 and 11-13 medium; 14-17 and grown-up hard; a question for everyone by its fine difficulty) and the `ages` column dropped; the old values stay in `content_revisions`. Library items may have no level, which means for everyone.
- **The grid.** Click a cell, press Enter on it, or just start typing to edit. Enter saves and moves down, Tab saves and moves right (Shift+Tab left), Escape cancels; arrow keys move between cells. Place and level sit under the question and save as soon as you pick. Every change is saved at once as a new version; nothing is live until it is published.
- **Also accepted** is the list of other ways a child might say the answer (synonyms, 12 and twelve, common mispronunciations), typed with commas. The build ships it as `accept`, which the answer matcher reads.
- **Search** covers every word an item holds (question, answers, accepted answers, Juniper's lines, place). Filters: place, level, status and **Flagged** (something the build would leave out or refuse, such as no answer, a card over 80 letters, a dare about seat belts). Click a column heading to sort.
- **Duplicates.** Typing a question or card close to an existing one (ignoring case, punctuation and little words) warns while you type. The database refuses exactly the same words twice in one type unless one is archived (Juniper's lines are exempt: two moments can say the same thing).
- **New** adds a draft row at the top. A question is saved as soon as it has words; a gag, dare and so on once it has every field the game needs (a shout needs its noisy and quiet answers, a would-you-rather Juniper's pick). Juniper's lines and place facts can be changed but not made here: the game's code and the map name them.
- **Bulk.** Tick rows (or the heading box for everything shown) to change level or place, duplicate (as drafts, marked "(copy)") or archive. Archiving needs `content.publish`; lines and place facts can't be archived.
- **Paste many** takes rows from a spreadsheet or lines like `question | answer | level` (the expected parts are shown for each type), previews them with problems marked (missing parts, a bad level, too close to an existing item or to another pasted line), and imports only the good rows, as drafts.
- **Hear it** plays Juniper's recording of a live item, or the browser's own voice for a draft or a change not yet published (stage 2 brings Juniper's voice on demand). **Play** opens the Simulator; opening it at the exact item comes in stage 2. **Heard right** shows "New" until stage 5 brings play totals.

Publishing carries published Library items in `catalog.library` and archived surprise beats in `catalog.libraryArchived`. The build (`tools/published.py`) lays them over the content files by id: a beat or line gets its new words (and Juniper records them), a new beat is added, an archived beat leaves the game, and a place fact gets new words while keeping how the map finds it. Anything that fails the content check keeps the file version and the build log says why. The seed (`tools/export_seed.py`) loads the Library from `content/surprises.json` (gag, dare, voice, wyr and shout; the other kinds stay there, edited with `tools/studio.py`), `content/juniper.txt` and the place facts; the build also writes them to `content/library.json` for the Studio's demo.

## The simulator, in more detail

- **No second engine.** The frame loads the deployed game with `?sim=<route>&speed=<n>&seed=<n>`; the Studio only watches it: the engine's event bus (`E.bus`, as the browser tests do), the narration files it fetches, and its on-screen tallies. Events from engines added later (cards, gems) appear by name without Studio changes.
- **Speed.** The game's clock runs up to 60×, but Juniper speaks in real time, so at high speeds the car outruns her and fewer encounters fit than on a real drive. Judge pacing at 10×.
- **Offline** blocks the game's own requests from that moment (place detection, recordings, content). The drawn map may keep tiles it already has.
- **Routes** are files in `routes/`, listed in `routes/index.json`. `long.json` is made from `sample.json` by `python3 tools/make_routes.py`; run it after adding or changing a route (a test checks it). Choosing any place on a map needs a routing service, which is a new external service and needs the owner's approval.
- **Not yet:** expedition choice, and riders and chattiness set from the Studio. Both need a small studio hook in the game, which waits until the game's saved-data step (F3) has landed, so the two sessions don't edit the same code.

## Readiness

Every question, card, vehicle and expedition gets a **Ready** column in its list and a Readiness box in its editor. Publishing shows the totals.

- **Blocked:** the build would drop it or refuse it (no answer, nothing for Juniper to say afterwards, contact details, an unknown place or category, missing reviews).
- **Unfinished:** it plays, but something is missing (no category, no source for the fact).
- **Ready, with a note:** it plays, but its recording is missing or out of date, so Juniper falls back to the device voice.

The rules are in `src/admin/readiness.ts`. `tests/fixtures/readiness.json` is checked against both these rules and the build's own merge (`tools/published.py`), so the Studio can't call something ready that the car would drop.

## Draft requests

A request says "we need n easy questions at a coast, about animals". It is a note for writers, kept in `public.draft_requests`, written only through `admin_request_drafts` and `admin_close_draft_request` (both need `content.edit` and are in the audit log). **Write one** opens a new draft with the ages, place and category filled in; the request counts drafts that match it. A request never publishes anything, and the note must never hold a child's name or anything about a family.

No AI provider is connected (that needs the owner's approval, and it is paid). When one is, its drafts will answer these requests as origin `ai` in review; the database already refuses to publish AI content without a review.

## The first super admin

Run this once per environment:

1. Put the email on the allow-list (see "Getting in").
2. Sign in once at `/admin` with an emailed code. That creates the account.
3. In the Supabase SQL editor for that project (it runs with the service role), run:

   ```sql
   select public.bootstrap_super_admin('owner@example.com');
   ```

   It refuses if a super admin already exists. After this, grant every other role from the dashboard.

## Roles

| Role | Can |
|---|---|
| Super Admin | Everything, including roles |
| Content Manager | Write, review and publish content and assets; see metrics |
| Game Designer | Write content, economy and configuration; can't publish |
| Support Administrator | Family summaries, wallet adjustments, privacy requests, audit log |
| Analyst | Aggregate metrics, read-only economy, content and configuration |
| Developer | System health, configuration, content and the audit log, read-only |

Permissions are rows in `admin_permissions`, so a new role is data, not code.

## What staff actions do in the database

| Action | Function | Needs |
|---|---|---|
| Grant or revoke a role | `admin_grant_role`, `admin_revoke_role` | `admin.roles.manage`; the last super admin can't be removed |
| Change configuration | `admin_set_config(key, value, note)` | `config.manage`; checks type and range, needs a note, refuses locked keys, keeps every version |
| Roll configuration back | `admin_rollback_config(key, version)` | `config.manage` |
| Edit content | insert or update on the catalog tables | `content.edit`; publishing or archiving needs `content.publish`; prices and rewards need `economy.manage` |
| Publish the game's content | `publish_content_manifest(note)` | `content.publish`; writes a new versioned manifest that the next build ships |
| Preview a publish | `admin_preview_manifest()` | `content.read`; counts, warnings and what changed against the live version; publishes nothing |
| Go back to an earlier version | `admin_republish(version, note)` | `content.publish`; publishes that version's content again as a new version; nothing is deleted |
| Adjust a wallet | `admin_adjust_wallet(profile, amount, reason, key)` | `economy.adjust`; reason of 10+ characters |
| Check wallets | `admin_reconcile_wallets()` | `economy.read` |
| Find a parent's families | `admin_find_families(email, reason)` | `families.read`; ids and roles only; logged |
| Look at a family | `admin_family_summary(family, reason)` | `families.read`; no nicknames; logged |
| See the overview | `admin_overview()` | `analytics.read`; totals only |
| List staff, grant by email | `admin_list_staff()`, `admin_grant_role_by_email(email, role)` | `admin.roles.read`, `admin.roles.manage` |
| See deletion requests | `admin_list_deletion_requests()` | `privacy.manage` |
| Process a deletion | `admin_process_account_deletion(request)` | `privacy.manage` |

Every one of these writes to `admin_audit_logs`, which nobody can edit or delete.

## Content workflow

`draft` → `review` → `approved` → `published` → `archived`. Each change keeps a revision. Content with `origin: community` can be published only after both an AI and a human review. The game never reads the tables. Publishing writes a manifest; the next build reads it, checks each question, records Juniper's lines and ships it (decision D10, revised; see [DEPLOYMENT.md](DEPLOYMENT.md)). The Publishing tab shows:

- **This deployment carries:** the publication (or content files) baked into the build you're looking at, and a warning when the database is ahead.
- **Ready to publish:** what a publish would add, change and remove, and warnings. A question with no answer or nothing for Juniper to say after it, or a kind the game can't play yet, is left out of the build; so is a card without an icon, fact, question, answer or hint. Warnings never block publishing. Published cards replace the cards in `content/collectibles.json` at the next build, but only if at least one passes the checks, so the card book is never emptied by mistake.
- **History** with **Go back to this**. Going back changes the live version only: the dashboard keeps later edits, so the next publish brings them back unless you change them first.

The **World** page counts published questions by place and age band, and names places that questions mention but the map can't detect (mountain today: the map tiles carry no peaks): those questions still play, just never as the question for that place. The **Economy** page has a simulator: drives a week, discoveries a drive, gems a discovery and the daily cap give gems a week and how many weeks each priced ride takes. It's arithmetic, and it changes nothing.

## Not built yet

Asset uploads, the encounter and expedition builders, region rules, scheduled publication, AI studio with a mock provider (Phase 5; a real provider needs the owner's approval of a paid key), and the deferred tables listed in [BACKEND_PLAN.md](BACKEND_PLAN.md).
