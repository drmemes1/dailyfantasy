// The world engine: position, motion and surroundings. It takes fixes from one location provider,
// works out motion, and tells the rest of the game through the bus (LOCATION_UPDATED, MOTION_CHANGED).
import type { Clock } from '../clock';
import type { EventBus } from '../events';
import { createMotion, USABLE_M, type Fix, type RawFix } from './motion';
import type { LocationProvider, LocationTrouble } from './providers';

export type MotionState = 'parked' | 'moving' | 'unknown';

/** Whether the position is real right now, for the grown-ups' line and for anything that needs a real place on the map. */
export interface LocationStatus {
  source: 'live' | 'simulated' | 'denied' | 'unavailable' | 'waiting' | 'lost';
  /** A fix less than LIVE_MS old. Only then may map pickups appear; otherwise the game plays on the timer. */
  usable: boolean;
  accuracyM: number | null;
  ageS: number | null;
  /** One plain sentence for grown-ups. */
  reason: string;
}

/** A fix older than this no longer counts as knowing where the car is (the game falls back to the timer). */
export const LIVE_MS = 15000;

const TROUBLE: Record<LocationTrouble, { source: LocationStatus['source']; reason: string }> = {
  denied: { source: 'denied', reason: 'Location is blocked for this site. Allow it in the browser settings; until then Groo plays on time.' },
  insecure: { source: 'unavailable', reason: 'Location needs a secure (https) address.' },
  unsupported: { source: 'unavailable', reason: 'This browser does not offer location, so Groo plays on time.' },
  unavailable: { source: 'unavailable', reason: 'The device cannot find its position right now. Groo plays on time until it can.' },
  timeout: { source: 'waiting', reason: 'Still waiting for the first position.' },
  'no-route': { source: 'unavailable', reason: 'This simulated drive has no route, so Groo plays on time.' },
};

export interface World {
  start(): void;
  stop(): void;
  /** A fix from the provider (or a test). */
  push(raw: RawFix): void;
  /** Call about once a second: being parked depends on time as well as on fixes. */
  tick(): void;
  fix(): Fix | null;
  parked(): boolean;
  motion(): MotionState;
  lastFixAt(): number;
  status(): LocationStatus;
  readonly provider: LocationProvider['kind'];
}

export function createWorld(bus: EventBus, clock: Clock, provider: LocationProvider): World {
  const m = createMotion();
  let state: MotionState = 'unknown';
  let trouble: LocationTrouble | null = null, everFix = false, lastRaw: { accuracy: number; at: number } | null = null;
  const stateNow = (): MotionState => {
    const f = m.fix(), now = clock.now();
    if (m.parked(now)) return 'parked';
    if (!f || now - m.lastFixAt() > 15000 || f.mph == null) return 'unknown';   // unknown always counts as moving for safety
    return 'moving';
  };
  const check = () => {
    const s = stateNow();
    if (s !== state) { state = s; bus.emit({ type: 'MOTION_CHANGED', state: s, at: clock.now() }); }
  };
  const w: World = {
    provider: provider.kind,
    start() { provider.start(raw => w.push(raw), t => { if (trouble !== 'denied') trouble = t; }); },   // a refusal stands for the trip
    stop() { provider.stop(); },
    push(raw) {
      everFix = true; lastRaw = { accuracy: raw.accuracy, at: raw.at };
      if (trouble !== 'denied') trouble = null;
      const step = m.update(raw);
      bus.emit({ type: 'LOCATION_UPDATED', usable: step.usable, fix: step.fix, moved: step.moved, hardStop: step.hardStop, at: raw.at });
      check();
    },
    tick: check,
    fix: m.fix,
    parked: () => m.parked(clock.now()),
    motion: () => state,
    lastFixAt: m.lastFixAt,
    status() {
      const now = clock.now();
      const ageS = lastRaw ? Math.max(0, Math.round((now - lastRaw.at) / 1000)) : null;
      const accuracyM = lastRaw ? Math.round(lastRaw.accuracy) : null;
      const fresh = !!lastRaw && now - lastRaw.at < LIVE_MS;
      if (fresh) {
        const sim = provider.kind === 'simulator', rough = lastRaw!.accuracy > USABLE_M;
        return { source: sim ? 'simulated' : 'live', usable: !rough, accuracyM, ageS,
          reason: rough ? `The position is rough (within ${accuracyM} m), so map pickups wait for a better one.`
            : sim ? 'A simulated drive from a route file.' : 'Following the car.' };
      }
      if (trouble && (trouble === 'denied' || !everFix || trouble !== 'timeout')) return { ...TROUBLE[trouble], usable: false, accuracyM, ageS };
      if (everFix) return { source: 'lost', usable: false, accuracyM, ageS, reason: 'No new position for a while (a tunnel or a weak signal). Groo plays on time until it comes back.' };
      return { source: 'waiting', usable: false, accuracyM, ageS, reason: 'Waiting for the first position.' };
    },
  };
  return w;
}

export { createMotion, type Fix, type RawFix } from './motion';
export { browserGPS, routeSimulator, troubleFromCode, type LocationProvider, type LocationTrouble } from './providers';
export { fromTiles, type Place, type PlaceKind, type Landmark, type Surroundings } from './surroundings';
export { miles, bearing } from './geo';
