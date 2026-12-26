// What families have already seen (src/engine/welcome): greetings in tiers, rules twice then a reminder, no repeats.
import { describe, expect, test } from 'vitest';
import { emptySeen, fullRules, heardRules, planWelcome, remindLine, replayIntro, resetSeen, tally, tierOf, toured, type Seen, type WelcomeLine } from '../../src/engine/welcome';

const DAY = 86_400_000, T0 = Date.parse('2026-12-01T10:00:00Z');
const L = (tier: WelcomeLine['tier'], n: number): WelcomeLine[] => Array.from({ length: n }, (_, i) => ({ id: `w_${tier}${i + 1}`, tier }));
const LINES = [...L('first', 2), ...L('howto', 2), ...L('newcomer', 3), ...L('short', 2), ...L('early', 3), ...L('tip', 5), ...L('returning', 3), ...L('regular', 4), ...L('last_stars', 2), ...L('last_cards', 2), ...L('last_places', 2)];
const mia = { id: 'mia1', spoken: true }, leo = { id: 'leo1', spoken: true }, zed = { id: 'zed1', spoken: false };
let r = 0; const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
const clips = (p: { steps: ({ clip: string } | { name: string })[] }) => p.steps.map(s => ('clip' in s ? s.clip : 'name:' + s.name));

function trips(seen: Seen, riders: { id: string; spoken?: boolean }[], n: number, from = T0, gap = DAY) {
  const out = [];
  for (let i = 0; i < n; i++) { const p = planWelcome(seen, riders, LINES, from + i * gap, rand); seen = p.seen; out.push(p); }
  return { seen, out };
}

