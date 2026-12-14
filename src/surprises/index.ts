import {headphones,soundStyle} from './sound-card';
import { conversationDeck, familyGaps, quizText } from './flow';
import { readPrompt } from '../minigames/audio';
import { director,metrics } from '../minigames/director';
import { artFor,flourish,rewardCard,rewardStyle } from '../minigames/presentation';
import { keepers } from '../minigames/games/guardians';
// The surprise layer (docs/SURPRISES.md): something fun all the time, with a question only one beat in about five.
// Built into surprises.js (window.GrooSurprises) and fetched by GrooEngine.loadSurprises() only when the `surprises` flag
// is on, so cars without it never download it and the car view's start-up scripts do not grow.
//
// It is one encounter module ('beat') registered with the encounter engine: the engine starts it only when the session
// is free, and the session ends it. The scheduler (src/engine/beats) decides when the next beat comes and what kind;
// when the slot is a question, the page's treasure module asks it. Nothing here touches the screen's controls: the beat
// card has nothing to tap, so it is safe while the car is moving.
//
// Privacy: a beat that names a rider shows their first name on the screen only. Juniper says it only from the recorded
// names pack on this device (or the rider's callsign), never through a speech or AI service. Listening is loudness only:
// a short window (4 to 8 seconds) with bars on the card while it is open; nothing is recorded or sent.
import type { EventBus } from '../engine/events';
import type { EncounterEngine } from '../engine/encounters';
import type { Item } from '../content/schema';
import { BEAT_KINDS, RUDE_SOUNDS } from '../content/beats';
import { createScheduler, createDeck, createMotionWatch, type BeatCategory, type BeatScheduler, type Energy, type Slot } from '../engine/beats/scheduler';
import { encounter } from '../minigames/world';
import { initialPlan, modeCommand, scheduled, library, type Plan } from '../minigames/modes';
import { objects } from '../minigames/games/passengers';
import { sprite } from '../minigames/field-kit';
import { prizeArt } from './reveal-art';
import { drawBuddy, advance, celebrate } from './buddies';
export { buddies, equipBuddy, equipGear, previewGear } from './buddies';
import { STAMP_STYLE } from './stamps';
export { stamp, album } from './stamps';
import { play, type Sound } from './sounds';
import { ICON, cfg, scatter, reachedAlong, spotted, approaching, whereIs, metres as metresTo, bearing, APPROACH_M, miles as between, type Place, type Setting, type Treasure, type TreasureConfig } from './treasures';
import { chestLayer, zoomToFit } from './chest3d';
import { approach as sparkle, opening as openingSound } from './chestsound';
import { CSS as OPEN_CSS, reveal, flyGems, dayPill, REVEAL_MS } from './opening';
import { roadsNear, roadside, type TilesApi } from './roadside';
import { emptySeen, heardRules, rulesHeard, type Seen } from '../engine/welcome';
import { chooseChest, playChosen, configFrom, levelOfBand, readResult, sound as mgSound, notes as mgNotes, type Card as GameCard, type Host as GameHost, type Item as GameItem, type MiniSaved, type Nearby, type Rarity, type Chosen } from '../minigames';

export { simulate, GAPS, WEIGHTS, CATEGORIES } from '../engine/beats/scheduler';
export { play as playSound, SOUND_NAMES, CAP, FADE_IN } from './sounds';
export { scatter, reached, reachedAlong, spotted, whereIs, DEFAULTS as TREASURE_DEFAULTS } from './treasures';

export interface Rider { id: string; name: string; away?: boolean; band?: string; driver?: boolean; joins?: boolean }
export interface Host {
  bus: EventBus;
  encounters: EncounterEngine;
  now: () => number;
  rand: () => number;
  /** Published beat items (Content.query('beat')). */
  items: () => Item[];
  /** Is there a question to ask? (Questions are the page's treasure module.) */
  questions: () => boolean;
  riders: () => Rider[];
  energy: () => Energy;
  quiet: () => boolean;
  /** The content's "pacing" (seconds between beats for each chattiness, set in the Studio). */
  pacing?: () => unknown;
  /** Grown-ups' "Silly sounds" setting: off swaps rude sounds for tame ones. */
  silly: () => boolean;
  guiding?: () => boolean;
  audio: () => AudioContext | null;
  micLabel?:()=>string;
  turnSpeaking?:()=>boolean;
  quietMs?:()=>number;
  canSay?:(id:string)=>boolean;
  lineAudio?:(id:string,text:string)=>Promise<boolean>;
  clip: (id: string) => Promise<void>;
  say: (status: string) => void;
  sayName: (r: Rider) => Promise<void>;
  /** A loudness-only listening window: did anybody make a sound? null when there is no microphone. */
  hear: (ms: number, level: (l: number) => void) => Promise<boolean | null>;
  /** Miles driven this trip (on the timer when there is no real position). Chases and boxes use distance, never speed. */
  miles: () => number;
  /** Adds stars (the one currency; `gems` is the old name) with a reward key, counted once only. False when the key was used. */
  gems: (rewardKey: string, amount: number, reason: 'discovery' | 'mission', ref: string) => boolean;
  /** Map treasures: where the car is (only with a real position), public places near it, a map marker, and the settings. */
  position?: () => { lat: number; lon: number } | null;
  placesNear?: (lat: number, lon: number, metres: number) => Promise<Place[]>;
  /** The page's map (map.js WorldMap): gl() is its MapLibre map, where the chests are drawn; cap(z) limits the driving
   *  zoom so several chests stay in view; simple() and fps() choose the lighter version. */
  map?: { gl(): any; cap(z: number): void; simple(): boolean; fps(): number | null } | null;
  mapTreasures?: () => Setting;
  treasureConfig?: () => Partial<TreasureConfig> | null;
  stage: HTMLElement;
  car: HTMLElement | null;
  /** The page's voice engine (src/engine/voice), for the chest games' words windows. Kept to one tiny hook so the car
   *  view's start-up scripts don't grow; everything else the games need comes from the page's globals (gameEnv). */
  localSpeech?:()=>boolean;
  v?: () => { listen(o: { maxMs: number; expect?: { answer: string; accept?: readonly string[]; age?: string }; audience: { bands: readonly string[]; known: boolean } }): Promise<VoiceResult> } | null;
  /** Chest mini-games (docs/MINIGAMES.md). Missing: read from the page (gameEnv). Tests give their own. */
  games?: GameEnv;
}
type VoiceResult = { kind: string; verdict?: string; command?: string; spoke: boolean; why?: string; transcript?: { text: string } | null };
/** What the chest games need from the page. */
export interface GameEnv {
  on(): boolean;
  line(id: string): string | null;
  config(): unknown;
  saved: { get(): MiniSaved; set(v: MiniSaved): void };
  /** Open a chest now ("rare", or "rare:dice" for one game): simulated drives (?chest=) and the Studio. */
  chestNow(): string | null;
  /** Grown-ups' "how hard" setting (easier, mixed, harder): explorers step up to medium rounds with harder. */
  level(): string | null;
  /** Published content of a type (riddles, eggs, tunes…). */
  items(type: string): readonly GameItem[];
  /** What riders have heard (welcomeTiers flag on): each game's rules in full twice, then a reminder. null: off. */
  seen?: { get(): Seen; set(v: Seen): void } | null;
}
/** The Studio's simulator opens a chest by setting this on the game's window (same origin only): a game, and the
 *  content item to play, which may be one still in review. words: false plays the two-choice fallback. */
export interface StudioChest { rarity: Rarity; game?: string; item?: GameItem; words?: boolean; answers?: Scripted;
  /** The Library's other items of the same type (in review too), for later rounds and the second of two choices. */
  pool?: GameItem[];
  /** "Drive into a chest": a chest of this rarity on the road ahead instead of opening one at once. */
  drive?: boolean }
/** How the Studio's pretend riders answer (its frame has no microphone): right, wrong, quiet, or words that can't be
 *  understood (the two-choice fallback, with a noise after the first choice). */
type Scripted = 'right' | 'wrong' | 'quiet' | 'fallback';
declare const Flags: { on(f: string): boolean } | undefined;
declare const Content: { text(id: string): string | null; config(k: string): unknown; query(type: string): GameItem[] } | undefined;
/** The mini-games' saved value, checked here (the engine's schema only checks it is an object). */
function cleanSaved(v: any): MiniSaved {
  const o: MiniSaved = {}, str = (x: unknown) => typeof x === 'string' && x.length <= 40;
  if (!v || typeof v !== 'object') return o;
  if (str(v.last)) o.last = v.last;
  if (typeof v.played === 'number' && isFinite(v.played)) o.played = v.played;
  if (v.today && typeof v.today === 'object' && /^\d{4}-\d\d-\d\d$/.test(String(v.today.day)) && Number.isInteger(v.today.n) && v.today.n >= 0 && v.today.n < 1000) o.today = { day: v.today.day, n: v.today.n };
  if (v.sets && typeof v.sets === 'object') {
    o.sets = {};
    for (const [k, ids] of Object.entries(v.sets).slice(0, 50)) if (str(k) && Array.isArray(ids)) o.sets[k] = ids.filter(str).slice(0, 50) as string[];
  }
  return o;
}
/** The chest games' needs, from the page's globals: the flags and content (content.js) and the saved store (engine.js). */
function gameEnv(): GameEnv | null {
  const g = globalThis as unknown as { GrooEngine?: { saved: { get(k: string): any; set(k: string, v: unknown): void } } };
  if (typeof Flags === 'undefined' || typeof Content === 'undefined' || !g.GrooEngine) return null;
  const saved = g.GrooEngine.saved;
  return {
    on: () => Flags.on('chestGames'), line: id => Content.text(id) || null, config: () => Content.config('minigames'),
    saved: { get: () => cleanSaved(saved.get('minigames')), set: v => saved.set('minigames', v) },
    chestNow: () => new URLSearchParams(location.search).get('chest'),
    level: () => saved.get('level') ?? null,
    items: t => Content.query(t),
    seen: Flags.on('welcomeTiers') ? { get: () => saved.get('seen') ?? emptySeen(), set: v => saved.set('seen', v) } : null,
  };
}

