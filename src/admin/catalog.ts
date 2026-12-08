// The catalog pages (Questions, Garage, Collections, Expeditions, rewards): a list with filters and an editor.
// Which fields each table has is described here as data; the rules about them (allowed values, review before
// publishing, who may publish or change prices) are enforced by the database and shown when it refuses.
import { DIFFICULTIES, fits } from './difficulty';
import { can, STATUSES } from './api';
import type { AdminApi, CatalogTable, Row, Status } from './api';
import { attempt, empty, form, h, modal, pill, table as grid, toast, when } from './ui';
import type { Field } from './ui';
import { isKind, problemList, problems, readinessContext, readyPill } from './ready-ui';
import { CARD_CATEGORIES, CARD_PLACES } from './readiness';
import { cardFace, cardPreview, UNLOCK_HELP, UNLOCK_KINDS, unlockFromForm, unlockToForm } from './card';

export interface Ctx { api: AdminApi; perms: string[] }

const AGES = '4-6, 7-10, 11-13, 14-17, grown-up or all';
const ORIGINS = ['team', 'ai', 'community'];
const RARITIES = ['common', 'uncommon', 'rare', 'legendary'];
const status = (row: Row): Field => ({ name: 'status', label: 'Status', type: 'select', options: STATUSES,
  help: row.status === 'published' ? 'Published: changes go to players at the next publish' : 'Publishing or archiving needs the publish permission' });
const review: Field[] = [
  { name: 'origin', label: 'Origin', type: 'select', options: ORIGINS, help: 'AI content needs an AI review; community content needs an AI and a human review' },
  { name: 'reviewed', label: 'Reviews', type: 'list', help: 'Like "ai 2026-12-08, human 2026-12-09"' },
];

/** The game's level for a question's age bands: easy, medium or hard (Part A). */
const levelOf = (ages?: string[] | null) => DIFFICULTIES.filter(d => fits(ages, d.id) && !(ages ?? ['all']).includes('all')).map(d => d.label).join(', ') || 'Any';

