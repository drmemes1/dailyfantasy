import crewScripts from '../minigames/crew-voice.json';
// Studio: Voice (owner's decision, December 2026). Juniper's recorded lines with ElevenLabs, cheap to redo while
// content changes daily.
//
// - Every line is a draft (fast model) or final (best model), in Juniper's voice. content/recording.json says which
//   start final; Mark final / Mark draft (here per line, and in the Library in bulk) overrides it.
// - A recording is filed by exact text + voice + model, so only new, edited or upgraded lines are ever waiting.
// - Credits are the real limit: every count shows credits beside dollars, and the page shows ElevenLabs' credits left
//   (api/credits). This month's plan records in the owner's order and stops while the reserve (3,000) is left for live
//   answers; the rest waits for next month, and landmarks that don't fit are recorded on first approach.
// - Nothing records on its own. Recording is a paid request made by the server (api/record) with this staff member's
//   session; this page never holds a key. A batch over 20,000 characters needs the owner's explicit OK first, and a
//   change of voice or model (a full re-record) is announced with its total cost before anything is recorded.
// - The game picks the recordings up at its next build (tools/voice_clips.py); ordinary trips skip missing clips.
import type { SupabaseClient } from '@supabase/supabase-js';
import discoveryScripts from './discovery-scripts.json';
import familyScripts from './family-scripts.json';
import { can } from './api';
import type { Ctx } from './catalog';
import { attempt, card, empty, h, modal, stat, succeeded, table, toast } from './ui';
import { clipPlayer } from '../engine/voice/smooth';
import { plan, isFinal, inBatch, sha256, lineKey, fullRerecord, monthPlan, credits as creditsOf, dollars as dollarsOf, CONFIRM_OVER,
  type VoiceLine, type Recorded, type Rules, type Models, type Plan, type Todo, type Rates } from '../voice/plan';

export interface VoiceUsage { month: string; chars: number; credits?: number; clips: number; by_reason: Record<string, number>; credits_by_reason?: Record<string, number> }
export interface RecordResult { key: string; status: 'recorded' | 'cached' | 'failed'; reason?: string; chars: number; error?: string }
export interface CreditsInfo { remaining: number; limit: number; used: number; resets_at: string | null; source: 'elevenlabs' | 'estimate'; reserve: number }
export interface VoiceApi {
  recorded(): Promise<Recorded[]>;
  marks(): Promise<Record<string, string>>;
  mark(keys: string[], status: 'draft' | 'final'): Promise<number>;
  usage(): Promise<VoiceUsage>;
  /** ElevenLabs credits left this month (their own count, or Groo's estimate when the key may not read it). */
  credits(): Promise<CreditsInfo | null>;
  /** Up to 20 lines (5,000 characters) a call: api/record records them with ElevenLabs and files them. */
  record(lines: { key: string; text: string; final: boolean; previous?: string; next?: string }[]): Promise<RecordResult[]>;
  /** Asks api/publish-hook to rebuild the game, so it picks up the new recordings. */
  rebuild(): Promise<boolean>;
  /** Where a recording can be heard (the public-assets bucket). */
  clipUrl(hash: string): string;
}

const check = <T>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };

export function liveVoice(sb: SupabaseClient): VoiceApi {
  const token = async () => (await sb.auth.getSession()).data.session?.access_token ?? '';
  return {
    async recorded() { return check(await sb.rpc('voice_recorded')) as Recorded[]; },
    async marks() { return check(await sb.rpc('voice_line_statuses')) as Record<string, string>; },
    async mark(keys, status) { return check(await sb.rpc('admin_voice_mark', { p_keys: keys, p_status: status })) as number; },
    async usage() { return check(await sb.rpc('admin_voice_usage')) as VoiceUsage; },
    async credits() {
      const r = await fetch('/api/credits', { headers: { authorization: 'Bearer ' + await token() } }).catch(() => null);
      return r && r.ok ? await r.json() as CreditsInfo : null;
    },
    async record(lines) {
      const r = await fetch('/api/record', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await token() }, body: JSON.stringify({ lines }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `recording failed (${r.status})`);
      return body.results as RecordResult[];
    },
    async rebuild() {
      const r = await fetch('/api/publish-hook', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await token() }, body: '{}' });
      return r.ok;
    },
    clipUrl: hash => sb.storage.from('public-assets').getPublicUrl(`voice/${hash}.mp3`).data.publicUrl,
  };
}

