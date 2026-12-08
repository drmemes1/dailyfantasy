// The surprise layer (docs/SURPRISES.md): something fun all the time, with a question only one beat in four or five.
// Built into surprises.js (window.GrooSurprises) and fetched by GrooEngine.loadSurprises() only when the `surprises` flag
// is on, so cars without it never download it and the car view's start-up scripts do not grow.
//
// It is one encounter module ('beat') registered with the encounter engine: the engine starts it only when the session
// is free, and the session ends it. The scheduler (src/engine/beats) decides when the next beat comes and what kind;
// when the slot is a question, the page's treasure module asks it. Nothing here touches the screen's controls: the beat
// card has nothing to tap, so it is safe while the car is moving.
//
// Privacy: a gag that "blames" a rider shows their first name on the screen only. Juniper says it only from the recorded
// names pack on this device (or the rider's callsign), never through a speech or AI service.
import type { EventBus } from '../engine/events';
import type { EncounterEngine } from '../engine/encounters';
import type { Item } from '../content/schema';
import { BEAT_KINDS, RUDE_SOUNDS } from '../content/beats';
import { createScheduler, createDeck, createMotionWatch, type BeatCategory, type BeatScheduler, type Energy, type Slot } from '../engine/beats/scheduler';
import { play, type Sound } from './sounds';

export { simulate, GAPS, WEIGHTS } from '../engine/beats/scheduler';
export { play as playSound, SOUND_NAMES, CAP, FADE_IN } from './sounds';

export interface Rider { id: string; name: string; away?: boolean }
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
  /** Grown-ups' "Silly sounds" setting: off swaps rude sounds for tame ones. */
  silly: () => boolean;
  audio: () => AudioContext | null;
  clip: (id: string) => Promise<void>;
  say: (status: string) => void;
  sayName: (r: Rider) => Promise<void>;
  stage: HTMLElement;
  car: HTMLElement | null;
}

export interface Played { at: number; category: BeatCategory; id: string | null; golden: boolean; sound?: string }

const CHIP: Record<string, { label: string; colour: string }> = {
  gag: { label: 'Silly sound', colour: '#6C5CE7' }, world: { label: 'Look!', colour: '#1F8A70' }, shout: { label: 'Shout it!', colour: '#E4572E' },
  dare: { label: 'Dare', colour: '#D94B8C' }, voice: { label: 'Silly voice', colour: '#2D9CDB' }, wyr: { label: 'Would you rather', colour: '#F28C28' },
  hitchhiker: { label: 'Hitchhiker', colour: '#1F5FD0' }, golden: { label: 'Golden surprise', colour: '#B7860B' },
};
const CSS = `
#beat{position:absolute;left:50%;bottom:48px;transform:translate(-50%,24px);width:min(620px,calc(100% - 32px));box-sizing:border-box;padding:22px 30px 26px;
  border-radius:30px;background:#fff;color:#1F2440;box-shadow:0 14px 40px rgba(20,24,50,.28);opacity:0;pointer-events:none;
  transition:opacity .35s,transform .35s;z-index:6;font-family:Figtree,system-ui,sans-serif;text-align:center}
#beat.on{opacity:1;transform:translate(-50%,0)}
#beat .chip{display:inline-block;font:800 15px/1 Figtree,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#fff;
  padding:8px 14px;border-radius:999px;margin-bottom:10px}
#beat .txt{font:600 clamp(26px,3.6vw,40px)/1.15 Fredoka,system-ui,sans-serif;margin:0}
#beat.golden{background:linear-gradient(#fff,#fff) padding-box,linear-gradient(135deg,#F2B544,#FFE08A,#F2B544) border-box;border:4px solid transparent}
#game.parked #beat{bottom:120px}
.puff{position:absolute;width:70px;height:70px;border-radius:50%;pointer-events:none;z-index:4;opacity:0;transform:translate(-50%,-50%) scale(.3);
  animation:puff 1.6s ease-out forwards;filter:blur(2px)}
.puff.green{background:radial-gradient(circle,#9BE07A 0,#7CC95A 45%,rgba(124,201,90,0) 70%)}
.puff.grey{background:radial-gradient(circle,#B8BCC8 0,#9AA0AE 45%,rgba(154,160,174,0) 70%)}
.puff.white{background:radial-gradient(circle,#fff 0,#E9F2FF 45%,rgba(233,242,255,0) 70%)}
@keyframes puff{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}15%{opacity:.95}100%{opacity:0;transform:translate(-50%,-50%) scale(1.8)}}
@media (prefers-reduced-motion:reduce){#beat{transition:opacity .2s}.puff{animation-duration:.8s}}
@media (max-width:700px){#beat{bottom:16px;padding:16px 18px 18px}}
`;

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));
let api: ReturnType<typeof make> | null = null;

/** Starts the surprise layer for this trip. Safe to call once; a second call returns the running one. */
export function start(host: Host) { return (api ??= make(host)); }
/** Whether a question is the beat that is due now (the page's treasure module asks this instead of its old pacing). */
export function question(now: number): boolean { return !!api && api.question(now); }
export function timeline(): readonly Played[] { return api ? api.timeline() : []; }
export function scheduler(): BeatScheduler | null { return api ? api.scheduler : null; }
export const active = () => !!api;

