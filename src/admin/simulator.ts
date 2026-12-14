// The Studio simulator: the real, built game in a frame, driven along a route file by its own route simulator
// (?sim=…&speed=…&seed=…). There is no second engine: the Studio only watches what the game does, through the same
// page globals the browser tests use (the engine's event bus, E.bus), the narration clips it fetches, and the tallies
// on its screen. Riders and chattiness are chosen in the game's own setup screen inside the frame.
//
// The frame shares this browser's storage with the game, so a run backs up the game's saved data first and puts it
// back afterwards (also after a crash: the backup stays until it has been restored). The microphone and location
// are switched off for the frame.
import type { Ctx } from './catalog';
import { card, empty, h, toast } from './ui';
import { chestPanel } from './minigames';
import type { Row } from './api';

export interface RouteInfo { name: string; about: string; miles: number; minutes: number; parks: boolean }
interface GameEvent { type: string; at: number; [k: string]: any }
interface Entry { at: number; kind: 'event' | 'clip' | 'network' | 'note'; text: string; type?: string }

export const SPEEDS = [1, 10, 30, 60];
const BACKUP = 'groo-studio-sim-backup';
// Everything in localStorage except the Studio's own preferences and the Supabase sign-in.
const isGameKey = (k: string) => !k.startsWith('groo-studio') && !k.startsWith('sb-');

/** Back up the game's saved data on this browser; restore() puts it back exactly. */
export function protectGameData() {
  const saved: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (isGameKey(k)) saved[k] = localStorage.getItem(k)!;
  }
  localStorage.setItem(BACKUP, JSON.stringify(saved));
  return { restore: () => restoreGameData(saved) };
}

function restoreGameData(saved: Record<string, string>) {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)!);
  for (const k of keys) if (isGameKey(k) && !(k in saved)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
  localStorage.removeItem(BACKUP);
}

/** A run that never finished (the tab closed or crashed) left its backup: put the game's data back. */
export function recoverGameData() {
  const raw = localStorage.getItem(BACKUP);
  if (!raw) return false;
  try { restoreGameData(JSON.parse(raw)); } catch { localStorage.removeItem(BACKUP); }
  return true;
}

/** How a game event reads in the timeline. Unknown events (from engines added later) still show, by name. */
export function describe(e: GameEvent): string | null {
  switch (e.type) {
    case 'ADVENTURE_STARTED': return `Adventure started (${e.mode}, seed ${e.seed})`;
    case 'ADVENTURE_READY': return 'Ready';
    case 'LOCATION_UPDATED': return e.hardStop ? 'Hard stop' : null;   // counted, not listed: there are hundreds
    case 'MOTION_CHANGED': return e.state === 'parked' ? 'Parked' : e.state === 'moving' ? 'Moving' : 'Speed unknown (counts as moving)';
    case 'ENCOUNTER_STARTED': return `Encounter: ${e.kind.replace('_', ' ')}`;
    case 'CHALLENGE_COMPLETED': return `${e.kind.replace('_', ' ')}: ${e.outcome}`;
    case 'PANEL_CHANGED': return e.panel ? `Panel open: ${e.panel}` : 'Panel closed';
    case 'EXPLORE_CHANGED': return e.exploring ? 'Exploring' : 'Stopped exploring';
    case 'ADVENTURE_ENDED': return 'Adventure ended';
    default: {
      const { type, at: _at, ...rest } = e;
      const detail = Object.entries(rest).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ');
      return `${type.toLowerCase().replace(/_/g, ' ')}${detail ? ` (${detail.slice(0, 120)})` : ''}`;
    }
  }
}

