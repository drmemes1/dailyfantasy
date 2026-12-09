// Library levels (Studio Library, stage 1): level replaced age bands; which questions answer a draft request.
import { describe, expect, it } from 'vitest';
import { answers, DIFFICULTIES, fits, LEVELS } from '../../src/admin/difficulty';

describe('levels', () => {
  it('are easy, medium and hard', () => {
    expect(LEVELS).toEqual(['easy', 'medium', 'hard']);
    expect(fits('easy', 'easy')).toBe(true);
    expect(fits('easy', 'medium')).toBe(false);
  });

  it('count an item with no level (for everyone) at every level', () => {
    for (const d of DIFFICULTIES) {
      expect(fits(null, d.id)).toBe(true);
      expect(fits(undefined, d.id)).toBe(true);
    }
  });
});

describe('draft requests', () => {
  const req = { kind: 'trivia', difficulty: 'easy' as const, place_kind: 'bridge', category_id: null };
  const q = { kind: 'trivia', level: 'easy', place_kinds: ['bridge'], category_id: 'engineering' };

  it('matches a question of the same kind, level and place', () => {
    expect(answers(q, req)).toBe(true);
  });

  it('does not match another place, level or kind', () => {
    expect(answers({ ...q, place_kinds: ['lake'] }, req)).toBe(false);
    expect(answers({ ...q, place_kinds: [] }, req)).toBe(false);
    expect(answers({ ...q, level: 'medium' }, req)).toBe(false);
    expect(answers({ ...q, kind: 'riddle' }, req)).toBe(false);
  });

  it('treats no place as anywhere, and no category as any', () => {
    const anywhere = { ...req, place_kind: null };
    expect(answers({ ...q, place_kinds: [] }, anywhere)).toBe(true);
    expect(answers(q, anywhere)).toBe(false);
    expect(answers(q, { ...req, category_id: 'engineering' })).toBe(true);
    expect(answers(q, { ...req, category_id: 'animals' })).toBe(false);
  });
});