function make(h: Host) {
  const sched = createScheduler({ energy: h.energy(), now: h.now(), rand: h.rand });
  const decks = new Map<string, ReturnType<typeof createDeck<Item & { weight: number }>>>();
  const played: Played[] = [];
  const watch = createMotionWatch();

  // ------------------------------------------------------------------ what there is to play
  const live = () => h.items().filter(i => i.type === 'beat' && i.status === 'published').map(i => ({ ...i, weight: typeof i.data.weight === 'number' ? i.data.weight : 1 }));
  const byCategory = (c: BeatCategory) => live().filter(i => BEAT_KINDS[i.data.kind as keyof typeof BEAT_KINDS] === c && i.weight > 0);
  function available(): BeatCategory[] {
    const cats = new Set<BeatCategory>();
    for (const i of live()) if (i.weight > 0) cats.add(BEAT_KINDS[i.data.kind as keyof typeof BEAT_KINDS] as BeatCategory);
    if (h.questions()) cats.add('question');
    return [...cats];
  }
  sched.setAvailable(available());
  const deck = (c: string) => { let d = decks.get(c); if (!d) decks.set(c, d = createDeck(h.rand)); return d; };

  // ------------------------------------------------------------------ the beat card and the puff
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const card = document.createElement('div'); card.id = 'beat'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  card.innerHTML = '<span class="chip"></span><p class="txt"></p>';
  h.stage.appendChild(card);
  function show(kind: string, text: string, golden: boolean) {
    const chip = CHIP[golden ? 'golden' : kind] ?? CHIP.gag, c = card.querySelector('.chip') as HTMLElement;
    c.textContent = chip.label; c.style.background = chip.colour;
    (card.querySelector('.txt') as HTMLElement).textContent = text;
    card.classList.toggle('golden', golden); card.classList.add('on');
  }
  const hide = () => card.classList.remove('on');
  function puff(colour: string) {
    const car = h.car;
    if (!car || car.style.display === 'none' || !car.offsetWidth) return;
    const r = car.getBoundingClientRect(), s = h.stage.getBoundingClientRect();
    const m = /rotate\((-?[\d.]+)deg\)/.exec(car.style.transform || ''), rot = m ? +m[1] : -90;
    const back = (rot + (car.classList.contains('drawn') ? -90 : 0) + 180) * Math.PI / 180, dist = Math.max(r.width, r.height) * 0.55;
    const p = document.createElement('div'); p.className = 'puff ' + colour;
    p.style.left = (r.left - s.left + r.width / 2 + Math.cos(back) * dist) + 'px';
    p.style.top = (r.top - s.top + r.height / 2 + Math.sin(back) * dist) + 'px';
    h.stage.appendChild(p); setTimeout(() => p.remove(), 1800);
  }

  // ------------------------------------------------------------------ running a gag
  function blame(): Rider | null {
    const rs = h.riders().filter(r => !r.away && r.name);
    return rs.length ? rs[Math.floor(h.rand() * rs.length)] : null;
  }
  async function gag(it: Item, golden: boolean) {
    const d = it.data as { sound?: Sound; tame?: Sound; puff?: string; blame?: boolean; kind: string };
    const rude = RUDE_SOUNDS.includes(d.sound as never);
    const sound = rude && !h.silly() ? d.tame : d.sound;
    const who = d.blame ? blame() : null;
    const text = it.text.replace(/\{who\}/g, who ? who.name : 'Somebody');
    if (golden) { show(d.kind, 'A golden surprise!', true); await h.clip('golden1'); }
    show(d.kind, text, golden);
    h.say(text.length > 40 ? 'Silly sound!' : text);
    if (d.puff && (!rude || h.silly())) puff(d.puff);
    const ctx = h.audio();
    if (ctx && sound) await play(ctx, sound);
    await wait(250);
    if (who) await h.sayName(who);
    if (it.voice.say) await h.clip(it.voice.say);
    await wait(900);
    hide(); h.say('Watching for treasure');
    return sound;
  }

  // ------------------------------------------------------------------ the encounter module
  h.encounters.register<Slot>({
    kind: 'beat', priority: 35,   // after I spy, discoveries and the treasure question; before family games
    check: now => {
      if (h.quiet()) return null;
      const s = sched.due(now);
      return s && s.category !== 'question' && byCategory(s.category).length ? s : null;
    },
    run: async (s) => {
      const it = deck(s.category).draw(byCategory(s.category));
      if (!it) return 'skipped';
      const entry: Played = { at: h.now(), category: s.category, id: it.id, golden: s.golden };
      played.push(entry);
      entry.sound = await gag(it, s.golden);
      return 'done';
    },
  });

  // Every encounter counts: the gap restarts when anything that talked ends.
  const CATEGORY: Record<string, BeatCategory | null> = { treasure: 'question' };
  h.bus.on('ENCOUNTER_STARTED', e => {
    // The engine starts the beat right after its check, in the same tick, so the slot due now is the one it checked.
    if (e.kind === 'beat') { sched.started(sched.due(e.at)?.category ?? null, e.at); return; }
    const c = CATEGORY[e.kind] ?? null;
    if (c === 'question') played.push({ at: e.at, category: 'question', id: null, golden: false });
    sched.started(c, e.at);
  });
  h.bus.on('CHALLENGE_COMPLETED', e => { sched.ended(e.at); sched.setEnergy(h.energy()); });
  // Sharp turns, hard stops and pulling away hold the next beat for a few seconds.
  h.bus.on('LOCATION_UPDATED', e => {
    if (!e.usable || !e.fix) return;
    const hold = watch.fix({ heading: e.fix.heading, mph: e.fix.mph, at: e.at, hardStop: e.hardStop });
    if (hold) sched.hold(e.at + hold);
  });
  h.bus.on('MOTION_CHANGED', e => { if (e.state === 'moving') sched.hold(e.at + watch.moving()); });

  return {
    scheduler: sched,
    question: (now: number) => { if (h.quiet()) return false; const s = sched.due(now); return !!s && s.category === 'question'; },
    timeline: () => played.slice(),
  };
}
