// The Studio's Finances page: what Groo costs to run each month. Saved as the finances.costs setting (versions, notes
// and rollback like every setting). It is not public: the build and the game never read it.
// Each line is one price for one service over a span of months; a price change is a new line from the month it starts.
import { can } from './api';
import type { Ctx } from './catalog';
import { card, empty, h, stat, succeeded, table, toast } from './ui';

export const KEY = 'finances.costs';
export interface Cost { service: string; plan: string; monthly: number; from: string; to: string | null; note: string }
export interface Finances { currency: string; items: Cost[] }

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month as YYYY-MM, in local time. */
export const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** n months from YYYY-MM (n may be negative). */
export function addMonths(m: string, n: number) {
  const [y, mo] = m.split('-').map(Number);
  const i = y * 12 + (mo - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

/** The lines that are paid in month m. */
export const activeIn = (items: Cost[], m: string) => items.filter(c => c.from <= m && (c.to == null || c.to >= m));

/** What month m costs in all. */
export const monthTotal = (items: Cost[], m: string) => Math.round(activeIn(items, m).reduce((s, c) => s + c.monthly, 0) * 100) / 100;

export function financeProblems(f: Finances): string[] {
  const out: string[] = [];
  f.items.forEach((c, i) => {
    const n = `Line ${i + 1}`;
    if (!c.service.trim()) out.push(`${n}: name the service`);
    if (!(typeof c.monthly === 'number' && Number.isFinite(c.monthly) && c.monthly >= 0)) out.push(`${n}: the monthly price is a number, 0 or more`);
    if (!MONTH.test(c.from)) out.push(`${n}: "from" is a month like 2026-12`);
    if (c.to != null && (!MONTH.test(c.to) || c.to < c.from)) out.push(`${n}: "until" is empty or a month no earlier than "from"`);
  });
  return out;
}

const money = (n: number, cur = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n);

export async function financesPage(ctx: Ctx) {
  const entry = (await ctx.api.config()).find(c => c.key === KEY);
  if (!entry) return h('div', {}, card('Finances', empty('This database has no finances.costs setting yet. Apply the migration supabase/migrations/…_finances.sql.')));
  const manage = can(ctx.perms, 'config.manage');
  const f: Finances = structuredClone(entry.value as Finances);
  f.items ??= [];
  const out = h('div', {});

  const draw = () => {
    const now = monthOf(new Date()), next = addMonths(now, 1);
    const year = Array.from({ length: 12 }, (_, i) => addMonths(now, i));
    const stats = h('div', { class: 'stats' },
      stat('This month', money(monthTotal(f.items, now), f.currency), now),
      stat('Next month', money(monthTotal(f.items, next), f.currency), next),
      stat('Next 12 months', money(year.reduce((s, m) => s + monthTotal(f.items, m), 0), f.currency), `${year[0]} to ${year[11]}, if nothing changes`));

    const field = (c: Cost, k: keyof Cost, attrs: Record<string, string> = {}) => {
      if (!manage) return String(c[k] ?? '');
      const v = c[k];
      const width: Partial<Record<keyof Cost, string>> = { service: '8em', plan: '5em', monthly: '5em', from: '6em', to: '6em', note: '10em' };
      const input = h('input', { value: v == null ? '' : String(v), 'aria-label': k, style: `width:${width[k] ?? '8em'};min-width:0`, ...attrs });
      input.onchange = () => {
        const s = input.value.trim();
        if (k === 'monthly') c.monthly = Number(s);
        else if (k === 'to') c.to = s || null;
        else (c as any)[k] = s;
        draw();
      };
      return input;
    };
    const lines = table<Cost>([
      { label: 'Service', cell: c => field(c, 'service') },
      { label: 'Plan', cell: c => field(c, 'plan') },
      { label: 'Per month', cell: c => manage ? field(c, 'monthly', { type: 'number', min: '0', step: '0.01' }) : money(c.monthly, f.currency) },
      { label: 'From', cell: c => field(c, 'from', { placeholder: '2026-12' }) },
      { label: 'Until', cell: c => field(c, 'to', { placeholder: 'still paying' }) },
      { label: 'Note', cell: c => field(c, 'note') },
      ...(manage ? [{ label: '', cell: (c: Cost) => h('button', { class: 'quiet', onclick: () => { f.items.splice(f.items.indexOf(c), 1); draw(); } }, 'Remove') }] : []),
    ], f.items);

    const months = table<string>([
      { label: 'Month', cell: m => m },
      { label: 'Paying for', cell: m => activeIn(f.items, m).map(c => c.service).join(', ') || '—' },
      { label: 'Total', cell: m => money(monthTotal(f.items, m), f.currency) },
    ], year);

    const note = h('input', { placeholder: 'Why (kept in the history)', 'aria-label': 'Note', class: 'grow' });
    const save = h('button', { onclick: async () => {
      const bad = financeProblems(f);
      if (bad.length) { toast(bad[0], true); return; }
      if (note.value.trim().length < 5) { toast('Add a short note saying why', true); return; }
      if (await succeeded(() => ctx.api.setConfig(KEY, f, note.value.trim()), 'Saved')) note.value = '';
    } }, 'Save');
    const add = h('button', { class: 'quiet', onclick: () => { f.items.push({ service: '', plan: '', monthly: 0, from: now, to: null, note: '' }); draw(); } }, 'Add a cost');

    out.replaceChildren(
      h('p', { class: 'intro' }, 'What Groo costs to run, month by month. A price change is a new line from the month it starts, with "until" set on the old one. Only Studio staff see this page; the game never reads it.'),
      stats,
      card('Costs', f.items.length ? lines : empty('No costs yet.'),
        manage ? h('div', { class: 'toolbar' }, add, note, save) : h('p', { class: 'muted' }, 'You can see these costs but not change them.')),
      card('The next 12 months', months));
  };
  draw();
  return out;
}
