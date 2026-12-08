// How hard the next question is (Part A): no age groups, just a difficulty on every question and one family setting,
// "Questions: easier / mixed / harder". Juniper mixes difficulties, leaning easy, and never asks two hard ones in a row.
// The draw uses the seeded generator, so a drive can be replayed.
import type { Rng } from '../rng';

export const LEVELS = ['easier', 'mixed', 'harder'] as const;
export type Level = (typeof LEVELS)[number];
export type Difficulty = 'easy' | 'medium' | 'hard';
const ORDER: Difficulty[] = ['easy', 'medium', 'hard'];

/** The share of each difficulty for each setting. */
export const MIX: Record<Level, Record<Difficulty, number>> = {
  easier: { easy: 0.8, medium: 0.2, hard: 0 },
  mixed: { easy: 0.55, medium: 0.35, hard: 0.1 },
  harder: { easy: 0.3, medium: 0.45, hard: 0.25 },
};

export const levelOf = (v: unknown): Level => (LEVELS as readonly unknown[]).includes(v) ? v as Level : 'mixed';

/**
 * The difficulty of the next question. After a hard one, hard's share goes to medium. A difficulty with no questions
 * passes its share to the next easier one (hard to medium, medium to easy), so the fallback is never harder.
 */
export function nextDifficulty(rng: Rng, level: Level, have: Record<Difficulty, boolean>, last?: Difficulty | null): Difficulty {
  const w = { ...MIX[levelOf(level)] };
  if (last === 'hard') { w.medium += w.hard; w.hard = 0; }
  for (let i = ORDER.length - 1; i > 0; i--) { const d = ORDER[i]; if (!have[d]) { w[ORDER[i - 1]] += w[d]; w[d] = 0; } }
  if (!have.easy) {   // only harder questions exist: pass easy's share up instead
    for (let i = 0; i < ORDER.length - 1; i++) { const d = ORDER[i]; if (!have[d]) { w[ORDER[i + 1]] += w[d]; w[d] = 0; } }
  }
  const total = ORDER.reduce((n, d) => n + w[d], 0);
  if (total <= 0) return ORDER.find(d => have[d]) ?? 'easy';
  let x = rng.next() * total;
  for (const d of ORDER) { if ((x -= w[d]) < 0 && w[d] > 0) return d; }
  return ORDER.filter(d => w[d] > 0).pop()!;
}
