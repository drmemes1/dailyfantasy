// The session engine: one adventure, one thing talking at a time.
//
//   idle → starting → watching ⇄ encounter … → ended
//
// It replaces the busy / round / askOpen / exploring / poiOpen variables that every feature used to set itself.
// Parked-only panels (Ask Groo, a place card) and explore mode sit beside the phase: they never start an encounter,
// and the game only starts one when nothing is talking and no panel is open.
import type { Clock } from './clock';
import type { EncounterKind, EventBus, Mode, Outcome, Panel } from './events';

export type Phase = 'idle' | 'starting' | 'watching' | 'encounter' | 'ended';
export interface Encounter { id: string; kind: EncounterKind; n: number; startedAt: number }

export interface Session {
  readonly id: string;
  phase(): Phase;
  encounter(): Encounter | null;
  /** Something is talking or the adventure has not started: nothing else may start. */
  busy(): boolean;
  /** A treasure round is on (the question card is up). */
  round(): boolean;
  panel(): Panel | null;
  panelData<T = unknown>(): T | null;
  exploring(): boolean;
  /** Nothing talking, no panel, not exploring: the game may start something. */
  free(): boolean;

  begin(mode: Mode, seed: number): void;
  ready(): void;
  /** Starts an encounter if nothing else is on. Returns its id (used for reward keys), or null. */
  startEncounter(kind: EncounterKind): string | null;
  endEncounter(id: string | null, outcome?: Outcome): void;
  openPanel(panel: Panel, data?: unknown): void;
  closePanel(): void;
  setExploring(on: boolean): void;
  end(): void;
}

export function createSession(bus: EventBus, clock: Clock, id = `s${clock.now().toString(36)}`): Session {
  let phase: Phase = 'idle';
  let current: Encounter | null = null;
  let panel: Panel | null = null, data: unknown = null, exploring = false, count = 0;
  const at = () => clock.now();

  const s: Session = {
    id,
    phase: () => phase,
    encounter: () => current,
    busy: () => phase !== 'watching',
    round: () => current?.kind === 'treasure',
    panel: () => panel,
    panelData: <T>() => data as T | null,
    exploring: () => exploring,
    free: () => phase === 'watching' && !panel && !exploring,

    begin(mode, seed) {
      if (phase !== 'idle') return;
      phase = 'starting';
      bus.emit({ type: 'ADVENTURE_STARTED', sessionId: id, mode, seed, at: at() });
    },
    ready() {
      if (phase !== 'starting') return;
      phase = 'watching';
      bus.emit({ type: 'ADVENTURE_READY', sessionId: id, at: at() });
    },
    startEncounter(kind) {
      if (phase !== 'watching') return null;
      count++;
      current = { id: `${id}:encounter:${count}`, kind, n: count, startedAt: at() };
      phase = 'encounter';
      bus.emit({ type: 'ENCOUNTER_STARTED', encounterId: current.id, kind, at: at() });
      return current.id;
    },
    endEncounter(encounterId, outcome = 'done') {
      if (phase !== 'encounter' || !current || (encounterId && encounterId !== current.id)) return;
      const done = current;
      current = null; phase = 'watching';
      bus.emit({ type: 'CHALLENGE_COMPLETED', encounterId: done.id, kind: done.kind, outcome, at: at() });
    },
    openPanel(p, d = null) {
      panel = p; data = d;
      bus.emit({ type: 'PANEL_CHANGED', panel: p, at: at() });
    },
    closePanel() {
      if (!panel) return;
      panel = null; data = null;
      bus.emit({ type: 'PANEL_CHANGED', panel: null, at: at() });
    },
    setExploring(on) {
      if (exploring === on) return;
      exploring = on;
      bus.emit({ type: 'EXPLORE_CHANGED', exploring: on, at: at() });
    },
    end() {
      if (phase === 'ended' || phase === 'idle') return;
      current = null; panel = null; data = null; exploring = false; phase = 'ended';
      bus.emit({ type: 'ADVENTURE_ENDED', sessionId: id, at: at() });
    },
  };
  return s;
}
