// The world engine: position, motion and surroundings. It takes fixes from one location provider,
// works out motion, and tells the rest of the game through the bus (LOCATION_UPDATED, MOTION_CHANGED).
import type { Clock } from '../clock';
import type { EventBus } from '../events';
import { createMotion, type Fix, type RawFix } from './motion';
import type { LocationProvider } from './providers';

export type MotionState = 'parked' | 'moving' | 'unknown';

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
  readonly provider: LocationProvider['kind'];
}

export function createWorld(bus: EventBus, clock: Clock, provider: LocationProvider): World {
  const m = createMotion();
  let state: MotionState = 'unknown';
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
    start() { provider.start(raw => w.push(raw)); },
    stop() { provider.stop(); },
    push(raw) {
      const step = m.update(raw);
      bus.emit({ type: 'LOCATION_UPDATED', usable: step.usable, fix: step.fix, moved: step.moved, hardStop: step.hardStop, at: raw.at });
      check();
    },
    tick: check,
    fix: m.fix,
    parked: () => m.parked(clock.now()),
    motion: () => state,
    lastFixAt: m.lastFixAt,
  };
  return w;
}

export { createMotion, type Fix, type RawFix } from './motion';
export { browserGPS, routeSimulator, type LocationProvider } from './providers';
export { fromTiles, type Place, type PlaceKind, type Landmark, type Surroundings } from './surroundings';
export { miles, bearing } from './geo';
