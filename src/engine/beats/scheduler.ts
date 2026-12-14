// The beat scheduler (surprise layer, stage b): something fun happens all the time, and a question is only one beat in four
// or five. Pure logic with no screen or sound, so it is unit tested and the studio can simulate a whole trip with it.
//
//   gap      measured from the END of one beat to the START of the next, so time spent answering or doing a dare never
//            counts as a gap. Calm 40 to 60 s, Lively 15 to 25 s, Non-stop 8 to 15 s.
//   mix      weighted categories (gag 35, shout 25, question 20, dare 10, reward 10). A question keeps its own share; the
//            others share the rest over the categories that have content today. Never the same category twice in a row
//            when there is another to choose (a lone category may repeat; a question never follows a question).
//   golden   once a trip, the first beat after five minutes is a golden one.
//   hold     sharp turns and stop-and-go traffic pause the next beat for a few seconds, so nothing surprising happens
//            while the driver is busy. A hold only ever delays a beat; it never makes one come sooner.
//
// Other things that talk (I spy, discoveries, family games) count as beats: the gap restarts when they end.
// Randomness comes from the seeded generator the caller passes in, so a simulated drive can be replayed.

export type Energy = 'calm' | 'lively' | 'nonstop';
export type BeatCategory = 'gag' | 'shout' | 'question' | 'dare' | 'reward';

export const CATEGORIES: readonly BeatCategory[] = ['gag', 'shout', 'question', 'dare', 'reward'];
/** Seconds between the end of one beat and the start of the next. */
export const GAPS: Record<Energy, [number, number]> = { calm: [40, 60], lively: [15, 25], nonstop: [8, 15] };
export const WEIGHTS: Record<BeatCategory, number> = { gag: 35, shout: 25, question: 20, dare: 10, reward: 10 };
export const GOLDEN_AFTER_MS = 5 * 60_000;
/** How long the next beat waits after a sharp turn, a hard stop, or pulling away again. */
export const HOLD_MS = { turn: 6000, stop: 8000, go: 5000 } as const;

export interface Slot { category: BeatCategory; golden: boolean; at: number }

export interface BeatScheduler {
  /** The beat that is due now, or null. The same slot is returned until a beat starts; it never changes its mind. */
  due(now: number): Slot | null;
  /** Something started talking (a beat or anything else). Until it ends, nothing is due. */
  started(category: BeatCategory | null, now: number): void;
  /** It ended: the gap starts now. */
  ended(now: number): void;
  /** Pause beats until `until` (never shortens an existing hold). */
  hold(until: number): void;
  /** The categories that have content today; the mix renormalises over them. */
  setAvailable(cats: readonly BeatCategory[]): void;
  setEnergy(e: Energy): void;
  energy(): Energy;
  /** When the next beat may come (for the studio and tests). */
  nextAt(): number;
}

