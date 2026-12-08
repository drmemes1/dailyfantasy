// Which difficulty the next question is (Part A). There are no age groups: every question is easy, medium or hard,
// and Juniper mixes them, leaning easy, so the youngest rider always gets a fair share. The grown-ups' setting
// "Questions: easier / mixed / harder" moves the lean. Randomness comes from the seeded generator, so a drive replays.
import type { Rng } from '../rng';

export const LEVELS = ['easier', 'mixed', 'harder'] as const;
export type Level = (typeof LEVELS)[number];
export type Difficulty = 'easy' | 'medium' | 'hard';

/** How often each difficulty comes up, per setting. Every setting still leans easy or stays gentle. */
export const MIX: Record<Level, Record<Difficulty, number>> = {
  easier: { easy: 0.8, medium: 0.2, hard: 0 },
  mixed: { easy: 0.55, medium: 0.35, hard: 0.1 },
  harder: { easy: 0.3, medium: 0.45, hard: 0.25 },
};

export const levelOf = (v: unknown): Level => (LEVELS as readonly unknown[]).includes(v) ? v as Level : 'mixed';

/**
 * The difficulty for the next question. `have` says which difficulties still have questions; a missing one passes its
 * share to the next easier one (hard to medium, medium to easy), so the mix never goes harder than asked.
 * Two in a row never both come out hard.
 */
export function nextDifficulty(rng: Rng, level: Level, have: Record<Difficulty, boolean>, last?: Difficulty | null): Difficulty {
  const w = { ...MIX[levelOf(level)] };
  if (last === 'hard') { w.medium += w.hard; w.hard = 0; }
  if (!have.hard) { w.medium += w.hard; w.hard = 0; }
  if (!have.medium) { w.easy += w.medium; w.medium = 0; }
  if (!have.easy) { w.medium += w.easy; w.easy = 0; }
  if (!have.medium && !have.easy) return 'hard';
  const total = w.easy + w.medium + w.hard, x = rng.next() * total;
  return x < w.easy ? 'easy' : x < w.easy + w.medium ? 'medium' : 'hard';
}
