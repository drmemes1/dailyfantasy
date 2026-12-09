import { describe, it, expect } from 'vitest';
import { createScheduler, createDeck, createMotionWatch, simulate, GAPS, HOLD_MS, type Energy } from '../../src/engine/beats/scheduler';
import { createRng } from '../../src/engine/rng';

const rand = (seed = 7) => createRng(seed).next;

describe('beat scheduler', () => {
  it('waits the gap from the end of one beat to the start of the next', () => {
    const s = createScheduler({ energy: 'lively', now: 0, rand: rand() });
    let t = 0; while (!s.due(t)) t += 100;
    expect(t).toBeGreaterThanOrEqual(GAPS.lively[0] * 500);   // the first gap is half
    s.started(s.due(t)!.category, t);
    expect(s.due(t + 999_999)).toBeNull();   // nothing while a beat runs, however long it takes
    s.ended(100_000);
    expect(s.due(100_000 + GAPS.lively[0] * 1000 - 1)).toBeNull();
    expect(s.due(100_000 + GAPS.lively[1] * 1000)).not.toBeNull();
  });

  it('keeps every energy inside its gaps', () => {
    for (const e of ['calm', 'lively', 'nonstop'] as Energy[]) {
      const r = simulate({ energy: e, minutes: 20, rand: rand(3) });
      for (const b of r.beats.slice(1)) {
        expect(b.gap).toBeGreaterThanOrEqual(GAPS[e][0] * 1000);
        expect(b.gap).toBeLessThanOrEqual(GAPS[e][1] * 1000 + 250);
      }
    }
  });

  it('never repeats a category twice in a row, and asks a question about one beat in four or five', () => {
    const r = simulate({ energy: 'lively', minutes: 120, rand: rand(11) });
    for (let i = 1; i < r.beats.length; i++) expect(r.beats[i].category).not.toBe(r.beats[i - 1].category);
    expect(r.share.question).toBeGreaterThan(0.13);
    expect(r.share.question).toBeLessThan(0.3);
    expect(r.longestGap).toBeLessThanOrEqual(25_250);
  });

  it('keeps the question share when only gags have content yet, and never two questions in a row', () => {
    const r = simulate({ energy: 'nonstop', minutes: 120, rand: rand(5), available: ['gag', 'question'] });
    expect(new Set(r.beats.map(b => b.category))).toEqual(new Set(['gag', 'question']));
    for (let i = 1; i < r.beats.length; i++) expect(r.beats[i].category === 'question' && r.beats[i - 1].category === 'question').toBe(false);
    expect(r.share.question).toBeGreaterThan(0.13);
    expect(r.share.question).toBeLessThan(0.27);
  });

  it('only questions: they still come, one after another', () => {
    expect(simulate({ energy: 'nonstop', minutes: 5, rand: rand(), available: ['question'] }).beats.length).toBeGreaterThan(3);
  });

  it('a single category still plays, and none plays nothing', () => {
    expect(simulate({ energy: 'nonstop', minutes: 5, rand: rand(), available: ['gag'] }).beats.length).toBeGreaterThan(5);
    expect(simulate({ energy: 'nonstop', minutes: 5, rand: rand(), available: [] }).beats.length).toBe(0);
  });

  it('a weight of zero switches a category off', () => {
    const r = simulate({ energy: 'lively', minutes: 30, rand: rand(), weights: { shout: 0 } });
    expect(r.beats.some(b => b.category === 'shout')).toBe(false);
  });

  it('gives one golden beat a trip, after five minutes, never a question', () => {
    const r = simulate({ energy: 'lively', minutes: 30, rand: rand(9) });
    const g = r.beats.filter(b => b.golden);
    expect(g.length).toBe(1);
    expect(g[0].at).toBeGreaterThanOrEqual(5 * 60_000);
    expect(g[0].category).not.toBe('question');
  });

  it('the same seed gives the same trip', () => {
    const a = simulate({ energy: 'calm', minutes: 20, rand: rand(42) }), b = simulate({ energy: 'calm', minutes: 20, rand: rand(42) });
    expect(a.beats).toEqual(b.beats);
  });

  it('a hold delays the next beat and never brings it sooner', () => {
    const s = createScheduler({ energy: 'nonstop', now: 0, rand: rand() });
    const first = s.nextAt();
    s.hold(first + 6000);
    expect(s.due(first + 100)).toBeNull();
    expect(s.due(first + 6000)).not.toBeNull();
    s.hold(10);   // an older, shorter hold changes nothing
    expect(s.nextAt()).toBe(first + 6000);
  });

  it('a due slot does not change its mind until a beat starts', () => {
    const s = createScheduler({ energy: 'nonstop', now: 0, rand: rand() });
    const t = s.nextAt();
    const a = s.due(t), b = s.due(t + 5000);
    expect(b).toBe(a);
  });

  it('something else talking (I spy) restarts the gap without counting as a category', () => {
    const s = createScheduler({ energy: 'lively', now: 0, rand: rand() });
    s.started(null, 1000); s.ended(2000);
    expect(s.due(2000 + GAPS.lively[0] * 1000 - 1)).toBeNull();
  });
});

