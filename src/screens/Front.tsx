import {postcard,unpackRide,clearRide} from '../minigames/postcard';
import {invited,crewProgress,crewGames} from '../minigames/crew';
import {Skyline} from './Skyline';
import { VehicleTile, type GarageProps } from './Garage';
import {sprite} from '../minigames/field-kit';
import {learned,notes} from '../minigames/earth';
import { RidePlan } from './RidePlan';
import { modes, type Plan } from '../minigames/modes';
// The front page (Part A): Home before every trip, Grown-ups settings behind a small button, and the first visit.
// Matches docs/reference/front-page (home.png, grown-ups.png). Parked only: the game draws these before the trip starts
// and hides them once it does, so nothing here is ever tapped while the car moves.
// These screens only draw and hand each choice back; the rules (one driver, at most eight riders, what a rider may hold,
// what is kept) stay in family.js, garage.js and the saved-data store.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Planner } from '../navigation/Planner';
import type { Route } from '../navigation/route';
import type { Fix } from '../engine/world';
import { Moments } from './Moments';

export type Rider = { id: string; name: string; band: string; avatar: string; callsign: string | null; ride: string | null; driver: boolean; joins: boolean; away?: boolean };
export type Draft = Omit<Rider, 'id'> & { id: string | null };
type Pick = { id: string; text: string };
export type RiderChoices = {
  /** A new rider's starting choices: the next free avatar and callsign. */
  fresh: Omit<Draft, 'id' | 'name'>;
  canAdd: boolean;
  avatars: { id: string; img: string }[];
  callsigns: Pick[];
  rides: Pick[];
  onSave: (r: Draft) => void;
  onRemove: (id: string) => void;
};

export type HomeProps = RiderChoices & {
  crew?:string[];
  riders: Rider[];
  ride: { name: string; paint: () => Promise<HTMLCanvasElement | null> } | null;
  plan?: Plan;
  promptText?:(key:string)=>string|undefined;
  enabled?: Record<string,boolean>;
  changePlan?: (p:Plan)=>void;
  energy: string;
  onEnergy: (e: string) => void;
  /** Stars, Groo's one currency (right answers, calm driving, cards, kindness), and treasures found so far. */
  counts: { stars: number; treasures: number };
  /** Cards in the collection, or null when the collection is switched off. */
  cards: number | null;
  onToggle: (id: string) => void;
  onCollection: () => void;
  earth?:string[];
  fieldNotes?:string[];
  onGarage: () => void;
  onPlay: () => void;
  mapOff?: boolean;
  onGuide?: (route: Route) => void;
  currentFix?: () => Fix | null;
  onGrownUps: () => void;
};

export type GrownUpsProps = RiderChoices & {
  riders: Rider[];
  /** "Say first names", or null when the names pack is switched off. */
  names: boolean | null;
  onNames: (v: boolean) => void;
  loadPhone?:()=>Promise<typeof import('../passenger')>;
  checkVoice?: (status: (text: string) => void, more:boolean) => Promise<void>;
  autoMic?:boolean; onAutoMic?:(v:boolean)=>boolean;
  mic: boolean; onMic: (v: boolean) => void;
  /** Silly sounds (surprises flag), or null when the surprise layer is off. */
  silly: boolean | null; onSilly: (v: boolean) => void;
  treasures: string | null; onTreasures: (v: string) => void;
  tester: boolean | null;
  /** welcomeTiers: Juniper remembers what each rider has heard. replay: the full introduction next trip; reset (tester mode): forget everything. */
  welcome: boolean; onWelcome: (what: 'replay' | 'reset') => Promise<unknown>;
  map: boolean; onMap: (v: boolean) => void;
  detail: string; onDetail: (v: string) => void;
  level: string; onLevel: (v: string) => void;
  journal: { on: boolean; entries: string[] };
  onJournal: (on: boolean) => void;
  onJournalClear: () => void;
  /** Family moments, or null when family games are switched off. */
  moments: { date: string; title: string; prompt: string; who: string[] }[] | null;
  onMomentsClear: () => void;
  /** Shows the "Family account" link (accounts flag). */
  account: boolean;
  onDone: () => void;
};

export type FirstVisitProps = {
  skip?:()=>void;
  avatars: { id: string; img: string }[];
  fresh: Omit<Draft, 'id' | 'name'>;
  paint?: GarageProps["paint"];
  shapes: { id: string; name: string; img: string }[];
  onDone: (r: Draft, shape: string | null) => void;
};

const COLOURS = ['#2F7FD6', '#D9506B', '#2E8B57', '#E8833A', '#7A5CE0', '#1F9AA8', '#B8862E', '#4A5066'];
const colourOf = (riders: Rider[], id: string) => COLOURS[Math.max(0, riders.findIndex(r => r.id === id)) % COLOURS.length];
const BANDS = [{ id: '4-6', text: 'Explorer' }, { id: 'grown-up', text: 'Grown-up' }];
const roleOf = (r: Rider) => r.driver ? 'Driving' : r.band === 'grown-up' ? 'Grown-up' : 'Explorer';
const explorers = (rs: Rider[]) => rs.filter(r => !r.away && !r.driver);
function greeting(rs: Rider[],count:number) {
  const n = explorers(rs).map(r => r.name);
  const who = n.length === 0 ? 'explorers' : n.length === 1 ? n[0] : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
  return `Hi ${who}! `+(count===0?'I’m Groo. Can I ride along?':count===notes.length?'Where on Earth are we going next?':'What can you teach me today?');
}

