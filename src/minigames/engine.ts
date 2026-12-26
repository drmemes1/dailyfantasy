import {crewGames,earnStamp} from './crew';
import {familyRequest,remaining,stopTurn,needsHelp} from './companion';
// Chest mini-games (docs/MINIGAMES.md): short games, played by voice or noise only, that start when a chest opens.
//
// A game is a definition plus content: an intro, rounds (each a prompt, a listening window, a hint ladder and a reveal),
// a finish and a prize. The engine runs every game the same way, so a new game never changes this file:
//   * turns rotate through the riders who play (never the driver), and a younger rider gets the easy round;
//   * every window has three outcomes: right, wrong or not sure. "Not sure" always gets a kind line and a hint, never
//     a "wrong"; a miss moves down the hint ladder; at the bottom Juniper reveals the answer with praise. Nobody loses;
//   * when words can't be understood (no microphone, no on-device speech, or it keeps failing), Juniper offers two
//     spoken choices and any noise after the right one counts, or she reveals the answer with praise;
//   * "skip", "again" and "pause" work at any time; "stop the game" (or "skip" twice) ends it kindly;
//   * sharp turns and stop-and-go pause the game, which then carries on or wraps up;
//   * the prize never depends on speed, and a miss still gets a small one.
// Nothing here touches the screen's controls: the game lives in the surprise card, which has nothing to tap.
// Pure logic with an injected host, so it is unit tested (tests/unit/minigames.test.ts) and the Studio can drive it.

import { FULL_RULES, remindLine } from '../engine/welcome';
export type Level = 'easy' | 'medium' | 'hard';
export type Rarity = 'common' | 'rare' | 'golden';
export type Size = 'quick' | 'big';
export type Outcome = 'right' | 'wrong' | 'unsure';
export type Command = 'skip' | 'again' | 'pause' | 'resume' | 'stop' | 'rules';   // rules: "how do I play?"

/** One recording: its id (the card text comes from content), or an item's own line with its words (riddles, tunes). */
export type Line = string | { clip: string; text: string } | { sound: string };
/** Something Juniper says: one line, or a few of them in a row ("three", "and", "five"). */
export type Say = Line | readonly Line[];

/** A rider who plays. Name is shown on the card only; Juniper says it from the names pack on this device (host.sayName). */
export interface Player { id: string; name: string; level: Level }

/** What one listening window heard. */
export interface Heard {
  /** right / wrong / unsure, or silent when nobody made a sound. */
  outcome: Outcome | 'silent';
  command?: Command;
  /** Whether words could be understood at all (false: loudness only, or the speech step failed). */
  reliable: boolean;
  /** Words can't be understood on this trip at all (no speech recognizer): use the two choices from now on. */
  never?: boolean;
}

export interface Expect { answer: string; accept?: readonly string[] }

export type Phase='introduction'|'instructions'|'listening'|'interpretation'|'feedback'|'resolution'|'rewards';
export interface Round {
  /** Optional on-device explanation for a help request in a family round. */
  explanation?:Line;
  /** The feedback itself asks a question. Allow a second passenger to answer. */
  followUpMs?:number;
  onFollowUp?:(text:string)=>void;
  /** Inspect a transient, local response. Return only approved lines, never the transcript. */
  react?: (text:string,step:number)=>{reply?:Say;done?:boolean;point?:boolean;team?:number;caption?:string};
  windows?:number;
  caption?:string;

  /** The level this round was made for (an easy rider gets an easy round). */
  level: Level;
  /** Everyone plays this round together (warming the egg, a map clue): no name, no turn. */
  together?: boolean;
  /** Played before the prompt and again on "again" (sounds, notes, a rattle). */
  before?: () => Promise<void>;
  prompt: Say;
  /** answer: listen for words; noise: any sound counts; sustain: a meter fills with sustained sound (humming);
   *  vote: two choices (choices.right and choices.other, read as A and B), the louder cheer picks one. Nobody is wrong. */
  mode: 'family' | 'answer' | 'noise' | 'sustain' | 'vote';
  expect?: Expect;
  /** Each miss or "not sure" moves one step down. After the last, the reveal. */
  hints: readonly Say[];
  /** "replay": a miss plays `before` and the prompt again (once) instead of a hint. */
  retry?: 'hint' | 'replay';
  /** After each hint line (step 1, 2, 3): a few more notes of the tune, say. */
  afterHint?: (step: number) => Promise<void>;
  /** Said with praise when the answer comes out without a right guess. */
  reveal: Say;
  /** The reveal is said on its own, without "The answer was…" (a map clue nobody spotted, a story Juniper carries on). */
  plain?: boolean;
  /** For the two-choice fallback: what Juniper says for the right choice and for the other one. */
  choices?: { right: Say; other: Say };
  listenMs?: number;
  /** sustain: how much sustained sound fills the meter, in ms (about 20 s of humming for the egg). */
  fillMs?: number;
  /** Said when this round is right (instead of a general cheer). */
  yes?: Say;
  /** Said when the reveal comes after a miss (the goblin's silly win, for example). */
  no?: Say;
  /** What quiet means: a kind line and a hint (default), or straight to the reveal (the goblin finished counting). */
  quiet?: 'hint' | 'reveal';
}

