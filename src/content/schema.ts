// The content schema: the one source for what a content item may hold (docs/CONTENT.md).
//
// - The game checks every bundle it loads against it (GrooEngine.checkBundle), and drops any item that fails.
// - The build checks the compiled bundle against it (tools/content_schema.mts check), and fails on any problem.
// - content/schema.json is generated from it (tools/content_schema.mts write) for the Python content build and the
//   studio, which read its word lists. A unit test fails if that file is out of date.
// To add a topic, theme or kind of place: add it here, run `node tools/content_schema.mts write`, then use it in content.
import * as z from 'zod/mini';
import { CHEST_TYPES, CHEST_TYPE_IDS, PACK_SOUNDS, POTION_EFFECTS, NOTE } from './chests.js';

export const TYPES = {
  trivia: 'A question Juniper asks, with a short answer and a fun fact.',
  ask: 'An answer Juniper gives when a child taps a question in Ask Groo (parked only).',
  kindness: 'A kindness mission.',
  line: "One of Juniper's own lines: greetings, cheers, I spy calls and similar.",
  treasure: "A treasure name, said as 'You found the ...!'.",
  callsign: "A callsign a rider can pick at roll call. Juniper says it instead of the child's name.",
  place_fact: 'The fact and spotted line for a kind of place shown as a map icon.',
  sound: 'A mystery sound with an answer (planned).',
  mystery: 'A mysterious object or ongoing mystery clue (planned).',
  discovery: 'An unexpected discovery that needs no answer (planned).',
  game: 'A family game: how turns work, an intro, prompts with age bands, and an optional reward.',
  collectible: 'A collectible card: content/collectibles.json, used by the collection engine.',
  beat: 'A surprise beat between questions (content/surprises.json). data.kind says which kind.',
} as const;
export const THEMES = {
  jurassic: 'Jurassic Expedition: dinosaurs and fossils',
  space: 'Space Explorer: planets and galaxies',
  deepblue: 'Deep Blue: ocean life',
  wild: 'Wild Kingdom: animals and nature',
  history: 'Lost Civilizations: history and artifacts',
  engineers: 'Little Engineers: how things work',
} as const;
export const AGES = ['4-6', '7-10', 'grown-up', 'all'] as const;
/** How hard a question is. The content build requires it on every trivia item; bundles made before it existed are
 *  still accepted here, and the game reads their age band instead (difficultyOf). */
export function difficultyOf(it: { difficulty?: string | null; ages?: readonly string[] }): (typeof DIFFICULTIES)[number] | null {
  if (it.difficulty && (DIFFICULTIES as readonly string[]).includes(it.difficulty)) return it.difficulty as (typeof DIFFICULTIES)[number];
  const a = it.ages ?? [];
  return a.includes('4-6') ? 'easy' : a.includes('7-10') ? 'medium' : a.includes('grown-up') ? 'hard' : null;
}
/** How hard a question is. Questions are written with a difficulty, not an age (Part A). The age bands stay underneath
 *  for the database and older bundles: easy is 4-6, medium is 7-10, hard is grown-up. */
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export const DIFFICULTY_AGES = { easy: '4-6', medium: '7-10', hard: 'grown-up' } as const;
export const TOPICS = ['animals', 'space', 'nature', 'science', 'geography', 'people', 'vehicles', 'numbers', 'words', 'everyday', 'history',
  'engineering', 'ocean', 'dinosaurs', 'weather', 'kindness', 'places', 'fun'] as const;
export const PLACE_KINDS = ['bridge', 'river', 'lake', 'forest', 'park', 'town', 'farm', 'coast', 'mountain'] as const;
export const LANDMARK_KINDS = ['railway', 'viewpoint', 'tunnel', 'castle'] as const;
export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'] as const;
export const STATUSES = ['draft', 'review', 'published', 'retired'] as const;
export const ORIGINS = ['team', 'ai', 'community'] as const;
export const GAME_KINDS = ['ask_each', 'share_moment', 'story_chain', 'would_you_rather', 'memory_chain'] as const;
export const CATEGORIES = ['wildlife', 'fossil', 'landmark'] as const;
export { BEAT_KINDS, SOUNDS, RUDE_SOUNDS, EFFECTS, DARE_BANNED } from './beats.js';
export { CHEST_TYPES, CHEST_TYPE_IDS, PACK_SOUNDS, POTION_EFFECTS, NOTE, chestClips } from './chests.js';
import { BEAT_KINDS, SOUNDS, RUDE_SOUNDS, EFFECTS, DARE_BANNED } from './beats.js';
export const UNLOCKS = ['night', 'allCommon', 'found'] as const;
export const LIMITS = { text: 300, question: 160, answer: 40 } as const;
/** Links, email addresses, phone numbers and handles. Content never carries contact details. Used with the i flag. */
export const CONTACT = String.raw`https?://|www\.|\S+@\S+\.\w|\b\d{3}[ .-]?\d{3}[ .-]?\d{4}\b|@\w{3,}`;