const CSS = `
.front{--ink:#1F2440;--mute:#5A6078;--soft:#3D4560;--acc:#6C5CE7;--accS:#5B4BD6;--pale:#EEEAFD;--line:rgba(31,36,64,.08);
  position:fixed;inset:0;overflow:auto;background:#F3F6F7;color:var(--ink);font-family:Figtree,system-ui,sans-serif;font-weight:600;text-align:left;z-index:5}
.front h1,.front h2,.front .fr-head{font-family:Fredoka,Figtree,sans-serif;font-weight:600;margin:0}
.front button{font-family:inherit;color:inherit;cursor:pointer}
.fr-page{min-height:100%;box-sizing:border-box;padding:28px 40px 32px;display:flex;flex-direction:column;gap:20px}
.fr-top{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
.fr-logo{display:flex;align-items:center;gap:10px;font-family:Fredoka,Figtree,sans-serif;font-size:36px;font-weight:600}
.fr-pill{display:flex;align-items:center;gap:8px;height:52px;padding:0 20px;border-radius:26px;background:#fff;border:1px solid var(--line);box-sizing:border-box;font-size:16px;font-weight:700;color:var(--soft)}
.fr-counts{gap:18px;font-size:19px;font-weight:800;color:var(--ink)}.fr-counts span{display:flex;align-items:center;gap:8px}
.fr-main{flex:1;min-height:0;display:flex;gap:24px}
.fr-scene{flex:1;min-width:0;min-height:520px;position:relative;border-radius:32px;overflow:hidden;background:#D9E8F0}
.fr-scene[data-crew]{background:#99cbe2}
.fr-scene[data-crew] :is(.sun,.h1,.h2){display:none}
.fr-skyline{position:absolute;inset:17% 0 50px}
.fr-scene[data-crew] .fr-today{font-size:14px;max-width:90%}
.fr-scene[data-crew] .fr-today b{font-size:16px}
@media(max-width:1000px){.fr-skyline{top:23%;bottom:33px}.fr-scene[data-crew]{min-height:420px}}
@media(max-width:600px){.fr-scene[data-crew]{min-height:340px}.fr-scene[data-crew] .fr-today{margin:0;padding:7px 10px}.fr-scene[data-crew] .fr-today small{display:none}.fr-scene[data-crew] .fr-today b{font-size:14px}}
.fr-scene .sun{position:absolute;right:120px;top:150px;width:96px;height:96px;border-radius:48px;background:#FBE7B0}
.fr-scene .h1{position:absolute;left:-80px;bottom:70px;width:560px;height:190px;border-radius:50%;background:#C8DCC6}
.fr-scene .h2{position:absolute;right:-140px;bottom:60px;width:640px;height:230px;border-radius:50%;background:#BCD3BB}
.fr-scene .road{position:absolute;left:0;right:0;bottom:0;height:96px;background:#3A4156}
.fr-scene .lane{position:absolute;left:0;right:0;bottom:18px;height:4px;background:repeating-linear-gradient(90deg,#E9ECF2 0 44px,transparent 44px 88px)}
.fr-hello{position:absolute;left:24px;top:24px;right:24px;display:flex;align-items:center;gap:16px;padding:14px 22px 14px 14px;border-radius:26px;background:#fff}
.fr-hello h1{font-size:clamp(21px,2vw,28px);line-height:1.12;overflow-wrap:anywhere}
.fr-hello small{display:block;margin-top:5px;color:#475273;font-size:16px;line-height:1.2;font-weight:650}
.fr-groo{display:block;flex:none;width:86px;height:86px}
.fr-scene .fr-hello{position:relative;inset:auto;margin:20px 20px 0;padding:10px 16px 10px 8px;gap:12px}
.fr-scene .fr-today{position:relative;inset:auto;margin:10px 20px;width:fit-content}
@media(max-width:600px){.fr-scene .fr-hello,.fr-scene .fr-today{margin:0 auto 8px 0}.fr-groo{width:65px;height:65px}.fr-hello small{font-size:14px}}
.fr-today{position:absolute;left:24px;top:136px;display:flex;flex-direction:column;gap:2px;padding:10px 18px;border-radius:18px;background:#fff;line-height:1.2}
.fr-today small{font-size:13px;font-weight:700;color:var(--mute)}.fr-today b{font-size:19px;font-weight:800}
.fr-ride{position:absolute;left:50%;bottom:34px;width:460px;max-width:80%;max-height:56%;object-fit:contain;object-position:center bottom;transform:translateX(-50%);filter:drop-shadow(0 4px 2px #16263844)}
.fr-side{flex:none;width:420px;display:flex;flex-direction:column;gap:14px}
.fr-card{padding:18px 20px 20px;border-radius:26px;background:#fff;border:1px solid var(--line);display:flex;flex-direction:column;gap:12px}
.fr-card h2{font-size:22px}
.fr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.fr-tile{display:flex;align-items:center;gap:10px;height:72px;padding:0 12px;border-radius:18px;background:#fff;border:3px solid #E1E3EC;text-align:left}
.fr-tile[aria-pressed=true]{background:var(--pale);border-color:var(--acc)}
.fr-tile .t{display:flex;flex-direction:column;line-height:1.2;min-width:0}.fr-tile .t b{font-size:18px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fr-tile .t small{font-size:13px;font-weight:700;color:var(--mute)}
.fr-av{flex:none;width:40px;height:40px;border-radius:20px;display:flex;align-items:center;justify-content:center;font-size:22px;line-height:1}.fr-av img{width:28px;height:28px}
.fr-add{display:flex;align-items:center;justify-content:center;gap:8px;height:72px;border-radius:18px;background:#fff;border:2px dashed var(--mute);font-size:17px;font-weight:800;color:var(--soft)}
.fr-seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:5px;border-radius:18px;background:#EEF0F5}
.fr-seg button{height:46px;border-radius:14px;border:0;background:transparent;color:#4A5066;font-size:17px;font-weight:800}
.fr-seg button[aria-pressed=true]{background:#fff;color:var(--ink)}
.fr-link{display:flex;flex-direction:column;gap:2px;padding:18px 20px;border-radius:22px;background:#fff;border:1px solid var(--line);line-height:1.25;text-align:left}
.fr-link .fr-head{font-size:20px}.fr-link small{font-size:14px;font-weight:700;color:var(--mute)}
.fr-play{flex:none;height:132px;margin-top:auto;border-radius:28px;border:0;background:var(--accS);color:#fff!important;font-family:Fredoka,Figtree,sans-serif;font-size:34px;font-weight:600}
.fr-gu-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}
.fr-gu-head h1{font-size:40px}.fr-gu-head p{margin:4px 0 0;color:var(--mute);font-size:17px}
.fr-done{height:56px;padding:0 34px;border-radius:28px;border:0;background:var(--ink);color:#fff!important;font-size:19px;font-weight:800}
.fr-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.fr-cols .fr-card{padding:24px;gap:18px}
.fr-row{display:flex;align-items:center;justify-content:space-between;gap:16px}
.fr-row .t b{display:block;font-size:17px;font-weight:800}.fr-row .t small{display:block;margin-top:2px;font-size:14px;color:var(--mute);line-height:1.35}
.fr-sw{flex:none;width:58px;height:34px;border-radius:17px;border:0;background:#8E93A8;position:relative;padding:0}
.fr-sw::after{content:'';position:absolute;top:4px;left:4px;width:26px;height:26px;border-radius:13px;background:#fff;transition:left .15s}
.fr-sw[aria-checked=true]{background:var(--accS)}.fr-sw[aria-checked=true]::after{left:28px}
.fr-hold{position:relative;overflow:hidden;flex:none;height:44px;padding:0 18px;border-radius:22px;border:2px solid var(--ink);background:#fff;font-size:15px;font-weight:800}
.fr-hold i{position:absolute;left:0;top:0;bottom:0;width:0;background:var(--pale)}.fr-hold span{position:relative}
.fr-soft{flex:none;height:44px;padding:0 18px;border-radius:22px;border:2px solid var(--ink);background:#fff;font-size:15px;font-weight:800}
.fr-note{padding:14px 16px;border-radius:16px;background:var(--pale);color:#3B2FA8;font-size:15px;line-height:1.4}
.fr-small{font-size:14px;color:var(--mute);line-height:1.4;margin:0}
.fr-people{display:flex;gap:12px;flex-wrap:wrap}
.fr-person{flex:1 1 300px;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:18px;background:#F3F5F8}
.fr-person .t{flex:1;min-width:0}.fr-person .t b{display:block;font-size:18px;font-weight:800}.fr-person .t small{color:var(--mute);font-size:14px}
.fr-person button{height:44px;padding:0 18px;border-radius:22px;border:1px solid #D5D8E2;background:#fff;font-weight:800}
.fr-sheet{position:fixed;inset:0;background:rgba(31,36,64,.35);display:flex;align-items:center;justify-content:center;padding:20px;z-index:6}
.fr-form{width:min(560px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:24px;border-radius:26px;background:#fff;display:flex;flex-direction:column;gap:14px}
.fr-form h2{font-size:26px}.fr-form label{display:flex;flex-direction:column;gap:6px;font-weight:800}
.fr-form input[type=text],.fr-form select{height:52px;border-radius:14px;border:2px solid #D5D8E2;padding:0 14px;font:inherit;font-size:18px}
.fr-chips{display:flex;flex-wrap:wrap;gap:8px}.fr-chips button{min-width:52px;height:52px;padding:0 14px;border-radius:14px;border:2px solid #D5D8E2;background:#fff;font-size:17px;font-weight:800}
.fr-chips.av{display:grid;grid-template-columns:repeat(6,60px);gap:10px}.fr-chips.av button{width:60px;height:60px;min-width:0;padding:0;display:flex;align-items:center;justify-content:center}.fr-chips.av img{width:38px;height:38px;pointer-events:none}@media (max-width:480px){.fr-chips.av{grid-template-columns:repeat(4,56px)}.fr-chips.av button{width:56px;height:56px}}.fr-chips button[aria-pressed=true]{border-color:var(--acc);background:var(--pale)}
.fr-tick{flex-direction:row!important;align-items:center;font-weight:700!important}.fr-tick input{width:24px;height:24px}
.fr-btns{display:flex;gap:10px;flex-wrap:wrap}.fr-btns button{height:52px;padding:0 22px;border-radius:26px;border:2px solid var(--ink);background:#fff;font-size:17px;font-weight:800}
.fr-btns .go{background:var(--accS);border-color:var(--accS);color:#fff!important}
.fr-rides{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.fr-rides button{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px;border-radius:18px;border:3px solid #E1E3EC;background:#fff;font-weight:800}
.fr-rides button[aria-pressed=true]{border-color:var(--acc);background:var(--pale)}.fr-rides .vehicle-tile,.fr-rides img{width:100%;height:70px;object-fit:contain}
.fr-actions{display:flex;gap:14px;align-items:center}
@media (max-width:1000px){.fr-main{flex-direction:column}.fr-side{width:auto}.fr-scene{min-height:380px}.fr-cols{grid-template-columns:1fr}.fr-page{padding:20px}}
@media (max-width:600px){
  .fr-page:has(.fr-main){gap:12px;padding:14px 14px max(16px,env(safe-area-inset-bottom))}
  .fr-top,.fr-actions,.fr-counts{gap:8px}.fr-logo{font-size:27px;gap:4px}
  .fr-pill{font-size:14px;height:44px;padding:0 10px;gap:5px}.fr-counts span{gap:3px}
  .fr-main,.fr-side{gap:12px}.fr-scene{flex:none;min-height:0;border-radius:22px;padding:12px 12px min(36vw,190px)}
  .fr-hello,.fr-today{position:relative;inset:auto;gap:10px;border-radius:16px;padding:10px}
  .fr-hello h1{font-size:clamp(19px,5.5vw,24px);overflow-wrap:anywhere}
  .fr-today{margin-top:8px;width:fit-content;align-items:center;flex-direction:row;padding:6px 12px}
  .fr-today b{font-size:15px}.fr-ride{bottom:18px;max-width:74%}
  .fr-scene .road{height:54px}.fr-scene .lane{bottom:9px;height:3px}
  .fr-scene .h1,.fr-scene .h2{height:115px;bottom:25px}.fr-scene .h2{right:-380px}
  .fr-scene .sun{width:52px;height:52px;right:24px;top:auto;bottom:125px}
  .fr-side .fr-card{padding:12px;gap:8px;border-radius:20px}.fr-side h2{font-size:20px}
  .fr-tile,.fr-add{height:62px;gap:6px;padding:0 7px;font-size:15px}.fr-seg button{font-size:15px;padding:0}
  .fr-link{padding:12px;border-radius:18px}.fr-link .fr-head{font-size:18px}
  #directions{order:-1}.fr-play{order:-2;margin:0;height:62px;border-radius:20px;font-size:26px}
}
.fr-launch{display:flex;gap:10px}
.fr-launch button{flex:1;min-width:0;border:0;border-radius:21px;height:88px;font:600 26px Fredoka,Figtree,sans-serif}
.fr-launch #directions{background:#155c55;color:white;order:0}
.fr-launch small{display:block;font:650 15px Figtree,sans-serif;margin-top:4px;color:white}
.fr-audio{display:flex;justify-content:center;align-items:center;gap:10px;min-height:44px;border:0;background:none;font-size:16px;font-weight:750}
.fr-options{background:#fff;border:1px solid var(--line);border-radius:18px}
.fr-options summary{cursor:pointer;padding:16px 18px;font-size:18px}
.fr-options summary b{float:right;color:var(--accS)}
.fr-options .fr-card{border:0;padding-top:0}
.fr-side{gap:10px}
.fr-side .fr-link{padding:14px 16px}
.fr-side .fr-card{padding:14px 16px;gap:8px}
.fr-side h2{font-size:20px}
@media(min-width:801px) and (max-width:1000px){
.fr-main{flex-direction:row}.fr-side{width:390px}.fr-hello h1{font-size:22px}
}
@media(max-width:800px){
.fr-launch button{height:74px;font-size:22px}.fr-launch small{font-size:14px}
.fr-side{gap:8px}.fr-main{gap:12px}
}
`;

