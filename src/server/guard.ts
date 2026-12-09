// What every paid endpoint checks first (step F8). The keys live only in Vercel's environment variables.
// - A kill switch per service (GROO_AI, GROO_STT = "on"), so nothing paid runs until the owner turns it on.
// - A signed-in grown-up ("Bearer <Supabase session>", checked at /auth/v1/user) or a car the family linked
//   ("Device <secret>", checked with device_call 'whoami'), so a public URL can't spend the owner's money.
//   An unlinked car with nobody signed in sends nothing and is refused. During development only adult testers
//   sign in (RULES.md section 0).
// - Small bodies only.
// Metrics are counts and timings, never what anyone said (docs/VOICE.md).
export type Env = Record<string, string | undefined>;
export type Verdict = { ok: true; user: string } | { ok: false; status: number; error: string };

export async function guard(req: Request, env: Env, service: 'AI' | 'STT' | 'TTS' | 'ART', o: { maxBytes: number; fetch?: typeof fetch }): Promise<Verdict> {
  if (req.method !== 'POST') return { ok: false, status: 405, error: 'POST only' };
  if (env['GROO_' + service] !== 'on') return { ok: false, status: 503, error: 'not switched on' };
  const len = Number(req.headers.get('content-length') || 0);
  if (len > o.maxBytes) return { ok: false, status: 413, error: 'too large' };
  const auth = req.headers.get('authorization') || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '', device = auth.startsWith('Device ') ? auth.slice(7).trim() : '';
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!bearer && !device) return { ok: false, status: 401, error: 'sign in first' };
  if (device && !/^[A-Za-z0-9_-]{16,200}$/.test(device)) return { ok: false, status: 401, error: 'link this car again' };
  if (!url || !key) return { ok: false, status: 503, error: 'accounts are not set up' };
  const base = url.replace(/\/$/, '');
  try {
    if (device) {
      // The car's secret goes only to our own Supabase project, which checks it and answers with ids, never names.
      const r = await (o.fetch ?? fetch)(base + '/rest/v1/rpc/device_call', {
        method: 'POST', headers: { apikey: key, 'content-type': 'application/json' },
        body: JSON.stringify({ p_token: device, p_op: 'whoami', p_args: {} }),
      });
      if (!r.ok) return { ok: false, status: 401, error: 'link this car again' };
      const d = await r.json() as { device?: string };
      return d && typeof d.device === 'string' && d.device ? { ok: true, user: 'device:' + d.device } : { ok: false, status: 401, error: 'link this car again' };
    }
    const r = await (o.fetch ?? fetch)(base + '/auth/v1/user', { headers: { apikey: key, authorization: 'Bearer ' + bearer } });
    if (!r.ok) return { ok: false, status: 401, error: 'sign in again' };
    const u = await r.json() as { id?: string };
    return u.id ? { ok: true, user: u.id } : { ok: false, status: 401, error: 'sign in again' };
  } catch { return { ok: false, status: 502, error: 'could not check the sign-in' }; }
}

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** One line of metrics in the server log: service, provider, outcome and milliseconds. Never content, never the user. */
export function metric(m: { service: string; provider: string; ok: boolean; ms: number; why?: string; units?: number }) {
  console.log(JSON.stringify({ groo_metric: 1, ...m }));
}
