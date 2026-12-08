import { describe, expect, test } from 'vitest';
import { createRng } from '../../src/engine/rng';
import { MIX, levelOf, nextDifficulty, type Difficulty, type Level } from '../../src/engine/questions/mix';

const all = { easy: true, medium: true, hard: true };
function count(level: Level, have = all, n = 4000) {
  const rng = createRng(7), c: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
  let last: Difficulty | null = null;
  for (let i = 0; i < n; i++) { last = nextDifficulty(rng, level, have, last); c[last]++; }
  return { easy: c.easy / n, medium: c.medium / n, hard: c.hard / n };
}

describe('the question mix', () => {
  test('every setting adds up to one', () => {
    for (const w of Object.values(MIX)) expect(w.easy + w.medium + w.hard).toBeCloseTo(1);
  });
  test('mixed leans easy', () => {
    const c = count('mixed');
    expect(c.easy).toBeGreaterThan(c.medium);
    expect(c.medium).toBeGreaterThan(c.hard);
    expect(c.hard).toBeGreaterThan(0);
  });
  test('easier never asks a hard question', () => expect(count('easier').hard).toBe(0));
  test('harder asks more hard and fewer easy than mixed', () => {
    const m = count('mixed'), h = count('harder');
    expect(h.hard).toBeGreaterThan(m.hard);
    expect(h.easy).toBeLessThan(m.easy);
  });
  test('never two hard questions in a row', () => {
    const rng = createRng(3);
    let last: Difficulty | null = null;
    for (let i = 0; i < 2000; i++) {
      const d = nextDifficulty(rng, 'harder', all, last);
      expect(last === 'hard' && d === 'hard').toBe(false);
      last = d;
    }
  });
  test('a missing difficulty passes its share to the easier one, never harder', () => {
    const c = count('easier', { easy: false, medium: true, hard: true });
    expect(c.medium).toBe(1);
    const m = count('mixed', { easy: true, medium: true, hard: false });
    expect(m.hard).toBe(0);
  });
  test('the same seed gives the same questions', () => {
    const run = () => { const r = createRng(42); return Array.from({ length: 50 }, () => nextDifficulty(r, 'mixed', all)); };
    expect(run()).toEqual(run());
  });
  test('an unknown saved setting means mixed', () => {
    expect(levelOf('harder')).toBe('harder');
    expect(levelOf('grown-up')).toBe('mixed');
    expect(levelOf(null)).toBe('mixed');
  });
});
