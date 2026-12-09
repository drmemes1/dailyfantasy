// The review queue's rules, on the 15 real drafts the nightly task left in review (src/admin/demo-drafts.json).
import { describe, expect, test } from 'vitest';
import DRAFTS from '../../src/admin/demo-drafts.json';
import { accepted, approve, groups, levelClash, levelOfDifficulty, reject, runOf, sendBack, waiting, withLevel } from '../../src/admin/review-core';

const Q = DRAFTS.questions;

describe('the nightly drafts', () => {
  test('are the 15 the database holds, all in review, AI-written, from one run', () => {
    expect(Q).toHaveLength(15);
    expect(new Set(Q.map(q => q.status))).toEqual(new Set(['review']));
    expect(new Set(Q.map(q => q.origin))).toEqual(new Set(['ai']));
    expect(groups(Q)).toEqual([expect.objectContaining({ id: 'run-2026-12-09', rows: expect.any(Array) })]);
    expect(groups(Q)[0].rows).toHaveLength(15);
  });
  test('all wait for the AI review, and nothing else blocks them', () => {
    for (const q of Q) {
      const w = waiting(q);
      expect(w.ai).toBe(true);
      expect(w.problems.filter(p => p.level === 'blocks')).toEqual([]);
    }
  });
  test('14 of 15 say level medium while the writer meant easy or hard: the queue flags them', () => {
    const clashes = Q.filter(q => levelClash(q));
    expect(clashes).toHaveLength(14);
    expect(levelClash(Q.find(q => q.id === 't-4f95538f')!)).toBe('easy');      // two plus three
    expect(levelClash(Q.find(q => q.id === 't-c22f3860')!)).toBeNull();        // the ferry: difficulty 2, medium
    expect(levelOfDifficulty(7)).toBeNull();
  });
});

describe('deciding', () => {
  const kite = Q.find(q => q.id === 't-0b1fb6a0')!;
  test('picking a level keeps the difficulty in step', () => {
    const q = withLevel(kite, 'easy');
    expect([q.level, q.difficulty]).toEqual(['easy', 1]);
    expect(levelClash(q)).toBeNull();
  });
  test('approving adds your review; without the AI review it waits as approved, never published', () => {
    const q = approve(kite, '2026-12-09');
    expect(q.reviewed).toEqual(['human 2026-12-09']);
    expect(q.status).toBe('approved');
    expect(approve(q, '2026-12-10').reviewed).toEqual(['human 2026-12-10']);
  });
  test('with the AI review in, approving publishes it, unless you may not publish', () => {
    const passed = { ...kite, reviewed: ['ai 2026-12-09'] };
    expect(approve(passed, '2026-12-09').status).toBe('published');
    expect(approve(passed, '2026-12-09', false).status).toBe('approved');
  });
  test('send back and reject keep the reason in the tags, one at a time, and never delete', () => {
    const back = sendBack(kite, 'Check the fact');
    expect(back.status).toBe('draft');
    expect(back.tags).toEqual(['nightly', 'run-2026-12-09', 'back: Check the fact']);
    const gone = reject(back, 'Duplicate');
    expect(gone.status).toBe('archived');
    expect(gone.tags).toEqual(['nightly', 'run-2026-12-09', 'rejected: Duplicate']);
    expect(runOf(gone)).toBe('run-2026-12-09');
  });
  test('also accepted: trimmed, lower case, no repeats, never the answer itself', () => {
    expect(accepted([' Kite', 'kite', 'KYTE', '', 'a kite'], 'A kite')).toEqual(['kite', 'kyte']);
  });
});
