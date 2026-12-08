// The encounter engine: decides what happens next, and runs it inside the session.
//
// Each kind of encounter is one module that registers itself: it says whether it is ready (check) and what it does (run).
// The engine asks the modules in priority order, only when the session is free (nothing talking, no parked-only panel open,
// not exploring), and starts at most one. Adding a kind of encounter means writing one module and registering it:
// the game loop does not change.
//
// Modules never start or end encounters themselves and never award rewards: the session does that, so only one thing
// talks at a time and every encounter has one id (the base for reward keys).
import type { EncounterKind, Outcome } from '../events';
import type { Session } from '../session';

export interface EncounterModule<C = unknown> {
  readonly kind: EncounterKind;
  /** Lower goes first. Things the car is passing right now come before things that can wait. */
  readonly priority: number;
  /** Ready now? Return what to run (any truthy value), or anything falsy (null, false, 0, ''). Must not change anything. */
  check(now: number): C | null | undefined | false | 0 | '';
  /** Called once the engine has picked this module, before it runs: take the candidate out of any queue here. */
  take?(c: C): void;
  run(c: C, encounter: { id: string; kind: EncounterKind }): Promise<Outcome | void> | Outcome | void;
}

export interface EncounterEngine {
  register<C>(m: EncounterModule<C>): void;
  /** Call once a tick. Starts the first ready encounter if the session is free. Returns its kind, or null. */
  step(now: number): EncounterKind | null;
  /** Runs a kind on demand (a family game from a button, a place fact asked for). Waits only for nothing else to be talking. */
  trigger<C>(kind: EncounterKind, c: C): Promise<boolean>;
  kinds(): EncounterKind[];
}

export function createEncounters(session: Session): EncounterEngine {
  const modules: EncounterModule<any>[] = [];

  function start<C>(m: EncounterModule<C>, c: C): Promise<boolean> {
    const id = session.startEncounter(m.kind);
    if (!id) return Promise.resolve(false);
    m.take?.(c);
    return Promise.resolve()
      .then(() => m.run(c, { id, kind: m.kind }))
      .then(outcome => { session.endEncounter(id, outcome || 'done'); return true; },
            err => { console.error('encounter failed', m.kind, err); session.endEncounter(id, 'skipped'); return true; });
  }

  return {
    register(m) {
      if (modules.some(x => x.kind === m.kind)) throw new Error(`encounter kind ${m.kind} is registered twice`);
      modules.push(m);
      modules.sort((a, b) => a.priority - b.priority);
    },
    step(now) {
      if (!session.free()) return null;
      for (const m of modules) {
        let c: unknown;
        try { c = m.check(now); } catch (err) { console.error('encounter check failed', m.kind, err); continue; }
        if (!c) continue;
        start(m, c);
        return m.kind;
      }
      return null;
    },
    trigger(kind, c) {
      const m = modules.find(x => x.kind === kind);
      return m ? start(m, c) : Promise.resolve(false);
    },
    kinds: () => modules.map(m => m.kind),
  };
}
