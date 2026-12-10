// ElevenLabs credits left this month (owner's decision, December 2026): credits are the real limit, so the voice
// routes check them before every paid call and the Studio's Voice page shows them.
//
// - First choice: ElevenLabs' own count (GET /v1/user/subscription with the server's key). If the key may not read it
//   (it is restricted to text to speech, voices and models), an estimate: the plan's credits minus what Groo recorded
//   this month and what its live answers spent (voice_month_usage(), totals only). The answer says which it is.
// - Recording stops while `credit_reserve` credits are left (kept for live answers); a live answer is refused when the
//   credits can't cover it, and Hey Groo then plays its recorded "can't answer that one right now" line instead.
// - Cached a minute per server instance, and lowered locally after each paid call, so a burst can't overspend.
// - The key never leaves the server.
import { json, type Env } from './guard.js';
import { narration, usdPer1kCredits, type Narration } from './tts.js';

export interface Credits { remaining: number; limit: number; used: number; resets_at: string | null; source: 'elevenlabs' | 'estimate' }

let cached: { at: number; c: Credits } | null = null;
export const _resetCredits = () => { cached = null; };
/** After a paid call: take its credits off the cached count until the next read. */
export const spendCredits = (n: number) => { if (cached) { cached.c.remaining = Math.max(0, cached.c.remaining - n); cached.c.used += n; } };

export async function creditsLeft(env: Env, f: typeof fetch = fetch, n?: Narration): Promise<Credits> {
  if (cached && Date.now() - cached.at < 60_000) return cached.c;
  n = n ?? await narration(env, f);
  let c: Credits | null = null;
  const key = env.ELEVENLABS_API_KEY;
  if (key) {
    try {
      const r = await f('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key } });
      if (r.ok) {
        const s = await r.json() as { character_count?: number; character_limit?: number; next_character_count_reset_unix?: number };
        if (typeof s.character_count === 'number' && typeof s.character_limit === 'number')
          c = { remaining: Math.max(0, s.character_limit - s.character_count), limit: s.character_limit, used: s.character_count,
            resets_at: s.next_character_count_reset_unix ? new Date(s.next_character_count_reset_unix * 1000).toISOString() : null, source: 'elevenlabs' };
      }
    } catch { /* the estimate */ }
  }
  if (!c) {
    let used = 0;
    const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, ''), anon = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
    try {
      if (url && anon) {
        const r = await f(url + '/rest/v1/rpc/voice_month_usage', { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: '{}' });
        if (r.ok) {
          const u = await r.json() as { recorded_credits?: number; live_micro_usd?: number };
          // Live answers are filed in dollars (micro-dollars); back to credits at the fast model's price and rate.
          const live = n.live_usd_per_1k > 0 ? (u.live_micro_usd ?? 0) / 1e6 / n.live_usd_per_1k * 1000 * n.live_credits_per_char : 0;
          used = Math.round(Number(u.recorded_credits ?? 0) + live);
        }
      }
    } catch { /* nothing known: the whole plan */ }
    const now = new Date(), next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    c = { remaining: Math.max(0, n.plan_credits - used), limit: n.plan_credits, used, resets_at: next.toISOString(), source: 'estimate' };
  }
  cached = { at: Date.now(), c };
  return c;
}

/** GET /api/credits: staff (their Supabase session) or the owner's tester car. */
export async function handleCredits(req: Request, env: Env, deps: { fetch?: typeof fetch } = {}): Promise<Response> {
  const auth = req.headers.get('authorization') || '';
  const f = deps.fetch ?? fetch;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, ''), anon = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) return json(503, { error: 'accounts are not set up' });
  try {
    if (auth.startsWith('Bearer ')) {
      const r = await f(url + '/rest/v1/rpc/my_admin_permissions', { method: 'POST', headers: { apikey: anon, authorization: auth, 'content-type': 'application/json' }, body: '{}' });
      const p = r.ok ? await r.json() : null;
      if (!Array.isArray(p) || !(p.includes('content.read') || p.includes('*'))) return json(403, { error: 'staff only' });
    } else if (auth.startsWith('Tester ')) {
      const r = await f(url + '/rest/v1/rpc/tester_car_budget', { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify({ p_token: auth.slice(7), p_cap_micro: 1e15 }) });
      const b = r.ok ? await r.json() : null;
      if (!b || !b.car) return json(403, { error: 'tester car only' });
    } else return json(401, { error: 'staff or the tester car only' });
  } catch { return json(502, { error: 'could not check the sign-in' }); }
  const n = await narration(env, f);
  const c = await creditsLeft(env, f, n);
  return json(200, { ...c, reserve: n.credit_reserve, rates: { best: n.recorded_credits_per_char, fast: n.live_credits_per_char }, usd_per_1k_credits: usdPer1kCredits(n), models: { best: n.model_recorded, fast: n.model_live } });
}