export const SPECS: Record<CatalogTable, { title: string; singular: string; fields: (row: Row, opts: Record<string, string[]>) => Field[]; columns: Array<{ label: string; cell: (r: Row) => any; class?: string }>; blank: () => Row;
  /** Plain form fields for a value kept as JSON, and back (B4: the Studio never asks for JSON). */
  toForm?: (row: Row) => Row; fromForm?: (data: Row) => Row }> = {
  questions: {
    title: 'Questions', singular: 'question',
    blank: () => ({ id: '', kind: 'trivia', prompt: '', ages: ['7-10'], difficulty: 2, origin: 'team', reviewed: [], status: 'draft', accepted_answers: [], place_kinds: [] }),
    fields: (row, o) => [
      { name: 'id', label: 'Id', type: 'text', required: true, readOnlyAfterCreate: true, help: 'Lower-case letters, digits, - and _' },
      { name: 'kind', label: 'Kind', type: 'select', options: ['trivia', 'riddle', 'fun_fact', 'discussion', 'observation', 'story', 'imagination', 'follow_up'] },
      { name: 'prompt', label: 'What Groo asks', type: 'textarea', required: true, help: 'Spoken aloud: short, friendly, no speed or distance challenges' },
      { name: 'answer', label: 'Answer', type: 'text' },
      { name: 'accepted_answers', label: 'Other accepted answers', type: 'list' },
      { name: 'explanation', label: 'What Groo says after', type: 'textarea', help: 'Praise first: there are no wrong answers in the car' },
      { name: 'ages', label: 'Level', type: 'list', help: 'The game asks by level: 4-6 is easy, 7-10 is medium, grown-up is hard' },
      { name: 'difficulty', label: 'Fine difficulty (1 to 5)', type: 'number', min: 1, max: 5 },
      { name: 'category_id', label: 'Category', type: 'select', options: ['', ...(o.question_categories ?? [])] },
      { name: 'place_kinds', label: 'Places it fits', type: 'list', help: 'bridge, lake, farm, town, forest… Empty means anywhere' },
      ...review, status(row),
    ],
    columns: [
      { label: 'Question', cell: r => h('div', {}, h('div', { class: 'strong' }, r.prompt), h('div', { class: 'muted' }, r.answer ?? '')) },
      { label: 'Level', cell: r => levelOf(r.ages) },
      { label: 'Category', cell: r => r.category_id ?? '—' },
      { label: 'Origin', cell: r => r.origin },
      { label: 'Status', cell: r => pill(r.status) },
    ],
  },
  vehicles: {
    title: 'Garage', singular: 'vehicle',
    blank: () => ({ id: '', name: '', category: 'sedan', price_gems: 0, default_owned: false, rarity: 'common', map_width: 84, sort_order: 100, status: 'draft' }),
    fields: row => [
      { name: 'id', label: 'Id', type: 'text', required: true, readOnlyAfterCreate: true },
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'category', label: 'Kind', type: 'select', options: ['sedan', 'hatchback', 'suv', 'pickup', 'van', 'truck', 'atv', 'motorcycle', 'jetski', 'boat', 'submarine', 'plane', 'helicopter', 'spacecraft', 'fictional', 'other'] },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'legacy_sprite', label: 'Pictures', type: 'text', help: 'The ride id in assets/cars/ (side, top and paint masks)' },
      { name: 'map_width', label: 'Width on the map (px)', type: 'number', min: 16, max: 256 },
      { name: 'rarity', label: 'Rarity', type: 'select', options: RARITIES },
      { name: 'price_gems', label: 'Price in gems', type: 'number', min: 0, help: 'Changing a price needs the economy permission. Gems are never sold for money' },
      { name: 'default_owned', label: 'Every player owns it', type: 'checkbox' },
      { name: 'sort_order', label: 'Order in the garage', type: 'number' },
      status(row),
    ],
    columns: [
      { label: '', class: 'thumb', cell: r => r.legacy_sprite ? h('img', { src: `/assets/cars/${r.legacy_sprite}-side.png`, alt: '', loading: 'lazy', onerror: (e: Event) => ((e.target as HTMLElement).style.visibility = 'hidden') }) : '' },
      { label: 'Name', cell: r => h('div', {}, h('div', { class: 'strong' }, r.name), h('div', { class: 'muted' }, r.category)) },
      { label: 'Price', cell: r => r.default_owned ? 'Free for everyone' : `${r.price_gems} gems` },
      { label: 'Rarity', cell: r => r.rarity },
      { label: 'Status', cell: r => pill(r.status) },
    ],
  },
  collectibles: {
    title: 'Collections', singular: 'card',
    blank: () => ({ id: 'c-', name: '', category_id: 'wildlife', rarity: 'common', icon: '', fact: '', question: '', answer: '', hint: '',
      habitats: [], often: [], unlock_conditions: {}, duplicate_reward: 0, origin: 'team', reviewed: [], status: 'draft' }),
    toForm: unlockToForm, fromForm: unlockFromForm,
    fields: (row, o) => [
      { name: 'id', label: 'Id', type: 'text', required: true, readOnlyAfterCreate: true, help: 'Starts with c-, like c-red-fox' },
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'icon', label: 'Icon', type: 'text', required: true, help: 'One emoji, shown on the card until drawn art is added' },
      { name: 'category_id', label: 'Card book page', type: 'select', options: CARD_CATEGORIES.filter(c => !o.collectible_categories || o.collectible_categories.includes(c)) },
      { name: 'rarity', label: 'Rarity', type: 'select', options: ['common', 'uncommon', 'rare'], help: 'Earned, never random: uncommon needs 3 cards of its page first; rare needs its unlock' },
      { name: 'unlock_kind', label: 'Unlock (rare cards)', type: 'select', options: UNLOCK_KINDS, help: UNLOCK_HELP },
      { name: 'unlock_found', label: 'How many of its page first (for found)', type: 'number', min: 1, max: 50 },
      { name: 'fact', label: 'Fun fact Juniper tells on the first find', type: 'textarea', required: true },
      { name: 'question', label: 'Question for a repeat find', type: 'text', required: true },
      { name: 'answer', label: 'Its answer', type: 'text', required: true, help: 'Short: 40 characters at most' },
      { name: 'hint', label: 'Hint on the grey card', type: 'text', required: true, help: 'Where it lives, like "Lives in woods and parks". Never where to drive' },
      { name: 'habitats', label: 'Where it can turn up', type: 'checks', options: CARD_PLACES, help: 'None ticked: anywhere. Kinds of place, never a player\'s location' },
      { name: 'often', label: 'Where it turns up more often', type: 'checks', options: CARD_PLACES },
      { name: 'duplicate_reward', label: 'Gems for finding it again', type: 'number', min: 0, help: 'Needs the economy permission' },
      ...review, status(row),
    ],
    columns: [
      { label: '', class: 'icon', cell: r => r.icon || '?' },
      { label: 'Card', cell: r => h('div', {}, h('div', { class: 'strong' }, r.name), h('div', { class: 'muted' }, r.hint ?? '')) },
      { label: 'Page', cell: r => r.category_id },
      { label: 'Rarity', cell: r => r.rarity },
      { label: 'Status', cell: r => pill(r.status) },
    ],
  },
  expeditions: {
    title: 'Expeditions', singular: 'expedition',
    blank: () => ({ id: '', name: '', description: '', ages: ['all'], completion_reward_gems: 0, status: 'draft' }),
    fields: row => [
      { name: 'id', label: 'Id', type: 'text', required: true, readOnlyAfterCreate: true },
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'ages', label: 'Ages', type: 'list', help: AGES },
      { name: 'completion_reward_gems', label: 'Gems for finishing', type: 'number', min: 0, help: 'Needs the economy permission' },
      status(row),
    ],
    columns: [
      { label: 'Expedition', cell: r => h('div', {}, h('div', { class: 'strong' }, r.name), h('div', { class: 'muted' }, r.description)) },
      { label: 'Reward', cell: r => `${r.completion_reward_gems} gems` },
      { label: 'Status', cell: r => pill(r.status) },
    ],
  },
  reward_definitions: {
    title: 'Rewards', singular: 'reward',
    blank: () => ({ id: '', description: '', amount: 5, client_claimable: false, status: 'draft' }),
    fields: row => [
      { name: 'id', label: 'Id', type: 'text', required: true, readOnlyAfterCreate: true },
      { name: 'description', label: 'Description', type: 'text' },
      { name: 'amount', label: 'Gems', type: 'number', min: 0, max: 1000 },
      { name: 'client_claimable', label: 'Families can claim it directly', type: 'checkbox', help: 'Only for rewards a family grants itself, like a kindness mission' },
      status(row),
    ],
    columns: [
      { label: 'Reward', cell: r => h('div', {}, h('div', { class: 'strong' }, r.id), h('div', { class: 'muted' }, r.description)) },
      { label: 'Gems', cell: r => r.amount },
      { label: 'Claimable', cell: r => r.client_claimable ? 'Yes' : 'No' },
      { label: 'Status', cell: r => pill(r.status) },
    ],
  },
  question_categories: { title: 'Question categories', singular: 'category', blank: () => ({ id: '', name: '', status: 'draft' }), fields: () => [], columns: [] },
  collectible_categories: { title: 'Collectible categories', singular: 'category', blank: () => ({ id: '', name: '', status: 'draft' }), fields: () => [], columns: [] },
};