/** The gaps from the content bundle's "pacing" (the Studio's settings), each pair checked: 5 to 600 s, shortest first. */
export function gapsFrom(p: unknown): Record<Energy, [number, number]> {
  const out = { ...GAPS }, c = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
  for (const e of Object.keys(GAPS) as Energy[]) {
    const v = c[e];
    if (Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number') && 5 <= v[0] && v[0] <= v[1] && v[1] <= 600) out[e] = [v[0], v[1]];
  }
  return out;
}

export function createScheduler(o: { energy?: Energy; now: number; rand: () => number; weights?: Partial<Record<BeatCategory, number>>; available?: readonly BeatCategory[]; gaps?: Record<Energy, [number, number]> }): BeatScheduler {
  const rand = o.rand, weights = { ...WEIGHTS, ...o.weights };
  const gaps = o.gaps ?? GAPS;
  let energy: Energy = o.energy && GAPS[o.energy] ? o.energy : 'lively';
  let available = new Set<BeatCategory>(o.available ?? CATEGORIES);
  let busy = false, last: BeatCategory | null = null, goldenDone = false, holdUntil = 0, slot: Slot | null = null;
  const t0 = o.now;
  // The first beat comes after a short gap from the start (the welcome has just finished talking).
  let next = o.now + gap() * 0.5;

  function gap() { const [lo, hi] = gaps[energy]; return (lo + (hi - lo) * rand()) * 1000; }
  // Questions keep their own share of every beat (20 of 100), whatever else has content: when only gags exist yet, a
  // question is still about one beat in five, not every other one. The other categories share the rest by weight.
  function pick(): BeatCategory | null {
    const cats = CATEGORIES.filter(c => available.has(c) && (weights[c] ?? 0) > 0);
    const fun = cats.filter(c => c !== 'question');
    const total = CATEGORIES.reduce((n, c) => n + Math.max(0, weights[c] ?? 0), 0);
    if (cats.includes('question') && (!fun.length || (last !== 'question' && rand() < weights.question / total))) return 'question';
    const pool = fun.length > 1 ? fun.filter(c => c !== last) : fun;   // never the same twice in a row, when there is a choice
    if (!pool.length) return null;
    const sum = pool.reduce((n, c) => n + weights[c], 0);
    let r = rand() * sum;
    for (const c of pool) { r -= weights[c]; if (r < 0) return c; }
    return pool[pool.length - 1];
  }

  return {
    due(now) {
      if (busy || now < next || now < holdUntil) return null;
      if (!slot) {
        const category = pick();
        if (!category) return null;
        const golden = !goldenDone && now - t0 >= GOLDEN_AFTER_MS && category !== 'question';
        slot = { category, golden, at: now };
      }
      return slot;
    },
    started(category, now) {
      busy = true;
      if (category) { last = category; if (slot?.golden && slot.category === category) goldenDone = true; }
      slot = null;
      void now;
    },
    ended(now) { busy = false; next = now + gap(); },
    hold(until) { holdUntil = Math.max(holdUntil, until); },
    setAvailable(cats) { available = new Set(cats); slot = null; },
    setEnergy(e) { if (GAPS[e]) energy = e; },
    energy: () => energy,
    nextAt: () => Math.max(next, holdUntil),
  };
}

/** Draws items with no repeats until every item has had its turn; then starts again. Heavier items come up more often. */
export function createDeck<T extends { id: string; weight?: number }>(rand: () => number) {
  const used = new Set<string>();
  let previous: string | undefined;
  return {
    draw(items: readonly T[]): T | null {
      const live = items.filter(i => (i.weight ?? 1) > 0);
      if (!live.length) return null;
      let pool = live.filter(i => !used.has(i.id));
      if (!pool.length) { live.forEach(i => used.delete(i.id)); pool = live.length > 1 ? live.filter(i=>i.id!==previous) : live; }
      const sum = pool.reduce((n, i) => n + (i.weight ?? 1), 0);
      let r = rand() * sum, pickd = pool[pool.length - 1];
      for (const i of pool) { r -= i.weight ?? 1; if (r < 0) { pickd = i; break; } }
      previous=pickd.id; used.add(pickd.id);
      return pickd;
    },
    used: () => used.size,
  };
}

/** Watches the car's motion and says when to hold beats: a sharp turn, a hard stop, or pulling away again. */
export function createMotionWatch() {
  let lastHeading: number | null = null, lastAt = 0;
  return {
    /** heading in degrees, mph, hardStop from the world engine. Returns how long to hold from `at`, or 0. */
    fix(f: { heading: number | null; mph: number | null; at: number; hardStop?: boolean }): number {
      let hold = f.hardStop ? HOLD_MS.stop : 0;
      if (f.heading != null && (f.mph ?? 0) >= 5) {
        if (lastHeading != null && f.at - lastAt <= 4000) {
          const turn = Math.abs(((f.heading - lastHeading + 540) % 360) - 180);
          if (turn >= 35) hold = Math.max(hold, HOLD_MS.turn);   // a sharp bend or a turn at a junction
        }
        lastHeading = f.heading; lastAt = f.at;
      }
      return hold;
    },
    /** Parked to moving again (stop-and-go traffic, a junction). */
    moving: () => HOLD_MS.go,
  };
}

/** A simulated trip for the studio: which beat comes when, and the gaps between them. Beats take `length(category)` ms. */
export function simulate(o: { energy: Energy; minutes: number; rand: () => number; available?: readonly BeatCategory[];
  weights?: Partial<Record<BeatCategory, number>>; length?: (c: BeatCategory) => number }) {
  const len = o.length ?? ((c: BeatCategory) => ({ gag: 5000, shout: 9000, question: 25000, dare: 15000, reward: 8000 })[c]);
  const s = createScheduler({ energy: o.energy, now: 0, rand: o.rand, weights: o.weights, available: o.available });
  const out: { at: number; end: number; category: BeatCategory; golden: boolean; gap: number }[] = [];
  let lastEnd = 0;
  for (let t = 0; t < o.minutes * 60_000; t += 250) {
    const slot = s.due(t);
    if (!slot) continue;
    s.started(slot.category, t);
    const end = t + len(slot.category);
    out.push({ at: t, end, category: slot.category, golden: slot.golden, gap: t - lastEnd });
    s.ended(end); lastEnd = end; t = end;
  }
  const gaps = out.slice(1).map(b => b.gap);
  const count = (c: BeatCategory) => out.filter(b => b.category === c).length;
  return {
    beats: out,
    longestGap: gaps.length ? Math.max(...gaps) : 0,
    averageGap: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0,
    share: Object.fromEntries(CATEGORIES.map(c => [c, out.length ? count(c) / out.length : 0])) as Record<BeatCategory, number>,
  };
}
