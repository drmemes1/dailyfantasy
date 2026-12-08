// The engine bundle. Built by Vite into engine.js and loaded as a plain script before the game script, as window.GrooEngine.
// The game script still holds most of the game; engines take over from it step by step (docs/MIGRATION.md).
import { createBus } from './events';
import { createClock } from './clock';
import { createRng, seedFrom } from './rng';
import { createSession } from './session';

export { createBus, createClock, createRng, seedFrom, createSession };
export type { GameEvent, EventBus, EncounterKind, Mode, Panel } from './events';
export type { Clock } from './clock';
export type { Rng } from './rng';
export type { Session, Phase } from './session';

/** Everything one adventure needs, made from the address: ?sim, ?speed and ?seed. */
export function start(params: URLSearchParams = new URLSearchParams(location.search)) {
  const sim = params.get('sim');
  const clock = createClock(sim ? Number(params.get('speed')) || 1 : 1);
  const seed = seedFrom(params.get('seed'));
  const bus = createBus();
  const rng = createRng(seed);
  const session = createSession(bus, clock);
  return { bus, clock, rng, seed, session, sim };
}
