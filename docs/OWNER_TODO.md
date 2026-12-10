# Owner checklist

Things only the owner can do. Claude keeps this list current and repeats it at the end of each phase. Tick an item by deleting it.

## To use accounts and the admin page on the development project

1. **Vercel environment variables** (Project Settings, Environment Variables, for Preview and Development):
   - `VITE_SUPABASE_URL` = `https://dnqjezjodmebenlpjryb.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the **publishable** key from Supabase (Project Settings, API Keys). Never the secret key.
   - `VITE_GROO_ENV` = `Development`
   - Then redeploy.
2. **Supabase Auth, URL configuration:** set the Site URL to the deployment address, and add `/account` and `/admin` on that address to the redirect URLs.
3. **Supabase Auth, email template (Magic Link):** show the code with `{{ .Token }}`. The exact text is in [DEPLOYMENT.md](DEPLOYMENT.md).
4. **Supabase Auth, multi-factor:** switch on TOTP (authenticator apps).
5. **First super admin:** sign in once at `/account`, then in the Supabase SQL editor run
   `select public.bootstrap_super_admin('your email');`. Then open `/admin` and scan the QR code with an authenticator app.

## To ship content published from the dashboard

6. **Vercel environment variable:** `GROO_CONTENT_SOURCE` = `published` (set for Production, Preview and Development, December 2026). The Publishing tab says which version a deployment carries.
7. **Deploy hook (to do in the Vercel dashboard):** Settings, Git, Deploy Hooks: name it `studio-publish`, branch `main`, and copy the URL. Then Settings, Environment Variables: `GROO_DEPLOY_HOOK` = that URL, Production only, marked Sensitive. After that, every Publish or Republish in the Studio calls `api/publish-hook`, which starts a production rebuild (at most one a minute). The hook URL is a secret: never in the repository or the browser.

## Decisions

- **D2:** can children's profiles ever be stored in the cloud? Until you decide, the database refuses them.
- **Staging and production:** separate Supabase projects (creating them is infrastructure, so it's yours).
- **Email sender for production:** Supabase's built-in email is for testing only. A sender (Resend, Postmark, SES…) is a paid service.
- **AI provider** for the AI studio: a paid key, so it needs your approval.
- **Legal review** of the privacy notice before any public launch.
- **Merging** `claude/lucid-cray-q1ptid` into main.
