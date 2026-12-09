// The game's side of the Tesla link (docs/TESLA.md), behind the teslaLink flag. It asks our server (api/tesla/car),
// never Tesla, and never more often than it needs: every ask can be a paid request.
//   * gear(): on demand, when something wants to know whether the car is in Park (at most every 15 s);
//   * route(): while driving, at most every 3 minutes;
// Both answer from the last reading when it is fresh enough. Nothing here is saved: the reading lives in memory only.
export type TeslaReading =
  | { state: 'online'; gear: 'P' | 'R' | 'N' | 'D' | null; mph: number | null; heading: number | null;
      route: null | { destination: string | null; minutes: number | null; miles: number | null; trafficMinutes: number | null; lat: number | null; lon: number | null } }
  | { state: 'asleep' | 'not_linked' | 'budget' | 'relink' | 'off' | 'error' };

export function teslaCar(o: { token: () => string | null; fetch?: typeof fetch; now?: () => number; gearMs?: number; routeMs?: number }) {
  const now = o.now ?? Date.now, gearMs = o.gearMs ?? 15000, routeMs = o.routeMs ?? 180000;
  let last: { at: number; r: TeslaReading } | null = null, inflight: Promise<TeslaReading> | null = null, stopped = false;
  async function ask(): Promise<TeslaReading> {
    const t = o.token();
    if (!t || stopped) return { state: 'off' };
    try {
      const res = await (o.fetch ?? fetch)('/api/tesla/car', { method: 'POST', headers: { authorization: t, 'content-type': 'application/json' }, body: '{}' });
      const b = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (res.ok) return b as TeslaReading;
      const st = String(b.state || '');
      if (st === 'not_linked' || st === 'relink' || res.status === 503) stopped = true;   // nothing to read: stop asking this trip
      return { state: (['not_linked', 'budget', 'relink'].includes(st) ? st : res.status === 503 ? 'off' : 'error') as 'error' };
    } catch { return { state: 'error' }; }
  }
  async function read(maxAge: number): Promise<TeslaReading> {
    if (last && now() - last.at < maxAge) return last.r;
    if (!inflight) inflight = ask().then(r => { last = { at: now(), r }; inflight = null; return r; });
    return inflight;
  }
  return {
    /** P, R, N, D, or null when the car can't say (asleep, not linked, over budget, no answer). */
    gear: async () => { const r = await read(gearMs); return r.state === 'online' ? r.gear : null; },
    /** The route set in the car's navigation, or null. */
    route: async () => { const r = await read(routeMs); return r.state === 'online' ? r.route : null; },
    last: () => last?.r ?? null,
    stopped: () => stopped,
  };
}

// ---------------------------------------------------------------------------------------------------- the car's own link
// One tap in Grown-ups, while parked (docs/TESLA.md, "Connecting from the car"): the game sends the browser to
// CONNECT_URL; Tesla asks the grown-up to sign in and allow; the server sends the car back to /?tesla=<outcome>, and
// on success with #tesla=<secret> in the fragment. The game keeps that secret on this device only (GrooEngine.saved)
// and gives teslaCar() the token "Car <secret>". No family, no account, no pairing code.
export const CONNECT_URL = '/api/tesla/login';
export type ConnectOutcome = 'linked' | 'declined' | 'expired' | 'nocar' | 'busy' | 'failed' | 'off';

/**
 * Reads the outcome Tesla's round trip left in the address, and removes it from the address at once (so the secret
 * isn't bookmarked, shared or kept in history). null when the address carries none.
 */
export function takeConnectResult(loc: Pick<Location, 'search' | 'hash' | 'pathname'>, hist?: Pick<History, 'replaceState'>):
  null | { outcome: ConnectOutcome; secret: string | null } {
  const q = new URLSearchParams(loc.search), outcome = q.get('tesla');
  if (!outcome) return null;
  const m = /(?:^#|&)tesla=([A-Za-z0-9_-]{40,200})(?:&|$)/.exec(loc.hash || '');
  q.delete('tesla');
  try { hist?.replaceState(null, '', loc.pathname + (q.toString() ? '?' + q : '')); } catch { /* keep going */ }
  const known: ConnectOutcome[] = ['linked', 'declined', 'expired', 'nocar', 'busy', 'failed', 'off'];
  const o = (known as string[]).includes(outcome) ? outcome as ConnectOutcome : 'failed';
  return o === 'linked' ? (m ? { outcome: 'linked', secret: m[1] } : { outcome: 'failed', secret: null }) : { outcome: o, secret: null };
}

/** What to tell the grown-up after the round trip. */
export const CONNECT_SAYS: Record<ConnectOutcome, string> = {
  linked: 'Your Tesla is connected. Groo can now tell when you are in Park and follow your route.',
  declined: 'No problem: the Tesla was not connected.',
  expired: 'That took a little too long. Tap Connect your Tesla to try again.',
  nocar: 'That Tesla account has no car on it.',
  busy: 'Lots of cars are connecting right now. Please try again in an hour.',
  failed: 'Tesla did not finish connecting. Please try again.',
  off: 'Connecting a Tesla is not switched on yet.',
};

/** The header teslaCar() sends for a car's own link. */
export const carToken = (secret: string | null | undefined) => (secret ? 'Car ' + secret : null);

/** Disconnect: our server forgets this car's link. The game then drops the secret from GrooEngine.saved. */
export async function forgetCarLink(secret: string, f: typeof fetch = fetch): Promise<boolean> {
  try {
    const r = await f('/api/tesla/car', { method: 'POST', headers: { authorization: 'Car ' + secret, 'content-type': 'application/json' }, body: '{"forget":true}' });
    return r.ok;
  } catch { return false; }
}
