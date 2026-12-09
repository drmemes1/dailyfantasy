// Words for the chest mini-games' content (docs/MINIGAMES.md). Part of the content schema (schema.ts re-exports them),
// kept in their own file with no Zod so the games (surprises.js) and the Studio can use them.

/** The content types the chest games play, and how each item's recordings are named from its id. One list for the
 *  content build (tools/build_content.py, through content/schema.json), the Studio Library and the games. */
export const CHEST_TYPES = {
  riddle: 'Locked Box: a riddle, its answer, other accepted answers and three hints, each easier than the last.',
  soundpack: 'Echo Shell: a themed pack of sounds made on the device, each with its name ("moo=cow").',
  egg: 'Mystery Egg: an egg, the five creatures it can hatch (a set) and their hatch lines.',
  tune: 'Music Box: a public-domain tune as note data, with its title and other accepted titles.',
  scrap: 'Treasure map scrap: three things to spot outside. Three scraps make a whole map.',
  spy: 'Magic compass: something to spy, how Juniper says it, a hint, and the kind of map place it is, if any.',
  story: 'Story stone: how Juniper starts a story and how she ends it.',
  potion: 'Potion bottle: a would-you-rather whose answer changes the car on the map (tiny, bouncy or see-through).',
} as const;
export type ChestType = keyof typeof CHEST_TYPES;
/** The same types by name alone: the start-up content check needs only these, not the descriptions. */
export const CHEST_TYPE_IDS = ['riddle', 'soundpack', 'egg', 'tune', 'scrap', 'spy', 'story', 'potion'] as const satisfies readonly ChestType[];

/** Sounds a sound pack may use: made on the device (src/minigames/sfx.ts and the gag sounds), all tame. */
export const PACK_SOUNDS = ['moo', 'baa', 'oink', 'cluck', 'neigh', 'beep', 'siren', 'bell', 'train', 'splash', 'wave', 'gull', 'foghorn', 'bubbles',
  'boing', 'squeak', 'honk', 'pop', 'quack', 'zap', 'whoosh', 'slide', 'drumroll', 'hiccup', 'sneeze', 'splat'] as const;
/** What a potion does to the car on the map for about a mile. */
export const POTION_EFFECTS = ['tiny', 'bouncy', 'ghost'] as const;
/** One note of a tune: C4, F#4, Bb3 or R (a rest), with an optional length in beats (G4:2). */
export const NOTE = String.raw`^(?:R|[A-G][#b]?[2-6])(?::(?:[1-4](?:\.\d+)?|0?\.\d+))?$`;

/** Each item's recordings, from its fields: [clip id, words]. The build records them; the games say them by these ids. */
export function chestClips(id: string, type: string, d: Record<string, any>): Array<[string, string]> {
  const L = (v: unknown) => (Array.isArray(v) ? v : []).map(x => String(x ?? '').trim()).filter(Boolean);
  const out: Array<[string, string]> = d.say ? [[id, String(d.say)]] : [];
  if (type === 'riddle') { L(d.hints).forEach((h, i) => out.push([`${id}_h${i + 1}`, h])); if (d.answer) out.push([`${id}_a`, String(d.answer)]); }
  if (type === 'soundpack') L(d.sounds).forEach((s, i) => { const n = s.split('=')[1]?.trim(); if (n) out.push([`${id}_${i + 1}`, n]); });
  if (type === 'egg') L(d.hatch).forEach((h, i) => out.push([`${id}_c${i + 1}`, h]));
  if (type === 'scrap') L(d.clues).forEach((c, i) => out.push([`${id}_${i + 1}`, c]));
  if (type === 'spy' && d.hint) out.push([`${id}_h`, String(d.hint)]);
  if (type === 'story' && d.ending) out.push([`${id}_end`, String(d.ending)]);
  return out;
}

/** What is wrong with a chest-game item, in words: the same checks as the content build (tools/build_content.py
 *  chest_problems), shown by the Studio Library before anything is saved. */
export function chestProblems(type: string, d: Record<string, any>, card: string): string[] {
  const L = (v: unknown) => (Array.isArray(v) ? v : []).map(x => String(x ?? '').trim()).filter(Boolean);
  const out: string[] = [];
  if (!String(d.say ?? '').trim()) out.push('needs what Juniper says');
  if (card.length > 80) out.push('card is longer than 80 letters');
  if (type === 'riddle') { if (!String(d.answer ?? '').trim()) out.push('needs an answer'); if (L(d.hints).length !== 3) out.push('needs three hints, each easier than the last'); }
  if (type === 'soundpack') {
    const s = L(d.sounds);
    if (s.length < 3 || s.length > 8) out.push('needs 3 to 8 sounds, each written sound=name (moo=cow)');
    for (const x of s) { const [snd, name] = x.split('='); if (!(PACK_SOUNDS as readonly string[]).includes(snd?.trim()) || !name?.trim()) out.push(`"${x}" must be one of the sounds, then = and a name`); }
  }
  if (type === 'egg') {
    if (L(d.creatures).length !== 5 || L(d.hatch).length !== 5) out.push('needs five creatures ("🐉 Ember") and five hatch lines');
    for (const c of L(d.creatures)) if (c.split(/\s+/).length < 2) out.push(`creature "${c}" needs an emoji, a space and a name`);
  }
  if (type === 'tune') {
    const n = String(d.notes ?? '').trim().split(/\s+/).filter(Boolean), re = new RegExp(NOTE);
    if (n.length < 6 || n.length > 40 || !n.every(x => re.test(x))) out.push('notes must be 6 to 40 notes like C4 D4 E4:2 (R for a rest)');
    if (d.bpm != null && d.bpm !== '' && !(Number.isInteger(Number(d.bpm)) && Number(d.bpm) >= 60 && Number(d.bpm) <= 180)) out.push('bpm must be 60 to 180');
  }
  if (type === 'scrap' && L(d.clues).length !== 3) out.push('needs three clues');
  if (/\bdriver\b|steering|unbuckl|seat ?belt|window down|get out/i.test([...L(d.clues), d.say, d.hint].join(' '))) out.push('spotting is for passengers: never the driver, seat belts, windows or getting out');
  if (type === 'spy') { if (!String(d.hint ?? '').trim()) out.push('needs a hint'); if (!/^[a-z]/i.test(card)) out.push('the thing to spy must start with a letter'); }
  if (type === 'story' && !String(d.ending ?? '').trim()) out.push('needs an ending');
  if (type === 'potion' && !(POTION_EFFECTS.includes(d.a) && POTION_EFFECTS.includes(d.b) && d.a !== d.b)) out.push('a and b must be two different effects: tiny, bouncy or ghost');
  return out;
}
