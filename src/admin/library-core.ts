// The Library's rules as plain functions (Studio Library, stage 1), so the unit tests can run them: the content types
// and their fields, reading and writing a field, the duplicate check, and reading rows pasted from a spreadsheet.
import type { CatalogTable, Row } from './api';
import SCHEMA from '../../content/schema.json';

export type LibType = 'questions' | 'fact' | 'gag' | 'dare' | 'voice' | 'wyr' | 'shout' | 'line';
export type Edit = 'text' | 'long' | 'list' | 'number' | 'select' | 'none';
export interface ColDef { key: string; label: string; edit: Edit; options?: string[]; hint?: string }
export interface TypeDef {
  id: LibType; label: string; singular: string; table: CatalogTable;
  /** The words that name an item: the question, the card, the fact or the line. */
  main: string; mainLabel: string;
  /** Under the main words: place and level (questions and surprises). */
  placed: boolean;
  cols: ColDef[];
  /** Fields an item must have before it can be saved (the database refuses it otherwise). */
  required: string[];
  /** Paste many: the order of the fields on each pasted line. */
  paste: string[];
  /** New items can be made here. Juniper's lines and place facts are tied to the game's code and map, so not. */
  canCreate: boolean;
  /** The recordings the build makes for an item, in the order Juniper says them. */
  clips: (r: Row) => Array<{ clip: string; text: string }>;
}

export const SOUNDS = SCHEMA.sounds as string[];
export const LIMITS = SCHEMA.limits as { text: number; question: number; answer: number };
export const PLACES = SCHEMA.placeKinds as string[];
const DARE_BANNED = new RegExp(SCHEMA.dareBanned, 'i');
export const LEVEL_LABEL: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const STATUS_LABEL: Record<string, string> = { published: 'Live', approved: 'Ready', review: 'Review', draft: 'Draft', archived: 'Archived' };
export const CARD_MAX = 80;

const say = (r: Row, k: string, clip: string) => (r.data?.[k] ? [{ clip, text: String(r.data[k]) }] : []);
const beatClips = (r: Row) => [...say(r, 'say', r.id), ...say(r, 'pick', `${r.id}_pick`)];

export const TYPES: TypeDef[] = [
  { id: 'questions', label: 'Questions', singular: 'question', table: 'questions', main: 'prompt', mainLabel: 'Question', placed: true,
    cols: [{ key: 'answer', label: 'Answer', edit: 'text' }, { key: 'accepted_answers', label: 'Also accepted', edit: 'list', hint: 'Every way a child might say it: synonyms, 12 and twelve, common mispronunciations' }],
    required: ['prompt'], paste: ['prompt', 'answer', 'level', 'explanation'], canCreate: true,
    clips: r => [{ clip: `${r.id}_q`, text: r.prompt ?? '' }, ...(r.explanation ? [{ clip: `${r.id}_a`, text: r.explanation }] : [])] },
  { id: 'fact', label: 'Facts', singular: 'fact', table: 'content_items', main: 'data.fact', mainLabel: 'Fact', placed: false,
    cols: [{ key: 'data.plain', label: 'Place', edit: 'text' }, { key: 'data.spot', label: 'Spotted line', edit: 'long' }],
    required: ['data.fact'], paste: [], canCreate: false,
    clips: r => { const k = String(r.id).replace(/^place-/, '').replace(/-/g, '_'); return [...say(r, 'fact', `poi_${k}_fact`)]; } },
  { id: 'gag', label: 'Gags', singular: 'gag', table: 'content_items', main: 'data.card', mainLabel: 'Card', placed: true,
    cols: [{ key: 'data.say', label: 'Juniper says', edit: 'long' }, { key: 'data.sound', label: 'Sound', edit: 'select', options: SOUNDS }],
    required: ['data.card', 'data.say'], paste: ['data.card', 'data.say', 'data.sound', 'level'], canCreate: true, clips: beatClips },
  { id: 'dare', label: 'Dares', singular: 'dare', table: 'content_items', main: 'data.card', mainLabel: 'Card', placed: true,
    cols: [{ key: 'data.say', label: 'Juniper says', edit: 'long' }, { key: 'data.seconds', label: 'Seconds', edit: 'number' }],
    required: ['data.card', 'data.say'], paste: ['data.card', 'data.say', 'data.seconds', 'level'], canCreate: true, clips: beatClips },
  { id: 'voice', label: 'Silly voices', singular: 'silly voice', table: 'content_items', main: 'data.card', mainLabel: 'Card', placed: true,
    cols: [{ key: 'data.sub', label: 'How to say it', edit: 'text' }, { key: 'data.say', label: 'Juniper says', edit: 'long' }],
    required: ['data.card', 'data.say'], paste: ['data.card', 'data.sub', 'data.say', 'level'], canCreate: true, clips: beatClips },
  { id: 'wyr', label: 'Would you rather', singular: 'would you rather', table: 'content_items', main: 'data.card', mainLabel: 'Card', placed: true,
    cols: [{ key: 'data.say', label: 'Juniper says', edit: 'long' }, { key: 'data.pick', label: 'Juniper\'s pick', edit: 'long' }],
    required: ['data.card', 'data.say', 'data.pick'], paste: ['data.card', 'data.say', 'data.pick', 'level'], canCreate: true, clips: beatClips },
  { id: 'shout', label: 'Shout moments', singular: 'shout moment', table: 'content_items', main: 'data.card', mainLabel: 'Card', placed: true,
    cols: [{ key: 'data.say', label: 'Juniper says', edit: 'long' }, { key: 'data.yes', label: 'If it was noisy', edit: 'long' }, { key: 'data.no', label: 'If it was quiet', edit: 'long' }],
    required: ['data.card', 'data.say', 'data.yes', 'data.no'], paste: ['data.card', 'data.say', 'data.yes', 'data.no', 'level'], canCreate: true,
    clips: r => [...say(r, 'say', r.id), ...say(r, 'yes', `${r.id}_yes`)] },
  { id: 'line', label: 'Juniper lines', singular: 'line', table: 'content_items', main: 'data.say', mainLabel: 'Juniper says', placed: false,
    cols: [{ key: 'id', label: 'Moment', edit: 'none' }],
    required: ['data.say'], paste: [], canCreate: false, clips: r => say(r, 'say', r.id) },
];
export const typeOf = (id: string) => TYPES.find(t => t.id === id) ?? TYPES[0];
export const rowsOf = (t: TypeDef, rows: Row[]) => t.table === 'questions' ? rows : rows.filter(r => r.type === t.id);