export interface Played { at: number; category: BeatCategory | 'follow'; id: string | null; kind?: string; golden: boolean; sound?: string; heard?: boolean | null; gems?: number }

type Kind = keyof typeof BEAT_KINDS;
const LOOK: Record<string, { label: string; ink: string; tint: string; art?: string }> = {
  gag: { label: 'Silly sound', ink: '#4B3CC4', tint: '#ECE9FF' }, world: { label: 'World gag', ink: '#1F7A4A', tint: '#E3F5EA', art: '🦊' },
  shout: { label: 'Shout moment', ink: '#4B3CC4', tint: '#ECE9FF', art: '📣' }, dare: { label: 'Dare', ink: '#7A4A00', tint: '#FDF0D5', art: '🤖' },
  voice: { label: 'Silly voice', ink: '#1F5FD0', tint: '#E3EDFF', art: '🎭' }, wyr: { label: 'Would you rather', ink: '#7A4A00', tint: '#FDF0D5', art: '🤔' },
  hitchhiker: { label: 'Hitchhiker', ink: '#1F5FD0', tint: '#E3EDFF' }, box: { label: 'Mystery box', ink: '#6B2FA0', tint: '#F2E6FB', art: '📦' },
  chase: { label: 'Chase', ink: '#0E7C66', tint: '#DFF5EF' }, map: { label: 'Map treasure', ink: '#7A5600', tint: '#FDEBC0' }, chest: { label: 'Chest game', ink: '#6B2FA0', tint: '#F2E6FB' }, streak: { label: 'Streak', ink: '#7A5600', tint: '#FDEBC0', art: '✨' }, golden: { label: 'Golden surprise', ink: '#7A5600', tint: '#FDEBC0', art: '⭐' },
};
const CSS = `
#beat{position:absolute;left:50%;bottom:28px;transform:translate(-50%,24px);width:min(720px,calc(100% - 32px));box-sizing:border-box;padding:24px 34px 26px;
  border-radius:30px;background:#fff;color:#1F2440;box-shadow:0 14px 40px rgba(20,24,50,.22);opacity:0;pointer-events:none;
  transition:opacity .35s,transform .35s;z-index:6;font-family:Figtree,system-ui,sans-serif;display:flex;gap:28px;align-items:center}
#game:has(#beat[data-passenger].on) #lines{visibility:hidden}
#game:has(#beat[data-passenger].listening) #lines{visibility:visible;bottom:auto;top:92px;left:12px}
#game:has(#beat[data-passenger].listening) #gpsline{display:none}
.field-visitor{pointer-events:none;position:absolute;top:0;left:0;width:58px;transition:transform .5s linear;text-align:center}
.field-visitor span{display:block;width:58px;height:58px;filter:drop-shadow(0 2px 1px #0002)}
.field-visitor b{background:currentColor;font:700 12px Figtree,sans-serif;border-radius:14px;padding:3px 9px;-webkit-text-fill-color:white}
#game:is(.explore,.menuopen,.asking,.poiopen,.bookopen) .field-visitor,#game:has(#beat.on) .field-visitor{display:none}
#beat[data-passenger]{background:#fffdf6;border:1px solid #e2dbcb;bottom:32px}
#beat[data-passenger] .art{background:#e1ede6!important}
#game.parked #beat[data-passenger][data-phase=feedback] .art span{animation:collect-rise .65s ease-out}
@keyframes collect-rise{from{transform:translateY(7px) scale(.82);opacity:.35}to{transform:none;opacity:1}}
@media(prefers-reduced-motion:reduce){#game.parked #beat[data-passenger][data-phase=feedback] .art span{animation:none}}
#beat[data-passenger] .art svg{width:80%;height:80%}
#beat[data-passenger] .txt{font-size:clamp(20px,3vw,34px);overflow-wrap:anywhere}
#beat[data-passenger] .sub{color:#4b3ca4}
#beat[data-passenger="bingo"] .sub{font-size:22px}
@media(max-width:440px),(max-height:480px){#beat[data-passenger]{padding:14px;gap:10px}#beat[data-passenger] .art{width:45px;height:45px;font-size:26px}#beat[data-passenger] .chip{font-size:12px;padding:6px 9px}}
#beat.on{opacity:1;transform:translate(-50%,0)}
#beat .art{flex:none;width:112px;height:112px;border-radius:50%;display:none;place-items:center;font-size:64px;background:#F3F1FF}
#beat.has-art .art{display:grid}
#beat .body{flex:1;min-width:0}
#beat .chip{display:inline-block;font:800 14px/1 Figtree,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:8px 14px;border-radius:999px;margin-bottom:12px}
#beat .txt{font:600 clamp(26px,3.4vw,44px)/1.12 Fredoka,system-ui,sans-serif;margin:0}
#beat .sub{font:600 clamp(16px,1.8vw,21px)/1.35 Figtree,system-ui,sans-serif;color:#5A6078;margin:10px 0 0}
#beat .sub:empty{display:none}
#beat .bars{display:none;align-items:center;gap:6px;margin-top:16px;color:#5A6078;font-weight:600}
#beat.listening .bars{display:flex}
#beat .bars i{width:12px;height:16px;border-radius:6px;background:#6C5CE7;transition:height .12s}
#beat .bars span{margin-left:14px}
#beat .prog{display:none;margin-top:14px}
#beat.timed .prog{display:block}
#beat .pb{height:12px;border-radius:6px;background:#E6E3F5;overflow:hidden}
#beat .pb i{display:block;height:100%;width:0;background:#6C5CE7;border-radius:6px;transition:width .3s linear}
#beat .pl{display:flex;justify-content:space-between;font-weight:600;color:#5A6078;margin-bottom:6px}
#beat .pl b{color:#4B3CC4}
#beat.golden{background:linear-gradient(#fff,#fff) padding-box,linear-gradient(135deg,#F2B544,#FFE08A,#F2B544) border-box;border:4px solid transparent}
#game.parked #beat{bottom:120px}
.puff{position:absolute;width:70px;height:70px;border-radius:50%;pointer-events:none;z-index:4;opacity:0;transform:translate(-50%,-50%) scale(.3);
  animation:puff 1.6s ease-out forwards;filter:blur(2px)}
.puff.green{width:56px;height:48px;filter:none;animation-name:toot-puff}
@keyframes toot-puff{0%{opacity:0;transform:translate(-50%,-50%) scale(.4)}25%{opacity:1;transform:translate(-50%,-45%) scale(1)}100%{opacity:0;transform:translate(-5%,-140%) scale(1.3)}}
@media(prefers-reduced-motion:reduce){.puff.green{animation:none;opacity:1;transform:translate(-50%,-50%)}}
.puff.grey{background:radial-gradient(circle,#B8BCC8 0,#9AA0AE 45%,rgba(154,160,174,0) 70%)}
.puff.white{background:radial-gradient(circle,#fff 0,#E9F2FF 45%,rgba(233,242,255,0) 70%)}
@keyframes puff{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}15%{opacity:.95}100%{opacity:0;transform:translate(-50%,-50%) scale(1.8)}}
#beatfx{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4}
#beatfx span{position:absolute;line-height:1;will-change:transform}
@keyframes fx-rain{from{transform:translateY(-12vh) rotate(-10deg)}to{transform:translateY(112vh) rotate(25deg)}}
@keyframes fx-cross{from{transform:translateX(-20vw)}to{transform:translateX(120vw)}}
@keyframes fx-float{from{transform:translateY(0);opacity:1}to{transform:translateY(-110vh);opacity:.9}}
@keyframes fx-flip{0%,100%{transform:rotate(0)}35%,65%{transform:rotate(180deg)}}
@keyframes fx-fade{0%{opacity:0}12%,85%{opacity:1}100%{opacity:0}}
/* Riders and things ahead: small, slow, and only ever beside the car or ahead of it. */
.sx-on{position:absolute;z-index:5;pointer-events:none;font-size:40px;line-height:1;transform:translate(-50%,-50%);transition:left .25s linear,top .25s linear,opacity .6s;filter:drop-shadow(0 3px 3px rgba(10,12,24,.3))}
.sx-on.gone{opacity:0}
.sx-on.bob{animation:sx-bob 2.4s ease-in-out infinite}.sx-on.wave{animation:sx-wave 2.8s ease-in-out infinite}.sx-on.hop{animation:sx-hop 3s ease-in-out infinite}
.sx-on.run{animation:sx-wave 1.6s ease-in-out infinite}
@keyframes sx-bob{0%,100%{margin-top:0}50%{margin-top:-6px}}
@keyframes sx-wave{0%,100%{rotate:0deg}30%{rotate:-12deg}60%{rotate:12deg}}
@keyframes sx-hop{0%,70%,100%{margin-top:0}80%{margin-top:-14px}}
#car.sx-tiny{scale:.55;transition:scale .8s}#car.sx-ghost{opacity:.35;transition:opacity .8s}#car.sx-bouncy{animation:sx-bounce .6s ease-in-out infinite}
@keyframes sx-bounce{50%{translate:0 -9px}}
#car.sx-glow{filter:drop-shadow(0 0 10px #F2B544) drop-shadow(0 0 22px #FFE08A)!important;transition:filter 1.2s}
@media (prefers-reduced-motion:reduce){#beat{transition:opacity .2s}.puff{animation-duration:.8s}#beatfx{display:none}.sx-on{animation:none!important}}
@media (max-width:700px){#beat{bottom:16px;padding:16px 18px 18px;gap:14px}#beat .art{width:64px;height:64px;font-size:38px}}
`;

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));
let api: ReturnType<typeof make> | null = null;