export interface RoundResult { player: Player | null; level: Level; outcome: 'right' | 'revealed' | 'skipped'; tries: number; fallback: boolean; answeredInWords?:boolean; picked?: 'a' | 'b'; point?:boolean; points?:number[] }

/** A place near the car for the magic compass: its kind (park, cafe…) and which side it is on, when that is known. */
export interface Nearby { kind: string; side?: 'left' | 'right' | 'ahead' }
/** A content item as the game gets it (Content.query, or the Studio's simulator). */
export interface Item { id: string; type: string; text: string; answer?: string | null; accept?: readonly string[]; difficulty?: string | null; data: Record<string, any> }

export interface Ctx {
  theme?:string;
  players?:readonly Player[];
  rarity: Rarity;
  rand: () => number;
  /** Results so far, for games whose next round depends on the last (a sequence that grows). */
  results: readonly RoundResult[];
  saved: MiniSaved;
  /** A sound made on the device (fades in, below Juniper's voice, obeys Silly sounds). */
  sound(name: string): Promise<void>;
  /** Plays the first `count` notes of a tune from its note data (synthesized on the device, no recordings). */
  notes(seq: string, count: number, bpm?: number): Promise<void>;
  /** Published content of a type (riddles, eggs, tunes…). */
  items(type: string): readonly Item[];
  /** Places near the car for the magic compass. Empty when the map can't tell. Never kept. */
  nearby(): readonly Nearby[];
  /** Changes the car on the map for about a mile (potion bottle). */
  effect(name: string): void;
}

/** A prize besides gems: a card, or a set piece (a creature for a set). */
export type Prize = { kind: 'card' | 'piece'; set: string; id: string; name: string; art?: string; line?: Line; of?: number };

export interface GameDef<I = unknown> {
  id: string;
  size: Size;
  /** Card chip and art. */
  title: string;
  art: string;
  /** Picks the content to play (or makes it, for generated games). null: nothing to play, the engine picks another game. */
  pick(ctx: Ctx): I | null;
  intro(item: I, ctx: Ctx): Say;
  /** The next round for this player, or null when the game is over. */
  round(item: I, player: Player | null, ctx: Ctx): Round | null;
  finish(item: I, ctx: Ctx): Say;
  /** A final question (e.g. choosing the story title) needs room before the reward. */
  closingMs?:number;
  /** A card or set piece, if the game gives one. */
  prize?(item: I, ctx: Ctx): Prize | null;
  /** Plays this content item (the Studio's simulator opens a chest with any item, even one in review). */
  from?(it: Item, ctx: Ctx): I | null;
}

/** Kept on the device (GrooEngine.saved, key `minigames`). */
export interface MiniSaved { last?: string; sets?: Record<string, string[]>; played?: number;
  /** Map treasure chests found today (the surprise layer's "chests found today"): the local date and how many. */
  today?: { day: string; n: number } }

export interface Config {
  /** Which games are on. Missing means on. */
  enabled?: Record<string, boolean>;
  /** For each chest rarity, the games it can drop and their weights. */
  loot: Record<Rarity, Record<string, number>>;
  /** Gems for a full game (all right) and for a game with no right answer; in between is shared out. Never speed. */
  gems: Record<Rarity, { all: number; none: number }>;
  /** A duplicate set piece turns into this many gems. */
  duplicateGems: number;
  /** Finishing a set (five creatures from one egg, three map scraps) adds this many gems, once. */
  setBonus?: number;
}

