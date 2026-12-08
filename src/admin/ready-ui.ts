// Readiness in the Studio's pages: the "Ready" pill on every list, the list of problems in each editor, and the
// overview on the Publishing page. The rules themselves are in readiness.ts.
import type { AdminApi, CatalogTable, Row } from './api';
import { problems, verdict } from './readiness';
import type { Context, Kind, Problem } from './readiness';
import { attempt, h } from './ui';

export const KINDS: Kind[] = ['questions', 'collectibles', 'vehicles', 'expeditions'];
export const isKind = (t: CatalogTable): t is Kind => (KINDS as string[]).includes(t);
const LABEL = { ready: 'Ready', blocks: 'Blocked', missing: 'Unfinished', note: 'Ready, with a note' } as const;

/** What the rules need to know besides each row: this deployment's recordings, published categories, what's linked. */
export async function readinessContext(api: AdminApi, kinds: Kind[]): Promise<Context> {
  const ctx: Context = {};
  if (kinds.includes('questions')) {
    const b = await fetch('/content/bundle.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (b?.items) ctx.recorded = new Map((b.items as any[]).filter(i => i.type === 'trivia').map(i => [i.id, { ask: (i.text ?? '').trim(), say: (i.fact ?? '').trim() }]));
  }
  if (kinds.includes('collectibles')) {
    const cats = await attempt(() => api.list('collectible_categories'));
    if (cats) ctx.publishedCategories = new Set(cats.filter(c => c.status === 'published').map(c => c.id));
  }
  if (kinds.includes('expeditions')) {
    const [cs, qs] = await Promise.all([attempt(() => api.list('collectibles', { limit: 5000 })), attempt(() => api.list('questions', { limit: 5000 }))]);
    if (cs && qs) {
      ctx.linked = new Map();
      for (const r of [...cs, ...qs]) if (r.expedition_id) ctx.linked.set(r.expedition_id, (ctx.linked.get(r.expedition_id) ?? 0) + 1);
    }
  }
  return ctx;
}

export function readyPill(list: Problem[]) {
  const v = verdict(list);
  return h('span', { class: `pill r-${v}`, title: list.map(p => p.what).join('\n') || 'Nothing missing' }, LABEL[v]);
}

export function problemList(list: Problem[]) {
  if (!list.length) return h('p', { class: 'ready-ok' }, 'Ready: nothing missing.');
  const order = { blocks: 0, missing: 1, note: 2 };
  return h('ul', { class: 'problems' }, ...[...list].sort((a, b) => order[a.level] - order[b.level])
    .map(p => h('li', { class: `p-${p.level}` }, h('span', { class: 'lvl' }, p.level === 'blocks' ? 'Blocks' : p.level === 'missing' ? 'Missing' : 'Note'), ' ', p.what)));
}

export { problems };
export type { Row };