/** Starts the surprise layer for this trip. Safe to call once; a second call returns the running one. */
export function start(host: Host) { return (api ??= make(host)); }
/** Whether a question is the beat that is due now (the page's treasure module asks this instead of its old pacing). */
export function question(now: number): boolean { return !!api && api.question(now); }
export function timeline(): readonly Played[] { return api ? api.timeline() : []; }
export function scheduler(): BeatScheduler | null { return api ? api.scheduler : null; }
export {flourish as awardSound};
export const active = () => !!api;
export const rideStats=()=>api?.rideStats();
/** What rides along or waits ahead now, if anything (for tests). */
export function riding() { return api ? api.riding() : null; }
/** The map treasures placed this trip (for tests and the grown-ups' view). Kept in memory only. */
export function mapTreasures() { return api ? api.treasures() : []; }
/** "Where's the golden one?", "Where's the nearest chest?": Juniper's answer (the place and a rough side, never
 *  turn-by-turn), or null when the words are not that question. Hey Groo asks this before anything else. */
export function chestWhere(text: string) { return api ? api.where(text) : null; }
/** Puts a chest of that rarity on the road ahead (the Studio and the tester page's "Drive into a chest"). */
export function driveIntoChest(rarity: Rarity) { return api ? api.driveInto(rarity) : Promise.resolve(null); }
/** The last chest opening's timings (ms): when the reveal, Juniper and the game began. For tests and the Studio. */
export function lastOpening() { return api ? api.opening() : null; }
/** How many chests are drawn in the map now (tests). */
export function chestsDrawn() { return api ? api.drawn() : 0; }

