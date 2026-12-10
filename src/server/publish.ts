// POST /api/publish-hook: after the Studio publishes content, rebuild production so approved content goes live without a
// code change (owner's decision, December 2026). The build reads the published pack (GROO_CONTENT_SOURCE=published).
//
// - Only staff who may publish (content.publish, or the owner's every permission), checked with their own session
//   against our Supabase project.
// - The Vercel deploy hook's URL is a secret: it lives only in the Vercel variable GROO_DEPLOY_HOOK, never in the
//   browser or the repository. Without it the call answers 503 and the content goes live at the next deploy.
// - At most one rebuild a minute from here, so a burst of publishes builds once.
import { json, type Env } from './guard.js';

let last = 0;

export async function handlePublishHook(req: Request, env: Env, deps: { fetch?: typeof fetch; now?: () => number } = {}): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'staff only' });
  const hook = env.GROO_DEPLOY_HOOK;
  if (!hook || !/^https:\/\/api\.vercel\.com\//.test(hook)) return json(503, { error: 'no deploy hook set' });
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return json(503, { error: 'accounts are not set up' });
  const f = deps.fetch ?? fetch, now = (deps.now ?? Date.now)();
  try {
    const r = await f(url.replace(/\/$/, '') + '/rest/v1/rpc/my_admin_permissions', {
      method: 'POST', headers: { apikey: key, authorization: auth, 'content-type': 'application/json' }, body: '{}' });
    const p = r.ok ? await r.json() : null;
    if (!Array.isArray(p) || !(p.includes('content.publish') || p.includes('*'))) return json(403, { error: 'publishers only' });
  } catch { return json(502, { error: 'could not check the sign-in' }); }
  if (now - last < 60_000) return json(200, { ok: true, queued: 'a rebuild started less than a minute ago' });
  try {
    const r = await f(hook, { method: 'POST' });
    if (!r.ok) return json(502, { error: 'deploy hook failed' });
    last = now;
    return json(200, { ok: true });
  } catch { return json(502, { error: 'deploy hook failed' }); }
}
