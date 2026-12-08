// Content readiness: what each question, collectible, ride and expedition still needs before it can reach a family.
// Pure functions over database rows, so every Studio page shows the same answer.
//
// The question rules are the content build's own (tools/build_content.py check(), with the limits and lists in
// content/schema.json): tests/fixtures/readiness.json holds cases that both the Python and the TypeScript tests run,
// so the two can't drift apart. "blocks" means the build would leave it out or publishing would refuse it.
import schema from '../../content/schema.json';
import type { Row } from './api';

export type Level = 'blocks' | 'missing' | 'note';
export interface Problem { level: Level; what: string }
export type Kind = 'questions' | 'collectibles' | 'vehicles' | 'expeditions';
/** What a readiness check may need to know besides the row: what is recorded in this deployment, and related rows. */
export interface Context {
  recorded?: Map<string, { ask: string; say: string }>;   // question id -> the words recorded in this deployment's build
  publishedCategories?: Set<string>;                       // collectible categories that are published
  linked?: Map<string, number>;                            // expedition id -> collectibles and questions that belong to it
}

const LIMITS = schema.limits as { text: number; question: number; answer: number };
const TOPICS = new Set<string>(schema.topics as string[]);
const PLACES = new Set<string>(schema.placeKinds as string[]);
const AGES = new Set<string>(schema.ages as string[]);
// The same pattern as CONTACT in tools/build_content.py: links, emails, phone numbers, handles.
const CONTACT = /https?:\/\/|www\.|\S+@\S+\.\w|\b\d{3}[ .-]?\d{3}[ .-]?\d{4}\b|@\w{3,}/i;

const blocks = (what: string): Problem => ({ level: 'blocks', what });
const missing = (what: string): Problem => ({ level: 'missing', what });
const note = (what: string): Problem => ({ level: 'note', what });
const text = (v: unknown) => (typeof v === 'string' ? v : '').trim();

function reviews(row: Row): Problem[] {
  const kinds = new Set((row.reviewed ?? []).map((r: string) => r.split(' ')[0]));
  const out: Problem[] = [];
  for (const r of row.reviewed ?? []) if (!/^(ai|human) \d{4}-\d{2}-\d{2}$/.test(r)) out.push(blocks(`review "${r}" should look like "ai 2026-12-08"`));
  if ((row.origin === 'ai' || row.origin === 'community') && !kinds.has('ai')) out.push(blocks('needs the AI review before it can be published'));
  if (row.origin === 'community' && !kinds.has('human')) out.push(blocks('written outside the team: needs a person\'s review too'));
  return out;
}

export function questionProblems(q: Row, ctx: Context = {}): Problem[] {
  const out: Problem[] = [];
  const prompt = text(q.prompt), answer = text(q.answer), say = text(q.explanation);
  if ((q.kind ?? 'trivia') !== 'trivia') out.push(blocks('the game only plays trivia so far'));
  if (!prompt) out.push(blocks('has no question'));
  if (prompt.length > LIMITS.question) out.push(blocks(`question is longer than ${LIMITS.question} letters: keep it to one breath`));
  if (!answer) out.push(blocks('needs an answer'));
  else if (answer.length > LIMITS.answer) out.push(blocks(`answer is longer than ${LIMITS.answer} letters`));
  if (!say) out.push(blocks('nothing for Juniper to say after the answer'));
  for (const [k, v] of [['question', prompt], ['answer', answer], ['what Juniper says', say]] as const) {
    if (v && CONTACT.test(v)) out.push(blocks(`${k} contains a link, email, phone number or handle`));
  }
  for (const a of q.ages ?? ['all']) if (!AGES.has(a)) out.push(blocks(`age band "${a}" isn't one the game knows (${[...AGES].join(', ')})`));
  if (q.category_id && !TOPICS.has(q.category_id)) out.push(blocks(`category "${q.category_id}" isn't in content/schema.json`));
  const place = (q.place_kinds ?? [])[0];
  if (place && !PLACES.has(place)) out.push(blocks(`place "${place}" isn't one the game knows`));
  out.push(...reviews(q));
  if (!q.category_id) out.push(missing('no category'));
  if ((q.sources ?? []).length === 0 && q.origin !== 'team') out.push(missing('no source for the fact'));
  if (ctx.recorded) {
    const rec = ctx.recorded.get(q.id);
    if (!rec) out.push(note('not recorded yet: Juniper records it at the next build'));
    else if (rec.ask !== prompt || rec.say !== say) out.push(note('changed since it was recorded: Juniper records it again at the next build'));
  }
  return out;
}

export function collectibleProblems(c: Row, ctx: Context = {}): Problem[] {
  const out: Problem[] = [];
  if (!c.art_asset_id) out.push(missing('no artwork'));
  if (!text(c.fact)) out.push(missing('no fact for Juniper to share'));
  if (!text(c.description)) out.push(missing('no description'));
  if (!c.audio_asset_id) out.push(missing('no narration'));
  if (ctx.publishedCategories && c.category_id && !ctx.publishedCategories.has(c.category_id)) out.push(blocks(`category ${c.category_id} is not published`));
  for (const [k, v] of [['fact', text(c.fact)], ['description', text(c.description)]] as const) if (v && CONTACT.test(v)) out.push(blocks(`${k} contains contact details`));
  out.push(...reviews(c));
  if (!(c.habitats ?? []).length) out.push(note('no habitats: it can turn up anywhere'));
  return out;
}

export function vehicleProblems(v: Row): Problem[] {
  const out: Problem[] = [];
  const sprites = !!v.legacy_sprite || (!!v.side_asset_id && !!v.top_asset_id);
  if (!sprites) out.push(blocks('no side and top pictures'));
  if (!v.legacy_sprite && (!v.side_mask_asset_id || !v.top_mask_asset_id)) out.push(missing('no paint masks: it can\'t be repainted'));
  if (!text(v.description)) out.push(missing('no description'));
  if (!v.default_owned && !(v.price_gems > 0)) out.push(note('free to everyone who opens the garage'));
  return out;
}

export function expeditionProblems(e: Row, ctx: Context = {}): Problem[] {
  const out: Problem[] = [];
  if (!e.art_asset_id) out.push(missing('no artwork'));
  if (!text(e.description)) out.push(missing('no description'));
  if (ctx.linked && !(ctx.linked.get(e.id) ?? 0)) out.push(missing('no collectibles or questions belong to it yet'));
  return out;
}

export function problems(kind: Kind, row: Row, ctx: Context = {}): Problem[] {
  return kind === 'questions' ? questionProblems(row, ctx) : kind === 'collectibles' ? collectibleProblems(row, ctx)
    : kind === 'vehicles' ? vehicleProblems(row) : expeditionProblems(row, ctx);
}

/** The worst level among the problems, or 'ready'. */
export function verdict(list: Problem[]): Level | 'ready' {
  return list.some(p => p.level === 'blocks') ? 'blocks' : list.some(p => p.level === 'missing') ? 'missing' : list.some(p => p.level === 'note') ? 'note' : 'ready';
}
