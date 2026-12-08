# Security

What protects Groo's data, and how each protection is checked. The rules come from `RULES.md` section 0 and `CLAUDE.md`; the database details are in [DATABASE.md](DATABASE.md).

## Keys

| Key | Where it may live | Never |
|---|---|---|
| Project URL, publishable (anon) key | Browser, as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` | — |
| Service role / secret key | Vercel server functions only, as `SUPABASE_SERVICE_ROLE_KEY`; the Supabase SQL editor | In the repository, in a `VITE_` variable, in a page, in a log, in chat |
| AI provider keys | Server only, after the owner approves a paid provider | In the browser |

- `src/backend/config.ts` refuses to start if the browser key is a secret key (`sb_secret_…`, or a JWT whose role is `service_role`).
- Vite only exposes variables that start with `VITE_`, so a server key can't reach a page by accident.
- `.env` files are ignored by git. `.env.example` lists every variable with no values.
- If a secret key is ever exposed, rotate it in Supabase (Project Settings, API Keys) at once, then update Vercel.

## Who can do what

The database decides, never the page. Hiding a button is only convenience.

- **Anonymous visitors** can read published content and public configuration, and call nothing else. A test lists exactly the two functions they can call.
- **Signed-in adults** see their own profile and the families they belong to. Family data is visible only to members; managing it needs the owner or guardian role.
- **Money, ownership and progress** have no write policies at all. They change only through functions that check membership, lock the wallet, apply caps and record an idempotency key.
- **Staff** permissions come from roles (`super_admin`, `content_manager`, `game_designer`, `support_admin`, `analyst`, `developer`). Every admin permission also needs a second factor: the session must carry `aal2`. Turning that off (`admin.require_mfa`) is locked and takes a migration.
- **Every admin action is audited** in an append-only log, with the actor, the target, and before and after values. Wallet adjustments and support lookups need a written reason.
- The last super admin can't be removed. Locked configuration (the D2 switch, the MFA rule) can't be changed from the dashboard.

## Children

- Children never have accounts.
- While `privacy.child_cloud_sync` is off (it is, until the owner decides D2), a database trigger refuses any child profile, whoever asks. Turning it on takes a migration, and then each family still needs an active consent record. Revoking that consent deletes the family's child profiles.
- Nicknames refuse anything that looks like an email address, phone number or link.
- Community content needs both an AI and a human review before it can be published; the catalog trigger enforces it.

## Uploads

- Three buckets. `public-assets` holds published game art (10 MB, images and audio). `private-uploads` is family images, 5 MB, PNG, WebP and JPEG only, under the family's folder, and only with the `image_upload` consent. `generated-temp` holds AI drafts, staff only.
- No SVG anywhere (it can carry scripts).

## Network and the Tesla browser

- Sign-in is an emailed six-digit code typed on the same page: no pop-ups or redirects, which in-car browsers handle badly. OAuth (Google, Apple) is opt-in with `VITE_AUTH_PROVIDERS` and never the only way.
- The Supabase library is loaded only by `/account` (and later `/admin`), never by the car screen.
- No audio, no location history, no cabin streaming (D4, RULES 0).

## How it is checked

- `npm run test:db`: 64 tests against every migration, run as the real roles. They cover RLS on every table, the fixed `search_path`, the anonymous surface, cross-family isolation, the D2 gate, admin MFA, the last-super-admin rule, idempotent replay, caps, insufficient funds, append-only history and storage paths. They run in CI on every push.
- `node tests/browser/run.js admin`: the dashboard in demo mode. It checks the review rules, locked settings, the audit log, and that the sidebar follows permissions.
- A mutation check during development (opening a profile policy, removing the daily cap) made the expected tests fail.
- After every migration on a real project: Supabase's security and performance advisors. On December 8, 2026 the development project had no security errors. The only warnings are for the functions that are callable on purpose, each of which checks its caller.

## The admin page

- `/admin` is its own page with `noindex`, `X-Frame-Options: DENY`, no referrer and no caching (vercel.json).
- Getting in takes an email code, then an authenticator code, then a role. The database checks all three on every request.
- Support lookups by email need a written reason and are logged.

## Reporting a problem

Write to the owner privately. Don't open a public issue for a security problem.
