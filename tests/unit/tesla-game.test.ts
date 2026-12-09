// The game's Tesla layer: gear unlocks only on a clear 'P', and arrival moments come from minutes alone, once each.
import { describe, expect, test } from 'vitest';
import { arrivals, parkedByGear, startArrivals } from '../../src/tesla';

describe('parkedByGear', () => {
  test("only 'P' counts as parked; anything else, no answer or a failure does not", async () => {
    expect(await parkedByGear({ gear: async () => 'P' })).toBe(true);
    for (const g of ['D', 'R', 'N', null] as const) expect(await parkedByGear({ gear: async () => g })).toBe(false);
    expect(await parkedByGear({ gear: async () => { throw new Error('x'); } })).toBe(false);
  });
});

describe('arrival moments', () => {
  test('a 40-minute trip: halfway at 20, ten minutes to go, almost there; each once', () => {
    const a = arrivals(), said: string[] = [];
    for (const m of [40, 37, 31, 25, 20, 19, 15, 10, 9, 6, 4, 3, 1]) { const x = a.feed(m); if (x) said.push(x); }
    expect(said).toEqual(['arrive_half', 'arrive_ten', 'arrive_almost']);
  });
  test('a short trip gets only what fits, and nothing straight away', () => {
    const a = arrivals(), said: string[] = [];
    for (const m of [12, 9, 6, 4, 2]) { const x = a.feed(m); if (x) said.push(x); }
    expect(said).toEqual(['arrive_almost']);
  });
  test('reading late: a later moment uses up the earlier ones', () => {
    const a = arrivals();
    a.feed(45); expect(a.feed(8)).toBe('arrive_ten'); expect(a.feed(7)).toBeNull(); expect(a.feed(3)).toBe('arrive_almost');
  });
  test('no route, or a new longer one, starts again', () => {
    const a = arrivals();
    expect(a.feed(null)).toBeNull(); a.feed(30); expect(a.feed(14)).toBe('arrive_half');
    a.feed(60); expect(a.feed(29)).toBe('arrive_half');
  });
});

describe('startArrivals', () => {
  test('one encounter module, speaks the line, and asks for the route only while driving', async () => {
    const mods: any[] = [], spoken: string[] = [], played: string[] = [];
    let driving = false, asked = 0, minutes = 40;
    const route = async () => { asked++; return { destination: 'secret', minutes, miles: 20, trafficMinutes: 0, lat: 1, lon: 2 }; };
    const h = startArrivals({ car: { route }, encounters: { register: (m: any) => mods.push(m) } as any, driving: () => driving,
      say: t => spoken.push(t), clip: async id => { played.push(id); }, line: id => 'line ' + id, everyMs: 1e9 });
    await h.look(); expect(asked).toBe(0);
    driving = true; await h.look(); minutes = 18; await h.look();
    expect(mods).toHaveLength(1); expect(mods[0].kind).toBe('arrival');
    const m = mods[0].check(0); expect(m).toBe('arrive_half');
    await mods[0].run(m);
    expect(spoken).toEqual(['line arrive_half']); expect(played).toEqual(['arrive_half']);
    expect(mods[0].check(0)).toBeNull();
    expect(JSON.stringify(spoken)).not.toContain('secret');   // the destination's name is never said
    h.stop();
  });
});