// --- Fields ---
export function get(r: Row, key: string): any {
  return key.startsWith('data.') ? r.data?.[key.slice(5)] : r[key];
}
export function set(r: Row, key: string, v: any): Row {
  if (!key.startsWith('data.')) return { ...r, [key]: v };
  const data = { ...(r.data ?? {}) };
  if (v === '' || v === null || v === undefined) delete data[key.slice(5)]; else data[key.slice(5)] = v;
  return { ...r, data };
}
/** A field's value as text, for search and display. */
export const show = (v: any) => Array.isArray(v) ? v.join(', ') : v === null || v === undefined ? '' : String(v);
/** A list typed as text: "red, international orange" → ["red", "international orange"]. */
export const parseList = (s: string) => [...new Set(s.split(/[,;\n]/).map(x => x.trim()).filter(Boolean))];

/** Every word an item holds, for searching. */
export function haystack(t: TypeDef, r: Row) {
  return [r.id, get(r, t.main), ...t.cols.map(c => show(get(r, c.key))), r.explanation, (r.place_kinds ?? []).join(' '), r.level, r.category_id,
    ...Object.values(r.data ?? {}).map(show)].filter(Boolean).join(' \u0001 ').toLowerCase();
}

// --- Duplicates ---
export const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['a', 'an', 'the', 'is', 'of', 'what', 'do', 'does', 'you', 'to', 'in', 'on', 'and', 'how', 'many', 'which', 'who', 'are', 'can', 'it']);
function bigrams(s: string) { const out = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); out.set(g, (out.get(g) ?? 0) + 1); } return out; }
/** How alike two pieces of text are, from 0 to 1 (letter pairs, ignoring case, punctuation and little words). */
export function similarity(a: string, b: string) {
  const strip = (s: string) => norm(s).split(' ').filter(w => !STOP.has(w)).join(' ');
  const x = strip(a), y = strip(b);
  if (!x || !y) return norm(a) === norm(b) && norm(a) ? 1 : 0;
  if (x === y) return 1;
  const bx = bigrams(x), by = bigrams(y);
  let both = 0;
  for (const [g, n] of bx) both += Math.min(n, by.get(g) ?? 0);
  return (2 * both) / (Math.max(1, x.length - 1) + Math.max(1, y.length - 1));
}
export const CLOSE = 0.8;
/** The existing item most like this text, if it is close enough to warn about. */
export function closest(text: string, rows: Row[], key: string, except?: string): { row: Row; score: number } | null {
  if (norm(text).length < 8) return null;
  let best: { row: Row; score: number } | null = null;
  for (const r of rows) {
    if (r.id === except || r.status === 'archived') continue;
    const score = similarity(text, String(get(r, key) ?? ''));
    if (score >= CLOSE && (!best || score > best.score)) best = { row: r, score };
  }
  return best;
}