async function options(api: AdminApi, table: CatalogTable): Promise<Record<string, string[]>> {
  const need: CatalogTable[] = table === 'questions' ? ['question_categories'] : table === 'collectibles' ? ['collectible_categories'] : [];
  const out: Record<string, string[]> = {};
  for (const t of need) out[t] = (await attempt(() => api.list(t)) ?? []).map(r => r.id);
  return out;
}

// The editor for one row. Used by the catalog lists and by draft requests (a new question with the gap filled in).
export async function editItem(ctx: Ctx, table: CatalogTable, row: Row, isNew: boolean,
                               more: { opts?: Record<string, string[]>; rctx?: Record<string, any>; after?: () => Promise<void> | void } = {}) {
  const spec = SPECS[table];
  const editable = can(ctx.perms, 'content.edit');
  const opts = more.opts ?? await options(ctx.api, table);
  const kind = isKind(table) ? table : null;
  const rctx = more.rctx ?? (kind ? await readinessContext(ctx.api, [kind]) : {});
  const f = form(spec.fields(row, opts), spec.toForm ? spec.toForm(row) : row, isNew);
  const read = () => { const r = f.read(); return spec.fromForm ? spec.fromForm(r) : r; };
  // Collections: the card as families will see it, redrawn as you type (B4).
  let preview: HTMLElement | null = null;
  if (table === 'collectibles') {
    const box = h('div', { class: 'readiness preview' }, h('h3', {}, 'Card preview'));
    preview = box;
    const draw = () => { let r: Row; try { r = read(); } catch { return; } box.replaceChildren(h('h3', {}, 'Card preview'), cardPreview(r)); };
    f.el.addEventListener('input', draw); f.el.addEventListener('change', draw); draw();
  }
  const hist = h('div', { class: 'history' });
  if (!isNew) void ctx.api.history(table, row.id).then(revs => hist.replaceChildren(
    h('h3', {}, 'History'),
    revs.length ? h('ol', {}, ...revs.slice(0, 8).map(r => h('li', {}, `Version ${r.version} · ${r.data.status} · ${when(r.changed_at)}`))) : empty('No saved changes yet.'),
  )).catch(() => hist.remove());
  modal(isNew ? `New ${spec.singular}` : `${spec.singular[0].toUpperCase()}${spec.singular.slice(1)}: ${row.id}`, h('div', {}, preview, kind && !isNew ? h('div', { class: 'readiness' }, h('h3', {}, 'Readiness'), problemList(problems(kind, row, rctx))) : null, f.el, hist),
    editable ? [
      { label: 'Cancel' },
      { label: isNew ? 'Create' : 'Save', primary: true, run: async () => {
        let data: Row;
        try { const r = read(); data = { ...r, id: isNew ? r.id : row.id }; } catch (e: any) { toast(`Check the fields: ${e.message}`, true); return false; }
        const saved = await attempt(() => ctx.api.save(table, data, isNew), isNew ? 'Created' : 'Saved');
        if (!saved) return false;
        await more.after?.();
      } },
    ] : [{ label: 'Close' }]);
}