/** The demo: nothing leaves the page; a recording is a row in memory, against a pretend Starter month. */
export function demoVoice(): VoiceApi {
  const rec: Recorded[] = [], marks: Record<string, string> = {}, used: Record<string, number> = {}, usedCredits: Record<string, number> = {};
  let spent = 0;
  return {
    async recorded() { return rec.slice(); },
    async marks() { return { ...marks }; },
    async mark(keys, status) { for (const k of keys) marks[k] = status; return keys.length; },
    async usage() {
      return { month: new Date().toISOString().slice(0, 7), chars: Object.values(used).reduce((a, b) => a + b, 0), credits: spent, clips: rec.length,
        by_reason: { ...used }, credits_by_reason: { ...usedCredits } };
    },
    async credits() { return { remaining: 30000 - spent, limit: 30000, used: spent, resets_at: null, source: 'estimate', reserve: 3000 }; },
    async record(lines) {
      const { sha256 } = await import('../voice/plan');
      return Promise.all(lines.map(async l => {
        const voice = 'DemoVoice1234', model = 'eleven_v4_turbo', c = l.text.length * 0.5;   // as the live settings: both groups on Turbo
        if (30000 - spent - c < 3000) return { key: l.key, status: 'failed' as const, chars: 0, error: 'reserve' };
        const text_hash = await sha256(l.text), hash = await sha256(`${l.text}|${voice}|${model}`);
        const past = rec.filter(r => r.line_key === l.key);
        const reason = l.key.startsWith('lm_') ? 'landmark' : !past.length ? 'new' : !past.some(r => r.text_hash === text_hash) ? 'edited' : 'final';
        rec.push({ hash, line_key: l.key, text_hash, voice_id: voice, model });
        used[reason] = (used[reason] ?? 0) + l.text.length; usedCredits[reason] = (usedCredits[reason] ?? 0) + c; spent += c;
        return { key: l.key, status: 'recorded' as const, reason, chars: l.text.length };
      }));
    },
    async rebuild() { return true; },
    clipUrl: hash => demoTone(parseInt(hash.slice(0, 6), 16) || 1),
  };
}

/** The demo's "recording": a short tone as a WAV data URL, so the listen-through can be tried with nothing sent. */
function demoTone(seed: number): string {
  const rate = 8000, n = rate * 0.4, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), f = 300 + seed % 300;
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * f * i / rate) * 6000 * (i > n * 0.1 && i < n * 0.8 ? 1 : 0)), true);
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return 'data:audio/wav;base64,' + btoa(s);
}

export interface VoiceData { lines: VoiceLine[]; rules: Rules }
let linesCache: Promise<VoiceData | null> | null = null;
/** The lines this deployment records (voice/lines.json, written by the build). */
export function voiceLines(): Promise<VoiceData | null> {
  return linesCache ??= fetch('/voice/lines.json').then(r => r.ok ? r.json() : null).catch(() => null);
}

export type Narration = Models & Rates & { planCredits: number; reserve: number;
  /** The model the final lines could be upgraded to later, and its rates (narration.upgrade_*): shown, never applied. */
  upgrade: string; upgradeCredits: number; upgradePrice: number };
/** The narration settings as the Studio's Configuration holds them. */
export async function narrationModels(ctx: Ctx): Promise<Narration> {
  const cfg = await attempt(() => ctx.api.config()) ?? [];
  const v = (k: string) => cfg.find(c => c.key === 'narration.' + k)?.value;
  const str = (k: string, d: string) => typeof v(k) === 'string' && v(k) ? v(k) as string : d;
  const num = (k: string, d: number) => typeof v(k) === 'number' ? v(k) as number : d;
  return { voice: str('voice_juniper', ''), best: str('model_recorded', 'eleven_v4'), fast: str('model_live', 'eleven_v4_turbo'),
    bestPrice: num('recorded_usd_per_1k', 0.20), fastPrice: num('live_usd_per_1k', 0.10),
    bestCredits: num('recorded_credits_per_char', 1), fastCredits: num('live_credits_per_char', 0.5),
    planCredits: num('plan_credits', 30000), reserve: num('credit_reserve', 3000),
    upgrade: str('upgrade_model', 'eleven_v4'), upgradeCredits: num('upgrade_credits_per_char', 1), upgradePrice: num('upgrade_usd_per_1k', 0.20) };
}

const usd = (n: number) => '$' + (n < 10 ? n.toFixed(2) : n.toFixed(0));
const int = (n: number) => Math.round(n).toLocaleString('en');
const chars = (n: number) => int(n) + ' characters';
/** "12,345 credits ($2.47)": credits first, they are the real limit. */
const cost = (credits: number, dollars: number) => `${int(credits)} credits (${usd(dollars)})`;
const costOf = (todo: Todo[], m: Rates) => cost(todo.reduce((a, t) => a + creditsOf(t, m), 0), todo.reduce((a, t) => a + dollarsOf(t, m), 0));

/** The Settings page asks this before a voice or model change: what the full re-record would be. */
export async function rerecordWarning(ctx: Ctx, key: string): Promise<string | null> {
  if (!/^narration\.(voice_juniper|model_recorded|model_live)$/.test(key)) return null;
  const [d, m, marks] = await Promise.all([voiceLines(), narrationModels(ctx), attempt(() => ctx.api.voice().marks())]);
  if (!d) return 'This changes Juniper\'s recorded voice: every line will need recording again. Nothing is recorded until you start it on the Voice page.';
  const after = ' Nothing is recorded until you start it on the Voice page, and the game keeps the current recordings until then.';
  if (key === 'narration.voice_juniper') {
    // A new voice: every line, finals at the recorded model's rates and drafts at the live model's.
    const ls = d.lines.filter(inBatch), fin = ls.filter(l => isFinal(l, d.rules, marks ?? {}));
    const fc = fin.reduce((a, l) => a + l.text.length, 0), all = fullRerecord(d.lines), dc = all.chars - fc;
    return `This is a full re-record: ${int(all.lines)} lines, ${chars(all.chars)}, up to ${cost(fc * m.bestCredits + dc * m.fastCredits, fc / 1000 * m.bestPrice + dc / 1000 * m.fastPrice)} at the current rates ` +
      `(your plan has ${int(m.planCredits)} credits a month).` + after;
  }
  // A model: final lines use the recorded model and drafts the live one, so only that group is recorded again.
  const finals = key === 'narration.model_recorded', g = upgradeGroup(d, marks ?? {}, finals);
  return `This re-records the ${finals ? 'final' : 'draft'} lines only: ${int(g.lines)} lines, ${chars(g.chars)}, ` +
    `${int(g.chars)} credits at 1 credit a character, or ${int(g.chars / 2)} at 0.5. Set the model's credits a character and price to match. ` +
    `The ${finals ? 'draft' : 'final'} lines keep their recordings.` + after;
}