export const DEFAULT_CONFIG: Config = {
  loot: {
    common: { dice: 3, riddle: 3, echo: 2 },
    rare: { riddle: 2, echo: 2, egg: 3, tune: 3, dice: 1 },
    golden: { egg: 3, tune: 3, echo: 1 },
  },
  gems: { common: { all: 4, none: 1 }, rare: { all: 7, none: 2 }, golden: { all: 12, none: 3 } },
  duplicateGems: 3,
  setBonus: 10,
};

/** The engine's own lines (content/minigames.json, recorded by the build). Several of a kind are picked at random. */
export const LINES = {
  open: { common: 'mg_open_common', rare: 'mg_open_rare', golden: 'mg_open_golden' },
  turn: 'mg_turn',              // "your turn!" after the rider's name
  everyone: 'mg_everyone',      // "Everybody!" (nobody to take turns)
  right: ['mg_right_1', 'mg_right_2', 'mg_right_3', 'mg_right_4', 'mg_right_5'],
  unsure: ['mg_unsure_1', 'mg_unsure_2', 'mg_unsure_3'],
  miss: ['mg_miss_1', 'mg_miss_2', 'mg_miss_3'],
  reveal: ['mg_reveal_1', 'mg_reveal_2', 'mg_reveal_3'],
  quiet: 'mg_quiet',            // nobody made a sound: "Shall I tell you?"
  wasIt: 'mg_was_it',           // "Was it…"
  or: 'mg_or',                  // "…or…"
  noiseRight: 'mg_noise_right', // "Make a noise for the right one!"
  skip: 'mg_skip',
  again: 'mg_again',
  pause: 'mg_pause',
  ready: 'mg_ready',            // "Ready to carry on? Make a noise!"
  resume: 'mg_resume',
  wrap: 'mg_wrap',              // a hold went on too long: "let's finish there"
  stop: 'mg_stop',              // a grown-up ended it: kind, with the small prize
  hold: 'mg_hold',              // a sharp turn: "Hold on a moment…"
  gems: 'mg_gems',
  duplicate: 'mg_duplicate',
  setDone: 'mg_set_done',      // a set is complete: the bonus
  voteA: 'mg_vote_a',          // "Cheer for…"
  voteB: 'mg_vote_b',          // "…or cheer for…"
  votePicked: 'mg_vote_picked',
} as const;

export interface Card { title: string; art: string; text: string; sub?: string; who?: string; meter?: number | null; listening?: boolean; golden?: boolean }

export interface Host {
  guiding?:()=>boolean;
  localWords?:(ms:number,expect?:Expect)=>Promise<string>;
  phase?:(phase:Phase)=>void;
  caption?:(text:string)=>void;
  theme?:string;
  rand(): number;
  now(): number;
  /** The riders who play, in order. Never the driver (unless a grown-up said the driver plays along). */
  players(): Player[];
  /** Says a line (its recording) and shows its text on the card; with `more`, adds it to the text already there.
   *  text: an item's own words (otherwise the line's words come from content). */
  say(id: string, more?: boolean, text?: string): Promise<void>;
  /** Juniper says a rider's name from the names pack on this device, or their callsign. Never sent anywhere. */
  sayName(p: Player): Promise<void>;
  card(c: Card): void;
  /** A listening window for words (the existing window and the on-device matcher). null: no microphone. */
  listen: ((o: { ms: number; expect?: Expect; level: Level }) => Promise<Heard>) | null;
  /** A loudness-only window: did anyone make a sound? level gets 0 to 1 while it is open. null when there is no microphone. */
  loud(ms: number, level?: (l: number) => void): Promise<boolean | null>;
  /** ms still to hold for a sharp turn or stop-and-go (0 when clear). */
  hold(): number;
  /** Quiet time, or the trip ended: wrap up. */
  over(): boolean;
  wait(ms: number): Promise<void>;
  /** Adds stars (the one currency; `gems` is the old name) with a reward key, counted once only. False when the key was used. */
  gems(key: string, n: number, ref: string): boolean;
  saved: { get(): MiniSaved; set(v: MiniSaved): void };
  /** A sound made on the device (src/minigames/sfx.ts): fades in, below Juniper's voice, obeys Silly sounds. */
  sound(name: string): Promise<void>;
  /** Plays notes synthesized on the device (src/minigames/sfx.ts). */
  notes?(seq: string, count: number, bpm?: number): Promise<void>;
  /** Published content of a type. */
  items?(type: string): readonly Item[];
  /** welcomeTiers: how many times the riders playing have all heard this game's rules (null: not counted). */
  rules?(game: string): number | null;
  /** welcomeTiers: the riders playing heard this game's rules once more. */
  heardRules?(game: string): void;
  /** Whether a line exists in content (a reminder that hasn't been written falls back to the full rules). */
  has?(id: string): boolean;
  /** Use an optional response at most once this ride. */
  useReply?(id:string):boolean;
  announce?(game:string):Promise<void>;
  nearby?(): readonly Nearby[];
  effect?(name: string): void;
}

