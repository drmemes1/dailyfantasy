# GROO ADMIN

The staff dashboard, at `/admin` (Phase 3; the database side is built). It follows the owner's reference design: dark, lime accent, sidebar with Overview, World, Collections, Garage, Questions, Expeditions, Economy, Families, AI Studio and Settings, and an environment badge.

It is never part of the car screen and is loaded only on its own page.

## The first super admin

Run this once per environment:

1. Sign in once at `/account` with the email that will be the super admin. That creates the account.
2. Turn on a second factor (an authenticator app) for that account. Every admin permission needs a session with `aal2`, so without one the dashboard shows nothing. Enrolling arrives with the `/admin` page in Phase 3; until then the admin functions refuse everyone, by design.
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
| Look at a family | `admin_family_summary(family, reason)` | `families.read`; no nicknames; logged |
| Process a deletion | `admin_process_account_deletion(request)` | `privacy.manage` |

Every one of these writes to `admin_audit_logs`, which nobody can edit or delete.

## Content workflow

`draft` → `review` → `approved` → `published` → `archived`. Each change keeps a revision. Content with `origin: community` can be published only after both an AI and a human review. The game never reads the tables: it reads the latest published manifest, in the same bundle format the content build makes today (decision D10).

## Not built yet

The pages themselves (Phase 3), AI studio with a mock provider (Phase 5; a real provider needs the owner's approval of a paid key), and the deferred tables listed in [BACKEND_PLAN.md](BACKEND_PLAN.md).
