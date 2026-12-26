import crew from '../minigames/crew-voice.json';
import {crossings, scenes, type Scene} from './crossings';
import {banter} from '../minigames/banter';
import {windowArt,windowStyle} from './windows';
import {packRide,postcard} from '../minigames/postcard';
import {crewGames,invited} from '../minigames/crew';
import {familyKeys} from '../minigames/family-deck';
import {rotation} from './rotation';
import {notes} from '../minigames/earth';
import {familyRequest,choiceFollowUp,reaction,remaining,stopTurn,needsHelp} from '../minigames/companion';
import {headphones,soundStyle} from './sound-card';
import { conversationDeck, familyGaps, quizText, numberedRounds } from './flow';
import {advanceCup,startCup,track as orbitTrack,commentary,gates} from '../minigames/orbit';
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
import { BEAT_KINDS } from '../content/beats';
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
import { ICON, cfg, scatter, reachedAlong, approaching, whereIs, metres as metresTo, bearing, miles as between, type Place, type Setting, type Treasure, type TreasureConfig } from './treasures';
import { chestLayer } from './chest3d';

import {BOOST_STYLE,boostDisplay,BONUS} from './boost';
import { CSS as OPEN_CSS, reveal, dayPill, REVEAL_MS } from './opening';
import { roadsNear, roadside, type TilesApi } from './roadside';
import { emptySeen, heardRules, rulesHeard, type Seen } from '../engine/welcome';
import { chooseChest, playChosen, configFrom, levelOfBand, readResult, sound as mgSound, notes as mgNotes, type Card as GameCard, type Host as GameHost, type Item as GameItem, type MiniSaved, type Nearby, type Rarity, type Chosen } from '../minigames';

export { simulate, GAPS, WEIGHTS, CATEGORIES } from '../engine/beats/scheduler';
export { play as playSound, SOUND_NAMES, CAP, FADE_IN } from './sounds';
export { scatter, reached, reachedAlong, spotted, whereIs, DEFAULTS as TREASURE_DEFAULTS } from './treasures';

