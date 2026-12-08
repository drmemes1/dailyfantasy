// The game's Tesla layer (docs/TESLA.md), built into tesla.js and loaded only with the teslaLink flag on, so cars
// without it never download it. Two things, both read through our own server (src/backend/tesla.ts), never Tesla:
//   * parkedByGear(): asked only when someone taps the "Park to set up" cover. 'P' unlocks at once; anything else, or no
//     answer (asleep, not linked, over budget), leaves the location rule in charge. Never treated as Park when unsure.
//   * arrival moments: while driving, the route set in the car's navigation (at most every 3 minutes) gives "halfway
//     there", "ten minutes to go" and "almost there". Only minutes are used: the destination's name and position are
//     never said, kept or sent anywhere. One encounter module ('arrival'), so it waits its turn like everything else.
import { teslaCar } from '../backend/tesla';
import type { EncounterEngine } from '../engine/encounters';

export { teslaCar };
export type Car = ReturnType<typeof teslaCar>;
export type Moment = 'arrive_half' | 'arrive_ten' | 'arrive_almost';

/** True only when the car itself says it is in Park. */
export async function parkedByGear(car: Pick<Car, 'gear'>): Promise<boolean> {
  try { return (await car.gear()) === 'P'; } catch { return false; }
}

/**
 * The "Park to set up" cover (front.js): a tap asks the car once (the reader keeps it to one paid read per 15 s).
 * Only 'P' calls onPark; the page then opens for a minute, and real movement covers it again (front.js).
 */
export function coverTap(cover: HTMLElement, note: HTMLElement | null, car: Pick<Car, 'gear'>, onPark: () => void) {
  let asking = false;
  const tell = (t: string) => { if (note) { note.hidden = false; note.textContent = t; } };
  tell('In Park? Tap here and Juniper asks the car.');
  cover.onclick = async () => {
    if (asking) return;
    asking = true; tell('Asking the car…');
    const p = await parkedByGear(car);
    tell(p ? 'In Park. Off you go!' : 'The car is not in Park yet.');
    asking = false;
    if (p) onPark();
  };
}

/**
 * Decides the arrival moments from the minutes left, in memory only. Each moment comes once per destination; a later one
 * also uses up the earlier ones (no "halfway" after "almost there"). A new, longer route (minutes jump up) starts again.
 */
export function arrivals() {
  let start: number | null = null, done = new Set<Moment>();
  return {
    feed(minutes: number | null | undefined): Moment | null {
      if (minutes == null || !isFinite(minutes) || minutes < 0) return null;
      if (start == null || minutes > start + 10) { start = minutes; done = new Set(); return null; }
      const due: Moment | null =
        start >= 8 && minutes <= 4 ? 'arrive_almost'
        : start >= 18 && minutes <= 10 ? 'arrive_ten'
        : start >= 20 && minutes <= start / 2 ? 'arrive_half'
        : null;
      if (!due || done.has(due)) return null;
      const order: Moment[] = ['arrive_half', 'arrive_ten', 'arrive_almost'];
      for (const m of order.slice(0, order.indexOf(due) + 1)) done.add(m);
      return due;
    },
  };
}

/** Starts the arrival moments for one trip. Returns stop(). */
export function startArrivals(h: {
  car: Pick<Car, 'route'>; encounters: EncounterEngine; driving: () => boolean;
  say: (text: string) => void; clip: (id: string) => Promise<unknown>; line: (id: string) => string | null; everyMs?: number;
}) {
  const track = arrivals();
  let pending: Moment | null = null, busy = false;
  const look = async () => {
    if (busy || !h.driving()) return;
    busy = true;
    try { const r = await h.car.route(); const m = track.feed(r?.minutes); if (m) pending = m; } catch { /* no reading: nothing to say */ }
    finally { busy = false; }
  };
  const iv = setInterval(look, h.everyMs ?? 30000);   // the reader itself asks the server at most every 3 minutes
  h.encounters.register<Moment>({
    kind: 'arrival', priority: 30,
    check: () => pending,
    run: async m => { pending = null; const t = h.line(m); if (t) h.say(t); await h.clip(m); },
  });
  return { stop: () => clearInterval(iv), look };
}