export async function catalogPage(ctx: Ctx, table: CatalogTable, intro: string): Promise<HTMLElement> {
  const spec = SPECS[table];
  const editable = can(ctx.perms, 'content.edit');
  const state = { status: '' as Status | '', search: '' };
  const list = h('div', {});
  const count = h('span', { class: 'muted' });
  const opts = await options(ctx.api, table);
  const kind = isKind(table) ? table : null;
  const rctx = kind ? await readinessContext(ctx.api, [kind]) : {};
  const columns = kind ? [...spec.columns.slice(0, -1), { label: 'Ready', cell: (r: Row) => readyPill(problems(kind, r, rctx)) }, ...spec.columns.slice(-1)] : spec.columns;

  const refresh = async () => {
    const rows = await attempt(() => ctx.api.list(table, state)) ?? [];
    count.textContent = `${rows.length} shown`;
    list.replaceChildren(rows.length ? table_(rows) : empty(state.search || state.status ? 'Nothing matches.' : `No ${spec.singular}s yet.`));
  };
  const cards = table === 'collectibles';
  let view: 'cards' | 'table' = cards ? 'cards' : 'table';
  const cardGrid = (rows: Row[]) => h('div', { class: 'cardgrid' }, ...rows.map(r => h('button', { type: 'button', onclick: () => edit(r, false), 'aria-label': `Edit ${r.name}` },
    cardFace(r, true), h('span', {}, pill(r.status), ' ', kind ? readyPill(problems(kind, r, rctx)) : ''))));
  const table_ = (rows: Row[]) => view === 'cards' ? cardGrid(rows) : grid(columns, rows, r => edit(r, false));

  const edit = (row: Row, isNew: boolean) => editItem(ctx, table, row, isNew, { opts, rctx, after: refresh });

  const filters = h('div', { class: 'toolbar' },
    h('input', { type: 'search', placeholder: `Search ${spec.title.toLowerCase()}`, 'aria-label': 'Search',
      oninput: (e: Event) => { state.search = (e.target as HTMLInputElement).value; void refresh(); } }),
    h('select', { 'aria-label': 'Status', onchange: (e: Event) => { state.status = (e.target as HTMLSelectElement).value as Status; void refresh(); } },
      h('option', { value: '' }, 'Every status'), ...STATUSES.map(s => h('option', { value: s }, s))),
    count,
    cards ? h('select', { 'aria-label': 'View', onchange: (e: Event) => { view = (e.target as HTMLSelectElement).value as typeof view; void refresh(); } },
      h('option', { value: 'cards' }, 'Cards'), h('option', { value: 'table' }, 'Table')) : null,
    editable ? h('button', { class: 'primary', onclick: () => edit(spec.blank(), true) }, `New ${spec.singular}`) : null,
  );
  await refresh();
  return h('div', {}, h('p', { class: 'intro' }, intro), filters, list);
}
