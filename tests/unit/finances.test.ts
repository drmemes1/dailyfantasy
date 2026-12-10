// The Studio's Finances page: month totals and the checks on a cost line.
import { describe, expect, it } from 'vitest';
import { activeIn, addMonths, financeProblems, monthTotal, type Cost } from '../../src/admin/finances';

const items: Cost[] = [
  { service: 'Vercel', plan: 'Pro', monthly: 20, from: '2026-12', to: null, note: '' },
  { service: 'ElevenLabs', plan: '', monthly: 1, from: '2026-12', to: '2026-12', note: '' },
  { service: 'ElevenLabs', plan: '', monthly: 6, from: '2027-01', to: null, note: '' },
];

describe('finances', () => {
  it('adds months across a year', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-05', 12)).toBe('2027-05');
  });
  it('totals each month from the lines paid in it', () => {
    expect(monthTotal(items, '2026-11')).toBe(0);
    expect(monthTotal(items, '2026-12')).toBe(21);
    expect(monthTotal(items, '2027-01')).toBe(26);
    expect(activeIn(items, '2027-06').map(c => c.monthly)).toEqual([20, 6]);
  });
  it('checks each line', () => {
    expect(financeProblems({ currency: 'USD', items })).toEqual([]);
    const bad = financeProblems({ currency: 'USD', items: [{ service: '', plan: '', monthly: -1, from: '2026-13', to: '2026-01', note: '' }] });
    expect(bad).toHaveLength(4);
  });
});
