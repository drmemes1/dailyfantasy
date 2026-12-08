// The question mix (Part A): leans easy, follows the family setting, never two hard ones in a row, replayable.
import { describe, expect, test } from 'vitest';
import { MIX, LEVELS, levelOf, nextDifficulty, type Difficulty } from '../../src/engine/questions/mix';
import { createRng } from '../../src/engine/rng';

const all = { easy: true, medium: true, hard: true };
const draw = (level: Parameters<typeof nextDifficulty>[1], n = 4000, have = all, seed = 1) => {
  const rng = createRng(seed), c: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 }; let last: Difficulty | null = null;
  const seq: Difficulty[] = [];
  for (let i = 0; i < n; i++) { last = nextDifficulty(rng, level, have, last); c[last]++; seq.push(last); }
  return { c, seq };
};

describe('the question mix', () => {
  test('each setting adds up to one', () => LEVELS.forEach(l => expect(Object.values(MIX[l]).reduce((a, b) => a + b, 0)).toBeCloseTo(1)));
  test('mixed leans easy', () => { const { c } = draw('mixed'); expect(c.easy).toBeGreaterThan(c.medium); expect(c.medium).toBeGreaterThan(c.hard); });
  test('easier never asks a hard one', () => expect(draw('easier').c.hard).toBe(0));
  test('harder asks more hard ones than mixed', () => expect(draw('harder').c.hard).toBeGreaterThan(draw('mixed').c.hard));
  test('never two hard ones in a row', () => { const { seq } = draw('harder'); expect(seq.some((d, i) => d === 'hard' && seq[i - 1] === 'hard')).toBe(false); });
  test('a missing difficulty falls back to an easier one', () => {
    const { c } = draw('harder', 2000, { easy: true, medium: true, hard: false }); expect(c.hard).toBe(0);
    expect(draw('harder', 500, { easy: true, medium: false, hard: false }).c.easy).toBe(500);
  });
  test('only hard questions: still asks one', () => expect(draw('easier', 10, { easy: false, medium: false, hard: true }).c.hard).toBe(10));
  test('the same seed gives the same questions', () => expect(draw('mixed', 50, all, 7).seq).toEqual(draw('mixed', 50, all, 7).seq));
  test('an unknown setting means mixed', () => { expect(levelOf('silly')).toBe('mixed'); expect(levelOf('harder')).toBe('harder'); });
});