export interface Rider { id: string; name: string; away?: boolean; band?: string; driver?: boolean; joins?: boolean }
import {missionPicker} from './missions';
export interface Host {
  promptHistory?:string[];
  savePrompts?:(ids:string[])=>void;
  missionRound?:()=>void;
  routeChests?:()=>Treasure[];
  backup?:()=>boolean;
  chestQuestion?:(id:string,scene?:typeof scenes[Scene])=>Promise<unknown>;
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
  /** Grown-ups' "Silly sounds" setting: off disables the optional fart gag. */
  silly: () => boolean;
  guiding?: () => boolean;
  parked?: () => boolean;
  audio: () => AudioContext | null;
  micLabel?:()=>string;
  turnSpeaking?:()=>boolean;
  localReader?:()=>boolean;
  tiles?:TilesApi;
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
  v?: () => { listen(o: { maxMs: number; maxSpeechMs?: number; expect?: { answer: string; accept?: readonly string[]; age?: string }; audience: { bands: readonly string[]; known: boolean } }): Promise<VoiceResult> } | null;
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
#orbit-race{position:absolute;right:18px;bottom:20px;width:min(370px,37vw);border-radius:22px;background:#192847;color:#fff;padding:10px 12px;font:600 16px/1.4 Figtree,sans-serif;pointer-events:none}
#orbit-race b{color:#87ebd9}
#game:not(.parked) #orbit-race svg{display:none}
#game:has(#orbit-race:not([hidden])) #next,#game.menuopen #orbit-race,#game.explore #orbit-race,#game:has(.expanded) #orbit-race{display:none}
@media(max-width:760px){#orbit-race{right:12px;width:calc(100% - 24px);box-sizing:border-box;bottom:14px}#orbit-race svg{max-height:100px}}
#beat.listening .bars{display:flex}
#beat .heard{font:700 16px Figtree,sans-serif;color:var(--accentInk)}
#beat.listening .heard{display:none}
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
@media (prefers-reduced-motion:reduce){#beat{transition:opacity .2s}.puff{animation-duration:.8s}.sx-on{animation:none!important}}
@media (max-width:700px){#beat{bottom:16px;padding:16px 18px 18px;gap:14px}#beat .art{width:64px;height:64px;font-size:38px}}
`;

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));
let api: ReturnType<typeof make> | null = null;

/** Starts the surprise layer for this trip. Safe to call once; a second call returns the running one. */
export function start(host: Host) { return (api ??= make(host)); }
/** Whether a question is the beat that is due now (the page's treasure module asks this instead of its old pacing). */
export function question(now:number,distanceDue=false,elapsed=0):boolean { return !!api && api.question(now,distanceDue,elapsed); }
export function timeline(): readonly Played[] { return api ? api.timeline() : []; }
export function scheduler(): BeatScheduler | null { return api ? api.scheduler : null; }
export {flourish as awardSound};
export const inspire=(kind:string)=>api?.inspire(kind);
export const active = () => !!api;
export const preview=()=>api?.preview();
export const pack=()=>api?.pack();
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

export async function raceTurn(hit:boolean){
  await api?.raceTurn(hit);
}
function make(h: Host) {
  const plan=(globalThis as {GrooPlan?:Plan}).GrooPlan ?? initialPlan();
  const boost=boostDisplay(h.stage,h.car,key=>h.gems(key,BONUS,'mission','boost'),()=>!!h.parked?.());
  const premiere=invited()&&plan.mode==='adventure';
  const routeDirector=director(h.rand,premiere?crewGames:[]),stats=metrics();
  const energy=()=>plan.mode==='cruise'?'calm' as const:h.energy();
  let nextGame=h.now()+(plan.mode==='adventure'&&!plan.game&&!premiere?70000:12000),turn=0;
  const usedReplies=new Set<string>();
  function remember(words:string,game:string){
    if(plan.mode!=='adventure'||!words||stopTurn(words)||familyRequest(words))return;
    if(routeDirector.ask(words))sub('Your pick is coming up!');
    else if(['finish','invent','chat','rather','alien'].includes(game))routeDirector.connect(words,h.now(),game);
  }
  const heardPrompts=new Set<string>();
  const history=rotation(h.promptHistory??[],ids=>h.savePrompts?.(ids));
  const conversation=conversationDeck(h.rand,heardPrompts,history);
  const G = h.games ?? gameEnv();
  let cup=startCup();
  const scoreboard=document.createElement('aside');
  scoreboard.id='orbit-race';
  scoreboard.hidden=true;
  h.stage.append(scoreboard);
  function updateCup(){
    scoreboard.hidden=plan.mode!=='race';
    if(scoreboard.hidden)return;
    scoreboard.innerHTML=orbitTrack(cup)+'<b> Gate '+cup.round+'/5 · Crew '+cup.crew+' · Pip '+cup.pip+' </b><span>'+commentary(cup)+'</span>';
  }
  updateCup();
  async function raceTurn(hit:boolean){
    if(plan.mode!=='race')return;
    cup=advanceCup(cup,hit);
    updateCup();
    const finished=cup.round===gates;
    if(finished&&G){
      const v=G.saved.get(), orbit=new Set(v.sets?.orbit);
      orbit.add('pilot');
      if(cup.crew>cup.pip)orbit.add('champion');
      G.saved.set({...v,sets:{...v.sets,orbit:[...orbit]}});
    }
    if(!h.guiding?.())await readPrompt('Crew '+cup.crew+', Pip '+cup.pip+'. '+commentary(cup),()=>!h.quiet()&&!h.turnSpeaking?.());
    if(finished){
      await wait(3200);
      plan.mode='adventure';nextGame=h.now()+18000;cup=startCup();updateCup();
    }
  }
  // Introduce the visitor on the first Adventure. Explicit requests still win.
  if(plan.mode==='adventure'&&!plan.game&&G?.on()&&!G.saved.get().sets?.earth?.length)
    routeDirector.ask('teach Groo');
  async function announce(game:string,prompt=''){
    if(h.quiet()||h.turnSpeaking?.()||!G)return;
    const label=game==='chat'?'Family question':library[game as keyof typeof library];
    if(!label||game==='fact'||(game==='rather'&&/^would you rather/i.test(prompt)))return;
    const key='mg_category_'+game;
    if(h.canSay?.(key)&&await h.lineAudio?.(key,label))return;
    if(await readPrompt(label,()=>!h.quiet()&&!h.turnSpeaking?.()))return;
    // On cars without a local reader, use the recorded instructions on short turns.
    const intro='mg_'+game+'_intro';
    if(prompt&&h.canSay?.(intro)&&!h.quiet()&&!h.turnSpeaking?.())await h.clip(intro);
  }
  function grooArt(){
    const figure=document.createElement('span');
    Object.assign(figure.style,sprite('alien'),{width:'98%',height:'98%'});
    q('.art').replaceChildren(figure);
  }
  function followCard(prompt:string,reply:string){
    q('.chip').textContent='Would You Rather?';
    q('.txt').textContent=prompt;
    sub('Groo · '+reply);
    grooArt();
  }
  function audible(id:string,n:number){
    if(id==='rather'||id==='chat')return familyKeys(id,n).every(playablePair);
    if(!h.canSay||h.localReader?.()||!['alien','bingo'].includes(id))return true;
    return ['a','b'].every(part=>h.canSay!('mg_'+id+'_'+n+part));
  }
  function voicedGame(id:string){
    const options=numberedRounds(id,players().some(p=>p.level==='hard'));
    if(options.length&&options.every(n=>!audible(id,n)||heardPrompts.has('mg_'+id+'_'+n)))return false;
    return !h.canSay||h.localReader?.()||h.canSay(id==='guardian'?'mg_guardian_0intro':'mg_'+id+'_intro');
  }
  const spokenReplies=new Set<string>();
  const clips=new Map(Object.entries(crew).map(([id,text])=>[text,id]));
  function crewId(line:string){
    const id=clips.get(line);
    return id&&h.canSay?.(id)?id:undefined;
  }
  const crewAudible=(line:string)=>crewId(line)||h.localReader?.();
  async function playCrew(line:string,allowed:()=>boolean){
    if(!allowed())return false;
    const id=crewId(line);
    if(id&&await h.lineAudio?.(id,line))return true;
    return !!(allowed()&&h.localReader?.()&&await readPrompt(line,allowed));
  }
  async function respond(line:string|undefined){
    if(!line||spokenReplies.has(line)||!crewAudible(line))return false;
    const ok=await playCrew(line,()=>!h.turnSpeaking?.()&&!h.quiet()&&!document.hidden);
    if(ok)spokenReplies.add(line);
    return ok;
  }
  const recordedPair=(id:string)=>!!G?.line(id)&&!!h.canSay?.(id);
  function useReply(id:string){
    if(!recordedPair(id)||usedReplies.has(id))return false;
    usedReplies.add(id);
    return true;
  }
  const playablePair=(id:string)=>recordedPair(id)||!!(h.localReader?.()&&G?.line(id));
  const canConverse=()=>!!G?.on()&&plan.mode==='adventure'&&conversation.hasNext(playablePair,
    id=>routeDirector.canChat(id)&&configFrom(G.config() as any).enabled?.[id]!==false);
  const sched = createScheduler({ energy: energy(), now: h.now(), rand: h.rand, gaps: familyGaps(h.pacing?.()) });
  const decks = new Map<string, ReturnType<typeof createDeck<Item & { weight: number }>>>();
  const played: Played[] = [];
  const watch = createMotionWatch();
  // What rides along or waits ahead (one at a time), without blocking the next question.
  let extra: Extra | null = null;

  // ------------------------------------------------------------------ what there is to play
  const live = () => h.items().filter(i => i.id !== 'world-tacos' && i.type === 'beat' && i.status === 'published').map(i => ({ ...i, weight: typeof i.data.weight === 'number' ? i.data.weight : 1 }));
  const categoryOf = (i: Item) => BEAT_KINDS[i.data.kind as Kind] as BeatCategory | undefined;
  let nextToot = 0;
  function eligible(i:Item){
    const kind=i.data.kind;
    if(kind==='world')return false;
    if(kind==='gag')return i.data.sound==='fart'&&h.silly()&&h.now()>=nextToot&&!h.guiding?.();
    if(i.data.sound)return false;
    if(plan.mode==='adventure'&&G?.on()&&['voice','shout','dare'].includes(String(kind)))return canConverse();
    if(!h.canSay||h.localReader?.()||h.canSay(i.voice.say))return true;
    // Substitute a complete recorded conversation, never an unspoken timed task.
    return (kind==='shout'||kind==='voice'||kind==='wyr'||kind==='dare')&&canConverse();
  }
  const byCategory = (c: BeatCategory) => live().filter(i => categoryOf(i) === c && i.weight > 0 && eligible(i));
  function available(): BeatCategory[] {
    if(plan.mode==='adventure'&&h.backup?.())return ['question'];
    const cats = new Set<BeatCategory>();
    for (const i of live()) {
      const c = categoryOf(i);
      if (c && !cats.has(c) && i.weight > 0 && !(c === 'reward' && extra) && eligible(i)) cats.add(c);
    }
    if (h.questions()) cats.add('question');
    return [...cats];
  }
  // Re-evaluate on cooldown and setting changes, without rerolling a valid slot.
  let categories:string|null=null;
  function due(now:number){
    if(now<sched.nextAt())return null;
    const next=available(), key=next.join(',');
    if(key!==categories){sched.setAvailable(next);categories=key;}
    return sched.due(now);
  }
  const deck = (c: string) => { let d = decks.get(c); if (!d) decks.set(c, d = createDeck(h.rand)); return d; };
  const one = <T,>(list: T[]) => list[Math.floor(h.rand() * list.length)];

  // ------------------------------------------------------------------ the beat card, the map effects and the puff
  const style = document.createElement('style'); drawBuddy(h.stage); style.textContent = CSS + BOOST_STYLE + windowStyle + soundStyle + OPEN_CSS + STAMP_STYLE + rewardStyle; document.head.appendChild(style);
  const card = document.createElement('div'); card.id = 'beat'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  card.innerHTML = '<div class="art" aria-hidden="true"></div><div class="body"><span class="chip"></span><p class="txt"></p><p class="sub"></p>'
    + '<div class="heard" role="status"></div><div class="bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><span>Listening… any noise counts</span></div>'
    + '<div class="prog"><div class="pl"><span class="pa"></span><b class="pz"></b></div><div class="pb"><i></i></div></div></div>';
  h.stage.appendChild(card);
  const q = (s: string) => card.querySelector(s) as HTMLElement;
  function signal(words:string,spoke:boolean){
    q('.heard').textContent=words.trim()?'Words heard on device':spoke?'Sound heard · Words unclear':'No voice detected';
  }
  h.bus.on('VOICE_LISTENING',e=>{
    if(card.classList.contains('listening')&&!e.open)q('.bars span').textContent='Checking on device…';
  });
  function show(kind: string, text: string, o: { sub?: string; golden?: boolean; art?: string | null } = {}) {
    delete card.dataset.view;
    const look = LOOK[o.golden ? 'golden' : kind] ?? LOOK.gag, chip = q('.chip');
    q('.heard').textContent='';delete card.dataset.passenger;delete card.dataset.sound;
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
  async function earthNote(line:string){
    const allowed=()=>!h.turnSpeaking?.()&&!h.quiet()&&!document.hidden;
    if(!allowed())return;
    q('.heard').textContent='';
    q('.txt').textContent=line;
    sub('Groo’s Earth notebook');
    if(!await playCrew(line,allowed)&&allowed())await wait(Math.min(5200,1050+line.length*40));
  }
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
  function rider(): Rider | null {
    const rs = h.riders().filter(r => !r.away && r.name);
    return rs.length ? one(rs) : null;
  }
  // ------------------------------------------------------------------ the kinds of beat
  type D = { kind: Kind; sound?: Sound; tame?: Sound; puff?: string; blame?: boolean; sub?: string; seconds?: number; effect?: string; emoji?: string; miles?: number };
  const RUN: Record<Exclude<Kind,'world'>, (it: Item, d: D, e: Played) => Promise<void>> = {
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
      extra = { type: 'ahead', kind: 'box', it, from: h.miles(), miles: 0.2, since: h.now() };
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
    | { type: 'ahead'; kind: 'box' | 'chase'; it: Item; el?: HTMLElement; from: number; miles: number; since: number };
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
    } else if(extra.el) place(extra.el, (h.miles() - extra.from) / extra.miles);
  }, 250);
  const leave = (el: HTMLElement) => { el.classList.add('gone'); setTimeout(() => el.remove(), 800); };
  function endExtra() { if (extra?.el) leave(extra.el); extra = null; categories=null; }
  // ------------------------------------------------------------------ map treasures (stage e)
  // Chests drawn in the map itself (chest3d.ts), beside a public road at real public places (roadside.ts). From about
  // 300 m Juniper can notice a chest. In the last 50 m it wobbles. Within
  // about 30 m of the stretch driven it opens, at any speed. Nothing is kept about where the car has been.
  const treasures: Treasure[] = [];
  let scannedAt: { lat: number; lon: number } | null = null, scanning = false, mapFind: Treasure | null = null, lastSetting: Setting = 'everywhere';
  let prevAt: { lat: number; lon: number } | null = null;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** The lighter version of the chests and their opening: the simple map, a slow screen, or reduced motion. */
  const light = () => reduced || !!h.map?.simple() || (h.map?.fps() ?? 60) < 20;
  const layer = chestLayer({ map: () => h.map?.gl() ?? null, light, car: () => h.position?.() ?? null });
  const missions=missionPicker(h.stage,()=>cfg(h.treasureConfig?.()).gems);
  let visibleKey='';
  function redraw(){
    const at=h.position?.();
    const visible=plan.mode==='race'||lastSetting==='off'||!at?[]:treasures.filter(t=>
      !t.found && missions.allowed(t) && (t.id.startsWith('drive:') || metresTo(at,t)<=1100));
    missions.update(at??null,visible,!!h.guiding?.());
    const markers=missions.markers(visible);
    const key=markers.map(t=>t.id).join('|');
    if(key!==visibleKey){visibleKey=key;layer.set(markers);}
  }
  const pill = dayPill(h.stage);
  let countTimer: ReturnType<typeof setTimeout> | undefined;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const foundToday = () => { const t = G?.saved.get().today; return t && t.day === today() ? t.n : 0; };
  function countToday() {
    if (!G) return;
    const v = G.saved.get(), n = foundToday() + 1;
    G.saved.set({ ...v, today: { day: today(), n } });
    clearTimeout(countTimer);
    countTimer=setTimeout(()=>pill.hide(),10000);
    pill.show(n, true);
  }
  const tilesApi = () => h.tiles ?? (globalThis as { Tiles?: TilesApi }).Tiles ?? null;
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
    if (setting !== lastSetting) { lastSetting = setting; scannedAt=null; redraw(); }
    if (setting === 'off') { mapFind=null; pill.hide(); h.map?.cap(99); return; }
    if (!at) return;   // no real position: nothing placed, nothing collected
    // The tester drive has one specific chest to hit. Don't seed competing finds.
    if (drive[0]==='drive' && !lastOpening) return;
    const route=h.routeChests?.()??[];
    for(let i=treasures.length-1;i>=0;i--){
      const t=treasures[i];
      if(t.type==='route'&&!t.found&&!route.some(r=>r.id===t.id))treasures.splice(i,1);
    }
    for(const t of route){
      if(setting==='nearby'&&between(at,t)>c.nearbyMiles)continue;
      if(!treasures.some(p=>p.id===t.id||between(t,p)<.075))treasures.push(t);
    }
    if (scanning || (scannedAt && between(scannedAt, at) < 0.16)) return;   // more as the car moves on
    scanning = true;
    try {
      const reach = setting === 'nearby' ? c.nearbyMiles : c.radiusMiles;
      const places = await h.placesNear(at.lat, at.lon, reach * 1609.34);
      seen = places;
      const spots = await besideRoads(at, places.filter(p => c.places.includes(p.type)));
      const current=h.position();
      if(!current||h.mapTreasures()!==setting||between(current,at)>.3)return;
      for(let i=treasures.length-1;i>=0;i--){
        const t=treasures[i];
        if(!t.found&&!t.id.startsWith('drive:')&&between(current,t)>reach)treasures.splice(i,1);
      }
      for (const t of scatter({ at, places: spots, have: treasures, setting, config: c, rand: h.rand })) treasures.push(t);
      redraw();
      scannedAt = at;
    } catch { /* the map pieces are not there yet: try again next time */ } finally { scanning=false; }

  }
  setInterval(() => { void mapTick(); }, 2000);
  /** Twice a second: contact (along the stretch driven, so speed never skips one), the approach and visible chests. */
  function nearTick() {
    const at = h.position?.() ?? null, c = cfg(h.treasureConfig?.());
    if (!at || !h.mapTreasures || h.mapTreasures() === 'off') {
      missions.update(null,[],false);if(visibleKey){visibleKey='';layer.set([]);}
      prevAt=null;scannedAt=null;
      if(h.mapTreasures?.()==='off')pill.hide();
      return;
    }
    if(plan.mode==='race'){
      if(visibleKey){visibleKey='';layer.set([]);}
      missions.update(null,[],false);prevAt=null;return;
    }
    if (!mapFind) {
      const t = reachedAlong(prevAt, at, treasures.filter(missions.collect), c.collectMetres);
      if (t) {t.found=true;mapFind=t;}
    }
    redraw();
    const near=approaching(at,prevAt,treasures.filter(missions.allowed));
    if(near)near.near=true;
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

  /** What finishes now: a map treasure reached, a rare one in view, a rider getting off, a box or chase reached. */
  function followUp(now: number): string | null {
    const studio = (globalThis as { GrooStudioChest?: StudioChest | null }).GrooStudioChest;
    if (studio && RARITIES.includes(studio.rarity)) {
      (globalThis as { GrooStudioChest?: StudioChest | null }).GrooStudioChest = null;
      if (studio.drive) drivePending = studio.rarity; else chestDue = { at: now, ...studio };
    }
    if (chestDue && now >= chestDue.at) return 'chest';
    if (mapFind) return 'find';
    if (drivePending && h.position?.()) return 'drive';
    if(quickOpener&&!played.length&&h.questions())return null;
    if(!extra && !(plan.mode==='adventure'&&h.backup?.()) && now>=nextGame && now>=held && G?.on() && plan.mode!=='cruise'){
      const cfg=configFrom(G.config() as any);
      const allowed=(id:string)=>Object.prototype.hasOwnProperty.call(library,id)&&cfg.enabled?.[id]!==false;
      const first=plan.game && allowed(plan.game)?plan.game:undefined;
      const auto=(id:string)=>id!=='sound'&&allowed(id);
      const game=first||(plan.mode==='adventure'?routeDirector.next(now,id=>allowed(id)&&voicedGame(id),heardPrompts):plan.mode==='expedition'?encounter(plan,'',G.saved.get(),new Date(),h.rand,auto)?.game:scheduled(plan,turn,auto));
      if(game || (!h.position?.() && plan.mode==='adventure' && now>=nextGame+78000)){
        chestDue={at:now,rarity:'common',game,round:routeDirector.takeRound()};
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
  const players = () => h.riders().filter(r => !r.away && (!r.driver || r.joins)).map(r => ({ id: r.id, name: r.name, level: levelOfBand(r.band, G?.level()) }));
  const asked = String(G?.chestNow() || '').split(':'), RARITIES: Rarity[] = ['common', 'rare', 'golden'];
  // Keep the first ordinary Adventure turn short. A long welcome or slow device
  // must not let the first scheduled mini-game jump ahead of the first question.
  const quickOpener=plan.mode==='adventure'&&!plan.game&&!premiere&&!asked[0]&&energy()!=='calm';
  let chestDue: { at: number; rarity: Rarity; game?: string; round?:number; item?: GameItem; words?: boolean; answers?: Scripted; pool?: GameItem[] } | null = RARITIES.includes(asked[0] as Rarity)
    ? { at: h.now() + 8000, rarity: asked[0] as Rarity, game: asked[1] || undefined } : null;
  /** A chest opened: play a mini-game in the card. False when games are off or none can be played (the usual prize then). */
  async function chest(rarity: Rarity, enc: string, e: Played, game?: string, item?: GameItem, words = true, answers?: Scripted, pool?: GameItem[],
    opener?: (c: Chosen | null) => Promise<void>,round?:number): Promise<boolean> {
    if (!G || !G.on()) { await opener?.(null); return false; }
    let text = '',choice='',topic='',number=0,custom:string|undefined;
    const draw = (c: GameCard) => {
      show('chest', c.text || text, { sub: c.sub ?? (c.who ? c.who + '\'s turn' : ''), golden: c.golden, art: c.art });
      q('.chip').textContent = c.title;
      if(card.dataset.phase==='rewards' && c.text){
        const id=c.title.includes('Box')?objects.find(o=>o.art===c.art)?.id:undefined;
        const keeper=keepers.find((_,i)=>['🌳','🦕','🤖'][i]===c.art);
        const illustration=sprite(c.art==='👽'?'alien':keeper?.medal??id??({'🧭':'compass','🐚':'fossil','💎':'crystal','🌳':'guardian'} as Record<string,string>)[c.art]??'trophy');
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
      phase:p=>{
        card.dataset.phase=p;
        if(p==='listening'&&!answers&&!h.localSpeech?.())q('.heard').textContent=h.micLabel?.().replace('Listening for sound only…','Word recognition unavailable')??'Answer together';
      },
      caption:sub, useReply, announce:answers?undefined:announce,
      localWords:!answers && h.localSpeech?.() ? async(ms,expect)=>{
        const voice=h.v?.();
        if(!voice || h.quiet() || h.turnSpeaking?.())return '';
        q('.bars span').textContent=h.micLabel?.()??'Listening…';
        card.classList.add('listening');
        try{
          const started=performance.now();
          const r=await voice.listen({maxMs:ms,maxSpeechMs:chosen?.game.id==='bingo'?8000:undefined,expect,audience:{bands:['4-6'],known:false}});
          const words=r.transcript?.text??'';
          signal(words,r.spoke);
          if(r.spoke){
            stats.listen(performance.now()-started,!!words);
            if(!words)sub('I heard a sound, but missed the words.');
          }
          if(topic)custom=banter(topic,number,words);
          remember(words,chosen?.game.id??'');
          const mode=modeCommand(words);
          if(mode){
            plan.mode=mode;cup=startCup();updateCup();turn=0;nextGame=h.now()+20000;sched.setEnergy(energy());
            return 'stop game';
          }
          return words;
        }finally{card.classList.remove('listening');level(0);}
      }:undefined,
      rand: h.rand, now: () => Date.now(), players,   // real time: the two-minute cap and the humming meter are about people, not the simulated clock
      async say(id, more, own) {
        // The old stop recording promises a prize even when the family passed.
        // Clear the old clue and the speech indicator before acknowledging them.
        if(id==='mg_stop'||id==='mg_skip'){
          sub('');
          q('.heard').textContent='';
          q('.txt').textContent='On we go!';
          if(!h.quiet()&&!h.turnSpeaking?.())await h.lineAudio?.('mg_skip','On we go!');
          return;
        }
        if(own&&/^mg_alien_note[0-9]+$/.test(id)){
          topic='';custom=undefined;
          await earthNote(own);
          return;
        }
        const original = own ?? G.line(id) ?? '';
        const t = quizText(id,original);
        if(card.dataset.phase==='rewards'){
          await h.clip(id);
          return;
        }
        text = more && t ? (text + ' ' + t).trim() : t || text; q('.txt').textContent = text;
        const part=/^mg_(box|sound|fact|teams|rather|bingo|alien|guardian|mystery|twenty|invent|finish|chat)_([a-z0-9]+)$/.exec(id);
        if(part){
          const [,game,step]=part;
          card.dataset.passenger=game;
          if(game==='alien'||game==='rather'){
            const prompt=/^(\d+)a$/.exec(step);
            if(prompt){topic=game;number=Number(prompt[1]);custom=undefined;}
            else if(card.dataset.phase==='feedback'&&topic===game){
              const line=custom;
              topic='';custom=undefined;
              if(line&&crewAudible(line)&&!spokenReplies.has(line)){
                if(game==='rather')followCard(choice,line);else q('.txt').textContent=line;
                if(await respond(line))return;
                q('.txt').textContent=text;
                if(h.quiet()||h.turnSpeaking?.())return;
              }
            }
          }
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
          if(game==='rather'&&/^\d+a$/.test(step))choice=t;

          if(game==='fact'&&step.endsWith('b'))label.textContent=[1,3,5,7,8].includes(parseInt(step))?'TRUE':'FALSE';
          if(game==='sound'&&step.endsWith('b')&&label.textContent!=='You got it!')label.textContent='';
          if(game==='bingo'&&step.endsWith('b')&&label.textContent!=='Bingo! All three!')label.textContent='';
          if(game==='box' && /^\d+[abc]$/.test(step))label.textContent='Clue '+('abc'.indexOf(step.slice(-1))+1)+' of 3';
          if(game==='bingo' && step.endsWith('a'))label.textContent=['🟨 🚗   ·   🐦   ·   🔺','🌉   ·   🌳   ·   🟦','⭕   ·   🔴   ·   🏢','🟡   ·   ⭕   ·   🚚','🪟 · 🛞 · 🟢','👤 · 🏠 · ⚪','🔢 · 🔤 · ➡️'][parseInt(step)-1];
          if(game==='teams' && /^\d+[ab]$/.test(step))label.textContent=step.endsWith('a')?'Team Comet • Kids':'Team Orbit • Grown-ups';
          if(game==='fact' && step.endsWith('a'))label.textContent='TRUE    /    FALSE';
          if(game==='rather'&&choice&&card.dataset.phase==='feedback')followCard(choice,t);
          if(game==='sound' && step.endsWith('a'))label.textContent='▂ ▅ ▇ ▃ ▆ ▃ ▇ ▅ ▂';
        }
        const start=Date.now();
        if(part&&h.lineAudio){
          const local=original!==t && await readPrompt(t,()=>!h.turnSpeaking?.()&&!h.quiet());
          const played=local || await h.lineAudio(id,t);
          if(!played&&(!h.guiding?.()||['fact','alien','bingo','rather','chat'].includes(part[1]))&&!h.quiet()){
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
    if(!game&&!answers){
      cfgG.enabled={...cfgG.enabled,sound:false,echo:false,tune:false,chicken:false,dice:false};
    }
    if(!game && !answers && plan.mode==='adventure'){
      game=routeDirector.next(h.now(),id=>cfgG.enabled?.[id]!==false&&voicedGame(id),heardPrompts);
      round=routeDirector.takeRound();
    }
    const chosen = chooseChest(gh, { rarity, cfg: cfgG, game, content: game ? item : undefined });
    if(chosen && typeof chosen.item==='number' && !answers && !item){
      const options=numberedRounds(chosen.game.id,gh.players().some(p=>p.level==='hard')??false);
      const key=(n:number)=>'mg_'+chosen.game.id+'_'+n;
      const playable=options.filter(n=>audible(chosen.game.id,n));
      let fresh=playable.filter(n=>!heardPrompts.has(key(n)));
      if(!fresh.length)fresh=playable;
      if(chosen.game.id==='alien'){
        const missing=fresh.filter(n=>!G.saved.get().sets?.earth?.includes(notes[n-1].id));
        if(missing.length)fresh=missing;
      }
      fresh=history.prefer(fresh,key);
      if(round&&fresh.includes(round))chosen.item=round;
      else if(fresh.length&&['rather','chat'].includes(chosen.game.id))chosen.item=one(fresh);
      else if(fresh.length&&!fresh.includes(chosen.item))chosen.item=one(fresh);
      if(options.length){
        const id=key(chosen.item as number);
        history.mark(id);heardPrompts.add(id);
      }
    }
    if(chosen&&!answers&&item==null&&!plan.game){
      const id=chosen.game.id;
      const rotate=(choices:string[],preferred:string)=>{
        const key=(v:string)=>'mg_'+id+'_'+v;
        const fresh=history.prefer(choices,key);
        const selected=fresh.includes(preferred)?preferred:one(fresh);
        history.mark(key(selected));return selected;
      };
      if(id==='finish'){
        const story=chosen.item as {opening:string};
        story.opening=rotate(['roof','sea','sky'],story.opening);
      }
      if(id==='twenty'){
        const mystery=chosen.item as {secret:string};
        mystery.secret=rotate(['duck','bus','whale','frog','car','plane'],mystery.secret);
      }
      if(id==='invent'&&typeof chosen.item==='string'&&plan.mode!=='expedition')chosen.item=rotate(['car','house','cakes','ship'],chosen.item);
    }
    await opener?.(chosen);   // the chest's opening names what is inside before the game begins
    if (!chosen) return false;
    h.say(chosen.name);
    stats.start(chosen.game.id);
    routeDirector.note(chosen.game.id,h.now());

    const r = await playChosen(gh, chosen, { rarity, key: 'chest:' + enc, cfg: cfgG });
    stats.end(r.ended==='finished');
    if(r.ended==='finished'){h.missionRound?.();if(!opener)boost.finish(enc);}
    if(plan.mode==='adventure'){
      const opening=premiere&&stats.read().started<crewGames.length&&energy()!=='calm';
      nextGame=h.now()+(opening?55000:routeDirector.pause());
    }
    if(r.ended==='finished'&&!opener){
      const friend=advance(h.stage);
      if(friend)setTimeout(()=>{if(!h.quiet()&&!h.guiding?.()){celebrate(h.stage,friend);}},1450);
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
  const REACT: Record<Rarity, string[]> = { common: ['chest_open_common_1', 'chest_open_common_2', 'chest_open_common_3'],
    rare: ['chest_open_rare_1', 'chest_open_rare_2', 'chest_open_rare_3'], golden: ['chest_open_golden_1', 'chest_open_golden_2', 'chest_open_golden_3'] };
  /** Last opening's timings (ms from its start), for tests and the Studio: reveal, Juniper, game. */
  let lastOpening: { rarity: Rarity; name: string; reveal: number; voice: number; game: number; light: boolean; approached: boolean } | null = null;
  async function openTreasure(t: Treasure, enc: string, e: Played) {
    const c = cfg(h.treasureConfig?.()), lite = light(), t0 = performance.now();

    try {
      const current=h.position?.();
      const n=c.gems[t.rarity];
      const got = h.gems('map:' + enc, n, 'discovery', t.type + (t.rarity === 'common' ? '' : ':' + t.rarity));
      e.gems = got ? n : 0;
      // One award, one reveal. The wallet owns the balance even if another
      // reward arrives during this animation.
      const count=got&&h.parked?.()&&!lite?n:0;
      const burst=current&&metresTo(current,t)<90?layer.burst(t,count):Promise.resolve();
      countToday();
      let prize: (Item & { weight: number }) | null = null;
      const quiz=plan.mode==='adventure'&&!t.id.startsWith('drive:')&&h.questions()&&h.chestQuestion;
      const opener = async (ch: Chosen | null) => {
        if (!ch&&!quiz) prize = deck('prize').draw(live().filter(i => i.data.kind === 'prize' && i.weight > 0)) ?? null;
        const p = prize as (Item & { weight: number }) | null;
        const title = quiz?'Bonus question':ch ? ch.name : p ? p.text : 'Treasure!';
        const name = title.endsWith('!') ? title : title.replace(/[?.]+$/, '') + '!';
        h.say(name);
        lastOpening = { rarity: t.rarity, name, reveal: Math.round(performance.now() - t0), voice: 0, game: 0, light: lite, approached: !!t.near };
        const shown = reveal(h.stage, h.car, { rarity: t.rarity, name, game: ch?.game.id, stars:got?n:0, light: lite });
        await wait(650);
        lastOpening.voice = Math.round(performance.now() - t0);
        await Promise.all([shown, Promise.race([h.clip(one(REACT[t.rarity])), wait(REVEAL_MS + 900 - 650)])]);   // Juniper reacts
        lastOpening.game = Math.round(performance.now() - t0);
      };
      const played = quiz ? (await opener(null),await quiz(enc).then(countQuestion),true) : await chest(t.rarity, enc, e, plan.mode==='expedition'?encounter(plan,t.type,G?.saved.get()??{},new Date(),h.rand,id=>id!=='sound'&&voicedGame(id))?.game:undefined, undefined, true, undefined, undefined, opener);
      e.kind = 'map'; e.id = t.id;
      if (!played) { const p = prize as (Item & { weight: number }) | null; if (p) { show('map', p.text, { art: (p.data.emoji as string) ?? ICON[t.rarity], golden: t.rarity === 'golden', sub: got ? `+${n} stars` : '' }); await h.clip(p.voice.say); } await wait(800); }
      await burst;
      boost.finish(enc);
      const friend=advance(h.stage);
      if(friend){celebrate(h.stage,friend);}
    } finally { redraw(); }
  }
  async function follow(what: string, enc: string, e: Played) {
    if (what === 'chest') {   // asked for (simulated drives, the Studio): a chest of that rarity, now
      const c = chestDue!; chestDue = null;
      show('map', 'A chest!', { art: ICON[c.rarity], golden: c.rarity === 'golden' }); e.kind = 'chest';

      if (!await chest(c.rarity, enc, e, c.game, c.item, c.words !== false && c.answers !== 'fallback', c.answers, c.pool, undefined, c.round)) { show('map', 'Chest games are off', { sub: 'Turn on the chestGames flag.' }); await wait(1500); }
      return;
    }
    if (what === 'find') {
      const t = mapFind!; mapFind = null;
      e.kind = 'map'; e.id = t.id;
      await openTreasure(t, enc, e);
      return;
    }
    if (what === 'drive') { const r = drivePending!; drivePending = null; e.kind = 'drive'; await driveInto(r); return; }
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
      endExtra();  await h.clip(x.it.voice.caught); await wait(800); return;
    }
    show('box', 'Mystery box!', { sub: 'Let\'s open it…' }); e.kind = 'box';
    endExtra(); await h.clip('box_open');
    if (await chest('common', enc, e)) return;
    const loot = deck('box').draw(live().filter(i => i.data.kind === 'box' && i.weight > 0));
    if (!loot) return;
    const n = Number(loot.data.gems) || 0, got = n > 0 && h.gems('box:' + enc, n, 'discovery', loot.id);

    show('box', loot.text, { art: (loot.data.emoji as string) ?? '🎁', sub: got ? `+${n} stars` : '' });
    e.id = loot.id; e.gems = got ? n : 0;
    await h.clip(loot.voice.say); await wait(1000);
  }
  const road=crossings(),earned=new Set<Scene>();
  let stars=0,cards=0,questions=0;
  h.bus.on('GEMS_CHANGED',e=>{stars+=Math.max(0,e.amount);boost.receipt(e.rewardKey,e.amount,e.balance);});
  h.bus.on('COLLECTIBLE_DISCOVERED',e=>{if(!e.duplicate)cards++;});
  function countQuestion(outcome:unknown){
    if(outcome==='answered'||outcome==='quiet'){questions++;h.missionRound?.();}
  }
  h.bus.on('CHALLENGE_COMPLETED',e=>{if(e.kind==='treasure')countQuestion(e.outcome);});
  h.encounters.register<Scene>({
    kind:'crossing',priority:23,
    check:now=>plan.mode==='adventure'&&h.questions()&&!!h.chestQuestion&&
      !document.hidden&&!h.quiet()&&!h.turnSpeaking?.()&&now>=held&&now>=sched.nextAt()&&road.due(now),
    take:k=>road.take(k,h.now()),
    run:async(k,enc)=>{
      const scene=scenes[k];
      const allowed=()=>!document.hidden&&!h.quiet()&&!h.turnSpeaking?.();
      if(!scene||!allowed())return 'skipped';
      const spoken=crewAudible(scene.intro);
      try{
        show('map',spoken?scene.intro:scene.name,{art:' '});
        card.dataset.view=k;
        q('.art').innerHTML=windowArt(k);
        q('.chip').textContent=spoken?scene.name:'Crew stamp';
        earned.add(k);h.say(scene.name);
        if(!spoken||!await playCrew(scene.intro,allowed))await wait(1800);
        hide();
        if(!allowed())return 'skipped';
        const result=await h.chestQuestion?.(enc.id,scene);
        if(result==='empty'&&allowed())await h.lineAudio?.(scene.fact,'');
        countQuestion(result);
        if(result==='answered'||result==='quiet'||result==='skipped')return result;
        return 'done';
      }finally{hide();h.say('Watching for treasure');}
    },
  });
  h.encounters.register<string>({
    kind: 'surprise', priority: 34,   // a follow-up comes before a new beat, and counts as one
    check: now => plan.mode!=='race' && !h.quiet() && followUp(now),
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
      if (h.quiet() || plan.mode==='race' || (plan.mode==='cruise' && now-nextGame<120000)) return null;
      const s = due(now);
      return s && s.category !== 'question' && byCategory(s.category).length ? s : null;
    },
    run: async (s,enc) => {
      let pool = byCategory(s.category);
      if (s.category === 'reward') {   // pick the kind of reward first (a hitchhiker, a box or a chase), then one of them
        const kinds = [...new Set(pool.map(i => i.data.kind as string))];
        const k = kinds.length ? one(kinds) : null;
        pool = k === 'box' ? pool.filter(i => i.data.kind === 'box').slice(0, 1) : pool.filter(i => i.data.kind === k);
      }
      const it = s.category === 'reward' && pool[0]?.data.kind === 'box' ? pool[0] : deck(s.category).draw(pool);
      if (!it || it.data.kind==='world') return 'skipped';
      if(plan.mode==='cruise')nextGame=h.now();
      // A silent dare can otherwise occupy a full minute without any instructions.
      if(G?.on() && plan.mode==='adventure' && (['voice','shout','dare'].includes(String(it.data.kind))||
        (it.data.kind==='wyr'&&h.canSay&&!h.localReader?.()&&!h.canSay(it.voice.say)))){
        const cfg=configFrom(G.config() as any);
        const turn=conversation(playablePair,game=>routeDirector.canChat(game)&&cfg.enabled?.[game]!==false);
        if(turn){
          const {id,game,ms}=turn;
          played.push({at:h.now(),category:s.category,id,kind:game,golden:s.golden});
          let completed=false,reply='',prompt='',repeated=false,custom:string|undefined;
          try{
            for(let part=0;part<2;part++){
              const suffix=part?'b':'a';
              if(h.quiet())break;
              const n=Number(id.split('_').pop());
              const key=suffix==='b'&&reply?reply:
                game==='chat'?'mg_chat_'+(suffix==='a'?'q':'more')+n:
                game==='rather'&&suffix==='b'?choiceFollowUp(n):id+suffix;
              const original=G.line(key)!, text=quizText(key,original);
              show('wyr',text,{art:game==='fact'?'🔎':game==='alien'?'👽':game==='chat'?'💬':'🪐',golden:s.golden});
              q('.chip').textContent=game==='chat'?'Family stories':library[game as keyof typeof library];
              if(game==='alien'||game==='rather')grooArt();
              if(suffix==='a'){
                prompt=text;
                h.say(q('.chip').textContent!);
                if(game==='fact'&&h.canSay?.('mg_fact_intro'))await h.clip('mg_fact_intro');
                else await announce(game,text);
              }else if(game==='rather')followCard(prompt,text);
              else if(game==='alien')q('.chip').textContent='Groo’s theory';
              else if(game==='chat'){q('.chip').textContent='One more thing';sub(prompt);}
              if(h.quiet()||h.turnSpeaking?.())break;
              let answered=false;
              if(suffix==='b'&&custom&&crewAudible(custom)&&!spokenReplies.has(custom)){
                if(game==='rather')followCard(prompt,custom);else q('.txt').textContent=custom;
                answered=await respond(custom);
                if(!answered){
                  if(game==='rather')followCard(prompt,text);else q('.txt').textContent=text;
                  if(h.quiet()||h.turnSpeaking?.())break;
                }
              }
              if(!answered&&h.lineAudio){
                const played=original===text&&await h.lineAudio(key,text);
                if(!played&&!await readPrompt(text,()=>!h.turnSpeaking?.()&&!h.quiet())){
                  // Do not play a disconnected punchline after a missed setup.
                  await wait(2200);break;
                }
              }else if(!answered)await h.clip(key);
              const asks=suffix==='a'||game==='chat'||game==='rather'||(game==='alien'&&(answered?custom!:text).endsWith('?'));
              const duration=suffix==='a'?ms:asks?10000:1600;
              const began=Date.now();
              let end=began+duration;
              if(asks&&!h.localSpeech?.())q('.heard').textContent=h.micLabel?.().replace('Listening for sound only…','Word recognition unavailable')??'Answer together';
              if(asks&&h.localSpeech?.()&&!h.turnSpeaking?.()&&!h.quiet()){
                const v=h.v?.();
                if(v){
                  q('.bars span').textContent=h.micLabel?.()??'Listening…';
                  card.classList.add('listening');
                  try{
                    const result=await v.listen({maxMs:Math.min(duration,11000),audience:{bands:['4-6'],known:false}});
                    const words=result.transcript?.text??'';
                    signal(words,result.spoke);
                    if(stopTurn(words))break;
                    if(result.spoke){
                      const request=familyRequest(words);
                      if(game==='alien'&&(request==='more'||needsHelp(words))&&notes[n-1]){
                        card.classList.remove('listening');
                        await earthNote(notes[n-1].note);
                        break;
                      }
                      if(request==='repeat'&&!repeated){repeated=true;part--;continue;}
                      if(request==='more'&&suffix==='a')continue;
                      const elapsed=Date.now()-began;
                      stats.listen(elapsed,!!words);
                      end=Date.now()+remaining(duration,elapsed,words,game!=='fact');
                      if(!words&&suffix==='a')sub('I heard a sound, but missed the words.');
                      if(suffix==='a')custom=banter(game,n,words);
                      const response=suffix==='a'?reaction(game,n,words):{};
                      if(response.caption)sub(response.caption);
                      if(response.reply&&useReply(response.reply))reply=response.reply;
                      remember(words,game);
                    }
                  }catch{ /* keep the full family turn */ }
                  finally{card.classList.remove('listening');level(0);}
                }
              }
              while(!h.quiet()&&Date.now()<end)await wait(Math.min(300,end-Date.now()));
              if(part===1&&!h.quiet()&&!h.turnSpeaking?.())completed=true;
            }
          }finally{hide();h.say('Watching for treasure');}
          if(completed)boost.finish(enc.id);
          return 'done';
        }
        return 'skipped';
      }
      const d = it.data as D, e: Played = { at: h.now(), category: s.category, id: it.id, kind: d.kind, golden: s.golden };
      played.push(e);
      if (s.golden) { show(d.kind, 'A golden surprise!', { golden: true }); await h.clip('golden1'); }
      try { if(d.kind!=='world')await RUN[d.kind](it,d,e); } finally { hide(); h.say('Watching for treasure'); }
      if (extra) {categories=null;}   // one reward at a time: none while something rides along or waits ahead
      return e.heard ? 'answered' : 'done';
    },
  });

  // Every encounter counts: the gap restarts when anything that talked ends.
  const CATEGORY: Record<string, BeatCategory | null> = { treasure: 'question', crossing:'question' };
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
    if(plan.mode!=='race'&&e.outcome==='answered'&&['treasure','crossing','beat'].includes(e.kind))
      boost.finish(e.encounterId);
  });
  // Sharp turns, hard stops and pulling away hold the next beat for a few seconds.
  h.bus.on('LOCATION_UPDATED', e => {
    if(plan.mode==='adventure')void road.update(e.usable&&h.position?.()?e.fix:null,h.tiles).catch(()=>road.update(null));
    if (!e.usable || !e.fix) return;
    const hold = watch.fix({ heading: e.fix.heading, mph: e.fix.mph, at: e.at, hardStop: e.hardStop });
    if (hold) { sched.hold(e.at + hold); held = Math.max(held, e.at + hold); }
  });
  h.bus.on('MOTION_CHANGED', e => { if (e.state === 'moving') { sched.hold(e.at + watch.moving()); held = Math.max(held, e.at + watch.moving()); } });

  const recap=()=>({stars,cards,questions,games:stats.read().finished,earned:[...earned]});
  return {
    preview(){
      const link=document.querySelector<HTMLAnchorElement>('#ridepreview');
      if(!link)return;
      const r=recap();
      link.hidden=!(stars||cards||questions||r.games||earned.size);
      if(!link.hidden){
        link.href='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(postcard(r));
        link.querySelector('img')!.src=link.href;
      }
    },
    inspire(kind:string){
      if(plan.mode==='adventure'&&!h.quiet())routeDirector.inspire(kind,h.now());
    },
    pack:()=>packRide(recap()),
    raceTurn,rideStats:stats.read,
    scheduler: sched,
    question: (now:number,distanceDue=false,elapsed=0)=>{
      if(h.quiet())return false;
      if(plan.mode==='race')return h.questions()&&now>=sched.nextAt()&&now>=held;
      if(mapFind)return false;
      const slot=due(now);
      return !!slot&&((quickOpener&&!played.length&&h.questions())||slot.category==='question'||(plan.mode==='adventure'&&energy()!=='calm'&&played[played.length-1]?.category!=='question'&&h.questions()&&elapsed>=(distanceDue?32000:65000)));
    },
    timeline: () => played.slice(),
    riding: () => (extra ? { type: extra.type, id: extra.it.id } : null),
    treasures: () => treasures.map(t => ({ ...t })),
    where: (text: string) => whereIs(text, h.position?.() ?? null, track.length === 2 ? bearing(track[0], track[1]) : null, treasures),
    driveInto: (r: Rarity) => driveInto(r),
    opening: () => lastOpening,
    drawn: () => layer.drawn(),
  };
}
