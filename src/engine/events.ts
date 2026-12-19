// Every event in the game is one of these typed objects. Engines talk to each other only through the bus.
// See docs/ARCHITECTURE.md section 3. Adding an event type means adding it here and to that file.

import type { Fix } from './world/motion';

export type Mode = 'car' | 'passenger' | 'explore';
export type EncounterKind = 'crossing' | 'treasure' | 'spy' | 'discovery' | 'place_info' | 'ambient' | 'family_game' | 'notice' | 'collectible' | 'beat' | 'surprise' | 'arrival' | 'question';
export type Outcome = 'answered' | 'quiet' | 'skipped' | 'done';
export type Panel = 'gps' | 'ask' | 'poi' | 'book' | 'garage';   // garage: opened from the parked menu (closes on moving)

export type GameEvent =
  | { type: 'ADVENTURE_STARTED'; sessionId: string; mode: Mode; seed: number; at: number }
  | { type: 'ADVENTURE_READY'; sessionId: string; at: number }
  | { type: 'LOCATION_UPDATED'; usable: boolean; fix: Fix | null; moved: number; hardStop: boolean; at: number }   // moved: miles since the last counted fix
  | { type: 'MOTION_CHANGED'; state: 'parked' | 'moving' | 'unknown'; at: number }
  | { type: 'ENCOUNTER_STARTED'; encounterId: string; kind: EncounterKind; at: number }
  | { type: 'CHALLENGE_COMPLETED'; encounterId: string; kind: EncounterKind; outcome: Outcome; at: number }
  | { type: 'PANEL_CHANGED'; panel: Panel | null; at: number }
  | { type: 'EXPLORE_CHANGED'; exploring: boolean; at: number }
  | { type: 'COLLECTIBLE_DISCOVERED'; collectibleId: string; profileIds: string[]; rewardKey: string; duplicate: boolean; at: number }
  | { type: 'KINDNESS_DONE'; rewardKey: string; at: number }
  /** A question answered right: one star (economy engine). The reward key makes it count once. */
  | { type: 'ANSWER_RIGHT'; rewardKey: string; questionId: string; at: number }
  /** A calm, smooth stretch between treasures: one star for the driver. Never about speed. */
  | { type: 'CALM_LEG'; rewardKey: string; at: number }
  /** The stars balance changed (named before stars were called stars). */
  | { type: 'GEMS_CHANGED'; rewardKey: string; amount: number; reason: string; balance: number; at: number }
  | { type: 'VOICE_LISTENING'; open: boolean; encounterId: string | null; at: number }   // the microphone indicator follows this
  | { type: 'VOICE_UNDERSTOOD'; kind: 'command' | 'topic' | 'answer' | 'unclear'; detail: string; provider: string; encounterId: string | null; at: number }   // never the words themselves
  | { type: 'ADVENTURE_ENDED'; sessionId: string; at: number };

export type EventType = GameEvent['type'];
export type EventOf<T extends EventType> = Extract<GameEvent, { type: T }>;

export interface EventBus {
  emit(e: GameEvent): void;
  on<T extends EventType>(type: T, fn: (e: EventOf<T>) => void): () => void;
  onAny(fn: (e: GameEvent) => void): () => void;
  /** The most recent events, oldest first (for tests, simulated drives and the on-screen log). */
  log(): readonly GameEvent[];
}

export function createBus(keep = 500): EventBus {
  const handlers = new Map<EventType, Set<(e: GameEvent) => void>>();
  const any = new Set<(e: GameEvent) => void>();
  const recent: GameEvent[] = [];
  const call = (fn: (e: GameEvent) => void, e: GameEvent) => {
    try { fn(e); } catch (err) { console.error('event handler failed', e.type, err); }   // one broken listener never stops the others
  };
  return {
    emit(e) {
      recent.push(e);
      if (recent.length > keep) recent.shift();
      handlers.get(e.type)?.forEach(fn => call(fn, e));
      any.forEach(fn => call(fn, e));
    },
    on(type, fn) {
      const set = handlers.get(type) ?? new Set();
      handlers.set(type, set);
      const h = fn as (e: GameEvent) => void;
      set.add(h);
      return () => { set.delete(h); };
    },
    onAny(fn) { any.add(fn); return () => { any.delete(fn); }; },
    log: () => recent,
  };
}