const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export async function simulatorPage(_ctx: Ctx) {
  if (recoverGameData()) toast('A simulator run had not finished: this browser\'s game data is put back as it was');
  const index = await fetch('/routes/index.json').then(r => r.ok ? r.json() : null).catch(() => null);
  const routes: RouteInfo[] = index?.routes ?? [];
  if (!routes.length) return h('div', {}, card('Simulator', empty('This deployment has no routes/index.json, so there is nothing to drive.')));

  const route = h('select', { 'aria-label': 'Route' }, ...routes.map(r => h('option', { value: r.name, selected: r.name === 'long' }, `${r.name}: ${r.minutes} min, ${r.miles} mi`)));
  const speed = h('select', { 'aria-label': 'Speed' }, ...SPEEDS.map(s => h('option', { value: String(s), selected: s === 30 }, s === 1 ? 'Real time' : `${s}× faster`)));
  const seed = h('input', { type: 'number', min: '1', value: String(1 + Math.floor(Math.random() * 99999)), 'aria-label': 'Seed' });
  const withSpeed = h('input', { type: 'checkbox', checked: true, 'aria-label': 'The browser reports speed' });
  const offline = h('input', { type: 'checkbox', 'aria-label': 'Offline', disabled: true });
  const chests = h('input', { type: 'checkbox', 'aria-label': 'Chest games on' });   // off by default, as for families today
  const about = h('p', { class: 'muted small' });
  const showAbout = () => {
    const r = routes.find(x => x.name === route.value)!;
    const real = r.minutes * 60 / Number(speed.value);
    const fast = Number(speed.value) > 10
      ? ' Juniper still speaks in real time, so at this speed the car outruns her: fewer encounters fit than on a real drive. Use 10× to judge pacing, faster speeds for long-drive behaviour.' : '';
    about.textContent = `${r.about} At this speed it takes about ${real < 90 ? `${Math.round(real)} seconds` : `${Math.round(real / 60)} minutes`}.${fast}`;
  };
  route.onchange = speed.onchange = showAbout; showAbout();

  const stage = h('div', { class: 'sim-stage' }, empty('Choose a route and press Load the game.'));
  const timeline = h('ol', { class: 'timeline', 'aria-live': 'polite' });
  const summary = h('div', { class: 'stats sim-summary' });
  const load = h('button', { class: 'primary' }, 'Load the game');
  const stop = h('button', { class: 'quiet', disabled: true }, 'Stop and put my data back');
  let run: Run | null = null;

  const end = () => {
    run?.stop(); run = null;
    stop.disabled = true; load.disabled = false; offline.disabled = true; offline.checked = false;
    for (const el of [route, speed, seed, withSpeed, chests]) el.disabled = false;
  };
  load.onclick = () => {
    end();
    timeline.replaceChildren(); summary.replaceChildren();
    run = new Run({ route: route.value, speed: Number(speed.value), seed: Number(seed.value) || 1, noSpeed: !withSpeed.checked, chests: chests.checked }, stage, timeline, summary);
    stop.disabled = false; load.disabled = true; offline.disabled = false;
    for (const el of [route, speed, seed, withSpeed, chests]) el.disabled = true;
  };
  stop.onclick = () => { end(); stage.replaceChildren(empty('Stopped. This browser\'s game data is back as it was.')); toast('Stopped: game data put back'); };
  offline.onchange = () => run?.setOffline(offline.checked);
  window.addEventListener('hashchange', end, { once: true });
  window.addEventListener('pagehide', end, { once: true });

  const lab = (text: string, el: HTMLElement) => h('label', {}, text, el);
  return h('div', {},
    card('Family playtest', h('a', {href:'/playtest.html'}, 'Test a timed ride, any guardian, a reward or local voice')),
    h('p', { class: 'intro' }, 'Drives the real game along a route, faster than real time, and shows what it does: encounters, Juniper\'s clips, parking and what happens without a network. Pick riders and chattiness in the game\'s own setup screen. Nothing here reaches families, and the game data on this browser is put back afterwards.'),
    card('Drive',
      h('div', { class: 'toolbar sim' }, lab('Route', route), lab('Speed', speed), lab('Seed (same seed, same drive)', seed),
        h('label', { class: 'check' }, withSpeed, 'Browser reports speed'), h('label', { class: 'check' }, offline, 'Offline'),
        h('label', { class: 'check', title: 'Turns on the surprises, chestGames and economy flags for this run' }, chests, 'Chest games')),
      about, h('div', { class: 'toolbar' }, load, stop)),
    h('div', { class: 'sim-grid' }, stage, card('What happened', summary, timeline)),
    drivePanel(r => !!run?.driveChest(r)),
    chestPanel(_ctx, o => !!run?.openChest(o)));
}

/** "Drive into a chest": a map treasure chest of a rarity on the road about 420 m ahead of the simulated car, so the
 *  whole sequence plays (sparkle, Juniper noticing it, the wobble, the opening, the reveal and the chest's game). */