const contact = new RegExp(CONTACT, 'i');
const date = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/));
const keys = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const Base = z.object({
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9_-]{1,48}$/)),
  type: z.enum([...keys(TYPES), ...CHEST_TYPE_IDS]),
  ages: z.array(z.enum(AGES)).check(z.minLength(1)),
  difficulty: z.optional(z.nullable(z.enum(DIFFICULTIES))),
  topic: z.nullable(z.enum(TOPICS)),
  theme: z.nullable(z.enum(keys(THEMES))),
  place: z.nullable(z.looseObject({ kind: z.optional(z.enum(PLACE_KINDS)) })),
  text: z.string().check(z.minLength(1), z.maxLength(LIMITS.text)),
  answer: z.nullable(z.string().check(z.maxLength(LIMITS.answer))),
  accept: z.array(z.string()),
  fact: z.nullable(z.string()),
  rarity: z.nullable(z.enum(RARITIES)),
  status: z.enum(STATUSES),
  credit: z.nullable(z.string()),
  source: z.nullable(z.string()),
  lang: z.string(),
  version: z.union([z.number(), z.string()]),
  created: date,
  updated: date,
  origin: z.enum(ORIGINS),
  reviewed: z.array(z.string().check(z.regex(/^(ai|human) \d{4}-\d{2}-\d{2}$/))),
  voice: z.record(z.string(), z.string()),
  data: z.record(z.string(), z.unknown()),
});
export type Item = z.infer<typeof Base>;

/** The rules that depend on the type, and the review rules. Each problem is one plain sentence. */
export function rules(it: Item): string[] {
  const out: string[] = [], d = it.data as Record<string, unknown>;
  if (it.text.trim() === '') out.push('has no text');
  for (const k of ['text', 'answer', 'fact', 'credit'] as const) if (it[k] && contact.test(String(it[k]))) out.push(`${k} contains contact details`);
  if (it.type === 'trivia') {
    if (it.text.length > LIMITS.question) out.push(`question is longer than ${LIMITS.question} letters`);
    if (!it.answer) out.push('needs an answer');
    if (!it.fact) out.push('needs a say line');
  }
  if (it.type === 'ask' && !Object.keys(it.voice).length && !d.special) out.push('needs a say line');
  if (it.type === 'place_fact' && !(it.fact && d.icon && d.match)) out.push('needs icon, match and fact');
  if (it.type === 'game') {
    if (!GAME_KINDS.includes(d.kind as never)) out.push(`game kind "${String(d.kind)}" is not one of ${GAME_KINDS.join(', ')}`);
    const prompts = Array.isArray(d.prompts) ? d.prompts as { id?: string; text?: string; ages?: string[] }[] : [];
    if (!prompts.length) out.push('needs at least one prompt');
    for (const p of prompts) {
      if (!p.text || p.text.length > LIMITS.text || contact.test(p.text)) out.push(`prompt ${p.id} has no text, too much text or contact details`);
      for (const a of p.ages || []) if (!AGES.includes(a as never)) out.push(`prompt ${p.id}: age band "${a}" is unknown`);
    }
  }
  if (it.type === 'collectible') {
    if (!CATEGORIES.includes(d.category as never)) out.push(`category "${String(d.category)}" is not one of ${CATEGORIES.join(', ')}`);
    if (!it.rarity) out.push('needs a rarity');
    const places = [...(d.places as string[] || []), ...(d.often as string[] || [])];
    for (const p of places) if (![...PLACE_KINDS, ...LANDMARK_KINDS].includes(p as never)) out.push(`place "${p}" is unknown`);
    for (const k of Object.keys(d.unlock as object || {})) if (!UNLOCKS.includes(k as never)) out.push(`unlock "${k}" is unknown`);
    if (!(it.fact && it.answer && d.question && d.hint && d.icon)) out.push('needs a fact, a question, an answer, a hint and an icon');
    if (/\b(drive|go) to\b/i.test(String(d.hint || ''))) out.push('a hint says where a card lives, never where to drive');
  }
  if (it.type === 'beat') {
    const has = (l: readonly string[], v: unknown) => l.includes(v as never);
    if (!has(Object.keys(BEAT_KINDS), d.kind)) out.push('unknown beat kind');
    if (!it.voice.say) out.push('needs a say line');
    if (it.text.length > 80) out.push('card text over 80 letters');
    if (d.weight != null && !(typeof d.weight === 'number' && d.weight >= 0 && d.weight <= 10)) out.push('weight is not 0 to 10');
    if (d.kind === 'world' && !has(EFFECTS, d.effect)) out.push('needs an effect');
    if (d.kind === 'hitchhiker' && !(it.voice.bye && d.emoji)) out.push('needs an emoji and a goodbye line');
    if (d.kind === 'chase' && !(it.voice.caught && typeof d.miles === 'number' && d.miles >= 0.1 && d.miles <= 1)) out.push('needs miles (0.1 to 1) and a caught line');
    if (d.kind === 'box' && !(Number.isInteger(d.gems) && (d.gems as number) >= 0 && (d.gems as number) <= 10)) out.push('needs gems from 0 to 10');
    if ((d.kind === 'dare' || d.kind === 'voice') && new RegExp(DARE_BANNED, 'i').test(it.text + ' ' + String(d.sub ?? ''))) out.push('a dare may not involve belts, the driver, windows, doors, the screen or anyone outside');
    if ((d.kind === 'gag' || d.kind === 'world') && (!has(SOUNDS, d.sound) || has(RUDE_SOUNDS, d.sound) && (!has(SOUNDS, d.tame) || has(RUDE_SOUNDS, d.tame)))) out.push('needs a known sound, and a tame one for a rude sound');
  }
  if (it.status === 'published') {
    const by = new Set(it.reviewed.map(r => r.split(' ')[0]));
    if (it.origin !== 'team' && !by.has('ai')) out.push('is published without the AI review');
    if (it.origin === 'community' && !by.has('human')) out.push("comes from outside the team and is published without a person's review");
  }
  return out;
}