export function Frame({ children, label }: { children: ReactNode; label: string }) {
  return <div className="front" role="main" aria-label={label}><style>{CSS}</style><div className="fr-page">{children}</div></div>;
}
const Spark = ({ size = 30 }: { size?: number }) => <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: size, height: size }}><path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z" fill="#F2B544" /></svg>;
const Groo = () => <span className="fr-groo" role="img" aria-label="Groo in a little spaceship" style={sprite('alien')}/>;
const Star = ({ label }: { label: string }) => <svg role="img" aria-label={label} viewBox="0 0 24 24" style={{ width: 24, height: 24 }}><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z" fill="#F2B544" stroke="#C98A12" strokeWidth="1" strokeLinejoin="round" /></svg>;
const Gem = ({ fill, label }: { fill: string; label: string }) => <svg role="img" aria-label={label} viewBox="0 0 24 24" style={{ width: 22, height: 22 }}><path d="M6 3h12l4 6-10 12L2 9z" fill={fill} /></svg>;
const Plus = () => <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: 20, height: 20 }} fill="none" stroke="#3D4560" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>;
const Cog = () => <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: 20, height: 20 }} fill="none" stroke="#3D4560" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></svg>;
// Avatars are bundled pictures (vendor/avatars), never emoji: the Tesla browser has no colour emoji font.
function Avatar({ rider, riders, img }: { rider: Rider; riders: Rider[]; img: Record<string, string> }) {
  return <span className="fr-av" style={{ background: colourOf(riders, rider.id) + '22' }} aria-hidden="true">{img[rider.avatar] ? <img src={img[rider.avatar]} alt="" /> : rider.name[0]}</span>;
}
function Switch({ id, on, set, label }: { id?: string; on: boolean; set: (v: boolean) => void; label: string }) {
  return <button id={id} type="button" className="fr-sw" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} />;
}
function Seg({ list, value, set, label }: { list: Pick[]; value: string; set: (v: string) => void; label: string }) {
  return <div className="fr-seg" role="group" aria-label={label}>{list.map(x => <button key={x.id} type="button" data-v={x.id} aria-pressed={x.id === value} onClick={() => set(x.id)}>{x.text}</button>)}</div>;
}