// --- Checks the build would make, shown as a flag in the grid ---
export function itemProblems(t: TypeDef, r: Row): string[] {
  const out: string[] = [];
  for (const k of t.required) if (!show(get(r, k)).trim()) out.push(`needs ${labelOf(t, k).toLowerCase()}`);
  const main = show(get(r, t.main));
  if (t.table === 'questions') {
    if (main.length > LIMITS.question) out.push(`question is longer than ${LIMITS.question} letters`);
    if (!show(r.answer).trim()) out.push('needs an answer');
    else if (show(r.answer).length > LIMITS.answer) out.push(`answer is longer than ${LIMITS.answer} letters`);
    if (!show(r.explanation).trim()) out.push('nothing for Juniper to say after it');
  } else if (t.main === 'data.card' && main.length > CARD_MAX) out.push(`card is longer than ${CARD_MAX} letters`);
  const s = r.data?.seconds;
  if (t.id === 'dare' && s !== undefined && s !== null && !(Number.isInteger(s) && s >= 10 && s <= 90)) out.push('seconds must be 10 to 90');
  if ((t.id === 'dare' || t.id === 'voice') && DARE_BANNED.test(`${main} ${show(r.data?.sub)}`)) out.push('a dare never involves seat belts, the driver, windows, doors, the screen or anyone outside the car');
  if (t.id === 'gag' && r.data?.sound && !SOUNDS.includes(r.data.sound)) out.push(`sound "${r.data.sound}" isn't one the game has`);
  return out;
}
export const labelOf = (t: TypeDef, key: string) => key === t.main ? t.mainLabel : key === 'level' ? 'Level' : key === 'explanation' ? 'Juniper says after'
  : t.cols.find(c => c.key === key)?.label ?? key.replace(/^data\./, '');

// --- Paste many ---
export interface Pasted { row: Row; problems: string[] }
/** Rows pasted from a spreadsheet (tab-separated) or typed as "question | answer | level", checked. Good rows become drafts. */
export function parsePaste(t: TypeDef, text: string, existing: Row[], makeId: (row: Row) => string): Pasted[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const seen = new Map<string, number>();
  const out: Pasted[] = [];
  lines.forEach((line, i) => {
    const cells = (line.includes('\t') ? line.split('\t') : line.split('|')).map(c => c.trim());
    if (i === 0 && /^(question|card|text|fact|ask)$/i.test(cells[0])) return;   // a header row
    let row: Row = t.table === 'questions'
      ? { kind: 'trivia', level: 'medium', accepted_answers: [], place_kinds: [], origin: 'team', reviewed: [], status: 'draft', explanation: '' }
      : { type: t.id, level: null, place_kinds: [], data: t.id === 'gag' ? { sound: 'boing' } : {}, origin: 'team', reviewed: [], status: 'draft', sources: [] };
    const problems: string[] = [];
    t.paste.forEach((key, n) => {
      const v = cells[n] ?? '';
      if (key === 'level') {
        const l = v.toLowerCase();
        if (l && !LEVEL_LABEL[l]) problems.push(`level "${v}" isn't easy, medium or hard`);
        else if (l) row = { ...row, level: l };
      } else if (key === 'data.seconds') {
        if (v) { const s = Number(v); if (!Number.isInteger(s)) problems.push(`seconds "${v}" isn't a whole number`); else row = set(row, key, s); }
      } else if (v) row = set(row, key, v);
    });
    if (cells.length > t.paste.length) problems.push(`has ${cells.length} parts; expected at most ${t.paste.length}`);
    problems.push(...itemProblems(t, row).filter(p => !/Juniper to say after/.test(p)));
    const key = norm(show(get(row, t.main)));
    const dupe = closest(show(get(row, t.main)), existing, t.main);
    if (dupe) problems.push(`too close to "${show(get(dupe.row, t.main))}"`);
    if (key && seen.has(key)) problems.push(`the same as pasted line ${seen.get(key)! + 1}`);
    if (key) seen.set(key, i);
    row.id = makeId(row);
    out.push({ row, problems });
  });
  return out;
}

/** A new id from the words: q-cow-sound-3f2a for a question, gag-raining-socks-9c1d for a gag. Short enough to name a recording. */
export function newId(t: TypeDef, row: Row, rand = () => Math.random().toString(16).slice(2, 6)) {
  const words = norm(show(get(row, t.main))).split(' ').filter(w => w && !STOP.has(w)).slice(0, 3).join('-').slice(0, 24);
  return `${t.table === 'questions' ? 'q' : t.id}-${words ? words + '-' : ''}${rand()}`;
}
