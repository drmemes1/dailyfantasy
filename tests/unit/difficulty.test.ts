// Knowledge coverage (Studio B3): how age bands read as difficulty, and which questions answer a draft request.
import { describe, expect, it } from 'vitest';
import { answers, DIFFICULTIES, fits } from '../../src/admin/difficulty';
import schema from '../../content/schema.json';

describe('difficulty', () => {
  it('reads the age bands as easy, medium and hard', () => {
    expect(fits(['4-6'], 'easy')).toBe(true);
    expect(fits(['4-6'], 'medium')).toBe(false);
    expect(fits(['7-10'], 'medium')).toBe(true);
    expect(fits(['grown-up'], 'hard')).toBe(true);
    expect(fits(['grown-up'], 'easy')).toBe(false);
  });

  it('counts a question for everyone, or with no ages, in every column', () => {
    for (const d of DIFFICULTIES) {
      expect(fits(['all'], d.id)).toBe(true);
      expect(fits([], d.id)).toBe(true);
      expect(fits(null, d.id)).toBe(true);
    }
  });

  it('covers every age band the content uses, and writes drafts with bands the game knows', () => {
    const bands = (schema.ages as string[]).filter(a => a !== 'all');
    for (const b of bands) expect(DIFFICULTIES.some(d => fits([b], d.id))).toBe(true);
    for (const d of DIFFICULTIES) for (const a of d.write) expect(schema.ages).toContain(a);
  });
});

describe('draft requests', () => {
  const req = { kind: 'trivia', difficulty: 'easy' as const, place_kind: 'bridge', category_id: null };
  const q = { kind: 'trivia', ages: ['4-6'], place_kinds: ['bridge'], category_id: 'engineering' };

  it('matches a question of the same kind, difficulty and place', () => {
    expect(answers(q, req)).toBe(true);
    expect(answers({ ...q, ages: ['all'] }, req)).toBe(true);
  });

  it('does not match another place, difficulty or kind', () => {
    expect(answers({ ...q, place_kinds: ['lake'] }, req)).toBe(false);
    expect(answers({ ...q, place_kinds: [] }, req)).toBe(false);
    expect(answers({ ...q, ages: ['7-10'] }, req)).toBe(false);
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
