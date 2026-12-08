// What every paid endpoint checks first (step F8). The keys live only in Vercel's environment variables.
// - A kill switch per service (GROO_AI, GROO_STT, GROO_TTS = "on"), so nothing paid runs until the owner turns it on.
// - A signed-in grown-up: the caller's Supabase session is checked with Supabase, so a public URL can't spend the
//   owner's money. During development only adult testers sign in (RULES.md section 0).
// - Small bodies only.
// Metrics are counts and timings, never what anyone said (docs/VOICE.md).
export type Env = Record<string, string | undefined>;
export type Verdict = { ok: true; user: string } | { ok: false; status: number; error: string };

export async function guard(req: Request, env: Env, service: 'AI' | 'STT' | 'TTS', o: { maxBytes: number; fetch?: typeof fetch }): Promise<Verdict> {
  if (req.method !== 'POST') return { ok: false, status: 405, error: 'POST only' };
  if (env['GROO_' + service] !== 'on') return { ok: false, status: 503, error: 'not switched on' };
  const len = Number(req.headers.get('content-length') || 0);
  if (len > o.maxBytes) return { ok: false, status: 413, error: 'too large' };
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!token) return { ok: false, status: 401, error: 'sign in first' };
  if (!url || !key) return { ok: false, status: 503, error: 'accounts are not set up' };
  try {
    const r = await (o.fetch ?? fetch)(url.replace(/\/$/, '') + '/auth/v1/user', { headers: { apikey: key, authorization: 'Bearer ' + token } });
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
