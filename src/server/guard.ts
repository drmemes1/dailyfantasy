// What every paid endpoint checks first (step F8). The keys live only in Vercel's environment variables.
// - A kill switch per service (GROO_AI, GROO_STT = "on"), so nothing paid runs until the owner turns it on.
// - A signed-in grown-up ("Bearer <Supabase session>", checked at /auth/v1/user) or a car the family linked
//   ("Device <secret>", checked with device_call 'whoami'), so a public URL can't spend the owner's money.
//   An unlinked car with nobody signed in sends nothing and is refused. During development only adult testers
//   sign in (RULES.md section 0).
// - The owner's tester car ("Tester <pass>", issued on tester.html, checked with tester_car_budget), only where the
//   endpoint allows it (Hey Groo: api/ai and api/tts), and only while this month's paid spending is under the cap
//   (GROO_MONTHLY_CAP_USD, $10 unless set). The endpoint adds what each call cost with spend().
// - Small bodies only.
// Metrics are counts and timings, never what anyone said (docs/VOICE.md).
export type Env = Record<string, string | undefined>;
export type Verdict = { ok: true; user: string; tester?: string } | { ok: false; status: number; error: string };

export async function guard(req: Request, env: Env, service: 'AI' | 'STT' | 'TTS' | 'ART', o: { maxBytes: number; fetch?: typeof fetch; tester?: boolean }): Promise<Verdict> {
  if (req.method !== 'POST') return { ok: false, status: 405, error: 'POST only' };
  if (env['GROO_' + service] !== 'on') return { ok: false, status: 503, error: 'not switched on' };
  const len = Number(req.headers.get('content-length') || 0);
  if (len > o.maxBytes) return { ok: false, status: 413, error: 'too large' };
  const auth = req.headers.get('authorization') || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '', device = auth.startsWith('Device ') ? auth.slice(7).trim() : '';
  const tester = o.tester && auth.startsWith('Tester ') ? auth.slice(7).trim() : '';
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!bearer && !device && !tester) return { ok: false, status: 401, error: 'sign in first' };
  if (tester && !/^[0-9a-f]{64}$/.test(tester)) return { ok: false, status: 401, error: 'not a tester car' };
  if (device && !/^[A-Za-z0-9_-]{16,200}$/.test(device)) return { ok: false, status: 401, error: 'link this car again' };
  if (!url || !key) return { ok: false, status: 503, error: 'accounts are not set up' };
  const base = url.replace(/\/$/, '');
  try {
    if (tester) {
      const r = await (o.fetch ?? fetch)(base + '/rest/v1/rpc/tester_car_budget', {
        method: 'POST', headers: { apikey: key, 'content-type': 'application/json' },
        body: JSON.stringify({ p_token: tester, p_cap_micro: capMicro(env) }),
      });
      if (!r.ok) return { ok: false, status: 401, error: 'not a tester car' };
      const d = await r.json() as { ok?: boolean; car?: string; why?: string };
      if (d && d.ok && typeof d.car === 'string') return { ok: true, user: 'tester:' + d.car, tester };
      return d && d.why === 'monthly cap reached' ? { ok: false, status: 429, error: 'monthly cap reached' } : { ok: false, status: 401, error: 'not a tester car' };
    }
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

/** The month's cap on paid calls from the tester car, in millionths of a dollar ($10 unless GROO_MONTHLY_CAP_USD says). */
export const capMicro = (env: Env) => Math.round((Number(env.GROO_MONTHLY_CAP_USD) > 0 ? Number(env.GROO_MONTHLY_CAP_USD) : 10) * 1e6);

/** Adds what one paid call from the tester car cost to the month's ledger. Amounts only; never what was asked. */
export async function spend(env: Env, tester: string, service: 'ai' | 'tts', micro: number, f: typeof fetch = fetch): Promise<void> {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return;
  try {
    await f(url.replace(/\/$/, '') + '/rest/v1/rpc/tester_car_spend', {
      method: 'POST', headers: { apikey: key, 'content-type': 'application/json' },
      body: JSON.stringify({ p_token: tester, p_service: service, p_micro: Math.max(1, Math.min(1_000_000, Math.ceil(micro))) }),
    });
  } catch { /* the next budget check still counts everything recorded */ }
}