/** Add or change one rider: name or nickname, Explorer or Grown-up, avatar, callsign, favourite ride, driver. */
function RiderForm({ draft: start, c, onClose }: { draft: Draft; c: RiderChoices; onClose: () => void }) {
  const [d, setD] = useState<Draft>(start);
  const put = (o: Partial<Draft>) => setD(x => ({ ...x, ...o }));
  return <div className="fr-sheet" role="dialog" aria-modal="true" aria-labelledby="rftitle">
    <div className="fr-form" id="riderform">
      <h2 id="rftitle">{d.id ? 'Change ' + (start.name || 'rider') : 'Add an explorer'}</h2>
      <label>First name or nickname
        <input type="text" id="rfname" maxLength={20} autoComplete="off" spellCheck={false} autoFocus value={d.name} onChange={e => put({ name: e.target.value })} /></label>
      <div className="fr-chips" role="group" aria-label="Explorer or grown-up">{BANDS.map(b =>
        <button key={b.id} type="button" aria-pressed={b.id === (d.band === 'grown-up' ? 'grown-up' : '4-6')} onClick={() => put({ band: b.id })}>{b.text}</button>)}</div>
      <div className="fr-chips av" role="group" aria-label="Avatar">{c.avatars.map(a =>
        <button key={a.id} type="button" aria-label={a.id} aria-pressed={a.id === d.avatar} onClick={() => put({ avatar: a.id })}><img src={a.img} alt="" /></button>)}</div>
      <label>What Juniper calls them
        <select id="rfcall" value={d.callsign || ''} onChange={e => put({ callsign: e.target.value || null })}>
          {c.callsigns.map(x => <option key={x.id} value={x.id}>{x.text}</option>)}
        </select></label>
      {c.rides.length > 0 && <label>Favourite ride
        <select id="rfride" value={d.ride || ''} onChange={e => put({ ride: e.target.value || null })}>
          <option value="">No favourite</option>
          {c.rides.map(x => <option key={x.id} value={x.id}>{x.text}</option>)}
        </select></label>}
      <label className="fr-tick"><input type="checkbox" id="rfdriver" checked={d.driver} onChange={e => put({ driver: e.target.checked, joins: e.target.checked && d.joins })} />
        This is the driver. Juniper never asks the driver anything.</label>
      {d.driver && <label className="fr-tick"><input type="checkbox" id="rfjoins" checked={d.joins} onChange={e => put({ joins: e.target.checked })} />
        The driver plays along, out loud only.</label>}
      <p className="fr-small">Names stay in this browser and are never sent anywhere. Juniper calls each person by their callsign.</p>
      <div className="fr-btns">
        <button id="rfsave" className="go" type="button" onClick={() => { c.onSave(d); onClose(); }}>Save</button>
        {d.id && <button id="rfremove" type="button" onClick={() => { c.onRemove(d.id!); onClose(); }}>Remove</button>}
        <button id="rfcancel" type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  </div>;
}
function useRiderForm(c: RiderChoices) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const open = (r: Rider | null) => setDraft(r ? { ...r } : { id: null, name: '', ...c.fresh });
  const form = draft && <RiderForm key={draft.id || 'new'} draft={draft} c={c} onClose={() => setDraft(null)} />;
  return { open, form };
}