// ---------------------------------------------------------------- choosing a game

/** Which game a chest of this rarity starts. Weighted, only games that are on and have content, never the last one again. */
export function pickGame(rarity: Rarity, games: readonly GameDef<any>[], cfg: Config, last: string | undefined, rand: () => number, has: (g: GameDef<any>) => boolean = () => true): GameDef<any> | null {
  const table = cfg.loot[rarity] || {};
  const pool = games.filter(g => (table[g.id] ?? 0) > 0 && cfg.enabled?.[g.id] !== false && has(g));
  const fresh = pool.length > 1 ? pool.filter(g => g.id !== last) : pool;
  const total = fresh.reduce((s, g) => s + table[g.id], 0);
  let r = rand() * total;
  for (const g of fresh) { r -= table[g.id]; if (r < 0) return g; }
  return fresh[fresh.length - 1] ?? null;
}

/**
 * A rider's level. Riders are Explorers (children) or Grown-ups. Explorers play the easy rounds, or the medium ones
 * when Grown-ups chose "harder" questions; grown-ups play the hard rounds, or the medium ones with "easier".
 * (Riders saved with the older 7 to 10 band play medium.)
 */
export const levelOfBand = (band: string | undefined, setting?: string | null): Level =>
  band === 'grown-up' ? (setting === 'easier' ? 'medium' : 'hard') : band === '7-10' || setting === 'harder' ? 'medium' : 'easy';

/** Shares the gems out by right answers: all right gets `all`, none right still gets `none`. */
export function gemsFor(results: readonly RoundResult[], g: { all: number; none: number }): number {
  const played = results.filter(r => r.outcome !== 'skipped').length;
  if (!played) return g.none;
  const right = results.filter(r => r.outcome === 'right').length;
  return Math.round(g.none + (g.all - g.none) * (right / played));
}