export function drivePanel(drive: (rarity: string) => boolean) {
  const buttons = (['common', 'rare', 'golden'] as const).map(r => {
    const b = h('button', { class: r === 'common' ? 'primary' : '' }, `Drive into a ${r} chest`);
    b.onclick = () => { if (!drive(r)) toast('Load the game and start the trip first', true); else toast(`A ${r} chest is on the road ahead`); };
    return b;
  });
  return card('Drive into a chest',
    h('p', { class: 'muted' }, 'Puts a treasure chest on the road about 420 metres ahead of the car, then the drive carries on into it: the sparkle and Juniper from about 300 m, the wobble in the last 50 m, then the opening, the reveal and the chest\'s game. Use Real time to see and hear it as a family would.'),
    h('div', { class: 'toolbar sim' }, ...buttons));
}

interface RunOptions { route: string; speed: number; seed: number; noSpeed: boolean; chests?: boolean }

/** One simulated drive: the game in a frame, watched until stop(). */
class Run {
  private frame: HTMLIFrameElement;
  private guard = protectGameData();
  private timers: number[] = [];
  private seenResources = 0;
  private t0: number | null = null;
  private stats = { fixes: 0, miles: 0, encounters: {} as Record<string, number>, clips: 0, blocked: 0, events: 0 };
  private realStart = Date.now();
  private offline = false;
  private realFetch: typeof fetch | null = null;

  constructor(private o: RunOptions, stage: HTMLElement, private list: HTMLElement, private summary: HTMLElement) {
    const q = new URLSearchParams({ sim: o.route, speed: String(o.speed), seed: String(o.seed) });
    if (o.noSpeed) q.set('nospeed', '1');
    if (o.chests) q.set('flags', 'surprises,chestGames,economy');
    this.frame = h('iframe', { class: 'sim-frame', title: 'The game, simulated', src: `/?${q}`,
      allow: "microphone 'none'; geolocation 'none'; camera 'none'" }) as HTMLIFrameElement;
    stage.replaceChildren(h('p', { class: 'sim-tip' }, 'Set up riders and chattiness in the game below, then press its own Start the trip button: browsers only play Juniper\'s voice after a real tap.'), this.frame);
    this.frame.addEventListener('load', () => this.attach());
    this.add({ at: 0, kind: 'note', text: `Loading the game: route ${o.route}, ${o.speed}× speed, seed ${o.seed}${o.noSpeed ? ', no speed from the browser' : ''}` });
  }

  private win(): any { return this.frame.contentWindow; }

  private attach() {
    const w = this.win();
    let tries = 0;
    const find = window.setInterval(() => {
      let E: any = null;
      try { E = w.eval('typeof E === "undefined" ? null : E'); } catch { /* not ready */ }
      if (E?.bus) {
        clearInterval(find);
        for (const e of E.bus.log()) this.onEvent(e);
        E.bus.onAny((e: GameEvent) => this.onEvent(e));
        this.timers.push(window.setInterval(() => this.poll(E), 500));
      } else if (++tries > 50) {
        clearInterval(find);
        this.add({ at: 0, kind: 'note', text: 'The game loaded but its engine was not found, so nothing can be watched. Is this build older than step F2a?' });
      }
    }, 200);
    this.timers.push(find);
  }

  private now(E: any) { return this.t0 == null ? 0 : E.clock.now() - this.t0; }

  private onEvent(e: GameEvent) {
    if (this.t0 == null) this.t0 = e.at;
    this.stats.events++;
    if (e.type === 'LOCATION_UPDATED') { this.stats.fixes++; this.stats.miles += e.moved || 0; }
    if (e.type === 'ENCOUNTER_STARTED') this.stats.encounters[e.kind] = (this.stats.encounters[e.kind] ?? 0) + 1;
    const text = describe(e);
    if (text) this.add({ at: e.at - this.t0, kind: 'event', type: e.type, text });
    this.draw();
  }

