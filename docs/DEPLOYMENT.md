# Deployment

The game deploys exactly as before: Vercel runs `bash build.sh` and serves `public/`. The backend is optional. With no Supabase variables set, the build is the guest-only game, and `/account` says accounts aren't switched on.

Creating projects, adding keys to Vercel and merging to main are the owner's actions (CLAUDE.md, "Approval needed").

## The Vercel project

Groo deploys from one Vercel project only: **`dailyfantasy-q689`** (id `prj_dmjKosroh91Qs9mhICSUJH8MGiAp`), served at **https://car-groo.vercel.app** (its old address `dailyfantasy-q689.vercel.app` redirects there). Branch previews are at `dailyfantasy-q689-*.vercel.app`. The projects `dailyfantasy` and `dailyfantasy-3x7m` are leftovers: disconnect their Git (Settings → Git) so pushes build only once, and never set Groo's variables on them.

Supabase Auth (Authentication → URL Configuration): Site URL `https://car-groo.vercel.app`; redirect URLs `https://car-groo.vercel.app/account`, `https://car-groo.vercel.app/admin`, and the same two paths on `https://dailyfantasy-q689-*.vercel.app` for previews.

## Environments

| | Supabase | Vercel environment |
|---|---|---|
| Development | `dnqjezjodmebenlpjryb` (exists) | Preview deployments of working branches |
| Staging | a separate project, to create | Preview, or a custom environment |
| Production | a separate project, to create | Production (main) |

Use separate projects, never one shared. Each gets the same migrations, in order.

## Environment variables

See `.env.example`. For local work copy it to `.env.local`, which git ignores.

| Variable | Where | Value |
|---|---|---|
| `VITE_SUPABASE_URL` | Vercel (all environments), `.env.local` | `https://<project>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | same | The publishable key (Project Settings, API Keys). Safe in a page because Row Level Security protects the data |
| `VITE_GROO_ENV` | Vercel, per environment | `Development`, `Staging` or `Production`: the badge on `/admin` |
| `VITE_AUTH_PROVIDERS` | optional | `google,apple` to show those buttons; empty means email code only |
| `GROO_CONTENT_SOURCE` | Vercel, per environment | `published` to build with the questions and flags published from `/admin`; unset uses the content files |
| `GROO_REQUIRE_PUBLISHED` | optional, production | `1` fails the build if the publication can't be read, instead of falling back to the content files |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel only, server functions only. First used by cars connecting their own Tesla (docs/TESLA.md) | The secret key. Never a `VITE_` name |

Vite reads these at build time, so redeploy after changing them.

## Getting published content into the game

Publishing in `/admin` changes the database, not the deployed game. The next build picks it up when `GROO_CONTENT_SOURCE=published`: it reads the live publication with the publishable key (a secret key is refused), checks every question, records Juniper's lines for new ones (cached by their words, so only new lines are recorded) and writes which version it carries into `content/bundle.json`. The Publishing tab shows what this deployment carries and warns when the database is ahead. To deploy after a publish, redeploy in Vercel, or create a Vercel deploy hook and call it after publishing (a deploy hook URL is a secret: keep it out of the repository).

Only trivia comes from the database so far; everything else Juniper says stays in `content/`. Database flags apply only to flags this build knows about, and a flag rolled out to less than 100% stays off, because the game has no identity to roll out by.

## Setting up a Supabase project

1. **Migrations:** with the Supabase CLI, `supabase link --project-ref <ref>` then `supabase db push`. Or paste each file from `supabase/migrations/` into the SQL editor, in order.
2. **Seed:** run `supabase/seed.sql` in the SQL editor (or `supabase db push --include-seed`).
3. **Advisors:** Database, Advisors: run security and performance; fix anything new before going on.
4. **Auth, URL configuration:** set the Site URL to the deployment's address and add `https://<domain>/account` to the redirect URLs.
5. **Auth, email template (Magic Link):** include the code, so people can type it in the car:

   ```html
   <h2>Your Groo sign-in code</h2>
   <p>Type this code on the Groo screen: <strong>{{ .Token }}</strong></p>
   <p>It works for one hour. If you didn't ask for it, you can ignore this email.</p>
   ```

6. **Auth, SMTP:** Supabase's built-in email is rate limited and for testing only. Production needs your own SMTP sender (a paid service, so an owner decision).
7. **Auth, multi-factor:** enable TOTP, which admins need.
8. **The first super admin:** see [ADMIN.md](ADMIN.md).
9. **Vercel:** add the variables above, then redeploy.

## Checks after a deploy

- The car screen loads with no Supabase requests (the library is only in `/account`'s chunk).
- `/account` sends a code and signs in.
- `/admin` asks for the code, then the authenticator, then shows the sections your role allows.
- `select public.current_content_manifest();` returns the latest manifest, or null before the first publish.

## Rolling back

- The game: promote the previous deployment in Vercel.
- The database: migrations only go forward. Undo with a new migration. Content and configuration have their own rollback (`admin_rollback_config`, and republishing an earlier manifest).
