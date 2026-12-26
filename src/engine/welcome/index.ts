// What each rider has already seen and heard, so Juniper stops repeating herself (behind the `welcomeTiers` flag).
// Pure logic over the saved value `seen` (src/engine/saved/schemas.ts): no DOM, no audio, tested in tests/unit.
//
// Kept on this device, per rider profile (the family's own rider ids; a car with nobody set up counts as `family`):
// the introduction and the how-to heard, each mini-game's rules heard (a count), the garage and card-book tours, the
// number of trips and the last trip's date. Never a name, a place or a voice. Syncing it to the family account waits for
// sign-in and the owner's approval, like every child's progress (RULES.md section 0).
//
// Greetings come in tiers (docs/WELCOME.md):
//   first      nobody in the car has heard the introduction: the full introduction, then how to play
//   newcomer   someone new joined a family that has played before: their name, a short welcome and the short how-to,
//              without the long version for everyone else
//   early      trips 2 to 5: a short greeting and one new tip each time
//   returning  30 days or more since the last trip: a short refresher
//   regular    one line by a rider's first name, and something from last time
// Every tier has several lines, and a line never plays twice in a row.

export const FAMILY = 'family';
export const RETURNING_DAYS = 30;
export const EARLY_TRIPS = 5;
/** Each mini-game explains its rules this many times for a rider, then starts with a one-line reminder. */
export const FULL_RULES = 2;

export type RiderSeen = {
  intro?: number; howto?: number; trips?: number; lastTrip?: string;
  games?: Record<string, number>; tours?: Record<string, number>;
};
export type TripSummary = { stars?: number; cards?: number; places?: number };
export type Seen = {
  riders: Record<string, RiderSeen>;
  /** The family's own: the last line of each tier (no repeats back to back), the next tip, this and last trip's summary. */
  family: { last?: Record<string, string>; tip?: number; cur?: TripSummary; prev?: TripSummary };
};
export const emptySeen = (): Seen => ({ riders: {}, family: {} });

export type Tier = 'first' | 'newcomer' | 'early' | 'returning' | 'regular';
/** A line's tier (content/welcome.json): the greetings, and howto, tip and last-time lines. */
export type LineTier = Tier | 'howto' | 'short' | 'tip' | 'last_stars' | 'last_cards' | 'last_places';
export type WelcomeLine = { id: string; tier: LineTier };
/** One step of the greeting: a recorded line, or a rider's name (said from the names pack on the device, or a callsign). */
export type Step = { clip: string } | { name: string };
export type Plan = { tier: Tier; steps: Step[]; newcomers: string[] };

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const ids = (riders: readonly { id: string }[]) => (riders.length ? riders.map(r => r.id) : [FAMILY]);

/** A line of this tier, never the one that played last time. Records it in `seen` (returns a new object). */
export function pickLine(seen: Seen, lines: readonly WelcomeLine[], tier: LineTier, rand: () => number): { id: string | null; seen: Seen } {
  const all = lines.filter(l => l.tier === tier).map(l => l.id);
  if (!all.length) return { id: null, seen };
  const last = seen.family.last?.[tier];
  const pool = all.length > 1 ? all.filter(id => id !== last) : all;
  const id = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  return { id, seen: { ...seen, family: { ...seen.family, last: { ...seen.family.last, [tier]: id } } } };
}

/** Which tier this trip's greeting is, for the riders in the car today. */
export function tierOf(seen: Seen, riders: readonly { id: string }[], now: number): { tier: Tier; newcomers: string[] } {
  const who = ids(riders), r = (id: string) => seen.riders[id] ?? {};
  const newcomers = who.filter(id => !r(id).intro);
  if (newcomers.length === who.length) return { tier: 'first', newcomers };
  if (newcomers.length) return { tier: 'newcomer', newcomers };
  const last = who.map(id => r(id).lastTrip).filter((d): d is string => !!d).sort().pop();
  if (last && daysBetween(last, day(now)) >= RETURNING_DAYS) return { tier: 'returning', newcomers };
  const trips = Math.max(0, ...who.map(id => r(id).trips ?? 0));   // trips before this one
  return { tier: trips < EARLY_TRIPS ? 'early' : 'regular', newcomers };
}

/**
 * This trip's greeting, and `seen` with the trip counted: every rider in the car has a trip more and today's date; anyone
 * who hears the introduction or the how-to has it marked. Call once, at the start of the trip.
 */