/** Today's ride, painted in the family's colours. */
function RideImage({ ride }: { ride: NonNullable<HomeProps['ride']> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    ride.paint().then(c => { const to = ref.current; if (!live || !c || !to) return; to.width = c.width; to.height = c.height; to.getContext('2d')!.drawImage(c, 0, 0); }).catch(() => {});
    return () => { live = false; };
  }, [ride]);
  return <canvas ref={ref} className="fr-ride" role="img" aria-label={ride.name + ", today's ride"} />;
}

// Test a saved Juniper line with a direct gesture, independently of microphone permission.
function FieldNotes({lines}:{lines:string[]}){
  const [i,turn]=useState(0);
  const n=i%lines.length;
  return <details className="fr-options" id="field-notes">
    <summary>Groo’s Earth discoveries <b>{lines.length}</b></summary>
    <div className="fr-card">
      <div style={{display:'flex',gap:12,alignItems:'center'}}>
        <Groo/>
        <strong style={{fontSize:19,lineHeight:1.35}}>{lines[n]}</strong>
      </div>
      <small>{n+1} of {lines.length} · Newest first</small>
      {lines.length>1&&<button type="button" className="soft" onClick={()=>turn((n+1)%lines.length)}>Next discovery</button>}
    </div>
  </details>;
}

function VoiceCheck(){
  const [state,set]=useState('Test Juniper’s voice');
  const sample=useRef<HTMLAudioElement|null>(null);
  useEffect(()=>()=>{sample.current?.pause();},[]);
  function test(){
    if(sample.current){sample.current.pause();sample.current=null;set('Test Juniper’s voice');return;}
    const audio=new Audio('/audio/w_first1.mp3');sample.current=audio;
    const finish=(message:string)=>{if(sample.current===audio){set(message);sample.current=null;}};
    audio.onended=()=>finish('Play voice again');
    audio.onerror=()=>finish('Audio unavailable · Retry');
    set('Stop voice test');
    audio.play().catch(()=>finish('Check media volume · Retry'));
  }
  return <button className="fr-audio" type="button" onClick={test}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q6 7 0 14"/></svg>{state}
  </button>;
}

