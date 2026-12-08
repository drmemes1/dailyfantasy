// Seeded randomness: the same seed gives the same choices, so a drive can be replayed exactly (?seed=…).
// fork(label) gives an independent stream, so one feature drawing more numbers never changes another feature's choices.
export interface Rng {
  readonly seed: number;
  next(): number;                          // 0 ≤ x < 1
  int(n: number): number;                  // 0 ≤ x < n
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  fork(label: string): Rng;
}

// FNV-1a, to turn a label or a typed seed into 32 bits.
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {   // mulberry32: small, fast and good enough for games
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return {
    seed: seed >>> 0,
    next,
    int,
    pick: items => items[int(items.length)],
    chance: p => next() < p,
    fork: label => createRng(hash(`${seed >>> 0}:${label}`)),
  };
}

/** A seed from the address (?seed=42 or ?seed=anything), or a fresh one. */
export function seedFrom(value: string | null | undefined): number {
  if (value == null || value === '') return (Math.random() * 4294967296) >>> 0;
  return /^\d+$/.test(value) ? Number(value) >>> 0 : hash(value);
}