describe('greeting tiers', () => {
  test('the first trip: the full introduction and how to play, once', () => {
    const p = planWelcome(emptySeen(), [mia, leo], LINES, T0, rand);
    expect(p.tier).toBe('first');
    expect(clips(p)[0]).toMatch(/^w_first/);
    expect(clips(p)[1]).toMatch(/^w_howto/);
    expect(p.seen.riders.mia1).toMatchObject({ trips: 1, lastTrip: '2026-12-01', intro: T0, howto: T0 });
    expect(planWelcome(p.seen, [mia, leo], LINES, T0 + DAY, rand).tier).toBe('early');
  });

  test('trips 2 to 5 are short, with one new tip each time; then a regular line by first name', () => {
    const { out } = trips(emptySeen(), [mia], 7);
    expect(out.map(p => p.tier)).toEqual(['first', 'early', 'early', 'early', 'early', 'regular', 'regular']);
    const tips = out.slice(1, 5).map(p => clips(p).find(c => c.startsWith('w_tip')));
    expect(tips).toEqual(['w_tip1', 'w_tip2', 'w_tip3', 'w_tip4']);   // a new one each time
    expect(clips(out[5])[0]).toBe('name:mia1');
    expect(clips(out[5])[1]).toMatch(/^w_regular/);
  });

  test('a regular greeting mentions something from last time', () => {
    let { seen } = trips(emptySeen(), [mia], 6);
    seen = tally(tally(seen, 'stars', 3), 'places');
    const p = planWelcome(seen, [mia], LINES, T0 + 7 * DAY, rand);
    expect(clips(p).some(c => c.startsWith('w_last_places'))).toBe(true);
    expect(p.seen.family.prev).toEqual({ stars: 3, places: 1 });
    expect(p.seen.family.cur).toEqual({});
    expect(clips(planWelcome(p.seen, [mia], LINES, T0 + 8 * DAY, rand)).some(c => c.startsWith('w_last'))).toBe(false);   // nothing happened since
  });

  test('back after 30 days or more: a short refresher', () => {
    const { seen } = trips(emptySeen(), [mia], 8);
    expect(tierOf(seen, [mia], T0 + 7 * DAY + 29 * DAY).tier).toBe('regular');
    const p = planWelcome(seen, [mia], LINES, T0 + 7 * DAY + 30 * DAY, rand);
    expect(p.tier).toBe('returning');
    expect(clips(p)[0]).toMatch(/^w_returning/);
    expect(clips(p)[1]).toMatch(/^w_short/);
  });

  test('a new rider gets their own welcome, without the long version for everyone', () => {
    const { seen } = trips(emptySeen(), [mia, leo], 3);
    const p = planWelcome(seen, [mia, leo, zed], LINES, T0 + 3 * DAY, rand);
    expect(p.tier).toBe('newcomer');
    expect(p.newcomers).toEqual(['zed1']);
    expect(clips(p).some(c => c.startsWith('w_first') || c.startsWith('w_howto'))).toBe(false);
    expect(clips(p).some(c => c.startsWith('w_newcomer'))).toBe(true);
    expect(clips(p)).not.toContain('name:zed1');   // no recorded name for Zed: nothing is said, never sent anywhere
    expect(p.seen.riders.zed1.intro).toBe(T0 + 3 * DAY);
    const q = planWelcome(seen, [mia, leo, { ...zed, spoken: true }], LINES, T0 + 3 * DAY, rand);
    expect(clips(q)[0]).toBe('name:zed1');
  });

  test('a car with nobody set up counts as the family', () => {
    const p = planWelcome(emptySeen(), [], LINES, T0, rand);
    expect(p.tier).toBe('first');
    expect(Object.keys(p.seen.riders)).toEqual(['family']);
    expect(planWelcome(p.seen, [], LINES, T0 + DAY, rand).tier).toBe('early');
  });

  test('no line plays twice in a row, in any tier', () => {
    const { out } = trips(emptySeen(), [mia], 40);
    const regular = out.filter(p => p.tier === 'regular').map(p => clips(p).find(c => c.startsWith('w_regular')));
    for (let i = 1; i < regular.length; i++) expect(regular[i]).not.toBe(regular[i - 1]);
    expect(new Set(regular).size).toBeGreaterThan(1);
  });

  test('"Replay the introduction" gives the full one next trip, keeping the trips; reset forgets everything', () => {
    const { seen } = trips(emptySeen(), [mia], 6);
    const again = replayIntro(seen);
    expect(again.riders.mia1.trips).toBe(6);
    expect(planWelcome(again, [mia], LINES, T0 + 7 * DAY, rand).tier).toBe('first');
    expect(resetSeen()).toEqual(emptySeen());
  });
});

describe('mini-game rules', () => {
  test('the first two times for every rider, then a one-line reminder that alternates', () => {
    let seen = emptySeen();
    expect(fullRules(seen, [mia, leo], 'dice')).toBe(true);
    seen = heardRules(heardRules(seen, [mia, leo], 'dice'), [mia, leo], 'dice');
    expect(fullRules(seen, [mia, leo], 'dice')).toBe(false);
    expect(fullRules(seen, [mia, leo, zed], 'dice')).toBe(true);   // Zed has never heard them
    expect(fullRules(seen, [mia], 'riddle')).toBe(true);           // per game
    expect([2, 3, 4].map(n => remindLine('dice', n))).toEqual(['mg_dice_remind1', 'mg_dice_remind2', 'mg_dice_remind1']);
  });

  test('tours are kept from the first time', () => {
    const s = toured(toured(emptySeen(), [mia], 'garage', 5), [mia], 'garage', 9);
    expect(s.riders.mia1.tours).toEqual({ garage: 5 });
  });
});

test('a quick guest ride greets once without marking the tutorial heard',()=>{
  const p=planWelcome(emptySeen(),[],LINES,T0,rand,true);
  expect(clips(p)).toEqual([expect.stringMatching(/^w_first/)]);
  expect(Object.values(p.seen.riders)[0].howto).toBeUndefined();
  expect(p.seen.family.last?.howto).toBeUndefined();
});