export function Home(p: HomeProps) {
  const [recap,close]=useState(unpackRide);
  useEffect(()=>{clearRide();},[]);

  const [planning, plan] = useState(false);
  const pages=learned(p.earth).length;
  const [invite,setInvite]=useState(invited);
  useEffect(()=>{
    const update=()=>setInvite(invited());
    window.addEventListener('hashchange',update);
    return ()=>window.removeEventListener('hashchange',update);
  },[]);
  const premiere=invite&&p.plan?.mode==='adventure';
  const stamps=crewProgress(p.crew).length;
  const patch=stamps===crewGames.length?'Skyline patch earned!':stamps?stamps+' of 5 games · See Garage':'Five games to earn a Skyline patch';
  const { open, form } = useRiderForm(p);
  const img = Object.fromEntries(p.avatars.map(a => [a.id, a.img]));
  if (planning && p.onGuide) return <Frame label="Groo home"><Planner currentFix={p.currentFix} close={() => plan(false)} start={p.onGuide}/></Frame>;
  return <Frame label="Groo home">
    <div className="fr-top">
      <span className="fr-logo"><Spark />groo</span>
      <div className="fr-actions">
        <div className="fr-pill fr-counts" id="homecounts">
          <span><Star label="Stars" />{p.counts.stars}</span>
          <span><Gem fill="#4B3FC4" label="Treasures found" />{p.counts.treasures}</span>
        </div>
        <button id="grownups" type="button" className="fr-pill" onClick={p.onGrownUps}><Cog />Grown-ups</button>
      </div>
    </div>
    <div className="fr-main">
      {recap?<section id="ride-postcard" style={{flex:1,minWidth:0,alignSelf:'center',textAlign:'center'}}>
        <img style={{width:'100%',maxWidth:800,borderRadius:22}} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(postcard(recap))}
          alt={`Our ride • ${recap.games} games, ${recap.questions} questions, ${recap.stars} stars, ${recap.cards} new cards. ${recap.earned.join(', ')}`}/>
        <div className="fr-actions" style={{justifyContent:'center',marginTop:12}}>
          <a className="fr-pill" download="Groo-crew.svg" href={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(postcard(recap))}>Save postcard</a>
          <button className="fr-pill" onClick={()=>close(null)}>Done</button>
        </div>
      </section>:<div className="fr-scene" data-crew={premiere||undefined}>
        {premiere&&<div className="fr-skyline"><Skyline/></div>}
        <div className="sun" /><div className="h1" /><div className="h2" /><div className="road" /><div className="lane" />
        <div className="fr-hello"><Groo /><div><h1 id="hello">{premiere?'I made this for us.':greeting(p.riders,pages)}</h1>
          <small>{premiere?'For all the miles we get to spend together.':pages ? 'Earth notebook in the Garage · '+pages+' of '+notes.length+' pages' : 'It’s my first trip to Earth. Show me around!'}</small></div></div>
        {premiere?<div className="fr-today"><small>Family crew</small><b>{patch}</b></div>:p.ride && <div className="fr-today"><small>Today's ride</small><b id="todayride">{p.ride.name}</b></div>}
        {p.ride && <RideImage ride={p.ride} />}
      </div>}
      <div className="fr-side">
        <div className="fr-launch">
          <button id="play" type="button" className="fr-play" onClick={p.onPlay}>Let's play<small>{p.mapOff?'Map off':'Follow on map'}</small></button>
          {p.onGuide && <button id="directions" type="button" onClick={()=>plan(true)}>GPS<small>{p.mapOff?'Route with map':'Set destination'}</small></button>}
        </div>
        <VoiceCheck/>
        {!!p.fieldNotes?.length&&<FieldNotes lines={p.fieldNotes}/>}
        {p.plan && p.changePlan && <details className="fr-options">
          <summary>Ride mode <b>{modes[p.plan.mode]}</b></summary>
          <RidePlan text={p.promptText} plan={p.plan} change={p.changePlan} enabled={p.enabled??{}}/>
        </details>}
        <div className="fr-card">
          <h2>Who's riding today?</h2>
          <div className="fr-grid" id="riding">
            {p.riders.map(r => <button key={r.id} type="button" className="fr-tile" data-id={r.id} aria-pressed={!r.away} onClick={() => p.onToggle(r.id)}>
              <Avatar rider={r} riders={p.riders} img={img} /><span className="t"><b>{r.name}</b><small>{roleOf(r)}</small></span></button>)}
            {p.canAdd && <button id="addexplorer" type="button" className="fr-add" onClick={() => open(null)}><Plus />Add explorer</button>}
          </div>
        </div>

        <div className="fr-card" id="chatty">
          <h2>How chatty is Juniper?</h2>
          <Seg label="How chatty is Juniper" value={p.energy} set={p.onEnergy} list={[{ id: 'calm', text: 'Calm' }, { id: 'lively', text: 'Lively' }, { id: 'nonstop', text: 'Non-stop' }]} />
        </div>
        <div className="fr-grid" style={{ gap: 14 }}>
          {p.cards != null && <button id="opencollection" type="button" className="fr-link" onClick={p.onCollection}><span className="fr-head">Collection</span><small>{p.cards} {p.cards === 1 ? 'card' : 'cards'} found</small></button>}
          <button id="opengarage" type="button" className="fr-link" onClick={p.onGarage}><span className="fr-head">Garage</span><small>Change or unlock rides</small></button>
        </div>
      </div>
    </div>
    {form}
  </Frame>;
}

/** Press and hold for two seconds to turn something on (the travel journal), so it is never switched on by accident. */
function Hold({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  const bar = useRef<HTMLElement>(null), t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => { if (t.current) clearTimeout(t.current); t.current = null; const b = bar.current; if (b) { b.style.transition = 'none'; b.style.width = '0'; } };
  return <button id="jhold" type="button" className="fr-hold" onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      e.preventDefault();
      if (on) { set(false); return; }
      stop(); requestAnimationFrame(() => { const b = bar.current; if (b) { b.style.transition = 'width 2s linear'; b.style.width = '100%'; } });
      t.current = setTimeout(() => { stop(); set(true); }, 2000);
    }}
    onPointerUp={() => t.current && stop()} onPointerLeave={() => t.current && stop()} onPointerCancel={() => t.current && stop()}>
    <i ref={bar} /><span>{on ? 'Turn off' : 'Hold to turn on'}</span></button>;
}

function PassengerPhone({load}:{load:NonNullable<GrownUpsProps['loadPhone']>}) {
  const get=()=>(window as any).GrooPassenger as typeof import('../passenger')|undefined;
  const [phone,setPhone]=useState(()=>get()?.state());
  const [code,setCode]=useState<string>();
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const refresh=()=>setPhone(get()?.state());
    window.addEventListener('groo-phone',refresh);
    return ()=>{
      window.removeEventListener('groo-phone',refresh);
      const p=get();if(p&&!p.ready())p.stop();
    };
  },[]);
  return <div>
    <div className="fr-row"><span className="t"><b>Passenger phone · Trivia</b>
      <small>Pair while parked for trivia and “tell me more” on this ride. Speech stays on the phone. Supabase relays encrypted question IDs and results and sees IP addresses and timing. No names or GPS.</small>
      <small role="status">{phone?.status}</small></span>
      <div className="fr-btns"><button id="phone-pair" type="button" disabled={busy} onClick={async e=>{
        if(phone?.active){get()?.stop();return;}
        const button=e.currentTarget;
        setBusy(true);
        try{
          const p=await load();
          if(button.isConnected&&!document.hidden)setCode(await p.pair());
        }catch{setPhone({active:false,paired:false,status:'Phone pairing unavailable.'});}
        finally{setBusy(false);}
      }}>{phone?.active?'Disconnect':busy?'Connecting…':'Pair phone'}</button></div>
    </div>
    {code&&phone?.active&&!phone.paired&&<img alt="Scan with the passenger phone" style={{display:'block',maxWidth:'100%',margin:'auto'}} src={code}/>}
  </div>;
}