  /** Narration clips the game fetched (audio/…), and its on-screen tallies. */
  private poll(E: any) {
    const w = this.win();
    if (!w) return;
    const res = w.performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    for (const r of res.slice(this.seenResources)) {
      const m = /\/audio\/([^/?]+)\.\w+(\?|$)/.exec(r.name);
      if (m && !/format\.json$/.test(r.name)) { this.stats.clips++; this.add({ at: this.now(E), kind: 'clip', text: `Juniper: ${m[1]}` }); }
    }
    this.seenResources = res.length;
    this.draw();
  }

  /** Opens a chest in the running game (src/surprises: GrooStudioChest), with a Library item as the game gets it. */
  openChest(o: { rarity: string; game: string; item?: Row; answers: string; pool?: Row[] }): boolean {
    const w = this.win();
    if (!w || this.t0 == null || !this.o.chests) return false;
    const it = o.item;
    // as the content build hands an item to the game (tools/build_content.py, chest_item)
    const asItem = (r: Row) => ({ id: r.id, type: r.type, text: String(r.data?.card ?? ''), answer: r.data?.answer ?? null, accept: r.data?.accept ?? [], difficulty: r.level ?? null, data: r.data ?? {} });
    w.GrooStudioChest = { rarity: o.rarity, game: o.game, answers: o.answers, item: it ? asItem(it) : undefined,
      pool: (o.pool ?? []).filter(r => r.id !== it?.id).map(asItem) };
    this.add({ at: this.nowSafe(), kind: 'note', text: `Chest opened: ${o.game}${it ? ` with ${it.id}` : ''} (${o.rarity}, riders ${o.answers})` });
    return true;
  }

  driveChest(rarity: string): boolean {
    const w = this.win();
    if (!w || this.t0 == null) return false;
    w.GrooStudioChest = { rarity, drive: true };
    this.add({ at: this.nowSafe(), kind: 'note', text: `A ${rarity} chest on the road ahead` });
    return true;
  }

  setOffline(on: boolean) {
    const w = this.win();
    if (!w) return;
    if (on && !this.realFetch) {
      this.realFetch = w.fetch;
      w.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        this.stats.blocked++;
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        this.add({ at: this.t0 == null ? 0 : this.nowSafe(), kind: 'network', text: `Offline: ${url.replace(location.origin, '')}` });
        return Promise.reject(new TypeError('Failed to fetch (offline in the Studio simulator)'));
      };
    } else if (!on && this.realFetch) {
      w.fetch = this.realFetch; this.realFetch = null;
    }
    this.offline = on;
    this.add({ at: this.nowSafe(), kind: 'note', text: on ? 'Network off for the game (the drawn map may keep tiles it already has)' : 'Network back' });
  }

  private nowSafe() { try { return this.now(this.win().eval('E')); } catch { return 0; } }

  private add(x: Entry) {
    this.list.prepend(h('li', { class: `t-${x.kind}` }, h('span', { class: 'when' }, clock(x.at)), h('span', {}, x.text)));
    while (this.list.children.length > 400) this.list.lastChild!.remove();
  }

  private draw() {
    const w = this.win();
    const tally = (id: string) => { try { return w.document.getElementById(id)?.textContent?.trim() || '0'; } catch { return '—'; } };
    const kinds = Object.entries(this.stats.encounters).map(([k, n]) => `${n} ${k.replace('_', ' ')}`).join(', ');
    const s = (label: string, value: string | number, sub?: string) => h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, String(value)), sub ? h('div', { class: 'stat-sub' }, sub) : null);
    const driven = this.t0 == null ? 0 : this.nowSafe();
    this.summary.replaceChildren(
      s('Drive time', clock(driven), `${clock(Date.now() - this.realStart)} real time`),
      s('Distance', `${this.stats.miles.toFixed(1)} mi`, `${this.stats.fixes} location fixes`),
      s('Encounters', Object.values(this.stats.encounters).reduce((a, b) => a + b, 0), kinds || 'none yet'),
      s('Juniper\'s clips', this.stats.clips),
      s('Treasures · calm · hearts · spots', `${tally('ntreas')} · ${tally('ncalm')} · ${tally('nheart')} · ${tally('nspot')}`, 'the game\'s own tallies'),
      s('Offline', this.offline ? 'on' : 'off', `${this.stats.blocked} requests blocked`));
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    try { this.frame.src = 'about:blank'; } catch { /* already gone */ }
    this.frame.remove();
    this.guard.restore();
  }
}