/** The final (or draft) lines in this month's batch: what a change of the recorded (or live) model records again. */
export function upgradeGroup(d: { lines: VoiceLine[]; rules: Rules }, marks: Record<string, string>, finals = true) {
  const ls = d.lines.filter(inBatch).filter(l => isFinal(l, d.rules, marks) === finals);
  return { lines: ls.length, chars: ls.reduce((a, l) => a + l.text.length, 0) };
}

export async function voicePage(ctx: Ctx, rerender: () => void): Promise<HTMLElement> {
  const api = ctx.api.voice(), manage = can(ctx.perms, 'assets.manage'), edit = can(ctx.perms, 'content.edit');
  const [d, m, recorded, marks, usage, left, report] = await Promise.all([voiceLines(), narrationModels(ctx), attempt(() => api.recorded()), attempt(() => api.marks()),
    attempt(() => api.usage()), api.credits().catch(() => null), fetch('/voice/report.json').then(r => r.ok ? r.json() : null).catch(() => null)]);
  if (!d) return h('div', {}, card('Voice', empty('This deployment has no voice/lines.json yet: it is written by the next build.')));
  const retired=(key:string)=>/^(?:spy_|near_|p_|poi_.*_spot$|found[12]$|t-(?:6bad2b95|ac3557fc)_|gag-|world-|shout-|dare[-_]|voice[-_]|chest_near_|shiny_|mg_rather_5b$|mg_chicken_|mg_echo_|mg_tune_)/.test(key);
  const p: Plan = await plan(d.lines, m, d.rules, marks ?? {}, recorded ?? []);
  const by = usage?.by_reason ?? {}, cby = usage?.credits_by_reason ?? {};
  const reserve = left?.reserve ?? m.reserve;

  const head = card('Juniper\'s voice',
    m.voice ? h('p', {}, 'ElevenLabs voice ', h('code', {}, m.voice), '. Final lines: ', h('code', {}, m.best), ` (${m.bestCredits} credit a character, ${usd(m.bestPrice)} per 1,000). Drafts: `,
      h('code', {}, m.fast), ` (${m.fastCredits} credit a character, ${usd(m.fastPrice)} per 1,000).`)
      : h('p', { class: 'bad' }, 'Juniper has no ElevenLabs voice ID yet: set narration.voice_juniper in Settings.'),
    h('p', { class: 'muted' }, 'Changing the voice records every line again; changing a model records only its group (final or draft lines). You\'ll see the total first; nothing re-records on its own.'));

  // ElevenLabs' credits left: the real limit. Recording stops while the reserve is left; live answers stop at none.
  const credits = card('Credits this month', left
    ? h('div', {}, h('div', { class: 'stats', id: 'credits' },
        stat('Credits left', int(left.remaining), `of ${int(left.limit)}${left.resets_at ? ', renews ' + new Date(left.resets_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}`),
        stat('Used', int(left.used)), stat('Kept for live answers', int(reserve), 'recording stops here'),
        stat('Free to record', int(Math.max(0, left.remaining - reserve)))),
        h('p', { class: 'muted small' }, left.source === 'elevenlabs' ? 'From ElevenLabs.'
          : 'Groo\'s estimate (what it recorded and answered this month): ElevenLabs didn\'t give the count to this key.'),
        left.remaining <= 0 ? h('p', { class: 'bad' }, 'No credits left: live answers play Juniper\'s recorded "can\'t answer that one right now" line until the month renews.') : h('span'))
    : empty('Could not read the credits left.'));

  const month = card('Recorded this month', h('div', { class: 'stats' },
    stat('Characters', int(usage?.chars ?? 0), usage?.month), stat('Credits', int(usage?.credits ?? 0)),
    stat('New lines', int(by.new ?? 0), `${int(cby.new ?? 0)} credits`), stat('Edited lines', int(by.edited ?? 0), `${int(cby.edited ?? 0)} credits`),
    stat('Final upgrades', int(by.final ?? 0), `${int(cby.final ?? 0)} credits`),
    stat('New voice or model', int(by.revoice ?? 0), `${int(cby.revoice ?? 0)} credits`), stat('Landmarks', int(by.landmark ?? 0), `${int(cby.landmark ?? 0)} credits`)),
    h('p', { class: 'muted small' }, 'Characters recorded; credits beside them.'));

  // The lines said around each one in the game's own order (never a name), so ElevenLabs keeps the tone even.
  const order = d.lines.filter(l => l.kind !== 'name'), at = new Map(order.map((l, i) => [l.key, i]));
  const around = (t: Todo) => { const i = at.get(t.key); if (t.kind === 'name' || i == null) return {};
    return { previous: order[i - 1]?.text, next: order[i + 1]?.text }; };
  // The recording run, shared by this month's plan and the free choice below.
  // A reviewed script only qualifies if the exact words are still current.
  const family=Object.entries(familyScripts).flatMap(([key,hash])=>
    p.todo.filter(t=>t.kind==='line'&&t.key===key&&t.text_hash===hash));
  const categories=p.todo.filter(t=>t.kind==='line'&&t.key.startsWith('mg_category_'));
  const categoryCost=categories.reduce((sum,t)=>sum+Math.ceil(creditsOf(t,m)),0);
  const estimate=family.reduce((sum,t)=>sum+Math.ceil(creditsOf(t,m)),0);
  // Separate the sample check from the rest. Only the exact reviewed scripts qualify.
  const sampleKeys=new Set(['mg_extra_897a903a','mg_bingo_tip4','mg_extra_024783b4']);
  const discoveries=Object.entries(discoveryScripts).flatMap(([key,hash])=>
    p.todo.filter(t=>t.kind==='line'&&t.key===key&&t.text_hash===hash));
  const previews=discoveries.filter(t=>sampleKeys.has(t.key));
  const selection=previews.length?previews:discoveries;
  const discoveryCost=selection.reduce((sum,t)=>sum+Math.ceil(creditsOf(t,m)),0);
  const crew=Object.entries(crewScripts).flatMap(([key,text])=>
    p.todo.filter(t=>t.kind==='line'&&t.key===key&&t.text===text&&t.reason!=='revoice'));
  const crewCost=crew.reduce((sum,t)=>sum+Math.ceil(creditsOf(t,m)),0);
  const progress = h('div', { class: 'progress' });
  let stop = false, busy = false;
  const run = async (t: Todo[]) => {
    if (busy) return;
    const limited=t===family||t===categories||t===selection||t===crew;
    stop = false; busy = true;
    const halt = h('button', { class: 'quiet small', onclick: () => { stop = true; } }, 'Stop');
    let done = 0, spent = 0, failed = 0;
    const issues:string[]=[];
    const bar = h('progress', { max: String(t.length), value: '0' });
    const note = h('span', { class: 'muted' });
    progress.replaceChildren(bar, note, halt);
    for (let i = 0; i < t.length && !stop;) {
      const chunk: Todo[] = []; let c = 0;
      while (i < t.length && chunk.length < (limited?8:20) && c + t[i].text.length <= 5000) { c += t[i].text.length; chunk.push(t[i++]); }
      if (!chunk.length) chunk.push(t[i++]);   // a line over 5,000 characters is refused by the server, and listed as failed
      try {
        const res = await api.record(chunk.map(x => ({ key: lineKey(x), text: x.text, final: x.final, ...(limited?{}:around(x)) })));
        if(limited && (res.length!==chunk.length || res.some(r=>r.status==='failed'))){
          stop=true;
          for(const r of res)if(r.status==='failed'){
            const why=/^(elevenlabs|upload|admin_voice_clip_add) [0-9]{3}$/.test(r.error??'')?r.error:'check before retrying';
            issues.push(r.key+' · '+why);
          }
        }
        for (const r of res) { if (r.status === 'failed') failed++; else if (r.status === 'recorded') spent += creditsOf(chunk.find(x => lineKey(x) === r.key) ?? { text: '', final: false }, m); }
      } catch (e: any) { stop = true; toast(e?.message ?? String(e), true); break; }   // the server refuses past the reserve: stop there
      done += chunk.length; bar.value = done;
      note.textContent = ` ${int(done)} of ${int(t.length)} lines, ${int(spent)} credits used${failed ? `, ${failed} failed` : ''}`;
    }
    halt.remove(); busy = false;
    if(issues.length)progress.append(h('p',{class:'warn'},issues.join(', ')));
    progress.append(h('p', {}, stop ? 'Stopped. ' : 'Done. ', 'The game uses the new recordings after its next build. ',
      can(ctx.perms, 'content.publish') ? h('button', { class: 'quiet small', onclick: async () => { if (await api.rebuild()) toast('Rebuilding the game'); else toast('The rebuild did not start', true); } }, 'Rebuild the game now') : null,
      h('button', { class: 'quiet small', onclick: rerender }, 'Refresh')));
  };
  const confirm = (t: Todo[], title: string, extra?: Node) => {
    const n = t.reduce((a, x) => a + x.text.length, 0), big = n > CONFIRM_OVER, revoice = t.filter(x => x.reason === 'revoice').length;
    modal(big ? 'OK this batch?' : title, h('div', {},
      h('p', {}, `${int(t.length)} lines, ${chars(n)}: ${costOf(t, m)}.`),
      left ? (() => {
        const need = t.reduce((a, x) => a + creditsOf(x, m), 0), free = Math.max(0, left.remaining - reserve);
        return need <= free ? h('p', {}, `Credits left now: ${int(left.remaining)}. After this: about ${int(left.remaining - need)}.`)
          : h('p', { class: 'warn' }, `Only ${int(free)} credits are free to record this month (${int(left.remaining)} left, ${int(reserve)} kept for live answers). Recording stops there; the rest waits. "This month's plan" picks what to record first.`);
      })() : h('span'),
      revoice ? h('p', { class: 'bad' }, `${int(revoice)} of them are a re-record after a voice or model change.`) : h('span'),
      big ? h('p', { class: 'warn' }, `This is over ${CONFIRM_OVER.toLocaleString('en')} characters.`) : h('span'),
      extra ?? h('span'),
      h('p', { class: 'muted' }, 'Recorded with ElevenLabs by the server, a few lines at a time. You can stop at any point; what is recorded stays.')),
      [{ label: 'Cancel' }, { label: big ? `OK: record ${chars(n)}` : 'Record', primary: true, run: () => { void run(t); } }]);
  };

  // A deliberately small, explicit subset of the normal recording queue. Testing playback
  // reads the actual deployed files, with no tester pass or live synthesis.
  const samples = [
    { key: 'w_first1', label: 'Welcome' },
    { key: 't-bdb59f23_q', label: 'Cow question' },
    { key: 'star_won', label: 'Star reward' },
  ];
  const pilot = samples.flatMap(({ key }) => p.todo.filter(l => l.kind === 'line' && l.key === key));
  // Include only the scripted pilot lines. Never substitute the whole recording queue.
  const followUp = new Set([
    'w_first2', 'w_howto1', 'w_howto2', 'intro', 'found1', 'found2', 'p_bridge',
    't-bdb59f23_a', 't-48f3f39b_q', 't-48f3f39b_a', 't-acb1e73e_q', 't-acb1e73e_a',
    't-27ed58af_q', 't-27ed58af_a', 'v_right1', 'v_right2', 'v_close', 'v_again',
    'heard1', 'heard2', 'time1', 'time2', 'spy_bridge1', 'spy_bridge2', 'spy_bridge3',
    'poi_bridge_spot', 'poi_bridge_fact',
  ]);
  const nextLines = p.todo.filter(l => l.kind === 'line' && !retired(l.key) && followUp.has(l.key));
  const samplesReady = !pilot.length && samples.every(s => d.lines.some(l => l.key === s.key && l.kind === 'line'));
  const batch = samplesReady ? nextLines : pilot;
  const pilotWords = samples.map(({ key, label }) => {
    const line = d.lines.find(l => l.kind === 'line' && l.key === key);
    return h('p', {}, h('strong', {}, label + ' · '), line?.text ?? 'Missing from the script');
  });
  const playback = h('div', { id: 'pilot-result', role: 'status' });
  const check = h('button', { class: 'quiet', id: 'pilot-play', onclick: async () => {
    check.disabled = true;
    playback.replaceChildren();
    let ctx: AudioContext | undefined;
    try {
      ctx = new AudioContext();
      await ctx.resume();
      const player = clipPlayer(ctx, ctx.destination);
      const format = await fetch('/audio/format.json', { cache: 'no-store' });
      if (!format.ok) throw new Error();
      const { ext } = await format.json();
      if (ext !== 'mp3' && ext !== 'wav') throw new Error();
      for (const { key, label } of samples) {
        const row = h('p', {}, label + ' · Checking…');
        playback.append(row);
        try {
          const res = await fetch('/audio/' + key + '.' + ext, { cache: 'no-store' });
          if (!res.ok) { row.textContent = label + ' · HTTP ' + res.status; continue; }
          const audio = await ctx.decodeAudioData(await res.arrayBuffer());
          if (!audio.getChannelData(0).some(x => Math.abs(x) > 0.001)) {
            row.textContent = label + ' · Silent file';
            continue;
          }
          await player.play(audio);
          row.textContent = label + ' · Played';
        } catch { row.textContent = label + ' · Could not load or play'; }
      }
    } catch { playback.textContent = 'Check browser audio access and the deployed audio format file.'; }
    finally { check.disabled = false; if (ctx) void ctx.close(); }
  } }, 'Play deployed samples');
  const sampleCard = card('Voice check', ...pilotWords,
    h('p', { class: 'muted small' }, 'Playback uses this build’s files and spends no credits. After recording, rebuild to hear the new files here.'),
    h('div', { class: 'toolbar' }, check, manage && batch.length && recorded && marks && m.voice
      ? h('button', { class: 'quiet', id: 'pilot-record', onclick: () => confirm(batch, samplesReady ? 'Record the remaining pilot lines?' : 'Record only these samples?',
          h('div', {}, ...batch.map(l => h('p', {}, l.text)))) }, (samplesReady ? 'Review remaining pilot lines (' : 'Review samples (') + batch.length + ')')
      : null), playback);

  const categoryCard=card('Category announcements',
    h('p',{id:'category-cost'},categories.length+' lines waiting · up to '+int(categoryCost)+' estimated credits at current Studio rates'),
    h('details',{},h('summary',{},'Read the categories'),...categories.map(t=>h('p',{},t.text))),
    manage && left && marks && recorded && categories.length && m.voice
      ? h('button',{class:'quiet',id:'review-categories',disabled:left.remaining-categoryCost<reserve,
          onclick:()=>confirm(categories,'Record category announcements?',h('p',{},'Only the category titles listed here will be recorded.'))},'Review category cost')
      : null);
  const savedDiscoveries=Object.entries(discoveryScripts).flatMap(([key,hash])=>{
    const line=d.lines.find(l=>l.kind==='line'&&l.key===key);
    const model=line&&isFinal(line,d.rules,marks??{})?m.best:m.fast;
    const clip=recorded?.find(r=>r.line_key===key&&r.text_hash===hash&&r.voice_id===m.voice&&r.model===model);
    return clip&&line&&!discoveries.some(t=>t.key===key)?[h('div',{},h('p',{},line.text),
      h('audio',{controls:true,preload:'none',src:api.clipUrl(clip.hash),'aria-label':key}))]:[];
  });
  const discoveryCard=card('Groo’s Earth discoveries',
    h('p',{},'72 trivia follow-ups and seven Bingo tips. Check the piano, truck and tractor samples before continuing. Refresh after each batch.'),
    savedDiscoveries.length?h('details',{},h('summary',{},'Listen to saved discoveries ('+savedDiscoveries.length+')'),...savedDiscoveries):null,
    h('p',{},selection.length+' lines selected · up to '+int(discoveryCost)+' estimated credits at current Studio rates'),
    h('details',{},h('summary',{},'Read selected lines'),...selection.map(t=>h('p',{},t.key+' · '+t.text))),
    manage && left && marks && recorded && selection.length && m.voice
      ? h('button',{class:'quiet',id:'review-discoveries',disabled:left.remaining-discoveryCost<reserve||discoveryCost>3500||selection.some(t=>creditsOf(t,m)>t.text.length*0.5),
          onclick:()=>confirm(selection,previews.length?'Record discovery samples?':'Record remaining discoveries?',
            h('div',{},...selection.map(t=>h('p',{},t.key+' · '+t.text))))},
          previews.length?'Review discovery samples':'Review remaining discoveries')
      : null);
  const crewCard=card('Crew voices',
    h('p',{},'Bridge, tunnel and skyline introductions plus replies to family explanations and votes. Only missing, matching scripts qualify.'),
    h('p',{},crew.length+' selected · up to '+int(crewCost)+' estimated credits'),
    manage && left && marks && recorded && crew.length && m.voice
      ? h('button',{class:'quiet',id:'review-crew',disabled:left.remaining-crewCost<reserve||crewCost>900||crew.some(t=>creditsOf(t,m)>t.text.length*0.5),
          onclick:()=>confirm(crew,'Record crew voices?',h('div',{},...crew.map(t=>h('p',{},t.key+' · '+t.text))))},
          'Review crew voices')
      : null);
  const rideCard=card('Family ride shortlist',
    h('p',{},'True or False, family conversations and trivia with a payoff. Completed clips and changed scripts are excluded.'),
    h('p',{id:'family-cost'},family.length+' lines waiting · up to '+int(estimate)+' estimated credits at current Studio rates'),
    h('details',{},h('summary',{},'Read the scripts'),...family.map(t=>h('p',{},t.key+' · '+t.text))),
    manage && left && marks && recorded && family.length && m.voice
      ? h('button',{class:'quiet',id:'review-family',disabled:left.remaining-estimate<reserve,
          onclick:()=>confirm(family,'Record the family ride shortlist?',h('p',{},'Only the reviewed lines above are included.'))},'Review recording cost')
      : null);

  // This month's plan, in the owner's order, within the credits free to record.
  const mp = monthPlan(p.todo.filter(t=>!retired(t.key)), left?.remaining ?? m.planCredits, reserve, m);
  const planCard = card('This month\'s plan',
    p.todo.length ? h('div', {},
      h('p', { class: 'muted' }, `In order: every final line; then drafts for questions, answers, would-you-rathers and mini-games, the ones the game plays most first; then landmarks near home if credits remain. Recording stops while ${int(reserve)} credits are left for live answers.`),
      table([
        { label: 'Step', cell: (s: MonthRow) => `${s.step}. ${s.what}` },
        { label: 'Waiting', cell: s => `${int(s.lines)} lines, ${cost(s.credits, s.dollars)}` },
        { label: 'This month', cell: s => s.step === 4 ? '—' : `${int(s.nowLines)} lines, ${int(s.nowCredits)} credits` },
        { label: 'Then', cell: s => s.step === 3 ? (s.lines > s.nowLines ? `${int(s.lines - s.nowLines)} on first approach` : '—') : s.lines > s.nowLines ? `${int(s.lines - s.nowLines)} next month` : '—' },
      ], mp.steps.filter(s => s.lines)),
      h('p', { id: 'monthplan' }, `This month: ${int(mp.now.length)} lines, ${costOf(mp.now, m)}. Waiting for next month: ${int(mp.later.filter(t => t.kind !== 'landmark').length)} lines, ${costOf(mp.later.filter(t => t.kind !== 'landmark'), m)}.`),
      manage && mp.now.length ? h('button', { class: 'primary', id: 'record-month', disabled: !m.voice, onclick: () => confirm(mp.now, 'Record this month\'s plan?') }, 'Record this month\'s plan') : null,
      mp.later.length ? h('details', {}, h('summary', {}, `What's left (${int(mp.later.length)} lines)`),
        h('p', { class: 'small' }, mp.later.slice(0, 300).map(t => lineKey(t)).join(', ') + (mp.later.length > 300 ? ' …' : ''))) : null)
    : empty(`Every line is recorded in the current voice and models (${int(p.done)} lines).`),
    progress);

  // Upgrading only the final lines later (owner, December 2026): drafts stay as they are.
  const up = upgradeGroup(d, marks ?? {}), drafts = upgradeGroup(d, marks ?? {}, false);
  const upCredits = up.chars * m.upgradeCredits, usable = Math.max(1, m.planCredits - reserve);
  const upgradeCard = card(`Upgrade the final lines to ${m.upgrade}`, m.best === m.upgrade
    ? empty(`Final lines already use ${m.upgrade}.`)
    : h('div', { id: 'upgrade' },
      h('div', { class: 'stats' }, stat('Final lines', int(up.lines)), stat('Characters', int(up.chars)),
        stat('Credits', int(upCredits), `${usd(up.chars / 1000 * m.upgradePrice)} · ${m.upgradeCredits} a character`),
        stat('Share of a month', Math.round(upCredits / usable * 100) + '%', `of ${int(usable)} free to record`)),
      h('p', {}, `Only the final lines are recorded again; the ${int(drafts.lines)} draft lines keep their ${m.fast} recordings.`),
      h('p', { class: 'muted small' }, `To upgrade: in Settings set narration.model_recorded to ${m.upgrade}, narration.recorded_credits_per_char to ${m.upgradeCredits} and narration.recorded_usd_per_1k to ${m.upgradePrice.toFixed(2)}; the final lines then wait here to be recorded. ` +
        `Final lines recorded with ${m.best} first are recorded twice: ${int(up.chars * m.bestCredits)} credits now, then the upgrade.`)));

  // Or pick a group by hand.
  const which = h('select', { 'aria-label': 'Which lines' }, h('option', { value: 'all' }, 'Everything waiting'), h('option', { value: 'final' }, 'Final lines only'), h('option', { value: 'draft' }, 'Drafts only'));
  const summary = h('div', {});
  const picked = () => p.todo.filter(t=>!retired(t.key)).filter(t => which.value === 'all' || (which.value === 'final') === t.final);
  const go = h('button', { class: 'quiet', id: 'record-go', onclick: () => confirm(picked(), 'Record these lines?') }, 'Record');
  const show = () => {
    const t = picked(), n = t.reduce((a, x) => a + x.text.length, 0);
    const r = (k: string) => t.filter(x => x.reason === k);
    summary.replaceChildren(
      h('div', { class: 'stats' }, stat('Lines', int(t.length)), stat('Characters', int(n)), stat('Credits', int(t.reduce((a, x) => a + creditsOf(x, m), 0)), usd(t.reduce((a, x) => a + dollarsOf(x, m), 0))),
        stat('New', int(r('new').length), 'lines'), stat('Edited', int(r('edited').length), 'lines'), stat('Final upgrades', int(r('final').length), 'lines')),
      r('revoice').length ? h('p', { class: 'bad' }, `${int(r('revoice').length)} lines are here because the voice or a model changed: that is a full re-record.`) : h('span'),
      n > CONFIRM_OVER ? h('p', { class: 'warn' }, `Over ${CONFIRM_OVER.toLocaleString('en')} characters: you'll be asked to OK the count and cost first.`) : h('span'));
    go.disabled = !t.length || !m.voice;
  };
  which.onchange = show;
  show();
  const pending = card('Waiting to record',
    p.todo.length ? summary : empty(`Every line is recorded (${int(p.done)} lines).`),
    p.todo.length && manage ? h('div', { class: 'toolbar' }, which, go) : !manage ? h('p', { class: 'muted' }, 'Recording needs the assets.manage permission.') : null,
    h('p', { class: 'muted small' }, 'Landmarks far from home are recorded the first time a trip comes near them, not here.'));

  const build = card('In the game now (this build)', report && report.cloud !== undefined
    ? h('div', {}, h('div', { class: 'stats' }, stat('ElevenLabs voice', report.cloud), stat('Earlier ElevenLabs voice', report.old_voice),
          stat('Unrecorded', report.unrecorded ?? report.piper, 'live on the tester car, skipped elsewhere'), report.piper ? stat('Piper (desk build)', report.piper) : null),
        report.old_voice_keys?.length ? h('details', {}, h('summary', {}, 'Lines in an earlier ElevenLabs voice'), h('p', { class: 'small' }, report.old_voice_keys.join(', '))) : null,
        (report.unrecorded_keys ?? report.piper_keys)?.length ? h('details', {}, h('summary', {}, 'Unrecorded lines (first 100)'), h('p', { class: 'small' }, (report.unrecorded_keys ?? report.piper_keys).join(', '))) : null,
        report.note ? h('p', { class: 'muted small' }, report.note) : null)
    : empty(report?.note || 'This build did not read the cloud recordings.'));

  // Still unrecorded, from the recordings now (not this build): no ElevenLabs recording in Juniper's current voice
  // for the line's exact words. Those lines never play in the old voice: live on the tester car, or skipped.
  const mine = new Map<string, Recorded[]>();
  for (const r of recorded ?? []) if (r.voice_id === m.voice) (mine.get(r.line_key) ?? mine.set(r.line_key, []).get(r.line_key)!).push(r);
  let unrecorded = 0;
  for (const l of d.lines) { const th = await sha256(l.text); if (!(mine.get(lineKey(l)) ?? []).some(r => r.text_hash === th)) unrecorded++; }
  const unrecCard = card('Still unrecorded', h('div', { id: 'unrecorded' }, h('div', { class: 'stats' },
      stat('Unrecorded lines', int(unrecorded), `of ${int(d.lines.length)}`), stat('Recorded', int(d.lines.length - unrecorded))),
    h('p', { class: 'muted small' }, 'A line with no ElevenLabs recording in Juniper\'s voice never plays in the old voice. On your tester car the fast model says it live once and the car keeps it; everywhere else it is skipped. Names are never said live.')));

  // Listen through: 20 random recorded lines in a row, made even and crossfaded exactly as the game plays them.
  const now = (recorded ?? []).filter(r => r.voice_id === m.voice), words = new Map(d.lines.map(l => [lineKey(l), l.text]));
  const nowPlaying = h('p', { class: 'small', id: 'listen-now', 'aria-live': 'polite' });
  let listening: { stop(): void } | null = null;
  const listen = h('button', { class: 'quiet', id: 'listen-through', disabled: !now.length, onclick: async () => {
    if (listening) { listening.stop(); return; }
    const pick = now.slice().sort(() => Math.random() - 0.5).slice(0, 20);
    const ac = new AudioContext(), pl = clipPlayer(ac, ac.destination);
    let played = 0, stopped = false;
    listening = { stop: () => { stopped = true; pl.stop(); } };
    listen.textContent = 'Stop';
    try {
      for (let i = 0; i < pick.length && !stopped; i++) {
        const r = pick[i];
        nowPlaying.textContent = `${i + 1} of ${pick.length}: ${r.line_key} (${r.model}): ${words.get(r.line_key) ?? ''}`;
        try {
          const res = await fetch(api.clipUrl(r.hash));
          if (!res.ok || stopped) continue;
          const audio = await res.arrayBuffer();
          if (stopped) break;
          await pl.play(audio); played++;
        } catch { /* a missing file: the next one */ }
      }
      if (!stopped) nowPlaying.textContent = `Played ${played} lines.${played < pick.length ? ' Failed to play ' + (pick.length - played) + '.' : ''}`;
    } finally { listening = null; listen.textContent = 'Listen through'; void ac.close(); }
  } }, 'Listen through');
  const listenCard = card('Listen through', h('p', { class: 'muted' }, `Plays ${Math.min(20, now.length) || 20} random recorded lines in a row, with the same loudness, trimming and crossfade as the game.`),
    now.length ? h('div', {}, listen, nowPlaying) : empty('Nothing is recorded in Juniper\'s voice yet.'));

  // Every line, searchable, each with its status and its own Mark final / Mark draft.
  const search = h('input', { type: 'search', id: 'voicesearch', placeholder: 'Find a line by id or words', 'aria-label': 'Find a line' });
  const list = h('div', {});
  const waiting = new Map(p.todo.map(t => [lineKey(t), t]));
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = d.lines.filter(l => !q || l.key.toLowerCase().includes(q) || l.text.toLowerCase().includes(q)).slice(0, 50);
    list.replaceChildren(table([
      { label: 'Line', cell: (l: VoiceLine) => h('code', {}, lineKey(l)) },
      { label: 'Juniper says', cell: l => l.text },
      { label: 'Status', cell: l => isFinal(l, d.rules, marks ?? {}) ? 'Final' : 'Draft' },
      { label: 'Recording', cell: l => waiting.has(lineKey(l)) ? `Waiting (${waiting.get(lineKey(l))!.reason}, ${int(creditsOf(waiting.get(lineKey(l))!, m))} credits)` : l.kind === 'landmark' && !l.near ? 'On first approach' : 'Recorded' },
      { label: '', cell: l => edit ? h('button', { class: 'quiet small', onclick: async () => {
        const to = isFinal(l, d.rules, marks ?? {}) ? 'draft' : 'final';
        if (await succeeded(() => api.mark([lineKey(l)], to), to === 'final' ? 'Marked final: the best-model recording is waiting' : 'Marked draft')) rerender();
      } }, isFinal(l, d.rules, marks ?? {}) ? 'Mark draft' : 'Mark final') : null },
    ], rows));
  };
  search.oninput = draw;
  draw();
  const lines = card('Lines', h('p', { class: 'muted' }, `${int(d.lines.length)} lines and names. Final lines use the best model; drafts the fast one. Marking a line final queues its best-model recording.`), search, list);

  return h('div', {}, head, credits, crewCard, discoveryCard, sampleCard, rideCard, categoryCard, unrecCard, listenCard, planCard, upgradeCard, month, pending, build, lines);
}
type MonthRow = ReturnType<typeof monthPlan>['steps'][number];

/** The Library's bulk Mark final / Mark draft: every recorded line of the chosen items (an item's lines are its id, or its id + "_..."). */
export async function linesOf(ids: string[]): Promise<string[]> {
  const d = await voiceLines();
  if (!d) return [];
  const want = new Set(ids);
  return d.lines.filter(l => want.has(l.key) || ids.some(id => l.key.startsWith(id + '_'))).map(l => lineKey(l));
}