export const ItemSchema = Base.check(z.superRefine((it, ctx) => {
  for (const message of rules(it)) ctx.issues.push({ code: 'custom', message, input: it });
}));

export const BundleSchema = z.object({
  schema: z.literal(1),
  version: z.string(),
  built: z.optional(z.string()),
  counts: z.optional(z.record(z.string(), z.number())),
  config: z.optional(z.record(z.string(), z.unknown())),
  items: z.array(z.unknown()),
});

/** Checks a bundle. Returns the items that pass, and the problems of the ones that don't. ok is false if the bundle itself is wrong. */
export function checkBundle(b: unknown): { ok: boolean; items: Item[]; dropped: { id: string; problems: string[] }[] } {
  const top = BundleSchema.safeParse(b);
  if (!top.success) return { ok: false, items: [], dropped: [{ id: '(bundle)', problems: top.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) }] };
  const items: Item[] = [], dropped: { id: string; problems: string[] }[] = [];
  for (const raw of top.data.items) {
    const r = ItemSchema.safeParse(raw);
    if (r.success) items.push(r.data);
    else dropped.push({ id: String((raw as { id?: unknown })?.id ?? '?'), problems: r.error.issues.map(i => (i.path.length ? i.path.join('.') + ': ' : '') + i.message) });
  }
  return { ok: true, items, dropped };
}

/** content/schema.json: the word lists for the Python content build and the studio. Generated; never edit it by hand. */
export function schemaJson() {
  return {
    about: 'Generated from src/content/schema.ts by `node tools/content_schema.mts write`: edit that file, not this one. The words the content model allows. tools/build_content.py checks every item against these and fails the build on anything else; the build then checks the bundle with the Zod schema too.',
    types: { ...TYPES, ...CHEST_TYPES }, ages: AGES, difficulties: DIFFICULTIES, difficultyAges: DIFFICULTY_AGES, topics: TOPICS, themes: THEMES, placeKinds: PLACE_KINDS, landmarkKinds: LANDMARK_KINDS,
    rarities: RARITIES, statuses: STATUSES, origins: ORIGINS, gameKinds: GAME_KINDS, categories: CATEGORIES, unlocks: UNLOCKS,
    beatKinds: BEAT_KINDS, sounds: SOUNDS, rudeSounds: RUDE_SOUNDS, effects: EFFECTS, dareBanned: DARE_BANNED,
    chestTypes: Object.keys(CHEST_TYPES), packSounds: PACK_SOUNDS, potionEffects: POTION_EFFECTS, note: NOTE,
    limits: LIMITS, contactPattern: CONTACT,
  };
}