function AnswerCheck({ check }: { check: NonNullable<GrownUpsProps['checkVoice']> }) {
  const [status, setStatus] = useState('While parked, test an answer or follow-up. Audio stays here and is discarded.');
  const [busy, setBusy] = useState(false);
  return <div className="fr-row">
    <span className="t"><b>On-device answers</b><small role="status">{status}</small></span>
    <div className="fr-btns">{[false,true].map(more=><button key={String(more)} id={more?'followcheck':'voicecheck'} type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      try { await check(setStatus,more); } finally { setBusy(false); }
    }}>{more?'Test follow-up':'Test answers'}</button>)}</div>
  </div>;
}

function AutoMicrophone({on,change}:{on:boolean;change:(v:boolean)=>boolean}){
  const [message,setMessage]=useState('');
  async function toggle(enable:boolean){
    if(!change(enable))return;
    if(!enable){setMessage('');return;}
    setMessage('Allow microphone access while parked.');
    try{
      // Ask only from the explicit setup tap. Never read or analyze setup audio.
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      stream.getTracks().forEach(t=>t.stop());
      const permission=await navigator.permissions.query({name:'microphone' as PermissionName});
      setMessage(permission.state==='granted'?'Permission granted. Try Test answers below.':'This browser may require a tap on Let’s play before each ride.');
    }catch{setMessage('Auto access unavailable. Check browser permission and try Test answers while parked.');}
  }
  return <div className="fr-row"><span className="t"><b>Mic on auto rides</b>
    <small>Remember on this device. Allow the mic now so Groo can reconnect when a ride starts automatically. Words stay on this device. Groo listens only during answer windows.</small>
    {on&&message&&<small role="status">{message}</small>}</span>
    <Switch id="automic" on={on} set={toggle} label="Mic on auto rides"/></div>;
}

export function GrownUps(p: GrownUpsProps) {
  const [done, setDone] = useState<'replay' | 'reset' | null>(null);
  const { open, form } = useRiderForm(p);
  const img = Object.fromEntries(p.avatars.map(a => [a.id, a.img]));
  const call = Object.fromEntries(p.callsigns.map(c => [c.id, c.text]));
  return <Frame label="Settings for grown-ups">
    <div className="fr-gu-head">
      <div><h1>For grown-ups</h1><p>Set these once. They stay out of the way after that, and this screen is hidden while driving.</p></div>
      <button id="gudone" type="button" className="fr-done" onClick={p.onDone}>Done</button>
    </div>
    <div className="fr-cols">
      <div className="fr-card">
        <h2>Juniper</h2>
        {p.names != null && <div className="fr-row"><span className="t"><b>Say first names</b><small>Downloads Juniper's list of about 500 recorded first names in one go, so the name you typed is looked up on this device and never sent. Names not on the list use the callsign.</small></span>
          <Switch id="nameson" on={p.names} set={p.onNames} label="Say first names" /></div>}
        <div className="fr-row"><span className="t"><b>Microphone</b><small>Lets Juniper hear when someone answers. It listens only while a question waits for an answer, with the sound bars showing.</small></span>
          <Switch id="micon" on={p.mic} set={p.onMic} label="Microphone" /></div>
        {p.mic && p.onAutoMic && <AutoMicrophone on={!!p.autoMic} change={p.onAutoMic}/>}
        {p.mic && p.checkVoice && <AnswerCheck check={p.checkVoice} />}
        {p.mic && p.loadPhone && <PassengerPhone load={p.loadPhone}/>}
        {p.silly != null && <div className="fr-row"><span className="t"><b>Fart jokes</b><small>Allow an occasional loud toot between games. Off during directions and quiet time.</small></span>
          <Switch id="sillyon" on={p.silly} set={p.onSilly} label="Fart jokes" /></div>}
        {p.treasures != null && <div className="fr-row"><span className="t"><b>Map treasures</b><small>Chests and stars at real public places like parks and libraries. Pass close by to collect one, moving or parked. Missing one costs nothing.</small></span>
          <Seg label="Map treasures" value={p.treasures} set={p.onTreasures} list={[{ id: 'off', text: 'Off' }, { id: 'nearby', text: 'Nearby only' }, { id: 'everywhere', text: 'Everywhere' }]} /></div>}
        {p.tester != null && <div className="fr-row"><span className="t"><b>Tester mode{p.tester ? ': on' : ''}</b><small>For the owner's account only. Speech bench and test tools, on this device. Never sends a child's voice anywhere.</small></span>
          <div className="fr-btns"><button id="testeropen" type="button" onClick={() => { location.href = 'tester.html'; }}>Tester tools</button>
            {p.welcome && p.tester && <button id="seenreset" type="button" onClick={() => { void p.onWelcome('reset').then(() => setDone('reset')); }}>{done === 'reset' ? 'Forgotten' : "Reset what I've seen"}</button>}</div></div>}
        {p.welcome && <div className="fr-row"><span className="t"><b>Introduction</b><small>Juniper explains how to play on the first trip only, then keeps it short. Anyone can ask her "How do I play?" at any time.</small></span>
          <div className="fr-btns"><button id="introreplay" type="button" onClick={() => { void p.onWelcome('replay').then(() => setDone('replay')); }}>{done === 'replay' ? 'Next trip: the full introduction' : 'Replay the introduction'}</button></div></div>}
        <div className="fr-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}><span className="t"><b>Questions</b><small>Juniper mixes easy, medium and hard questions, leaning easy.</small></span>
          <Seg label="Questions" value={p.level} set={p.onLevel} list={[{ id: 'easier', text: 'Easier' }, { id: 'mixed', text: 'Mixed' }, { id: 'harder', text: 'Harder' }]} /></div>
      </div>
      <div className="fr-card">
        <h2>Map</h2>
        <div className="fr-row"><span className="t"><b>Show the storybook map</b><small>The map is drawn from OpenStreetMap pieces fetched from OpenFreeMap, which tells their servers roughly where you are. No names or accounts are sent, and your treasures stay on this device. Turn off to play without the map.</small></span>
          <Switch id="mapon" on={p.map} set={p.onMap} label="Show the storybook map" /></div>
        <div className="fr-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}><span className="t"><b>Map detail</b></span>
          <Seg label="Map detail" value={p.detail} set={p.onDetail} list={[{ id: 'auto', text: 'Automatic' }, { id: 'full', text: 'Full' }, { id: 'simple', text: 'Simple' }]} />
          <p className="fr-small">Automatic uses the simpler map if this screen draws it slowly.</p></div>
      </div>
      <div className="fr-card">
        <h2>Privacy</h2>
        <div className="fr-row"><span className="t"><b>Travel journal, for grown-ups</b><small><span id="jstate">{p.journal.on ? 'On.' : 'Off.'}</span> When on, the names of places your family discovers are kept on this device only, with the date. Never where you were or your route.</small></span>
          <Hold on={p.journal.on} set={p.onJournal} /></div>
        {p.journal.on && p.journal.entries.length > 0 && <>
          <p className="fr-small" id="journal">Journal: {p.journal.entries.join(', ')}</p>
          <div><button id="jclear" type="button" className="fr-soft" onClick={p.onJournalClear}>Clear the journal</button></div></>}
        {p.moments && <div className="fr-row"><span className="t"><b>Family moments</b><small>Only the date, the question and who played are kept, on this device. Nothing anyone said is recorded.</small></span>
          <button id="momentclear" type="button" className="fr-soft" onClick={p.onMomentsClear}>Clear</button></div>}
        {p.moments && p.moments.length > 0 && <div id="momentlist"><Moments list={p.moments} /></div>}
        <div className="fr-note">Names, progress and drawings stay in this browser. Nothing about your children is sent anywhere.</div>
        {p.account && <a className="fr-small" href="/account" id="familyaccount">Family account</a>}
      </div>
    </div>
    <div className="fr-card">
      <div className="fr-row" style={{ flexWrap: 'wrap' }}><h2>Explorers</h2><span className="fr-small">Name or nickname, avatar and what Juniper calls them. The driver is never asked a question.</span></div>
      <div className="fr-people" id="explorers">
        {p.riders.map(r => <div key={r.id} className="fr-person" data-id={r.id}>
          <Avatar rider={r} riders={p.riders} img={img} />
          <span className="t"><b>{r.name}</b><small>{r.driver ? 'Driving' + (r.joins ? ' · plays along' : '') : (r.band === 'grown-up' ? 'Grown-up' : 'Explorer') + (r.callsign && call[r.callsign] ? ' · Callsign: ' + call[r.callsign] : '')}</small></span>
          <button type="button" onClick={() => open(r)}>Edit</button></div>)}
        {p.canAdd && <button id="guadd" type="button" className="fr-add" style={{ flex: '0 0 140px' }} onClick={() => open(null)}><Plus />Add</button>}
      </div>
    </div>
    <div id="guextra" />
    {form}
  </Frame>;
}

