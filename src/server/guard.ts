// What every paid endpoint checks first (step F8). The keys live only in Vercel's environment variables.
// - A kill switch per service (GROO_AI, GROO_STT = "on"), so nothing paid runs until the owner turns it on.
// - A signed-in grown-up, or a car a parent linked: "Bearer <Supabase session>" is checked with Supabase's auth, and
//   "Device <the car's secret>" with device_call(secret, 'whoami'), which refuses an unlinked or unlinked-since car.
//   So a public URL can't spend the owner's money. During development only adult testers sign in (RULES.md section 0).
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
  const device = auth.startsWith('Device ') ? auth.slice(7) : '';
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!token && !device) return { ok: false, status: 401, error: 'sign in first' };
  if (!url || !key) return { ok: false, status: 503, error: 'accounts are not set up' };
  if (device) return linkedCar(device, url, key, o.fetch ?? fetch);
  try {
    const r = await (o.fetch ?? fetch)(url.replace(/\/$/, '') + '/auth/v1/user', { headers: { apikey: key, authorization: 'Bearer ' + token } });
    if (!r.ok) return { ok: false, status: 401, error: 'sign in again' };
    const u = await r.json() as { id?: string };
    return u.id ? { ok: true, user: u.id } : { ok: false, status: 401, error: 'sign in again' };
  } catch { return { ok: false, status: 502, error: 'could not check the sign-in' }; }
}

/** A linked car: the database says which family and device its secret belongs to, or refuses it. */
async function linkedCar(secret: string, url: string, key: string, f: typeof fetch): Promise<Verdict> {
  if (!/^[A-Za-z0-9_-]{40,200}$/.test(secret)) return { ok: false, status: 401, error: 'link this car again' };
  const headers: Record<string, string> = { apikey: key, 'content-type': 'application/json' };
  if (!key.startsWith('sb_publishable_')) headers.authorization = 'Bearer ' + key;   // a legacy anon key is a JWT
  try {
    const r = await f(url.replace(/\/$/, '') + '/rest/v1/rpc/device_call',
      { method: 'POST', headers, body: JSON.stringify({ p_token: secret, p_op: 'whoami', p_args: {} }) });
    if (!r.ok) return { ok: false, status: 401, error: 'link this car again' };
    const me = await r.json() as { family?: string; device?: string };
    return me.device && me.family ? { ok: true, user: 'device:' + me.device } : { ok: false, status: 401, error: 'link this car again' };
  } catch { return { ok: false, status: 502, error: 'could not check the car' }; }
}

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** One line of metrics in the server log: service, provider, outcome and milliseconds. Never content, never the user. */
export function metric(m: { service: string; provider: string; ok: boolean; ms: number; why?: string; units?: number }) {
  console.log(JSON.stringify({ groo_metric: 1, ...m }));
}