/** What a listening window means for the game, from the voice engine's result (src/engine/voice). */
export function readResult(r: { kind: string; verdict?: string; command?: string; spoke: boolean; why?: string; transcript?: { text: string } | null }): Heard {
  const text = (r.transcript?.text || '').toLowerCase();
  const reliable = r.why === 'understood', never = r.why === 'no speech provider' || r.why === 'no voice';
  if (/\b(stop|end|finish)\b.*\bgame\b|\bno more\b|\bthat'?s enough\b/.test(text)) return { outcome: 'unsure', command: 'stop', reliable };
  if (r.kind === 'command') {
    const c = r.command === 'skip' ? 'skip' : r.command === 'repeat' ? 'again' : r.command === 'pause' ? 'pause' : r.command === 'resume' ? 'resume' : r.command === 'howto' ? 'rules' : null;
    if (c) return { outcome: 'unsure', command: c, reliable };
  }
  if (never) return { outcome: r.spoke ? 'unsure' : 'silent', reliable, never };
  if (!r.spoke) return { outcome: 'silent', reliable };
  if (r.kind === 'answer') return { outcome: r.verdict === 'right' ? 'right' : r.verdict === 'wrong' ? 'wrong' : 'unsure', reliable };
  return { outcome: 'unsure', reliable };   // spoke, but nothing could be understood
}

// ---------------------------------------------------------------- playing one

export interface Played { game: string; results: RoundResult[]; gems: number; prize: Prize | null; duplicate: boolean; complete: boolean; ended: 'finished' | 'stopped' | 'wrapped' }

/** The lines of a Say, in order. */
export const lines = (s: Say): readonly Line[] => typeof s === 'string' || !Array.isArray(s) ? [s as Line] : s as readonly Line[];

/** What a game definition gets from the host. */
export function ctxOf(h: Host, rarity: Rarity, results: RoundResult[], saved: MiniSaved): Ctx {
  return {
    rarity, rand: () => h.rand(), results, saved, theme:h.theme,players:h.players(),
    sound: n => h.sound(n).catch(() => undefined),
    notes: (seq, count, bpm) => (h.notes ? h.notes(seq, count, bpm) : Promise.resolve()).catch(() => undefined),
    items: t => { try { return h.items?.(t) ?? []; } catch { return []; } },
    nearby: () => { try { return h.nearby?.() ?? []; } catch { return []; } },
    effect: n => { try { h.effect?.(n); } catch { /* the map isn't there */ } },
  };
}

const pickOf = (rand: () => number, a: readonly string[]) => a[Math.floor(rand() * a.length) % a.length];
/** Every game finishes within this (about two minutes with the opening and the prize): no new round starts after it. */
export const GAME_MS = 100_000;
const HOLD_LIMIT = 45_000;   // held this long in total (traffic, a run of turns): wrap up kindly
const PAUSE_MS = 30_000;     // "pause": wait this long, then ask once whether to carry on

/** Plays one game to the end. Never throws for a failed listen or line; keeps participation rewards for played rounds. */
export async function play(h: Host, game: GameDef<any>, item: unknown, o: { rarity: Rarity; key: string; cfg?: Config }): Promise<Played> {
  const cfg = o.cfg ?? DEFAULT_CONFIG, saved = h.saved.get();
  const results: RoundResult[] = [];
  const ctx = ctxOf(h, o.rarity, results, saved);
  const base: Omit<Card, 'text'> = { title: game.title, art: game.art, golden: o.rarity === 'golden' };
  let words = !!h.listen, failures = 0, held = 0, skips = 0, ended: Played['ended'] = 'finished', turn = 0, rules: Say = [];
  const phase=(p:Phase)=>h.phase?.(p);
  const say = async (s: Say) => {
    const all = lines(s);
    for (let i = 0; i < all.length; i++) {
      const l = all[i];
      if (typeof l === 'string') await h.say(l, i > 0);
      else if ('sound' in l) await ctx.sound(l.sound);
      else await h.say(l.clip, i > 0, l.text);
    }
  };
  const card = (text: string, extra: Partial<Card> = {}) => h.card({ ...base, text, ...extra });

  /** Waits out sharp turns and stop-and-go. False when it went on too long or the trip is over: wrap up. */
  async function clear(): Promise<boolean> {
    if (h.over()) return false;
    let ms = h.hold();
    if (!ms) return true;
    await h.say(LINES.hold);
    while (ms > 0) {
      held += ms;
      if (held > HOLD_LIMIT || h.over()) return false;
      await h.wait(ms);
      ms = h.hold();
    }
    await h.say(LINES.resume);
    return true;
  }
  /** "pause": wait, then ask once. Any noise carries on; quiet wraps up kindly. */
  async function paused(): Promise<boolean> {
    await h.say(LINES.pause); card('Paused', { sub: 'Say "carry on" when you are ready.' });
    await h.wait(PAUSE_MS);
    await h.say(LINES.ready);
    const heard = await h.loud(5000, l => card('Paused', { listening: true, meter: l }));
    if (!heard) return false;
    await h.say(LINES.resume);
    return true;
  }
  /** One window. Commands are returned for the round to act on. */
  async function hear(r: Round, level: Level): Promise<Heard> {
    if (r.mode !== 'answer' || !words || !h.listen) {
      const s = await h.loud(r.listenMs ?? 5000, l => card('Listening…', { listening: true, meter: l }));
      return { outcome: s == null ? 'silent' : s ? (r.mode === 'answer' ? 'unsure' : 'right') : 'silent', reliable: false };
    }
    let heard: Heard;
    try { heard = await h.listen({ ms: r.listenMs ?? 7000, expect: r.expect, level }); } catch { heard = { outcome: 'unsure', reliable: false }; }
    if (heard.never) words = false;
    else if (!heard.reliable && heard.outcome !== 'silent' && !heard.command) { if (++failures >= 2) words = false; }   // keeps failing: two choices from now on
    else if (heard.reliable) failures = 0;
    return heard;
  }
  /** Two spoken choices; a noise after the right one counts. True: right. null: no microphone or no clear answer. */
  async function choose(r: Round): Promise<boolean | null> {
    if (!r.choices) return null;
    const rightFirst = h.rand() < 0.5, [a, b] = rightFirst ? [r.choices.right, r.choices.other] : [r.choices.other, r.choices.right];
    await h.say(LINES.noiseRight);
    await h.say(LINES.wasIt); await say(a);
    const na = await h.loud(2500, l => card('Make a noise!', { listening: true, meter: l }));
    if (na == null) return null;
    await h.say(LINES.or); await say(b);
    const nb = await h.loud(2500, l => card('Make a noise!', { listening: true, meter: l }));
    const onRight = rightFirst ? na : nb, onOther = rightFirst ? nb : na;
    return onRight && !onOther ? true : null;
  }
  /** Fills a meter with sustained sound (humming). Any voices count; it never empties, so nobody can fail it. */
  async function sustain(r: Round): Promise<void> {
    const need = r.fillMs ?? 20_000;
    let warm = 0, tries = 0;
    while (warm < need && tries < 6) {
      tries++;
      let last = h.now();
      const any = await h.loud(Math.min(8000, need - warm + 1000), l => {
        const t = h.now(), dt = Math.min(500, t - last); last = t;
        if (l > 0.15) warm = Math.min(need, warm + dt);
        card('Keep humming!', { listening: true, meter: warm / need });
      });
      if (any == null) { warm = need; break; }   // no microphone: Juniper warms it herself
      if (!any) { await say(r.hints[Math.min(tries - 1, r.hints.length - 1)] ?? LINES.quiet); if (tries >= 3) warm = need; }
    }
    card('Warm!', { meter: 1 });
  }
  /** A cheer for each choice; the louder one wins. Quiet, a tie or no microphone: Juniper picks. Nobody is wrong. */
  async function vote(r: Round): Promise<'a' | 'b'> {
    const c = r.choices!;
    const cheer = async (line: string, choice: Say) => {
      await h.say(line); await say(choice);
      let peak = 0;
      const any = await h.loud(3000, l => { peak = Math.max(peak, l); card('Cheer!', { listening: true, meter: l }); });
      return any ? peak : 0;
    };
    const a = await cheer(LINES.voteA, c.right), b = await cheer(LINES.voteB, c.other);
    const picked = a > b * 1.1 ? 'a' : b > a * 1.1 ? 'b' : h.rand() < 0.5 ? 'a' : 'b';
    await h.say(LINES.votePicked); await say(picked === 'a' ? c.right : c.other);
    return picked;
  }

  async function followUp(ms:number,respond?:Round['onFollowUp']):Promise<'stop'|'wrap'|undefined>{
    if(!await clear())return 'wrap';
    phase('listening');
    const start=h.now();
    let words='';
    try{words=(await h.localWords?.(ms)??'').toLowerCase();}catch{ /* let the family answer together */ }
    if(!await clear())return 'wrap';
    if(stopTurn(words))return 'stop';
    respond?.(words);
    for(let left=remaining(ms,h.now()-start,words);left>0;left-=500){
      await h.wait(Math.min(left,500));
      if(!await clear())return 'wrap';
    }
  }

  async function playRound(r: Round, p: Player | null): Promise<RoundResult | 'stop' | 'wrap'> {
    const res: RoundResult = { player: p, level: r.level, outcome: 'revealed', tries: 0, fallback: false };
    card('', { who: r.together ? undefined : p?.name });
    if (p && !r.together) { await h.sayName(p); await h.say(LINES.turn); } else if(r.mode!=='family')await h.say(LINES.everyone);
    let step = 0, replayed = false, again = true;
    while (true) {
      if (!await clear()) return 'wrap';
      if (again) { if (r.before) await r.before(); card('', { who: r.together ? undefined : p?.name, sub:r.caption }); await say(r.prompt); again = false; }
      phase('listening');
      if (r.mode === 'family') {
        let reply=r.reveal,helped=false;
        const windows=r.windows??(r.hints.length+1);
        for (let step=0; step<windows; step++) {
          if (step && r.hints[step-1]) await say(r.hints[step-1]);
          // Give Bingo a gentle audible marker between searches, never over a listening window.
          if(game.id==='bingo' && step && !h.guiding?.())await ctx.notes(step===1?'C5 E5':'E5 G5',2,168);
          const began=h.now(), duration=r.listenMs??5000;
          let answer='';
          if(r.react && h.localWords){
            try {answer=(await h.localWords(Math.min(duration,11000),r.expect)).toLowerCase().trim();} catch { /* text fallback */ }
          }
          if(!await clear())return 'wrap';
          if(stopTurn(answer))return 'stop';
          phase('interpretation');
          // A question about the game should not use up a Bingo find or a team's turn.
          const request=familyRequest(answer);
          if(r.explanation&&(request==='more'||needsHelp(answer))){
            reply=r.explanation;
            h.caption?.('Groo’s Earth notebook');
            break;
          }
          if(request&&!helped){
            helped=true;
            const tip=game.id==='bingo'&&typeof r.prompt==='string'&&/^mg_bingo_\d+a$/.test(r.prompt)
              ?r.prompt.replace(/(\d+)a$/,'tip$1'):undefined;
            // A normal clue is already spoken at the top of the next step.
            if(request!=='more'||!r.hints[step]){
              if(request==='more'&&tip){
                await say(tip);
                if(!await clear())return 'wrap';
              }
              await say(r.hints[step-1]??r.prompt);
              if(!await clear())return 'wrap';
              step--;
            }
            phase('listening');
            continue;
          }
          if(answer)res.answeredInWords=true;
          const reaction=r.react?.(answer,step);
          if(reaction?.reply){
            const candidate=reaction.reply;
            if(typeof candidate!=='string'||!['alien','rather'].includes(game.id)||!h.useReply||h.useReply(candidate))reply=candidate;
          }
          if(reaction?.caption)h.caption?.(reaction.caption);
          if(reaction?.point)res.point=true;
          if(reaction?.team!=null)(res.points??=[]).push(reaction.team);
          const early=reaction?.done || (step<r.hints.length && /\b(hint|clue)\b/.test(answer));
          // Keep quiet time and driving holds responsive during long family conversations.
          const elapsed=h.now()-began;
          const rest=r.followUpMs||game.id==='alien'||game.id==='fact'?remaining(duration,elapsed,answer,game.id!=='fact'):duration-elapsed;
          for(let left=rest; !early && left>0; left-=500){
            await h.wait(Math.min(left,500));
            if(!await clear()) return 'wrap';
          }
          if(reaction?.done) break;
          phase('listening');
        }
        phase('feedback');
        await say(reply);
        if(r.followUpMs){
          const result=await followUp(r.followUpMs,r.onFollowUp);
          if(result)return result;
        }else await h.wait(game.id==='twenty'?1800:['fact','sound','teams','finish','invent','alien'].includes(game.id)?2000:5000);
        res.outcome = 'right'; res.tries = 1; return res;
      }
      if (r.mode === 'sustain') { await sustain(r); res.outcome = 'right'; res.tries = 1; if (r.yes) await say(r.yes); return res; }
      if (r.mode === 'vote') { res.picked = await vote(r); res.outcome = 'right'; res.tries = 1; return res; }
      res.tries++;
      const heard = await hear(r, r.level);
      phase('interpretation');
      phase('feedback');
      if (heard.command === 'stop') return 'stop';
      if (heard.command === 'skip') { if (++skips >= 2) return 'stop'; await h.say(LINES.skip); res.outcome = 'skipped'; return res; }
      if (heard.command === 'again') { await h.say(LINES.again); again = true; res.tries--; continue; }
      if (heard.command === 'rules') { await say(rules); again = true; res.tries--; continue; }   // "how do I play?": the full rules again
      if (heard.command === 'pause') { if (!await paused()) return 'wrap'; again = true; res.tries--; continue; }
      if (heard.outcome === 'right') { res.outcome = 'right'; await say(r.yes ?? pickOf(h.rand, LINES.right)); return res; }
      // the fallback: words can't be understood here, so two choices, or the reveal with praise
      if (!words && r.mode === 'answer') {
        res.fallback = true;
        if (heard.outcome === 'silent' && step === 0) await h.say(LINES.quiet);
        const c = await choose(r);
        if (c) { res.outcome = 'right'; await say(r.yes ?? pickOf(h.rand, LINES.right)); return res; }
        if (!r.plain) await h.say(pickOf(h.rand, LINES.reveal)); await say(r.reveal); if (r.no) await say(r.no);
        return res;
      }
      // not sure (or quiet) always gets a kind line and a hint; a wrong answer a gentle "not quite" and a hint
      if (r.retry === 'replay' && !replayed) { replayed = true; await h.say(pickOf(h.rand, heard.outcome === 'wrong' ? LINES.miss : LINES.unsure)); again = true; continue; }
      if (step >= r.hints.length || (heard.outcome === 'silent' && r.quiet === 'reveal')) { if (!r.plain) await h.say(pickOf(h.rand, LINES.reveal)); await say(r.reveal); if (r.no) await say(r.no); return res; }
      await h.say(pickOf(h.rand, heard.outcome === 'wrong' ? LINES.miss : heard.outcome === 'silent' ? [LINES.quiet] : LINES.unsure));
      await say(r.hints[step++]);
      if (r.afterHint) await r.afterHint(step);
    }
  }

  const started = h.now();
  phase('introduction');
  if(!h.announce)await h.say(LINES.open[o.rarity]);
  else await h.announce(game.id);
  card('');
  // The rules: the first two times every rider playing hears them in full, then a one-line reminder (docs/WELCOME.md).
  phase('instructions');
  rules = game.intro(item, ctx);
  const rulesLine = `mg_${game.id}_intro`, heardN = h.rules?.(game.id) ?? null, hasRules = lines(rules).includes(rulesLine);
  const remind = heardN != null && heardN >= FULL_RULES && hasRules && h.has?.(remindLine(game.id, heardN)) ? remindLine(game.id, heardN) : null;
  await say(remind ? lines(rules).map(l => (l === rulesLine ? remind : l)) : rules);
  if (hasRules) h.heardRules?.(game.id);
  while (true) {
    if (results.length && h.now() - started > GAME_MS) break;   // keeps every game under two minutes: finish kindly
    const people = h.players(), p = people.length ? people[turn++ % people.length] : null;
    const r = game.round(item, p, ctx);
    if (!r) break;
    const out = await playRound(r, p);
    if (out === 'stop') { ended = 'stopped'; break; }
    if (out === 'wrap') { ended = 'wrapped'; break; }
    results.push(out);
  }
  phase('resolution');
  // Keep participation rewards on played rounds, but a game passed in
  // full must not award a card, set progress, or charge the boost.
  if((results.length||ended!=='finished')&&!results.some(r=>r.outcome!=='skipped')){
    if(ended==='wrapped')await h.say(LINES.wrap);
    else if(ended==='stopped')await h.say(LINES.stop);
    return {game:game.id,results,gems:0,prize:null,duplicate:false,complete:false,ended:ended==='wrapped'?'wrapped':'stopped'};
  }
  if (ended === 'stopped') await h.say(LINES.stop);
  else if (ended === 'wrapped') await h.say(LINES.wrap);
  else {
    await say(game.finish(item, ctx));
    if(game.closingMs && !h.over()){
      const closing=await followUp(game.closingMs);
      if(closing==='wrap')ended='wrapped';
      // Passing on a title after the last round still earns the prize.
    }
  }

  phase('rewards');
  // the prize: gems by right answers (a miss still gets the small one), and a card or set piece when the game gives one
  let prize = ended === 'finished' ? game.prize?.(item, ctx) ?? null : null, duplicate = false;
  let n = gemsFor(results, cfg.gems[o.rarity] ?? cfg.gems.common);
  let complete = false;
  if (prize) {
    const sets = { ...(saved.sets ?? {}) }, have = sets[prize.set] ?? [];
    if (have.includes(prize.id)) { duplicate = true; n += cfg.duplicateGems; }
    else {
      sets[prize.set] = [...have, prize.id];
      if (prize.of && sets[prize.set].length === prize.of) { complete = true; n += cfg.setBonus ?? 10; }
    }
    saved.sets = sets;
  }
  const stamps=ended==='finished'?earnStamp(saved.sets?.crew,game.id):undefined;
  if(stamps)saved.sets={...saved.sets,crew:stamps};
  let stamp='';
  if(stamps){
    const design=['','Jetstream','','Harbor wave','','Skyline gold'][stamps.length];
    const patch=stamps.length===crewGames.length?'Skyline patch earned! · ':'';
    stamp=design?patch+design+' unlocked in Garage':'Family crew '+stamps.length+'/'+crewGames.length;
  }
  const got = h.gems(o.key, n, game.id);
  const earth=prize?.set==='earth';
  card(earth ? (complete?'Groo’s Earth notebook is complete!':duplicate?'Groo remembers this one!':prize.name+' added to Groo’s notebook!') : prize ? (duplicate ? `Another ${prize.name}!` : `${prize.name} joins your collection!`) : 'Well played!',
    { sub: [stamp,prize?.of && !duplicate ? `${saved.sets![prize.set].length} of ${prize.of}` : '', got ? `+${n} ${n===1?'star':'stars'}` : ''].filter(Boolean).join(' · '), art: prize?.art ?? game.art });
  if (prize?.line && !duplicate) await say(prize.line);
  if (prize && duplicate) await h.say(LINES.duplicate);
  if (complete) await h.say(LINES.setDone);
  if (got) await h.say(LINES.gems);
  h.saved.set({ ...saved, last: game.id, played: (saved.played ?? 0) + 1 });
  return { game: game.id, results, gems: got ? n : 0, prize, duplicate, complete, ended };
}
