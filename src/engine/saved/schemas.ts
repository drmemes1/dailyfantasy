// What Groo keeps on this device, one entry per saved value, with the localStorage key it used before F3.
// A value that doesn't match its schema is dropped and the default is used, so bad or old data can never break the game.
// Nothing here is sent anywhere. Children's names live only inside `family`, on this device (RULES.md section 0).
import * as z from 'zod/mini';

const onOff = z.enum(['on', 'off']);
const text = z.string().check(z.maxLength(2_000_000));   // a drawing is a data: URL, so allow it to be large

export const SAVED = {
  found: { old: 'tr_found', json: true, schema: z.array(z.union([z.number(), z.string()])), empty: [] as (number | string)[] },
  fieldNotes: { old:'groo_field_notes', json:true, schema:z.array(z.string()).check(z.maxLength(128)), empty:[] as string[] },
  promptHistory: { old:'groo_prompt_history', json:true, schema:z.array(z.string()).check(z.maxLength(128)), empty:[] as string[] },
  asked: { old: 'tr_asked', json: true, schema: z.array(z.union([z.number(), z.string()])), empty: [] as (number | string)[] },
  score: {
    old: 'tr_score', json: true,
    schema: z.object({ calm: z.optional(z.number()), hearts: z.optional(z.number()), spots: z.optional(z.number()) }),
    empty: {} as { calm?: number; hearts?: number; spots?: number },
  },
  disc: { old: 'tr_disc', json: true, schema: z.record(z.string(), z.number()), empty: {} as Record<string, number> },
  journal: {
    old: 'tr_journal', json: true,
    schema: z.array(z.object({ name: z.string(), type: z.optional(z.string()), date: z.string() })),
    empty: [] as { name: string; type?: string; date: string }[],
  },
  journalOn: { old: 'tr_journal_on', json: false, schema: onOff, empty: null as 'on' | 'off' | null },
  map: { old: 'tr_map', json: false, schema: onOff, empty: null as 'on' | 'off' | null },
  nick: { old: 'tr_nick', json: false, schema: onOff, empty: null as 'on' | 'off' | null },   // retired: storybook names are gone (real places only)
  // The family's places: real places whose fun fact they have heard (the Garage shows them as a collection; Juniper doesn't
  // offer the same fact twice). A name and a kind only, never where or when: no location history (RULES.md section 0).
  // On this device only; syncing it to the family account needs the owner's approval.
  // What each rider has seen and heard (src/engine/welcome): the introduction, the how-to, each mini-game's rules (a count),
  // tours, trips and the last trip's date, per rider id. Never a name, a place or a voice. On this device only.
  seen: {
    old: 'groo_seen', json: true,
    schema: z.object({
      riders: z.record(z.string().check(z.maxLength(40)), z.object({
        intro: z.optional(z.number()), howto: z.optional(z.number()), trips: z.optional(z.number()), lastTrip: z.optional(z.string().check(z.maxLength(10))),
        games: z.optional(z.record(z.string().check(z.maxLength(40)), z.number())), tours: z.optional(z.record(z.string().check(z.maxLength(40)), z.number())),
      })),
      family: z.object({
        last: z.optional(z.record(z.string().check(z.maxLength(40)), z.string().check(z.maxLength(60)))), tip: z.optional(z.number()),
        cur: z.optional(z.object({ stars: z.optional(z.number()), cards: z.optional(z.number()), places: z.optional(z.number()) })),
        prev: z.optional(z.object({ stars: z.optional(z.number()), cards: z.optional(z.number()), places: z.optional(z.number()) })),
      }),
    }),
    empty: { riders: {}, family: {} } as import('../welcome').Seen,
  },
  places: {
    old: 'groo_places', json: true,
    schema: z.array(z.object({ key: z.string().check(z.maxLength(300)), name: z.string().check(z.maxLength(200)), type: z.string().check(z.maxLength(40)) })).check(z.maxLength(500)),
    empty: [] as { key: string; name: string; type: string }[],
  },
  mapstyle: { old: 'tr_mapstyle', json: false, schema: z.string().check(z.maxLength(20)), empty: null as string | null },
  tileurl: { old: 'tr_tileurl', json: false, schema: z.string().check(z.maxLength(500)), empty: null as string | null },
  ride: {
    old: 'tr_ride', json: true,
    schema: z.object({ shape: z.optional(z.string()), paint: z.optional(z.string()), wrap: z.optional(z.string()) }),
    empty: {} as { shape?: string; paint?: string },
  },
  // The first visit is done (Part A), and whether Grown-ups turned the microphone off.
  welcomed: { old: 'groo_welcomed', json: false, schema: onOff, empty: null as 'on' | 'off' | null },
  autoMic: { old: 'groo_auto_mic', json: false, schema: onOff, empty: null as 'on' | 'off' | null },
  mic: { old: 'groo_mic', json: false, schema: onOff, empty: null as 'on' | 'off' | null },
  // How hard the questions are (Part A): easier, mixed or harder. Unset means mixed.
  level: { old: 'groo_level', json: false, schema: z.enum(['easier', 'mixed', 'harder']), empty: null as 'easier' | 'mixed' | 'harder' | null },
  drawing: { old: 'tr_drawing', json: false, schema: text, empty: null as string | null },
  family: {
    old: 'groo_family', json: true,
    // family.js cleans every rider field itself; here we only check the overall shape.
    schema: z.object({
      riders: z.optional(z.array(z.record(z.string(), z.unknown())).check(z.maxLength(8))),
      energy: z.optional(z.string()),
      names: z.optional(z.boolean()),
    }),
    empty: {} as { riders?: Record<string, unknown>[]; energy?: string; names?: boolean },
  },
  moments: {
    old: 'groo_moments', json: true,
    schema: z.array(z.object({ date: z.string(), title: z.string(), prompt: z.string(), who: z.array(z.string()) })),
    empty: [] as { date: string; title: string; prompt: string; who: string[] }[],
  },
  used: { old: 'groo_used', json: true, schema: z.array(z.string()), empty: [] as string[] },
  // The family's card book (F4a): when each card was first found and how many times, and the reward keys already counted.
  // New in F3's version 1 with no old key, so it needs no migration.
  collection: {
    old: 'groo_collection', json: true,
    schema: z.object({
      owned: z.record(z.string(), z.object({ first: z.string(), finds: z.number() })),
      keys: z.array(z.string()).check(z.maxLength(1000)),
    }),
    empty: { owned: {}, keys: [] } as { owned: Record<string, { first: string; finds: number }>; keys: string[] },
  },
  // The stars ledger (called gems until December 2026, hence the key): append-only, never trimmed, so the balance is
  // always the sum of it. Version 2 added the reasons 'answer' and 'calm'.
  gems: {
    old: 'groo_gems', json: true,
    schema: z.array(z.object({
      id: z.string(), rewardKey: z.string(), profileId: z.string(), amount: z.number().check(z.int()),
      reason: z.enum(['answer', 'calm', 'discovery', 'duplicate', 'mission', 'kindness', 'purchase']), ref: z.string(), at: z.number(),
    })),
    empty: [] as { id: string; rewardKey: string; profileId: string; amount: number; reason: 'answer' | 'calm' | 'discovery' | 'duplicate' | 'mission' | 'kindness' | 'purchase'; ref: string; at: number }[],
  },
  // The surprise layer's grown-ups settings: Silly sounds (off swaps rude sounds for tame ones) and Map treasures
  // (off, nearby only, everywhere). Both optional, so older saved values still read; unset means the default.
  surprises: {
    old: 'groo_surprises', json: true,
    schema: z.object({ silly: z.optional(onOff), treasures: z.optional(z.enum(['off', 'nearby', 'everywhere'])) }),
    empty: {} as { silly?: 'on' | 'off'; treasures?: 'off' | 'nearby' | 'everywhere' },
  },
  // Only family totals and cosmetic choices. No visits, timestamps or location.
  buddies: {
    old: 'groo_buddies', json: true,
    schema: z.object({ finds:z.number(), selected:z.number(), bonds:z.array(z.number()), gear:z.array(z.string()) }),
    empty: {finds:0, selected:-1, bonds:[], gear:[]} as {finds:number; selected:number; bonds:number[]; gear:string[]},
  },
  // Chest mini-games (docs/MINIGAMES.md): the last game, how many were played, and the set pieces found. Nothing about
  // who played or what was said. Only the overall shape is checked here (it sits in every trip's start-up scripts); the
  // mini-games read it defensively. New key, no old data, so it needs no migration.
  minigames: {
    old: 'groo_minigames', json: true,
    schema: z.record(z.string(), z.unknown()),
    empty: {} as { last?: string; played?: number; sets?: Record<string, string[]> },
  },
  // Owner tester mode (docs/LISTENING.md): switched on from the tester page by the owner's account (an admin with every
  // permission), on this device only, until the date given; the page checks the account again on every visit. It makes
  // on-device features and the test tools available; it never turns on any cloud speech for children. New key, no old
  // data, so it needs no migration. car: the Hey Groo pass for this car (tester.html), optional, so older values still fit.
  tester: {
    old: 'groo_tester', json: true,
    schema: z.object({ uid: z.optional(z.string()), until: z.optional(z.number()), car: z.optional(z.string()) }),
    empty: {} as { uid?: string; until?: number; car?: string },
  },
} as const;

export type SavedName = keyof typeof SAVED;
export type SavedValue<K extends SavedName> = (typeof SAVED)[K]['empty'];

/** Checks a value against its schema. Returns the value, or undefined when it doesn't fit. */
export function check<K extends SavedName>(name: K, value: unknown): SavedValue<K> | undefined {
  const r = SAVED[name].schema.safeParse(value);
  return r.success ? (r.data as SavedValue<K>) : undefined;
}
