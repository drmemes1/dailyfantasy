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