/** The first visit: add the first explorer, pick a ride, then Home. */
export function FirstVisit(p: FirstVisitProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(''), [avatar, setAvatar] = useState(p.fresh.avatar);
  const [shape, setShape] = useState<string | null>(p.shapes[0]?.id ?? null);
  const done = () => p.onDone({ id: null, ...p.fresh, name, avatar, band: '4-6' }, shape);
  return <Frame label="Welcome to Groo">
    <span className="fr-logo"><Spark />groo</span>
    <div className="fr-form" style={{ alignSelf: 'center', width: 'min(720px,100%)' }} id="firstvisit">
      {step === 1 ? <>
        <div style={{display:'flex',alignItems:'center',gap:14}}><Groo/><div><h2>Hi, I’m Groo!</h2>
          <p className="fr-small">I flew here from another planet. Juniper’s our guide. Who can teach me about Earth?</p></div></div>
        <p className="fr-small">Set up while parked. Next, choose a free ride or turn-by-turn navigation.</p>
        <label>First name or nickname
          <input type="text" id="fvname" maxLength={20} autoComplete="off" spellCheck={false} value={name} onChange={e => setName(e.target.value)} /></label>
        <div className="fr-chips av" role="group" aria-label="Avatar">{p.avatars.map(a =>
          <button key={a.id} type="button" aria-label={a.id} aria-pressed={a.id === avatar} onClick={() => setAvatar(a.id)}><img src={a.img} alt="" /></button>)}</div>
        <p className="fr-small">Names stay in this browser and are never sent anywhere.</p>
        <div className="fr-btns"><button id="fvnext" className="go" type="button" disabled={!name.trim()} onClick={() => setStep(2)}>Next</button>{p.skip&&<button type="button" onClick={p.skip}>Continue as guest</button>}</div>
      </> : <>
        <h2>Pick a ride</h2>
        <div className="fr-rides" role="group" aria-label="Rides">{p.shapes.map(s =>
          <button key={s.id} type="button" data-id={s.id} aria-pressed={s.id === shape} onClick={() => setShape(s.id)}>{p.paint ? <VehicleTile id={s.id} paint={p.paint} colour="#C8273B" wrap=""/> : <img src={s.img} alt="" />}{s.name}</button>)}</div>
        <p className="fr-small">You can change or paint it later in the Garage.</p>
        <div className="fr-btns"><button id="fvback" type="button" onClick={() => setStep(1)}>Back</button><button id="fvdone" className="go" type="button" onClick={done}>Done</button></div>
      </>}
    </div>
  </Frame>;
}
