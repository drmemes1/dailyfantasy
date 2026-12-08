// Knowledge (Studio step B3): where Groo has something to ask, by place, category or encounter type and by
// difficulty, and draft requests for the gaps. A request is a note for a writer (and, once the owner approves an AI
// provider, for AI drafts, which arrive as origin "ai" in review and need a human review before they can be published).
// Nothing on this page publishes anything.
import { can } from './api';
import type { Difficulty, DraftAsk, DraftRequest, Row } from './api';
import type { Ctx } from './catalog';
import { catalogPage, editItem } from './catalog';
import { attempt, card, empty, h, modal, pill, succeeded, table, toast, when } from './ui';
import SCHEMA from '../../content/schema.json';
import { answers, DIFFICULTIES, fits } from './difficulty';

const COMING = ['draft', 'review', 'approved'];
const THIN = 3;   // fewer than this and families hear repeats

const worldFile = (): Promise<any> => fetch('/world.json').then(r => r.ok ? r.json() : null).catch(() => null);
const bundleFile = (): Promise<any> => fetch('/content/bundle.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);

type Dim = 'place' | 'category' | 'encounter';
type Line = { key: string; title: Node | string; sub?: string; place?: string | null; category?: string | null; questions: boolean; items: Row[]; planned?: boolean };

function describe(r: Pick<DraftRequest, 'kind' | 'difficulty' | 'place_kind' | 'category_id'>) {
  const d = DIFFICULTIES.find(x => x.id === r.difficulty)!;
  return `${d.label} ${r.kind === 'trivia' ? 'questions' : r.kind}${r.place_kind ? ` at a ${r.place_kind}` : ' for anywhere'}${r.category_id ? `, about ${r.category_id}` : ''}`;
}

function askModal(ctx: Ctx, preset: Partial<DraftAsk>, places: string[], categories: string[], after: () => void) {
  const sel = (name: string, label: string, opts: Array<[string, string]>, v: string) =>
    [h('label', { for: `r-${name}` }, label), h('select', { id: `r-${name}`, name }, ...opts.map(([val, text]) => h('option', { value: val, selected: val === v }, text)))];
  const wanted = h('input', { id: 'r-wanted', type: 'number', min: '1', max: '20', value: String(preset.wanted ?? 3) });
  const note = h('textarea', { id: 'r-note', rows: 2, maxlength: '300', placeholder: 'What would make these good: a theme, a voice, things to avoid' });
  const el = h('div', { class: 'form' },
    ...sel('difficulty', 'Difficulty', DIFFICULTIES.map(d => [d.id, `${d.label} (ages ${d.write.join(', ')})`]), preset.difficulty ?? 'easy'),
    ...sel('place', 'Place', [['', 'Anywhere'], ...places.map(p => [p, p] as [string, string])], preset.place_kind ?? ''),
    ...sel('category', 'Category', [['', 'Any'], ...categories.map(c => [c, c] as [string, string])], preset.category_id ?? ''),
    h('label', { for: 'r-wanted' }, 'How many'), wanted,
    h('label', { for: 'r-note' }, 'Note for the writer', h('small', {}, 'Optional. Never a child\'s name or anything about a family')), note);
  modal('Ask for drafts', h('div', {},
    h('p', { class: 'muted' }, 'This adds a request to Knowledge › Requests. Writers draft from it; every draft still goes through review before it can be published.'), el), [
    { label: 'Cancel' },
    { label: 'Ask', primary: true, run: async () => {
      const v = (n: string) => (el.querySelector(`[name="${n}"]`) as HTMLSelectElement).value;
      const ask: DraftAsk = { kind: preset.kind ?? 'trivia', difficulty: v('difficulty') as Difficulty, place_kind: v('place') || null,
        category_id: v('category') || null, wanted: Number(wanted.value), note: note.value };
      if (!(ask.wanted >= 1 && ask.wanted <= 20)) { toast('Ask for between 1 and 20', true); return false; }
      if (!await attempt(() => ctx.api.requestDrafts(ask), 'Asked')) return false;
      after();
    } },
  ]);
}

export async function coverage(ctx: Ctx, dim: Dim, rerender: () => void) {
  const [w, qs, cats, reqs, bundle] = await Promise.all([worldFile(), ctx.api.list('questions', { limit: 5000 }),
    attempt(() => ctx.api.list('question_categories')), attempt(() => ctx.api.draftRequests()), dim === 'encounter' ? bundleFile() : null]);
  const mapKinds: Record<string, { name: string }> = w?.places ?? {};
  const places = [...new Set([...Object.keys(mapKinds), ...qs.flatMap(q => q.place_kinds ?? [])])]
    .sort((a, b) => (a in mapKinds ? 0 : 1) - (b in mapKinds ? 0 : 1) || a.localeCompare(b));
  const categories = (cats ?? []).filter(c => c.status !== 'archived').map(c => c.id as string);
  const open = (reqs ?? []).filter(r => r.status === 'open');
  const trivia = qs.filter(q => (q.kind ?? 'trivia') === 'trivia');
  const editable = can(ctx.perms, 'content.edit');

  let lines: Line[];
  if (dim === 'place') {
    lines = [...places.map(k => ({ key: k, title: h('code', {}, k), sub: mapKinds[k]?.name ?? 'the map can\'t find this yet', place: k, questions: true,
      items: trivia.filter(q => (q.place_kinds ?? []).includes(k)) })),
      { key: '', title: 'Anywhere', sub: 'questions with no place', place: null, questions: true, items: trivia.filter(q => !(q.place_kinds ?? []).length) }];
  } else if (dim === 'category') {
    lines = [...categories.map(c => ({ key: c, title: h('code', {}, c), sub: cats!.find(x => x.id === c)?.name, category: c, questions: true,
      items: trivia.filter(q => q.category_id === c) })),
      { key: '', title: 'No category', sub: 'readiness counts these as unfinished', category: null, questions: false, items: trivia.filter(q => !q.category_id) }];
  } else {
    // What the deployed build carries, by type. Juniper's own lines and roll-call names are not encounters.
    const types = Object.entries(SCHEMA.types as Record<string, string>).filter(([t]) => !['line', 'callsign'].includes(t));
    const items: Row[] = bundle?.items ?? [];
    lines = types.map(([t, about]) => ({ key: t, title: h('code', {}, t), sub: about, questions: t === 'trivia', planned: /\(planned\)/.test(about),
      items: t === 'trivia' ? trivia : items.filter(i => i.type === t).map(i => ({ ...i, status: i.status === 'published' ? 'published' : 'draft' })) }));
  }

  const cell = (l: Line, d: Difficulty) => {
    const here = l.items.filter(q => fits(q.ages, d));
    const live = here.filter(q => q.status === 'published').length, coming = here.filter(q => COMING.includes(q.status)).length;
    const asked = l.questions ? open.filter(r => r.difficulty === d && r.kind === 'trivia'
      && (dim !== 'place' || (r.place_kind ?? '') === l.key) && (dim !== 'category' || (r.category_id ?? '') === l.key)).reduce((a, r) => a + r.wanted, 0) : 0;
    const out = h('span', { class: `cov ${l.planned ? 'muted' : live === 0 ? 'gap' : live < THIN ? 'thin' : 'ok'}` }, String(live),
      coming ? h('span', { class: 'muted' }, ` +${coming}`) : null,
      asked ? h('span', { class: 'asked', title: 'asked for in open requests' }, ` · ${asked} asked`) : null);
    if (editable && l.questions && !l.planned && live < THIN && !asked) {
      out.append(' ', h('button', { class: 'quiet small ask', 'aria-label': `Ask for ${d} drafts: ${l.key || 'anywhere'}`,
        onclick: () => askModal(ctx, { kind: 'trivia', difficulty: d, place_kind: dim === 'place' ? l.place ?? null : null,
          category_id: dim === 'category' ? l.category ?? null : null, wanted: THIN - live }, places, categories, rerender) }, 'Ask'));
    }
    return out;
  };

  const intros: Record<Dim, string> = {
    place: 'Published questions for each kind of place. At a place the game prefers its questions; questions with no place can come up anywhere. Places describe the road, never players: Groo keeps no location history.',
    category: 'Published questions by category.',
    encounter: 'What this deployment\'s build carries, by type of encounter. Questions come from the Studio; the rest from the content files.',
  };
  const by = h('nav', { class: 'tabs sub', 'aria-label': 'Group by' }, ...(['place', 'category', 'encounter'] as Dim[]).map(d =>
    h('a', { href: `#/knowledge/coverage/${d}`, class: d === dim ? 'active' : undefined }, d === 'place' ? 'By place' : d === 'category' ? 'By category' : 'By encounter type')));
  const undetectable = dim === 'place' ? places.filter(k => !(k in mapKinds)) : [];
  return h('div', {},
    by,
    h('p', { class: 'intro' }, intros[dim], ' Each number is what is published; +n are drafts on their way. Easy is ages 4-6, medium 7-10, hard grown-ups; questions for everyone count in every column.'),
    card(dim === 'place' ? 'Questions by place and difficulty' : dim === 'category' ? 'Questions by category and difficulty' : 'Encounters by type and difficulty', table([
      { label: dim === 'place' ? 'Place' : dim === 'category' ? 'Category' : 'Encounter', cell: (l: Line) => h('div', {}, l.title, l.planned ? ' ' : null, l.planned ? pill('planned') : null, l.sub ? h('div', { class: 'muted' }, l.sub) : null) },
      ...DIFFICULTIES.map(d => ({ label: d.label, cell: (l: Line) => cell(l, d.id) })),
    ], lines),
      h('p', { class: 'muted' }, `Red: nothing there. Amber: fewer than ${THIN}, so families will hear repeats.${editable ? ' Ask adds a draft request.' : ''}`)),
    undetectable.length ? card('Places the map can\'t recognise', h('p', {}, `The map has no way to detect ${undetectable.join(', ')} yet. Questions for those places still play anywhere, but never as the question for that place.`)) : h('span'));
}

export async function requests(ctx: Ctx, rerender: () => void) {
  const [reqs, qs, w, cats] = await Promise.all([attempt(() => ctx.api.draftRequests()), ctx.api.list('questions', { limit: 5000 }), worldFile(),
    attempt(() => ctx.api.list('question_categories'))]);
  const editable = can(ctx.perms, 'content.edit');
  const all = reqs ?? [];
  const open = all.filter(r => r.status === 'open'), closed = all.filter(r => r.status === 'closed').slice(0, 20);
  const drafted = (r: DraftRequest) => qs.filter(q => COMING.includes(q.status) && answers(q, r) && (q.updated_at ?? q.created_at ?? '') >= r.created_at).length;
  const places = [...new Set([...Object.keys(w?.places ?? {}), ...qs.flatMap(q => q.place_kinds ?? [])])].sort();
  const categories = (cats ?? []).filter(c => c.status !== 'archived').map(c => c.id as string);

  const write = (r: DraftRequest) => editItem(ctx, 'questions', {
    id: '', kind: r.kind, prompt: '', ages: DIFFICULTIES.find(d => d.id === r.difficulty)!.write, difficulty: r.difficulty === 'easy' ? 1 : r.difficulty === 'medium' ? 2 : 4,
    category_id: r.category_id, place_kinds: r.place_kind ? [r.place_kind] : [], origin: 'team', reviewed: [], status: 'draft', accepted_answers: [],
  }, true, { after: rerender });
  const close = (r: DraftRequest) => modal('Close this request?', h('p', {}, `${describe(r)}. Drafts already written stay as they are.`), [
    { label: 'Cancel' }, { label: 'Close it', primary: true, run: async () => { if (!await succeeded(() => ctx.api.closeDraftRequest(r.id), 'Closed')) return false; rerender(); } }]);

  return h('div', {},
    h('p', { class: 'intro' }, 'Gaps someone asked to fill. Write drafts from a request: they start as drafts with the place, category and ages filled in, and go through review like any other question. No AI provider is connected, so nothing is drafted automatically; when the owner approves one, its drafts will arrive here for review and never be published on their own.'),
    editable ? h('div', { class: 'toolbar' }, h('button', { class: 'primary', onclick: () => askModal(ctx, { kind: 'trivia', wanted: 3 }, places, categories, rerender) }, 'New request')) : null,
    card('Open requests', open.length ? table([
      { label: 'Wanted', cell: r => h('div', {}, h('div', { class: 'strong' }, describe(r)), r.note ? h('div', { class: 'muted' }, r.note) : null) },
      { label: 'Drafted', cell: r => { const n = drafted(r); return h('span', { class: n >= r.wanted ? 'ok' : n ? 'thin' : 'gap' }, `${n} of ${r.wanted}`); } },
      { label: 'Asked', cell: r => when(r.created_at) },
      { label: '', cell: r => editable ? h('div', { class: 'row-actions' },
          h('button', { class: 'small', onclick: () => void write(r) }, 'Write one'),
          h('button', { class: 'quiet small', onclick: () => close(r) }, 'Close')) : '' },
    ], open) : empty('No open requests. Ask for drafts from a gap on the Coverage tab.')),
    closed.length ? card('Closed lately', table([
      { label: 'Wanted', cell: r => describe(r) }, { label: 'Asked', cell: r => when(r.created_at) }, { label: 'Closed', cell: r => when(r.closed_at) },
    ], closed)) : h('span'));
}

// Knowledge: every question, where the gaps are, and the requests to fill them.
export async function knowledge(ctx: Ctx, tab = location.hash.split('/')[2] ?? '') {
  const tabs = [{ id: 'questions', label: 'Questions' }, { id: 'coverage', label: 'Coverage' }, { id: 'requests', label: 'Requests' }];
  const current = tabs.find(t => t.id === tab) ?? tabs[0];
  const nav = h('nav', { class: 'tabs' }, ...tabs.map(t => h('a', { href: `#/knowledge/${t.id}`, class: t === current ? 'active' : undefined }, t.label)));
  const holder = h('div', {});
  const render = async () => {
    const dim = (['place', 'category', 'encounter'].includes(location.hash.split('/')[3] ?? '') ? location.hash.split('/')[3] : 'place') as Dim;
    holder.replaceChildren(current.id === 'coverage' ? await coverage(ctx, dim, () => void render())
      : current.id === 'requests' ? await requests(ctx, () => void render())
      : await catalogPage(ctx, 'questions', 'What Groo asks on the road. Drafts go to review; publishing makes them part of the next content version.'));
  };
  await render();
  return h('div', {}, nav, holder);
}
