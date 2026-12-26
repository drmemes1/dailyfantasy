// Built into welcome.js (window.GrooWelcome). index.html never lists it: with the welcomeTiers flag on, the trip fetches it
// to greet the family, and Grown-ups fetches it for "Replay the introduction" and tester mode's "Reset what I've seen".
// The rules are in src/engine/welcome; this file connects them to the page: the saved store, the riders, Juniper's
// recordings (content/welcome.json) and the event bus. It runs beside the game page and uses its globals.
import { heardHowto, planWelcome, replayIntro, resetSeen, tally, toured, emptySeen, type Seen, type WelcomeLine } from '../engine/welcome';

type Rider = { id: string; name: string; away?: boolean; callsign?: string | null };
type Saved = { get(k: 'seen'): Seen; get(k: string): unknown; set(k: string, v: unknown): boolean; onChange(f: (n: string) => void): () => void };
type Bus = { on(t: string, f: (e: any) => void): () => void };
declare const Content: { query(type: string, f?: { topic?: string }): { id: string; data?: { tier?: string } }[] } | undefined;
declare const Family: { riders(): Rider[] } | undefined;
declare const Together: { sayName(r: Rider): Promise<void>; spoken?(r: Rider): string | null } | undefined;
declare const Groo: { engine: { saved: Saved; bus: Bus; clock: { now(): number }; rng: { fork(n: string): { next(): number } } } } | undefined;

const env = () => {
  if (typeof Groo === 'undefined') throw new Error('the game page is not running');
  return Groo.engine;
};
const seen = (s: Saved): Seen => s.get('seen') ?? emptySeen();
/** Riders in the car today, with whether Juniper can say their name on the device (names pack or callsign). */
const today = () => (typeof Family === 'undefined' ? [] : Family.riders().filter(r => !r.away))
  .map(r => ({ id: r.id, spoken: !!(typeof Together !== 'undefined' && Together.spoken ? Together.spoken(r) : r.callsign), r }));
const lines = (): WelcomeLine[] => (typeof Content === 'undefined' ? [] : Content.query('line', { topic: 'fun' }))
  // Retire the old tap-the-map-to-open-Garage recording.
  .filter(i => i.data?.tier && i.id!=='w_tip3').map(i => ({ id: i.id, tier: i.data!.tier as WelcomeLine['tier'] }));

let off: (() => void)[] = [];

/** Greets the family by tier, counts the trip, and starts counting this trip's stars, cards and places for next time. */
export async function greet(clip: (id: string) => Promise<void>, quick=false): Promise<string> {
  const E = env(), riders = today(), g = E.rng.fork('welcome');   // seeded: a replayed drive greets the same way
  const plan = planWelcome(seen(E.saved), riders, lines(), E.clock.now(), () => g.next(),quick);
  E.saved.set('seen', plan.seen);
  off.forEach(f => f());
  const add = (what: 'stars' | 'cards' | 'places', n=1) => E.saved.set('seen', tally(seen(E.saved), what, n));
  off = [
    E.bus.on('GEMS_CHANGED', e => { if(e.amount>0)add('stars',e.amount); }),
    E.bus.on('COLLECTIBLE_DISCOVERED', e => { if (!e.duplicate) add('cards'); }),
    (() => { let n = (E.saved.get('places') as unknown[] | null)?.length ?? 0;
      return E.saved.onChange(k => { if (k !== 'places') return; const m = (E.saved.get('places') as unknown[]).length; if (m > n) add('places'); n = m; }); })(),
  ];
  for (const s of plan.steps) {
    if ('clip' in s) await clip(s.clip);
    else { const r = riders.find(x => x.id === s.name); if (r && typeof Together !== 'undefined') await Together.sayName(r.r); }
  }
  return plan.tier;
}

/** "How do I play?" at any time: the how-to, never the same one twice in a row. */
export async function howto(clip: (id: string) => Promise<void>): Promise<void> {
  const E = env(), ids = lines().filter(l => l.tier === 'howto').map(l => l.id);
  const s = seen(E.saved), last = s.family.last?.howto, pool = ids.length > 1 ? ids.filter(i => i !== last) : ids;
  if (!pool.length) return;
  const id = pool[0];
  E.saved.set('seen', heardHowto({ ...s, family: { ...s.family, last: { ...s.family.last, howto: id } } }, today(), E.clock.now()));
  await clip(id);
}

/** A tour done (the garage, the card book) for the riders in the car today. */
export function tour(name: string): void {
  const E = env();
  E.saved.set('seen', toured(seen(E.saved), today(), name, E.clock.now()));
}

/** Grown-ups: the next trip starts with the full introduction for everyone. */
export function replay(saved: Saved): void { saved.set('seen', replayIntro(seen(saved))); }
/** Tester mode: forget everything this device has seen, as if the family had never played. */
export function reset(saved: Saved): void { saved.set('seen', resetSeen()); }