export function planWelcome(seen: Seen, riders: readonly { id: string; spoken?: boolean }[], lines: readonly WelcomeLine[], now: number, rand: () => number, quick=false): Plan & { seen: Seen } {
  const { tier, newcomers } = tierOf(seen, riders, now);
  const steps: Step[] = [];
  let s = seen;
  const line = (t: LineTier) => { const p = pickLine(s, lines, t, rand); s = p.seen; if (p.id) steps.push({ clip: p.id }); return p.id; };
  if (tier === 'first') { line('first'); if(!quick)line('howto'); }
  else if (tier === 'newcomer') {
    for (const id of newcomers) { const r = riders.find(x => x.id === id); if (r?.spoken) steps.push({ name: id }); }
    line('newcomer'); line('short');
  } else if (tier === 'returning') { line('returning'); line('short'); }
  else if (tier === 'early') {
    line('early');
    const tips = lines.filter(l => l.tier === 'tip').map(l => l.id), n = s.family.tip ?? 0;
    if (tips.length) { steps.push({ clip: tips[n % tips.length] }); s = { ...s, family: { ...s.family, tip: n + 1 } }; }
  } else {
    const named = riders.filter(r => r.spoken);
    if (named.length) steps.push({ name: named[Math.floor(rand() * named.length) % named.length].id });
    line('regular');
    const prev = s.family.cur ?? {};   // what happened on the trip before this one
    const what: LineTier | null = (prev.places ?? 0) > 0 ? 'last_places' : (prev.cards ?? 0) > 0 ? 'last_cards' : (prev.stars ?? 0) > 0 ? 'last_stars' : null;
    if (what) line(what);
  }
  const today = day(now), heardIntro = tier === 'first' || tier === 'newcomer';
  const rs = { ...s.riders };
  for (const id of ids(riders)) {
    const r = { ...(rs[id] ?? {}) };
    r.trips = (r.trips ?? 0) + 1; r.lastTrip = today;
    if (heardIntro && !r.intro) r.intro = now;
    if (tier === 'first' && !quick && !r.howto) r.howto = now;
    rs[id] = r;
  }
  s = { riders: rs, family: { ...s.family, prev: s.family.cur ?? {}, cur: {} } };
  return { tier, steps, newcomers, seen: s };
}

/** Counts something that happened on this trip, for "last time" on the next one. */
export function tally(seen: Seen, what: keyof TripSummary, n = 1): Seen {
  const cur = { ...(seen.family.cur ?? {}) };
  cur[what] = (cur[what] ?? 0) + n;
  return { ...seen, family: { ...seen.family, cur } };
}

/** How many times the riders in the car have all heard a mini-game's rules: the fewest of them. */
export function rulesHeard(seen: Seen, riders: readonly { id: string }[], game: string): number {
  return Math.min(...ids(riders).map(id => seen.riders[id]?.games?.[game] ?? 0));
}
/** Full rules (the first two times for every rider in the car) or the one-line reminder. */
export const fullRules = (seen: Seen, riders: readonly { id: string }[], game: string) => rulesHeard(seen, riders, game) < FULL_RULES;
export function heardRules(seen: Seen, riders: readonly { id: string }[], game: string): Seen {
  const rs = { ...seen.riders };
  for (const id of ids(riders)) { const r = rs[id] ?? {}; rs[id] = { ...r, games: { ...r.games, [game]: (r.games?.[game] ?? 0) + 1 } }; }
  return { ...seen, riders: rs };
}

/** A tour done (garage, collection), for the riders in the car. The first time is kept. */
export function toured(seen: Seen, riders: readonly { id: string }[], tour: string, now: number): Seen {
  const rs = { ...seen.riders };
  for (const id of ids(riders)) { const r = rs[id] ?? {}; if (!r.tours?.[tour]) rs[id] = { ...r, tours: { ...r.tours, [tour]: now } }; }
  return { ...seen, riders: rs };
}
export function heardHowto(seen: Seen, riders: readonly { id: string }[], now: number): Seen {
  const rs = { ...seen.riders };
  for (const id of ids(riders)) rs[id] = { ...(rs[id] ?? {}), howto: now };
  return { ...seen, riders: rs };
}

/** Grown-ups' "Replay the introduction": the next trip starts with the full introduction for everyone. Trips are kept. */
export function replayIntro(seen: Seen): Seen {
  const rs: Record<string, RiderSeen> = {};
  for (const [id, r] of Object.entries(seen.riders)) { const { intro: _i, howto: _h, ...rest } = r; rs[id] = rest; }
  return { ...seen, riders: rs };
}
/** Tester mode's "Reset what I've seen": everything, as if the family had never played. */
export const resetSeen = (): Seen => emptySeen();

/** The one-line reminder that replaces a game's rules line once heard: mg_<game>_remind1, 2, 1, 2... (never twice in a row). */
export const remindLine = (game: string, heard: number) => `mg_${game}_remind${(heard % 2) + 1}`;
