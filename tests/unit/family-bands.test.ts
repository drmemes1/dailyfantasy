// Part A: a rider is an Explorer or a Grown-up. Riders saved as 7-10 become explorers; unknown counts as an explorer
// (a child, for the privacy gate). "Not riding today" keeps someone from being asked.
import { describe, expect, test, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';

let Family: { clean: (r: unknown, i?: number) => { band: string; away: boolean }; useTemporary: (l: unknown[]) => void; eligible: () => { name: string }[]; kids: () => unknown[] };
beforeAll(() => {
  const src = readFileSync(new URL('../../family.js', import.meta.url), 'utf8');
  Family = new Function('globalThis', src + '\nreturn Family;')({ GrooEngine: { saved: { get: () => ({}), set() {}, remove() {} } } });
});

describe('riders: Explorer or Grown-up', () => {
  test.each([['4-6', '4-6'], ['7-10', '4-6'], ['grown-up', 'grown-up'], [undefined, '4-6'], ['silly', '4-6']])('%s is kept as %s', (band, want) =>
    expect(Family.clean({ name: 'Sam', band }).band).toBe(want));
  test('not riding today: never asked', () => {
    Family.useTemporary([Family.clean({ id: 'a', name: 'Mia' }), { ...Family.clean({ id: 'b', name: 'Leo' }), away: true }]);
    expect(Family.eligible().map(r => r.name)).toEqual(['Mia']);
  });
  test('"riding today" is kept with the rider', () => expect(Family.clean({ name: 'Leo', away: true }).away).toBe(true));
});
