# GROO ADMIN

The staff dashboard, at `/admin`. Built in Phase 3 (`admin.html`, `src/admin/`). It follows the owner's reference design: dark, lime accent, sidebar with Overview, World, Collections, Garage, Questions, Expeditions, Economy, Families, AI Studio and Settings, and an environment badge.

It is never part of the car screen and is loaded only on its own page.

## Getting in

1. Sign in with an emailed code (the same as `/account`, but it returns to `/admin`).
2. Second factor. The first time, the page shows a QR code for an authenticator app (1Password, Google Authenticator, Authy). After that, it asks for the six-digit code. This needs TOTP switched on in Supabase Auth.
3. At least one admin role. Without one, the page says so and shows nothing else.

The sidebar shows only the sections your permissions allow. The database still checks every request, so a hidden button is a convenience, not the protection.

The environment badge comes from `VITE_GROO_ENV` (`Development` by default; `Staging` shows amber and `Production` red).

## Demo mode

With no Supabase variables set, `/admin` says it is not connected and offers `?demo`: the same dashboard on the game's own content, in memory, in that tab only. Nothing is saved or sent. `?demo=analytics.read,content.read` opens it with only those permissions. The browser tests use it.

## Pages

| Section | What it does | Needs |
|---|---|---|
| Overview | Catalog counts by status, families, accounts, gems in the last 7 days, deletion requests, the live content version | `analytics.read` |
| Collections, Garage, Questions, Expeditions | Lists with search and status filters; an editor with history | `content.read` to see, `content.edit` to change |
| Economy | Limits, reward definitions, wallet check, wallet adjustment | `economy.read`, `economy.adjust` |
| Families | Find a parent's families by email (with a reason), family summary, deletion requests | `families.read`, `privacy.manage` |
| Settings | Configuration with history and rollback, feature flags, publishing, staff and roles, audit log | per tab |
| World, AI Studio | Placeholders: Phase 4, and a paid AI provider waiting for approval | — |

## The first super admin

Run this once per environment:

1. Sign in once at `/account` with the email that will be the super admin. That creates the account.
2. Open `/admin` and set up the second factor when it asks. Every admin permission needs a session with `aal2`.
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
| Publish the game's content | `publish_content_manifest(note)` | `content.publish`; writes a new versioned manifest that the game reads |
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

`draft` → `review` → `approved` → `published` → `archived`. Each change keeps a revision. Content with `origin: community` can be published only after both an AI and a human review. The game never reads the tables: it reads the latest published manifest, in the same bundle format the content build makes today (decision D10).

## Not built yet

Asset uploads, the encounter and world builders (Phase 4), AI studio with a mock provider (Phase 5; a real provider needs the owner's approval of a paid key), and the deferred tables listed in [BACKEND_PLAN.md](BACKEND_PLAN.md).