describe('deck', () => {
  it('no repeats until every item has had a turn', () => {
    const d = createDeck(rand());
    const items = Array.from({ length: 10 }, (_, i) => ({ id: 'g' + i }));
    const seen = new Set(Array.from({ length: 10 }, () => d.draw(items)!.id));
    expect(seen.size).toBe(10);
    expect(d.draw(items)).not.toBeNull();   // then starts again
  });
  it('skips items with weight 0 (switched off in the studio)', () => {
    const d = createDeck(rand());
    const items = [{ id: 'a', weight: 0 }, { id: 'b', weight: 1 }];
    for (let i = 0; i < 5; i++) expect(d.draw(items)!.id).toBe('b');
    expect(d.draw([{ id: 'x', weight: 0 }])).toBeNull();
  });
});

describe('motion watch', () => {
  it('holds after a sharp turn, a hard stop, and pulling away', () => {
    const m = createMotionWatch();
    expect(m.fix({ heading: 90, mph: 25, at: 0 })).toBe(0);
    expect(m.fix({ heading: 95, mph: 25, at: 1000 })).toBe(0);   // a gentle bend
    expect(m.fix({ heading: 180, mph: 20, at: 2000 })).toBe(HOLD_MS.turn);
    expect(m.fix({ heading: 180, mph: 0, at: 3000, hardStop: true })).toBe(HOLD_MS.stop);
    expect(m.moving()).toBe(HOLD_MS.go);
  });
  it('ignores heading changes while crawling (GPS heading is noise when slow)', () => {
    const m = createMotionWatch();
    m.fix({ heading: 0, mph: 30, at: 0 });
    expect(m.fix({ heading: 170, mph: 2, at: 1000 })).toBe(0);
  });
});



describe('pacing from the Studio (gapsFrom)', () => {
  it('uses the Studio pairs, and the defaults for anything out of range (5 to 600 s, shortest first)', async () => {
    const { gapsFrom, GAPS } = await import('../../src/engine/beats/scheduler');
    expect(gapsFrom(undefined)).toEqual(GAPS);
    expect(GAPS.lively).toEqual([15, 25]);
    expect(gapsFrom({ lively: [5, 10], calm: [4, 60], nonstop: [20, 10] })).toEqual({ ...GAPS, lively: [5, 10] });
  });
  it('a scheduler with Studio gaps keeps inside them', async () => {
    const { createScheduler } = await import('../../src/engine/beats/scheduler');
    let r = 0; const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const s = createScheduler({ energy: 'lively', now: 0, rand, gaps: { calm: [40, 60], lively: [5, 6], nonstop: [8, 15] } });
    let t = 0, last = 0;
    for (let i = 0; i < 20; i++) { while (!s.due(t)) t += 100; const slot = s.due(t)!; s.started(slot.category, t); if (i) expect(t - last).toBeLessThanOrEqual(6100); s.ended(t); last = t; }
  });
});