function make(h: Host) {
  const routeDirector=director(h.rand), stats=metrics();
  const plan=(globalThis as {GrooPlan?:Plan}).GrooPlan ?? initialPlan();
  const energy=()=>plan.mode==='cruise'?'calm' as const:h.energy();
  let nextGame=h.now()+(plan.mode==='adventure'&&!plan.game?70000:12000),turn=0;
  const conversation=conversationDeck(h.rand);
  const sched = createScheduler({ energy: energy(), now: h.now(), rand: h.rand, gaps: familyGaps(h.pacing?.()) });
  const decks = new Map<string, ReturnType<typeof createDeck<Item & { weight: number }>>>();
  const played: Played[] = [];
  const watch = createMotionWatch();
  // What rides along or waits ahead (one at a time), and the streak of answers in a row.
  let extra: Extra | null = null, streak = 0, streakDue = false, streaks = 0;

  // ------------------------------------------------------------------ what there is to play
  const live = () => h.items().filter(i => i.id !== 'world-tacos' && i.type === 'beat' && i.status === 'published').map(i => ({ ...i, weight: typeof i.data.weight === 'number' ? i.data.weight : 1 }));
  const categoryOf = (i: Item) => BEAT_KINDS[i.data.kind as Kind] as BeatCategory | undefined;
  let nextToot = 0;
  const byCategory = (c: BeatCategory) => live().filter(i => categoryOf(i) === c && i.weight > 0
    && (i.data.sound !== 'fart' || (h.silly() && h.now() >= nextToot && !h.guiding?.())));
  function available(): BeatCategory[] {
    const cats = new Set<BeatCategory>();
    for (const i of live()) { const c = categoryOf(i); if (c && i.weight > 0 && !(c === 'reward' && extra)) cats.add(c); }
    if (h.questions()) cats.add('question');
    return [...cats];
  }
  sched.setAvailable(available());
  const deck = (c: string) => { let d = decks.get(c); if (!d) decks.set(c, d = createDeck(h.rand)); return d; };
  const one = <T,>(list: T[]) => list[Math.floor(h.rand() * list.length)];

  // ------------------------------------------------------------------ the beat card, the map effects and the puff
  const style = document.createElement('style'); drawBuddy(h.stage); style.textContent = CSS + soundStyle + OPEN_CSS + STAMP_STYLE + rewardStyle; document.head.appendChild(style);
  const card = document.createElement('div'); card.id = 'beat'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  card.innerHTML = '<div class="art" aria-hidden="true"></div><div class="body"><span class="chip"></span><p class="txt"></p><p class="sub"></p>'
    + '<div class="bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><span>Listening… any noise counts</span></div>'
    + '<div class="prog"><div class="pl"><span class="pa"></span><b class="pz"></b></div><div class="pb"><i></i></div></div></div>';
  h.stage.appendChild(card);
  const q = (s: string) => card.querySelector(s) as HTMLElement;
  function show(kind: string, text: string, o: { sub?: string; golden?: boolean; art?: string | null } = {}) {
    const look = LOOK[o.golden ? 'golden' : kind] ?? LOOK.gag, chip = q('.chip');
    delete card.dataset.passenger;delete card.dataset.sound;
    chip.textContent = look.label; chip.style.color = look.ink; chip.style.background = look.tint;
    q('.txt').textContent = text; q('.sub').textContent = o.sub ?? '';
    const art = o.art === undefined ? look.art : o.art;
    q('.art').textContent = art ?? ''; q('.art').style.background = look.tint;
    if(kind==='gag'){
      card.dataset.sound='on';
      chip.textContent='Juniper';
      q('.art').innerHTML=headphones;
    }
    card.classList.toggle('has-art', !!art||kind==='gag'); card.classList.toggle('golden', !!o.golden);
    card.classList.remove('listening', 'timed'); card.classList.add('on');
  }
  const sub = (t: string) => { q('.sub').textContent = t; };
  const hide = () => {card.classList.remove('on','listening','timed');delete card.dataset.phase;};
  const SHAPE = [.4, .7, .9, 1, .9, .7, .4];
  const level = (l: number) => card.querySelectorAll<HTMLElement>('.bars i').forEach((b, i) => { b.style.height = Math.round(16 + Math.min(1, l / 0.02) * 30 * SHAPE[i]) + 'px'; });
  async function hear(ms: number): Promise<boolean | null> {
    q('.bars span').textContent='Listening for sound…';
    card.classList.add('listening');
    try {
      const heard=await h.hear(ms,level);
      if(heard===null){card.classList.remove('listening');await wait(ms);}
      return heard;
    } finally { card.classList.remove('listening'); level(0); }
  }
  /** Waits ms of game time (simulated drives run faster), filling the progress bar. */
  async function timed(ms: number, label: string) {
    card.classList.add('timed'); q('.pa').textContent = label;
    const t0 = h.now();
    for (;;) {
      const gone = h.now() - t0, left = Math.max(0, ms - gone);
      q('.pb i').style.width = Math.min(100, gone / ms * 100) + '%'; q('.pz').textContent = Math.ceil(left / 1000) + ' s to go';
      if (left <= 0) break;
      await wait(250);
    }
    card.classList.remove('timed');
  }
  function puff(colour: string) {
    const car = h.car;
    if (!car || car.style.display === 'none' || !car.offsetWidth) return;
    const r = car.getBoundingClientRect(), s = h.stage.getBoundingClientRect();
    const m = /rotate\((-?[\d.]+)deg\)/.exec(car.style.transform || ''), rot = m ? +m[1] : -90;
    const back = (rot + (car.classList.contains('drawn') ? -90 : 0) + 180) * Math.PI / 180, dist = Math.max(r.width, r.height) * 0.55;
    const p = document.createElement('div'); p.className = 'puff ' + colour;
    p.style.left = (r.left - s.left + r.width / 2 + Math.cos(back) * dist) + 'px';
    p.style.top = (r.top - s.top + r.height / 2 + Math.sin(back) * dist) + 'px';
    if (colour === 'green') {
      p.setAttribute('aria-hidden','true');
      p.innerHTML = '<svg viewBox="0 0 100 84"><path d="M23 72C0 69 1 36 20 34C13 13 44 3 55 19C72 0 99 23 86 40C105 57 84 80 66 69Q46 87 23 72Z" fill="#c5ec77" stroke="#417b56" stroke-width="4"/><path d="M29 30Q32 21 43 25" fill="none" stroke="white" stroke-width="6" stroke-linecap="round"/><path d="M36 44v4M62 44v4M43 56q6 7 12 0" fill="none" stroke="#274047" stroke-width="5" stroke-linecap="round"/></svg>';
    }
    h.stage.appendChild(p); setTimeout(() => p.remove(), 1800);
  }
  // A world gag: a slow scene across the map for about eight seconds. Nothing flashes, and nothing is drawn over the
  // car: falling and floating things keep out of its column, crossing things pass above it.
  function scene(effect: string, emoji: string) {
    const fx = document.createElement('div'); fx.id = 'beatfx'; fx.setAttribute('aria-hidden', 'true');
    const s = h.stage.getBoundingClientRect(), car = h.car && h.car.offsetWidth ? h.car.getBoundingClientRect() : null;
    const cx = car ? (car.left - s.left + car.width / 2) / s.width * 100 : 50;
    const clear = (x: number) => Math.abs(x - cx) < 12 ? (x < cx ? cx - 14 : cx + 14) : x;
    const add = (css: string) => { const e = document.createElement('span'); e.textContent = emoji; e.style.cssText = css; fx.appendChild(e); };
    if (effect === 'rain') for (let i = 0; i < 16; i++) add(`left:${clear(3 + h.rand() * 92)}%;top:0;font-size:${34 + h.rand() * 26}px;animation:fx-rain ${6 + h.rand() * 2}s linear ${h.rand() * 2.5}s both`);
    else if (effect === 'float') for (let i = 0; i < 10; i++) add(`left:${clear(3 + h.rand() * 92)}%;top:100%;font-size:${36 + h.rand() * 20}px;animation:fx-float ${6 + h.rand() * 2}s ease-in ${h.rand() * 2}s both`);
    else if (effect === 'cross') add(`left:0;top:18%;font-size:96px;animation:fx-cross 8s linear both`);
    else for (let i = 0; i < 10; i++) add(`left:${clear(4 + h.rand() * 90)}%;top:${6 + h.rand() * 30}%;font-size:44px;animation:fx-flip 7s ease-in-out both,fx-fade 7.5s linear both`);
    h.stage.appendChild(fx); setTimeout(() => fx.remove(), 10500);
  }
  function rider(): Rider | null {
    const rs = h.riders().filter(r => !r.away && r.name);
    return rs.length ? one(rs) : null;
  }
  const sound = async (name: Sound | undefined) => { const ctx = h.audio(); if (ctx && name) await play(ctx, name); };

  // ------------------------------------------------------------------ the kinds of beat
  type D = { kind: Kind; sound?: Sound; tame?: Sound; puff?: string; blame?: boolean; sub?: string; seconds?: number; effect?: string; emoji?: string; miles?: number };
  const RUN: Record<Kind, (it: Item, d: D, e: Played) => Promise<void>> = {
    async gag(it, d, e) {
      if (d.sound === 'fart') {
        if (h.quiet() || !h.silly() || h.guiding?.() || h.now() < nextToot) return;
        nextToot = h.now() + 300_000;
        const variant = ['gag-fart1','gag-fart2','gag-fart3','gag-fart4'].indexOf(it.id);
        const text = ['Pffft! Excuse me, engine!', 'Two toots from the tailpipe!', 'Did the car eat beans?', 'A tiny squeaky toot!'][variant] ?? 'The car just tooted!';
        show('gag',text,{art:null,golden:e.golden}); h.say('The car just tooted!');
        if(h.stage.classList.contains('parked'))puff('green'); e.sound = 'fart';
        const ctx = h.audio();
        if (ctx) await play(ctx,'fart',1,variant);
        await wait(1300);
        return;
      }
      const rude = RUDE_SOUNDS.includes(d.sound as never), s = rude && !h.silly() ? d.tame : d.sound;
      const text = it.text.replace(/\{who\}/g, 'Juniper');
      show('gag', text, { art: null, golden: e.golden });
      h.say(text.length > 40 ? 'Silly sound!' : text);
      if (h.stage.classList.contains('parked') && d.puff && (!rude || h.silly())) puff(d.puff);
      e.sound = s; await sound(s);
      await wait(250);
      await h.clip(it.voice.say);
      await wait(900);
    },
    async world(it, d, e) {
      show('world', it.text, { sub: d.sub, golden: e.golden }); h.say(it.text);
      scene(d.effect ?? 'rain', d.emoji ?? '⭐');
      e.sound = d.sound; await sound(d.sound);
      await h.clip(it.voice.say);
      await wait(3500);
    },
    async shout(it, d, e) {
      show('shout', it.text, { sub: d.sub, golden: e.golden }); h.say(it.text);
      await h.clip(it.voice.say);
      e.heard = await hear(4000);   // any noise counts; quiet still gets a kind line
      await h.clip(e.heard === false ? it.voice.no : it.voice.yes);
      await wait(600);
    },
    async dare(it, d, e) {
      show('dare', it.text, { golden: e.golden }); h.say('Dare time');
      await h.clip(it.voice.say);
      await timed((d.seconds ?? 30) * 1000, 'Dare');
      await h.clip(one(['dare_done1', 'dare_done2', 'dare_done3']));
      await wait(400);
    },
    async voice(it, d, e) {
      const who = d.blame ? rider() : null;
      show('voice', it.text, { sub: (who ? who.name + ', ' + (d.sub ?? '').toLowerCase() : d.sub), golden: e.golden });
      h.say(who ? who.name + "'s silly voice" : 'Silly voice');
      if (who) await h.sayName(who);
      await h.clip(it.voice.say);
      e.heard = await hear(6000);
      await h.clip(e.heard === false ? 'voice_no1' : one(['voice_yes1', 'voice_yes2', 'voice_yes3']));
      await wait(400);
    },
    async wyr(it, d, e) {
      show('wyr', it.text, { sub: 'Everybody say your answer out loud!', golden: e.golden }); h.say('Would you rather');
      await h.clip(it.voice.say);
      e.heard = await hear(8000);
      sub(it.fact ?? ''); await h.clip(it.voice.pick);
      await wait(1500);
    },
    // Rewards: a hitchhiker rides along, a box or a chase waits ahead. Each one finishes later, as a follow-up.
    async hitchhiker(it, d, e) {
      show('hitchhiker', it.text, { art: d.emoji ?? '🐌', golden: e.golden }); h.say('A hitchhiker!');
      const el = rideAlong(d.emoji ?? '🐌', 'beside');
      await h.clip(it.voice.say);
      const ride = (45 + h.rand() * 45) * 1000;   // 45 to 90 seconds of game time
      extra = { type: 'hitch', it, el, until: h.now() + ride, since: h.now() };
      await wait(600);
    },
    async box(it, d, e) {
      show('box', 'A mystery box ahead!', { sub: 'It opens when we reach it.', golden: e.golden }); h.say('Mystery box ahead');
      const el = rideAlong('📦', 'ahead');
      extra = { type: 'ahead', kind: 'box', it, el, from: h.miles(), miles: 0.2, since: h.now() };
      await h.clip('box_ahead'); await wait(600);
    },
    async chase(it, d, e) {
      show('chase', it.text, { art: d.emoji, golden: e.golden }); h.say(it.text);
      const el = rideAlong(d.emoji ?? '🎈', 'ahead'); el.classList.add('run');
      extra = { type: 'ahead', kind: 'chase', it, el, from: h.miles(), miles: d.miles ?? 0.25, since: h.now() };
      await h.clip(it.voice.say); await wait(600);
    },
    async prize() { /* found on the map, never scheduled (stage e) */ },
  };

  // ------------------------------------------------------------------ things that ride along or wait ahead
  type Extra = { type: 'hitch'; it: Item; el: HTMLElement; until: number; since: number }
    | { type: 'ahead'; kind: 'box' | 'chase'; it: Item; el: HTMLElement; from: number; miles: number; since: number };
  const GIVE_UP = 15 * 60_000;   // a box or chase still not reached after 15 minutes (parked a long time) quietly goes
  function carFront() {
    const car = h.car, s = h.stage.getBoundingClientRect();
    if (!car || car.style.display === 'none' || !car.offsetWidth) return null;
    const r = car.getBoundingClientRect(), m = /rotate\((-?[\d.]+)deg\)/.exec(car.style.transform || ''), rot = m ? +m[1] : -90;
    const a = (rot + (car.classList.contains('drawn') ? -90 : 0)) * Math.PI / 180;
    return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2, dx: Math.cos(a), dy: Math.sin(a), size: Math.max(r.width, r.height) };
  }
  // A rider sits beside the car, never over it; a thing ahead sits along the road in front and comes closer as the car goes.
  function rideAlong(emoji: string, where: 'beside' | 'ahead') {
    const el = document.createElement('div'); el.className = 'sx-on ' + (where === 'beside' ? 'bob' : ''); el.textContent = emoji; el.setAttribute('aria-hidden', 'true');
    el.dataset.where = where; h.stage.appendChild(el); place(el, 0); return el;
  }
  function place(el: HTMLElement, progress: number) {
    const f = carFront();
    if (!f) { el.style.opacity = '0'; return; }
    el.style.opacity = '';
    if (el.dataset.where === 'beside') {   // just off the car's side, level with its middle
      const d = f.size * 0.62; el.style.left = (f.x - f.dy * d) + 'px'; el.style.top = (f.y + f.dx * d) + 'px';
    } else {
      const d = f.size * 0.75 + 200 * (1 - Math.min(1, progress)); el.style.left = (f.x + f.dx * d) + 'px'; el.style.top = (f.y + f.dy * d) + 'px';
    }
  }
  const MOODS = ['bob', 'wave', 'hop'];
  setInterval(() => {
    if (!extra) return;
    if (extra.type === 'hitch') {
      place(extra.el, 0);
      const k = Math.floor((h.now() - extra.since) / 15000) % MOODS.length;   // a new idle move every 15 seconds
      if (!extra.el.classList.contains(MOODS[k])) { extra.el.classList.remove(...MOODS); extra.el.classList.add(MOODS[k]); }
    } else place(extra.el, (h.miles() - extra.from) / extra.miles);
  }, 250);
  const leave = (el: HTMLElement) => { el.classList.add('gone'); setTimeout(() => el.remove(), 800); };
  function endExtra() { if (extra) leave(extra.el); extra = null; sched.setAvailable(available()); }
  // ------------------------------------------------------------------ map treasures (stage e)
  // Chests drawn in the map itself (chest3d.ts), beside a public road at real public places (roadside.ts). From about
  // 300 m a quiet sparkle rises as the car nears one and Juniper notices it once; in the last 50 m it wobbles; within
  // about 30 m of the stretch driven it opens, at any speed. Nothing is kept about where the car has been.
  const treasures: Treasure[] = [];
  let scannedAt: { lat: number; lon: number } | null = null, scanning = false, mapFind: Treasure | null = null, mapShiny: Treasure | null = null, lastSetting: Setting = 'everywhere';
  let mapNear: { t: Treasure; at: number } | null = null, prevAt: { lat: number; lon: number } | null = null, spark: ReturnType<typeof sparkle> | null = null, capAt = 0, opening = false;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** The lighter version of the chests and their opening: the simple map, a slow screen, or reduced motion. */
  const light = () => reduced || !!h.map?.simple() || (h.map?.fps() ?? 60) < 20;
  const layer = chestLayer({ map: () => h.map?.gl() ?? null, light, car: () => h.position?.() ?? null });
  // One fictional marker at an existing virtual chest, away from the car and navigation UI.
  const feature=document.createElement('div');
  feature.className='field-visitor';
  feature.hidden=true;
  h.stage.append(feature);
  const previews=new WeakMap<Treasure,ReturnType<typeof encounter>>();
  function visitor(){
    feature.hidden=true;
    if(h.quiet()||h.guiding?.()||!G?.on()||plan.mode==='cruise'||light()||opening)return;
    const map=h.map?.gl();
    if(!map?.project)return;
    const w=h.stage.clientWidth,height=h.stage.clientHeight;
    if(height<530)return;
    const visible=treasures.filter(t=>!t.found && !t.id.startsWith('drive:')).slice(0,20);
    for(const t of visible){
      let point;
      try{point=map.project([t.lon,t.lat]);}catch{return;}
      const {x,y}=point;
      if(!(x>44&&x<w-44&&y>200&&y<height-215) || Math.hypot(x-w/2,y-height*.58)<132)continue;
      if(!previews.has(t)){
        const config=configFrom(G.config() as any);
        previews.set(t,encounter(plan,t.type,G.saved.get(),new Date(),h.rand,id=>config.enabled?.[id]!==false && (config.loot[t.rarity]?.[id]??0)>0));
      }
      const e=previews.get(t);
      if(!e)continue;
      if(feature.dataset.art!==e.art){
        feature.dataset.art=e.art;
        const image=document.createElement('span');
        Object.assign(image.style,sprite(e.art));
        const label=document.createElement('b');
        label.textContent='Game';
        feature.replaceChildren(image,label);
      }
      feature.style.color=e.night?'#22243e':({crystal:'#225474',guardian:'#286149',dinosaur:'#8a4726',fossil:'#704231'}[e.seasonal]??'#225474');
      feature.style.transform='translate('+Math.round(x-29)+'px,'+Math.round(y-107)+'px)';
      feature.hidden=false;return;
    }
  }
  const redraw = () => layer.set(lastSetting === 'off' ? [] : treasures.filter(t => !t.found || t.opening));
  const pill = dayPill(h.stage);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const foundToday = () => { const t = G?.saved.get().today; return t && t.day === today() ? t.n : 0; };
  function countToday() {
    if (!G) return;
    const v = G.saved.get(), n = foundToday() + 1;
    G.saved.set({ ...v, today: { day: today(), n } });
    pill.show(n, true);
  }
  const tilesApi = () => (globalThis as { Tiles?: TilesApi }).Tiles ?? null;
  /** Moves each place's chest to a legal spot beside a public road, square to it; places with none are left out. */
  async function besideRoads(at: { lat: number; lon: number }, places: Place[]): Promise<Place[]> {
    const T = tilesApi();
    if (!T || !places.length) return [];
    const roads = await roadsNear(T, at.lat, at.lon), out: Place[] = [];
    for (const p of places) {
      const [gx, gy] = T.toG(p.lat, p.lon), spot = roadside(roads, gx, gy);
      if (!spot) continue;
      const [lat, lon] = T.fromG(spot.x, spot.y);
      out.push({ ...p, lat, lon, angle: spot.angle });
    }
    return out;
  }
  async function mapTick() {
    if (!h.mapTreasures || !h.position || !h.placesNear) return;   // the page offers no map treasures
    const setting = h.mapTreasures(), at = h.position(), c = cfg(h.treasureConfig?.());
    if (setting !== lastSetting) { lastSetting = setting; redraw(); }
    if (setting === 'off') { pill.hide(); h.map?.cap(99); return; }
    if (!at) return;   // no real position: nothing placed, nothing collected
    if (treasures.length) pill.show(foundToday());
    if (scanning || (scannedAt && between(scannedAt, at) < 0.3)) return;   // more as the car moves on
    scanning = true;
    try {
      const reach = setting === 'nearby' ? c.nearbyMiles : c.radiusMiles;
      const places = await h.placesNear(at.lat, at.lon, reach * 1609.34);
      seen = places;
      const spots = await besideRoads(at, places.filter(p => c.places.includes(p.type)));
      for (const t of scatter({ at, places: spots, have: treasures, setting, config: c, rand: h.rand })) treasures.push(t);
      redraw();
      scannedAt = at;
    } catch { /* the map pieces are not there yet: try again next time */ }
    scanning = false;
  }
  setInterval(() => { void mapTick(); }, 2000);
  /** Twice a second: contact (along the stretch driven, so speed never skips one), the approach, the sparkle, the zoom. */
  function nearTick() {
    const at = h.position?.() ?? null, c = cfg(h.treasureConfig?.());
    feature.hidden=true;
    if (!at || !h.mapTreasures || h.mapTreasures() === 'off') { spark?.stop(); spark = null; prevAt = at; return; }
    visitor();
    if (!mapFind) { const t = reachedAlong(prevAt, at, treasures, c.collectMetres); if (t) { t.found = true; t.opening = true; mapFind = t; } }
    if (!mapShiny) { const t = spotted(at, treasures); if (t) { t.told = true; mapShiny = t; } }
    if (!mapNear) { const t = approaching(at, prevAt, treasures); if (t) { t.near = true; mapNear = { t, at: h.now() }; } }
    const close = treasures.filter(t => !t.found).map(t => metresTo(at, t)).filter(d => d <= APPROACH_M);
    if (close.length && !mapFind && !opening && !h.quiet()) { spark ??= sparkle(h.audio()); spark.level(1 - Math.min(...close) / APPROACH_M); }
    else { spark?.stop(); spark = null; }
    if (Date.now() - capAt > 2000 && h.map) {   // a driving zoom that keeps at least three chests in view, when there are three
      capAt = Date.now();
      try { h.map.cap(zoomToFit(h.map.gl(), treasures.filter(t => !t.found && between(at, t) <= 1.6))); } catch { /* no map yet */ }
    }
    prevAt = at;
  }
  setInterval(nearTick, 500);
  /** "Drive into a chest" (the Studio's simulator and the tester page): a chest of that rarity on the road about 420 m
   *  ahead of the car, so the whole sequence plays (sparkle, Juniper, wobble, opening) without a real drive. */
  async function driveInto(rarity: Rarity) {
    let at = h.position?.() ?? null;
    for (let i = 0; i < 120 && !at; i++) { await wait(500); at = h.position?.() ?? null; }
    if (!at) return null;
    let spot: { lat: number; lon: number; angle: number } | null = null;
    const sim = new URLSearchParams(location.search).get('sim');
    if (sim) try {   // along the simulated route itself
      const pts = ((await (await fetch('routes/' + encodeURIComponent(sim) + '.json')).json()).points as number[][]).map(p => ({ lat: p[0], lon: p[1] }));
      let k = 0; pts.forEach((p, i) => { if (between(at!, p) < between(at!, pts[k])) k = i; });
      let left = 420;
      for (let i = k; i < pts.length - 1 && !spot; i++) {
        const d = metresTo(pts[i], pts[i + 1]);
        if (d >= left) { const f = left / d, ang = bearing(pts[i], pts[i + 1]); spot = { lat: pts[i].lat + (pts[i + 1].lat - pts[i].lat) * f, lon: pts[i].lon + (pts[i + 1].lon - pts[i].lon) * f, angle: ang }; }
        else left -= d;
      }
    } catch { /* no route file: straight ahead below */ }
    if (!spot) {   // straight ahead along the way the car is going
      const hd = track.length === 2 ? bearing(track[0], track[1]) : 0, r = 420 / 6371000;
      spot = { lat: at.lat + r * Math.cos(hd * Math.PI / 180) * 180 / Math.PI, lon: at.lon + r * Math.sin(hd * Math.PI / 180) * 180 / Math.PI / Math.cos(at.lat * Math.PI / 180), angle: hd };
    }
    // a few metres to the side of the road, square to it
    const side = (spot.angle + 90) * Math.PI / 180;
    spot.lat += 7 * Math.cos(side) / 110540; spot.lon += 7 * Math.sin(side) / (111320 * Math.cos(spot.lat * Math.PI / 180));
    let name: string | null = null;
    if (rarity !== 'common') { try { const d = await (globalThis as any).Tiles?.describe(spot.lat, spot.lon); name = d?.name ?? (d?.town ? 'near ' + d.town : null); } catch { /* no map data */ } name ??= 'Test Road'; }
    const t: Treasure = { id: `drive:${rarity}:${Date.now()}`, lat: spot.lat, lon: spot.lon, type: 'park', name, rarity, found: false, told: false, angle: spot.angle };
    treasures.push(t); redraw();
    return t;
  }
  const drive = new URLSearchParams(typeof location === 'object' ? location.search : '').get('chest')?.split(':') ?? [];
  // placed once the game is free (after the greeting), so the whole sequence plays as on a real drive
  let drivePending: Rarity | null = drive[0] === 'drive' && ['common', 'rare', 'golden'].includes(drive[1]) ? drive[1] as Rarity : null;
  // The magic compass: public places near the car and which side they are on, from the last two positions. Used at
  // once and never kept (the list is replaced as the car moves on).
  let seen: Place[] = [], track: Array<{ lat: number; lon: number }> = [];
  setInterval(() => { const at = h.position?.(); if (at && (!track.length || between(track[track.length - 1], at) > 0.01)) track = [...track.slice(-1), at]; }, 3000);
  function nearby(): Nearby[] {
    const at = h.position?.();
    if (!at) return [];
    const bearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
      const y = Math.sin((b.lon - a.lon) * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180);
      const x = Math.cos(a.lat * Math.PI / 180) * Math.sin(b.lat * Math.PI / 180) - Math.sin(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.cos((b.lon - a.lon) * Math.PI / 180);
      return Math.atan2(y, x) * 180 / Math.PI;
    };
    const heading = track.length === 2 ? bearing(track[0], track[1]) : null;
    const out: Nearby[] = [];
    for (const p of seen) {
      if (between(at, p) > 0.25) continue;   // within about 400 metres: something you could see
      if (heading == null) { out.push({ kind: p.type }); continue; }
      const rel = ((bearing(at, p) - heading + 540) % 360) - 180;
      if (Math.abs(rel) > 150) continue;     // behind the car: gone
      out.push({ kind: p.type, side: Math.abs(rel) < 30 ? 'ahead' : rel < 0 ? 'left' : 'right' });
    }
    return out;
  }
  /** The potion bottle: the car on the map is tiny, bouncy or see-through for about a mile (or ten minutes at most). */
  let fx: { name: string; from: number; at: number } | null = null;
  function effect(name: string) {
    if (!h.car || !['tiny', 'bouncy', 'ghost'].includes(name)) return;
    if (fx) h.car.classList.remove('sx-' + fx.name);
    fx = { name, from: h.miles(), at: Date.now() };
    h.car.classList.add('sx-' + name);
  }
  setInterval(() => { if (fx && (h.miles() - fx.from >= 1 || Date.now() - fx.at > 600_000)) { h.car?.classList.remove('sx-' + fx.name); fx = null; } }, 2000);

  /** What finishes now: a map treasure reached, a rare one in view, a streak to cheer, a rider getting off, a box or chase reached. */
  function followUp(now: number): string | null {
    const studio = (globalThis as { GrooStudioChest?: StudioChest | null }).GrooStudioChest;
    if (studio && RARITIES.includes(studio.rarity)) {
      (globalThis as { GrooStudioChest?: StudioChest | null }).GrooStudioChest = null;
      if (studio.drive) drivePending = studio.rarity; else chestDue = { at: now, ...studio };
    }
    if (chestDue && now >= chestDue.at) return 'chest';
    if (mapFind) return 'find';
    if (drivePending && h.position?.()) return 'drive';
    if (mapShiny?.found) mapShiny = null;   // already reached: no late remark
    if (mapNear && (mapNear.t.found || now - mapNear.at > 15000)) mapNear = null;   // the moment passed: no late remark
    if (mapNear) return 'near';
    if (mapShiny) return 'shiny';
    if (streakDue) return 'streak';
    if(!extra && now>=nextGame && now>=held && G?.on() && plan.mode!=='cruise'){
      const cfg=configFrom(G.config() as any);
      const allowed=(id:string)=>Object.prototype.hasOwnProperty.call(library,id)&&cfg.enabled?.[id]!==false;
      const first=plan.game && allowed(plan.game)?plan.game:undefined;
      const game=first||(plan.mode==='adventure'?routeDirector.next(now,allowed):plan.mode==='expedition'?encounter(plan,'',G.saved.get(),new Date(),h.rand,allowed)?.game:scheduled(plan,turn,allowed));
      if(game || (!h.position?.() && plan.mode==='adventure' && now>=nextGame+78000)){
        chestDue={at:now,rarity:'common',game};
        plan.game='';
        if(!first)turn++;
        nextGame=now+120000;
        return 'chest';
      }
    }
    if (!extra) return null;
    if (extra.type === 'hitch') return now >= extra.until ? 'bye' : null;
    if (now - extra.since > GIVE_UP) { endExtra(); return null; }   // no sad line: it just goes
    return h.miles() - extra.from >= extra.miles ? 'reach' : null;
  }
  // ------------------------------------------------------------------ chest mini-games (docs/MINIGAMES.md)
  // Riders who play: not away, and never the driver unless a grown-up said the driver plays along.
  let held = 0;   // until when sharp turns and stop-and-go hold a game
  const G = h.games ?? gameEnv();
  const players = () => h.riders().filter(r => !r.away && (!r.driver || r.joins)).map(r => ({ id: r.id, name: r.name, level: levelOfBand(r.band, G?.level()) }));
  const asked = String(G?.chestNow() || '').split(':'), RARITIES: Rarity[] = ['common', 'rare', 'golden'];
  let chestDue: { at: number; rarity: Rarity; game?: string; item?: GameItem; words?: boolean; answers?: Scripted; pool?: GameItem[] } | null = RARITIES.includes(asked[0] as Rarity)
    ? { at: h.now() + 8000, rarity: asked[0] as Rarity, game: asked[1] || undefined } : null;
  /** A chest opened: play a mini-game in the card. False when games are off or none can be played (the usual prize then). */
  async function chest(rarity: Rarity, enc: string, e: Played, game?: string, item?: GameItem, words = true, answers?: Scripted, pool?: GameItem[],
    opener?: (c: Chosen | null) => Promise<void>): Promise<boolean> {
    if (!G || !G.on()) { await opener?.(null); return false; }
    let text = '';
    const draw = (c: GameCard) => {
      show('chest', c.text || text, { sub: c.sub ?? (c.who ? c.who + '\'s turn' : ''), golden: c.golden, art: c.art });
      q('.chip').textContent = c.title;
      if(card.dataset.phase==='rewards' && c.text){
        const id=c.title.includes('Box')?objects.find(o=>o.art===c.art)?.id:undefined;
        const keeper=keepers.find((_,i)=>['🌳','🦕','🤖'][i]===c.art);
        const illustration=sprite(keeper?.medal??id??({'🧭':'compass','🐚':'fossil','💎':'crystal','🌳':'guardian'} as Record<string,string>)[c.art]??'trophy');
        const img=document.createElement('span');
        Object.assign(img.style,illustration,{width:'88%',height:'88%'});
        q('.art').replaceChildren(img);
        card.dataset.passenger='reward';
        if(!h.guiding?.())flourish(h.audio(),keeper?'rare':c.art==='💎'?'crystal':c.art==='🐚'?'fossil':c.art==='🧭'?'mystery':'expedition');
      }
      if (c.meter != null && !c.listening) { card.classList.add('timed'); q('.pa').textContent = ''; q('.pz').textContent = ''; (q('.pb i')).style.width = Math.round(c.meter * 100) + '%'; }
      if (c.listening) { card.classList.add('listening'); if (c.meter != null) level(c.meter * 0.02); }
    };
    const gh: GameHost = {
      theme:plan.mode==='expedition'?plan.theme:undefined,
      guiding:h.guiding,
      phase:p=>{card.dataset.phase=p;},
      caption:sub,
      localWords:!answers && h.localSpeech?.() ? async(ms,expect)=>{
        const voice=h.v?.();
        if(!voice || h.quiet() || h.turnSpeaking?.())return '';
        q('.bars span').textContent=h.micLabel?.()??'Listening…';
        card.classList.add('listening');
        try{
          const started=performance.now();
          const r=await voice.listen({maxMs:ms,expect,audience:{bands:['4-6'],known:false}});
          const words=r.transcript?.text??'';
          if(r.spoke){
            stats.listen(performance.now()-started,!!words);
            sub(words?'Heard you!':'I heard a sound, but missed the words.');
          }
          if(plan.mode==='adventure'&&routeDirector.ask(words))sub('Your pick is coming up!');
          const mode=modeCommand(words);
          if(mode){
            plan.mode=mode;for(const t of treasures)previews.delete(t);turn=0;nextGame=h.now()+20000;sched.setEnergy(energy());
            return 'stop game';
          }
          return words;
        }finally{card.classList.remove('listening');level(0);}
      }:undefined,
      rand: h.rand, now: () => Date.now(), players,   // real time: the two-minute cap and the humming meter are about people, not the simulated clock
      async say(id, more, own) {
        const original = own ?? G.line(id) ?? '';
        const t = quizText(id,original);
        if(card.dataset.phase==='rewards'){
          await h.clip(id);
          return;
        }
        text = more && t ? (text + ' ' + t).trim() : t || text; q('.txt').textContent = text;
        const part=/^mg_(box|sound|fact|teams|rather|bingo|alien|guardian|mystery|twenty|invent|finish)_([a-z0-9]+)$/.exec(id);
        if(part){
          const [,game,step]=part;
          card.dataset.passenger=game;
          const prize=artFor(game,step);
          if(game==='guardian'){
            const k=keepers[Number(step[0])];
            if(k)q('.chip').textContent=k.name+' • Guardian';
          }
          const illustration=sprite(prize??game);
          if(illustration){
            const figure=document.createElement('span');
            Object.assign(figure.style,illustration,{width:'98%',height:'98%'});
            q('.art').replaceChildren(figure);
          }else q('.art').innerHTML=prizeArt(game);
          const label=q('.sub');
          if(step==='intro'||step==='finish'||(game==='box'&&step.endsWith('d')&&label.textContent!=='You got it!'))label.textContent='';
          if(game==='fact'&&step.endsWith('b'))label.textContent=[1,3,5,7,8].includes(parseInt(step))?'TRUE':'FALSE';
          if(game==='sound'&&step.endsWith('b')&&label.textContent!=='You got it!')label.textContent='';
          if(game==='bingo'&&step.endsWith('b')&&label.textContent!=='Bingo! All three!')label.textContent='';
          if(game==='box' && /^\d+[abc]$/.test(step))label.textContent='Clue '+('abc'.indexOf(step.slice(-1))+1)+' of 3';
          if(game==='bingo' && step.endsWith('a'))label.textContent=['🟨 🚗   ·   🐦   ·   🔺','🌉   ·   🌳   ·   🟦','⭕   ·   🔴   ·   🏢','🟡   ·   ⭕   ·   🚚'][parseInt(step)-1];
          if(game==='teams' && /^\d+[ab]$/.test(step))label.textContent=step.endsWith('a')?'Team Comet • Kids':'Team Orbit • Grown-ups';
          if(game==='fact' && step.endsWith('a'))label.textContent='TRUE    /    FALSE';
          if(game==='sound' && step.endsWith('a'))label.textContent='▂ ▅ ▇ ▃ ▆ ▃ ▇ ▅ ▂';
        }
        const start=Date.now();
        if(part&&h.lineAudio){
          const local=original!==t && await readPrompt(t,()=>!h.turnSpeaking?.()&&!h.quiet());
          const played=local || await h.lineAudio(id,t);
          if(!played&&(!h.guiding?.()||part[1]==='fact')&&!h.quiet()){
            const read=await readPrompt(t,()=>!h.turnSpeaking?.()&&!h.quiet());
            if(!read)await wait(Math.min(5200,950+t.length*32));
          }
        }else await h.clip(id);
        if(part && (part[2]==='intro'||part[2]==='finish'||part[1]==='twenty'))await wait(Math.max(0,3100-(Date.now()-start)));
      },
      sayName: async p => { const r = h.riders().find(x => x.id === p.id); if (r) await h.sayName(r); },
      card: draw,
      // words through the voice engine; "who is listening" stays unknown, so the privacy gate keeps audio on the device
      listen: h.v && words ? async o => {
        const voice = h.v!(), age = o.level === 'easy' ? '4-6' : o.level === 'medium' ? '7-10' : 'grown-up';
        if (!voice) return { outcome: 'unsure', reliable: false };
        card.classList.add('listening');
        try { return readResult(await voice.listen({ maxMs: o.ms, expect: o.expect && { ...o.expect, age }, audience: { bands: [age], known: false } })); }
        finally { card.classList.remove('listening'); level(0); }
      } : null,
      loud: async (ms, l) => { card.classList.add('listening'); try { return await h.hear(ms, x => { level(x); l?.(Math.min(1, x / 0.02)); }); } finally { card.classList.remove('listening'); level(0); } },
      hold: () => Math.max(0, held - h.now()),
      over: () => h.quiet(),
      wait,
      gems: (key, n, ref) => h.gems(key, n, 'discovery', 'chest:' + ref),
      saved: G.saved,
      sound: name => mgSound(h.audio(), name, h.silly()),
      notes: (seq, n, bpm) => mgNotes(h.audio(), seq, n, bpm),
      items: t => [...G.items(t), ...(pool ?? []).filter(x => x.type === t && !G.items(t).some(i => i.id === x.id))],
      nearby, effect,
      rules: G.seen ? g => rulesHeard(G.seen!.get(), players(), g) : undefined,
      heardRules: G.seen ? g => G.seen!.set(heardRules(G.seen!.get(), players(), g)) : undefined,
      has: id => !!G.line(id) && (h.canSay?.(id)??true),
    };
    if (answers) {   // the Studio's simulator: pretend riders, in real time, with the level meter moving
      let n = 0;
      const ticks = async (ms: number, l?: (x: number) => void, x = 0.6) => { for (let t = 0; t < ms; t += 250) { l?.(x); await wait(250); } };
      const bars = async <T,>(f: () => Promise<T>) => { card.classList.add('listening'); try { return await f(); } finally { card.classList.remove('listening'); level(0); } };
      gh.listen = answers === 'fallback' ? null : o => bars(async () => {
        await ticks(Math.min(o.ms, 1500), level, answers === 'quiet' ? 0 : 0.012);
        return { outcome: answers === 'right' ? 'right' : answers === 'wrong' ? 'wrong' : 'silent', reliable: true } as const;
      });
      gh.loud = (ms, l) => bars(async () => {
        const loud = answers === 'quiet' ? false : answers === 'fallback' ? n++ % 2 === 0 : answers !== 'wrong' || n++ % 2 === 0;
        await ticks(loud ? Math.min(ms, 8000) : Math.min(ms, 1500), x => { level(x * 0.02); l?.(x); }, loud ? 0.6 : 0);
        return loud;
      });
    }
    // a Studio item is played with its own game
    if(!game && plan.mode==='cruise'){await opener?.(null);return false;}
    const cfgG = configFrom(G.config() as any);
    if(opener&&game==='guardian'&&!routeDirector.ready(h.now()))game=undefined;
    if(!game&&!routeDirector.ready(h.now()))cfgG.enabled={...cfgG.enabled,guardian:false};
    if(!game && !answers && h.canSay && !h.canSay('mg_open_common')){
      game=routeDirector.next(h.now(),id=>cfgG.enabled?.[id]!==false);
    }
    const chosen = chooseChest(gh, { rarity, cfg: cfgG, game, content: game ? item : undefined });
    await opener?.(chosen);   // the chest's opening names what is inside before the game begins
    if (!chosen) return false;
    stats.start(chosen.game.id);
    routeDirector.note(chosen.game.id,h.now());
    if(!h.guiding?.())flourish(h.audio(),chosen.game.id);
    const r = await playChosen(gh, chosen, { rarity, key: 'chest:' + enc, cfg: cfgG });
    stats.end(r.ended==='finished');
    if(plan.mode==='adventure')nextGame=h.now()+routeDirector.pause();
    if(r.ended==='finished'&&!opener){
      const friend=advance(h.stage);
      if(friend)setTimeout(()=>{if(!h.quiet()&&!h.guiding?.()){celebrate(h.stage,friend);flourish(h.audio(),'buddy');}},1450);
    }
    if(r.ended==='finished' && r.game==='sound' && chosen.item===1){
      const save=G.saved.get(),sets=save.sets??{};
      if(!sets.wildlife?.includes('dolphin')){
        G.saved.set({...save,sets:{...sets,wildlife:['dolphin']}});
        setTimeout(()=>{if(!h.quiet()&&!h.guiding?.())rewardCard(h.stage,'animal',h.audio());},1450);
      }
    }
    if(r.ended==='finished' && gh.theme){
      const save=G.saved.get(),sets=save.sets??{},key='field-'+gh.theme;
      const ids=[...new Set([...(sets[key]??[]),r.game])];
      const complete=ids.length===3 && (sets[key]?.length??0)<3;
      G.saved.set({...save,sets:{...sets,[key]:ids}});
      if(complete)setTimeout(()=>{if(!h.quiet()&&!h.guiding?.())rewardCard(h.stage,'expedition',h.audio());},1450);
    }
    e.kind = 'chest'; e.id = r.game; e.gems = r.gems;
    await wait(1200);
    return true;
  }
  // ------------------------------------------------------------------ a map treasure opens (under 4 seconds to the game)
  const NEAR = ['chest_near_1', 'chest_near_2', 'chest_near_3', 'chest_near_4'];
  const REACT: Record<Rarity, string[]> = { common: ['chest_open_common_1', 'chest_open_common_2', 'chest_open_common_3'],
    rare: ['chest_open_rare_1', 'chest_open_rare_2', 'chest_open_rare_3'], golden: ['chest_open_golden_1', 'chest_open_golden_2', 'chest_open_golden_3'] };
  function carPoint(): { x: number; y: number } | null {
    const s = h.stage.getBoundingClientRect(), c = h.car && h.car.offsetWidth ? h.car.getBoundingClientRect() : null;
    return c ? { x: c.left - s.left + c.width / 2, y: c.top - s.top + c.height / 2 } : { x: s.width / 2, y: s.height * 0.7 };
  }
  /** Last opening's timings (ms from its start), for tests and the Studio: reveal, Juniper, game. */
  let lastOpening: { rarity: Rarity; name: string; reveal: number; voice: number; game: number; light: boolean; approached: boolean } | null = null;
  async function openTreasure(t: Treasure, enc: string, e: Played) {
    const c = cfg(h.treasureConfig?.()), lite = light(), t0 = performance.now();
    opening = true; spark?.stop(); spark = null;
    try {
      const burst = layer.burst(t);                         // on the map: a bounce, the lid flies off, gems arc out around the car
      void openingSound(h.audio(), t.rarity);               // thunk, chime, fanfare
      const counter = h.stage.querySelector('#nstars') as HTMLElement | null, before = Number(counter?.textContent) || 0, n = c.gems[t.rarity];
      const got = h.gems('map:' + enc, n, 'discovery', t.type + (t.rarity === 'common' ? '' : ':' + t.rarity));
      e.gems = got ? n : 0;
      countToday();
      let prize: (Item & { weight: number }) | null = null;
      const opener = async (ch: Chosen | null) => {
        if (!ch) prize = deck('prize').draw(live().filter(i => i.data.kind === 'prize' && i.weight > 0)) ?? null;
        const p = prize as (Item & { weight: number }) | null;
        const title = ch ? ch.name : p ? p.text : 'Treasure!';
        const name = title.endsWith('!') ? title : title.replace(/[?.]+$/, '') + '!';
        h.say(name);
        lastOpening = { rarity: t.rarity, name, reveal: Math.round(performance.now() - t0), voice: 0, game: 0, light: lite, approached: !!t.near };
        const shown = reveal(h.stage, h.car, { rarity: t.rarity, name, game: ch?.game.id, light: lite });
        await wait(650);
        lastOpening.voice = Math.round(performance.now() - t0);
        if (got) { const from = carPoint(); if (from) void flyGems(h.stage, from, counter, before, before + n, lite); }
        await Promise.all([shown, Promise.race([h.clip(one(REACT[t.rarity])), wait(REVEAL_MS + 900 - 650)])]);   // Juniper reacts
        lastOpening.game = Math.round(performance.now() - t0);
      };
      const played = await chest(t.rarity, enc, e, plan.mode==='cruise'?undefined:previews.get(t)?.game, undefined, true, undefined, undefined, opener);
      e.kind = 'map'; e.id = t.id;
      if (!played) { const p = prize as (Item & { weight: number }) | null; if (p) { show('map', p.text, { art: (p.data.emoji as string) ?? ICON[t.rarity], golden: t.rarity === 'golden', sub: got ? `+${n} stars` : '' }); await h.clip(p.voice.say); } await wait(800); }
      await burst;
      const friend=advance(h.stage);
      if(friend){celebrate(h.stage,friend);if(!h.guiding?.()&&!h.quiet())flourish(h.audio(),'buddy');}
    } finally { t.opening = false; opening = false; redraw(); }
  }
  async function follow(what: string, enc: string, e: Played) {
    if (what === 'chest') {   // asked for (simulated drives, the Studio): a chest of that rarity, now
      const c = chestDue!; chestDue = null;
      show('map', 'A chest!', { art: ICON[c.rarity], golden: c.rarity === 'golden' }); e.kind = 'chest';
      await sound('pop');
      if (!await chest(c.rarity, enc, e, c.game, c.item, c.words !== false && c.answers !== 'fallback', c.answers, c.pool)) { show('map', 'Chest games are off', { sub: 'Turn on the chestGames flag.' }); await wait(1500); }
      return;
    }
    if (what === 'find') {
      const t = mapFind!; mapFind = null;
      e.kind = 'map'; e.id = t.id;
      await openTreasure(t, enc, e);
      return;
    }
    if (what === 'drive') { const r = drivePending!; drivePending = null; e.kind = 'drive'; await driveInto(r); return; }
    if (what === 'near') {   // a remark on the approach, never a direction
      const t = mapNear!.t; mapNear = null; e.kind = 'near'; e.id = t.id;
      show('map', 'Sparkles nearby…', { art: ICON[t.rarity], sub: t.rarity !== 'common' && t.name ? t.name : '' }); q('.chip').textContent = 'Treasure nearby';
      await h.clip(one(NEAR)); await wait(400); return;
    }
    if (what === 'shiny') {
      const t = mapShiny!; mapShiny = null; e.kind = 'shiny'; e.id = t.id;
      show('map', 'Something shiny!', { art: ICON[t.rarity], sub: t.name ?? '' });   // a remark, never a direction
      await h.clip(['park', 'playground', 'library', 'museum'].includes(t.type) ? 'shiny_' + t.type : 'shiny_any');
      await wait(600); return;
    }
    if (what === 'streak') {
      streakDue = false; streaks++;
      h.car?.classList.add('sx-glow'); setTimeout(() => h.car?.classList.remove('sx-glow'), 9000);
      const got = h.gems('streak:' + enc, 3, 'mission', 'streak');
      show('streak', 'Three in a row!', { sub: got ? 'The car is glowing. +3 stars' : 'Everybody joined in. The car is glowing!' });
      e.kind = 'streak'; e.gems = got ? 3 : 0;
      await h.clip(streaks % 2 ? 'streak1' : 'streak2'); await wait(800); return;
    }
    const x = extra!;
    if (x.type === 'hitch') {
      const d = x.it.data as { emoji?: string; gift?: string };
      const got = h.gems('hitch:' + enc, 2, 'discovery', x.it.id);
      show('hitchhiker', 'A gift: ' + (d.gift ?? 'a surprise') + '!', { art: d.emoji, sub: got ? '+2 stars' : '' });
      e.kind = 'hitchhiker'; e.id = x.it.id; e.gems = got ? 2 : 0;
      endExtra(); await h.clip(x.it.voice.bye); await wait(800); return;
    }
    if (x.kind === 'chase') {
      const d = x.it.data as { emoji?: string };
      const got = h.gems('chase:' + enc, 2, 'discovery', x.it.id);
      show('chase', 'Caught it!', { art: d.emoji, sub: got ? '+2 stars' : '' });
      e.kind = 'chase'; e.id = x.it.id; e.gems = got ? 2 : 0;
      endExtra(); await sound('pop'); await h.clip(x.it.voice.caught); await wait(800); return;
    }
    show('box', 'Mystery box!', { sub: 'Let\'s open it…' }); e.kind = 'box';
    endExtra(); await h.clip('box_open');
    if (await chest('common', enc, e)) return;
    const loot = deck('box').draw(live().filter(i => i.data.kind === 'box' && i.weight > 0));
    if (!loot) return;
    const n = Number(loot.data.gems) || 0, got = n > 0 && h.gems('box:' + enc, n, 'discovery', loot.id);
    await sound('pop');
    show('box', loot.text, { art: (loot.data.emoji as string) ?? '🎁', sub: got ? `+${n} stars` : '' });
    e.id = loot.id; e.gems = got ? n : 0;
    await h.clip(loot.voice.say); await wait(1000);
  }
  // Three answers in a row (a shout, a silly voice, a would-you-rather or a question) light the car up.
  function responded(heard: boolean | null | undefined) {
    if (heard == null) return;   // no microphone: neither a step nor a break
    if (!heard) { streak = 0; return; }
    if (++streak >= 3) { streak = 0; streakDue = true; }
  }
  h.encounters.register<string>({
    kind: 'surprise', priority: 34,   // a follow-up comes before a new beat, and counts as one
    check: now => !h.quiet() && followUp(now),
    run: async (what, enc) => {
      const e: Played = { at: h.now(), category: 'follow', id: null, golden: false };
      played.push(e);
      try { await follow(what, enc.id, e); } finally { hide(); h.say('Watching for treasure'); }
      return 'done' as const;
    },
  });

  // ------------------------------------------------------------------ the encounter module
  h.encounters.register<Slot>({
    kind: 'beat', priority: 35,   // after I spy, discoveries and the treasure question; before family games
    check: now => {
      if (h.quiet() || (plan.mode==='cruise' && now-nextGame<120000)) return null;
      const s = sched.due(now);
      return s && s.category !== 'question' && byCategory(s.category).length ? s : null;
    },
    run: async (s) => {
      let pool = byCategory(s.category);
      if (s.category === 'reward') {   // pick the kind of reward first (a hitchhiker, a box or a chase), then one of them
        const kinds = [...new Set(pool.map(i => i.data.kind as string))];
        const k = kinds.length ? one(kinds) : null;
        pool = k === 'box' ? pool.filter(i => i.data.kind === 'box').slice(0, 1) : pool.filter(i => i.data.kind === k);
      }
      const it = s.category === 'reward' && pool[0]?.data.kind === 'box' ? pool[0] : deck(s.category).draw(pool);
      if (!it) return 'skipped';
      if(plan.mode==='cruise')nextGame=h.now();
      // A silent dare can otherwise occupy a full minute without any instructions.
      if(G?.on() && plan.mode==='adventure' && h.canSay && !h.canSay(it.voice.say) &&
        (['shout','voice','wyr','dare'].includes(it.data.kind as string) ||
         ((h.quietMs?.()??0)>18000 && it.data.sound!=='fart'))){
        const cfg=configFrom(G.config() as any);
        const turn=conversation(id=>!!G.line(id)&&!!h.canSay?.(id),game=>cfg.enabled?.[game]!==false);
        if(turn){
          const {id,game,ms}=turn;
          played.push({at:h.now(),category:s.category,id,kind:game,golden:s.golden});
          try{
            for(const suffix of ['a','b']){
              if(h.quiet())break;
              const key=id+suffix, original=G.line(key)!, text=quizText(key,original);
              show('wyr',text,{art:game==='fact'?'🔎':game==='alien'?'👽':'🪐',golden:s.golden});
              q('.chip').textContent=library[game as keyof typeof library];
              h.say(q('.chip').textContent!);
              if(original===text||!await readPrompt(text,()=>!h.turnSpeaking?.()&&!h.quiet()))await h.clip(key);
              const end=Date.now()+(suffix==='a'?ms:1600);
              if(suffix==='a'&&h.localSpeech?.()&&!h.turnSpeaking?.()&&!h.quiet()){
                const v=h.v?.();
                if(v){
                  q('.bars span').textContent=h.micLabel?.()??'Listening…';
                  card.classList.add('listening');
                  try{
                    const result=await v.listen({maxMs:Math.min(ms,11000),audience:{bands:['4-6'],known:false}});
                    const words=result.transcript?.text??'';
                    if(/^skip( it)?[.!?]?$/i.test(words.trim()))break;
                    if(result.spoke)sub(!words?'I heard a sound, but missed the words.':
                      game==='fact'&&/\b(true|fact|false|fiction)\b/i.test(words)?
                      (/\b(true|fact)\b/i.test(words)?'Vote • True':'Vote • False'):'Heard you!');
                  }catch{ /* keep the full family turn */ }
                  finally{card.classList.remove('listening');level(0);}
                }
              }
              while(!h.quiet()&&Date.now()<end)await wait(Math.min(300,end-Date.now()));
            }
          }finally{hide();h.say('Watching for treasure');}
          return 'done';
        }
      }
      const d = it.data as D, e: Played = { at: h.now(), category: s.category, id: it.id, kind: d.kind, golden: s.golden };
      played.push(e);
      if (s.golden) { show(d.kind, 'A golden surprise!', { golden: true }); await h.clip('golden1'); }
      try { await (RUN[d.kind] ?? RUN.gag)(it, d, e); } finally { hide(); h.say('Watching for treasure'); }
      if (extra) sched.setAvailable(available());   // one reward at a time: none while something rides along or waits ahead
      responded(e.heard);
      return e.heard ? 'answered' : 'done';
    },
  });

  // Every encounter counts: the gap restarts when anything that talked ends.
  const CATEGORY: Record<string, BeatCategory | null> = { treasure: 'question' };
  h.bus.on('ENCOUNTER_STARTED', e => {
    // The engine starts the beat right after its check, in the same tick, so the slot due now is the one it checked.
    if (e.kind === 'beat') { sched.started(sched.due(e.at)?.category ?? null, e.at); return; }
    if (e.kind === 'surprise') { sched.started(null, e.at); return; }
    const c = CATEGORY[e.kind] ?? null;
    if (c === 'question') played.push({ at: e.at, category: 'question', id: null, golden: false });
    sched.started(c, e.at);
  });
  h.bus.on('CHALLENGE_COMPLETED', e => {
    sched.ended(e.at); sched.setEnergy(energy());
    if (e.kind === 'treasure') responded(e.outcome === 'answered' ? true : e.outcome === 'quiet' ? false : null);
  });
  // Sharp turns, hard stops and pulling away hold the next beat for a few seconds.
  h.bus.on('LOCATION_UPDATED', e => {
    if (!e.usable || !e.fix) return;
    const hold = watch.fix({ heading: e.fix.heading, mph: e.fix.mph, at: e.at, hardStop: e.hardStop });
    if (hold) { sched.hold(e.at + hold); held = Math.max(held, e.at + hold); }
  });
  h.bus.on('MOTION_CHANGED', e => { if (e.state === 'moving') { sched.hold(e.at + watch.moving()); held = Math.max(held, e.at + watch.moving()); } });

  return {
    rideStats:stats.read,
    scheduler: sched,
    question: (now: number) => { if (h.quiet()) return false; const s = sched.due(now); return !!s && s.category === 'question'; },
    timeline: () => played.slice(),
    riding: () => (extra ? { type: extra.type, id: extra.it.id } : null),
    treasures: () => treasures.map(t => ({ ...t })),
    where: (text: string) => whereIs(text, h.position?.() ?? null, track.length === 2 ? bearing(track[0], track[1]) : null, treasures),
    driveInto: (r: Rarity) => driveInto(r),
    opening: () => lastOpening,
    drawn: () => layer.drawn(),
  };
}
