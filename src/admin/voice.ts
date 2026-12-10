// Studio: Voice (owner's decision, December 2026). Juniper's recorded lines with ElevenLabs, cheap to redo while
// content changes daily.
//
// - Every line is a draft (fast model) or final (best model), in Juniper's voice. content/recording.json says which
//   start final; Mark final / Mark draft (here per line, and in the Library in bulk) overrides it.
// - A recording is filed by exact text + voice + model, so only new, edited or upgraded lines are ever waiting.
// - Nothing records on its own. Recording is a paid request made by the server (api/record) with this staff member's
//   session; this page never holds a key. A batch over 20,000 characters needs the owner's explicit OK first, and a
//   change of voice or model (a full re-record) is announced with its total cost before anything is recorded.
// - The game picks the recordings up at its next build (tools/voice_clips.py); Piper speaks what is not recorded yet.
import type { SupabaseClient } from '@supabase/supabase-js';
import { can } from './api';
import type { Ctx } from './catalog';
import { attempt, card, empty, h, modal, stat, succeeded, table, toast } from './ui';
import { plan, isFinal, lineKey, fullRerecord, CONFIRM_OVER, type VoiceLine, type Recorded, type Rules, type Models, type Plan, type Todo } from '../voice/plan';

export interface VoiceUsage { month: string; chars: number; clips: number; by_reason: Record<string, number> }
export interface RecordResult { key: string; status: 'recorded' | 'cached' | 'failed'; reason?: string; chars: number; error?: string }
export interface VoiceApi {
  recorded(): Promise<Recorded[]>;
  marks(): Promise<Record<string, string>>;
  mark(keys: string[], status: 'draft' | 'final'): Promise<number>;
  usage(): Promise<VoiceUsage>;
  /** Up to 20 lines (5,000 characters) a call: api/record records them with ElevenLabs and files them. */
  record(lines: { key: string; text: string; final: boolean }[]): Promise<RecordResult[]>;
  /** Asks api/publish-hook to rebuild the game, so it picks up the new recordings. */
  rebuild(): Promise<boolean>;
}

const check = <T>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };

export function liveVoice(sb: SupabaseClient): VoiceApi {
  const token = async () => (await sb.auth.getSession()).data.session?.access_token ?? '';
  return {
    async recorded() { return check(await sb.rpc('voice_recorded')) as Recorded[]; },
    async marks() { return check(await sb.rpc('voice_line_statuses')) as Record<string, string>; },
    async mark(keys, status) { return check(await sb.rpc('admin_voice_mark', { p_keys: keys, p_status: status })) as number; },
    async usage() { return check(await sb.rpc('admin_voice_usage')) as VoiceUsage; },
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
  };
}

/** The demo: nothing leaves the page; a recording is a row in memory. */
export function demoVoice(): VoiceApi {
  const rec: Recorded[] = [], marks: Record<string, string> = {}, used: Record<string, number> = {};
  return {
    async recorded() { return rec.slice(); },
    async marks() { return { ...marks }; },
    async mark(keys, status) { for (const k of keys) marks[k] = status; return keys.length; },
    async usage() { return { month: new Date().toISOString().slice(0, 7), chars: Object.values(used).reduce((a, b) => a + b, 0), clips: rec.length, by_reason: { ...used } }; },
    async record(lines) {
      const { sha256 } = await import('../voice/plan');
      return Promise.all(lines.map(async l => {
        const voice = 'DemoVoice1234', model = l.final ? 'eleven_v3' : 'eleven_flash_v2_5';
        const text_hash = await sha256(l.text), hash = await sha256(`${l.text}|${voice}|${model}`);
        const past = rec.filter(r => r.line_key === l.key);
        const reason = l.key.startsWith('lm_') ? 'landmark' : !past.length ? 'new' : !past.some(r => r.text_hash === text_hash) ? 'edited' : 'final';
        rec.push({ hash, line_key: l.key, text_hash, voice_id: voice, model });
        used[reason] = (used[reason] ?? 0) + l.text.length;
        return { key: l.key, status: 'recorded' as const, reason, chars: l.text.length };
      }));
    },
    async rebuild() { return true; },
  };
}

export interface VoiceData { lines: VoiceLine[]; rules: Rules }
let linesCache: Promise<VoiceData | null> | null = null;
/** The lines this deployment records (voice/lines.json, written by the build). */
export function voiceLines(): Promise<VoiceData | null> {
  return linesCache ??= fetch('/voice/lines.json').then(r => r.ok ? r.json() : null).catch(() => null);
}

/** The narration settings as the Studio's Configuration holds them. */
export async function narrationModels(ctx: Ctx): Promise<Models & { bestPrice: number; fastPrice: number }> {
  const cfg = await attempt(() => ctx.api.config()) ?? [];
  const v = (k: string) => cfg.find(c => c.key === 'narration.' + k)?.value;
  const str = (k: string, d: string) => typeof v(k) === 'string' && v(k) ? v(k) as string : d;
  const num = (k: string, d: number) => typeof v(k) === 'number' ? v(k) as number : d;
  return { voice: str('voice_juniper', ''), best: str('model_recorded', 'eleven_v3'), fast: str('model_live', 'eleven_flash_v2_5'),
    bestPrice: num('recorded_usd_per_1k', 0.10), fastPrice: num('live_usd_per_1k', 0.05) };
}

const usd = (n: number) => '$' + (n < 10 ? n.toFixed(2) : n.toFixed(0));
const chars = (n: number) => n.toLocaleString('en') + ' characters';
const cost = (todo: Todo[], m: { bestPrice: number; fastPrice: number }) => todo.reduce((a, t) => a + t.text.length / 1000 * (t.final ? m.bestPrice : m.fastPrice), 0);

/** The Settings page asks this before a voice or model change: what the full re-record would be. */
export async function rerecordWarning(ctx: Ctx, key: string): Promise<string | null> {
  if (!/^narration\.(voice_juniper|model_recorded|model_live)$/.test(key)) return null;
  const d = await voiceLines(), m = await narrationModels(ctx);
  if (!d) return 'This changes Juniper\'s recorded voice: every line will need recording again. Nothing is recorded until you start it on the Voice page.';
  const all = fullRerecord(d.lines), price = key === 'narration.model_live' ? m.fastPrice : m.bestPrice;
  return `This is a full re-record: ${all.lines.toLocaleString('en')} lines, ${chars(all.chars)}, about ${usd(all.chars / 1000 * price)} at the current price. ` +
    'Nothing is recorded until you start it on the Voice page, and the game keeps the current recordings until then.';
}

export async function voicePage(ctx: Ctx, rerender: () => void): Promise<HTMLElement> {
  const api = ctx.api.voice(), manage = can(ctx.perms, 'assets.manage'), edit = can(ctx.perms, 'content.edit');
  const [d, m, recorded, marks, usage, report] = await Promise.all([voiceLines(), narrationModels(ctx), attempt(() => api.recorded()), attempt(() => api.marks()),
    attempt(() => api.usage()), fetch('/voice/report.json').then(r => r.ok ? r.json() : null).catch(() => null)]);
  if (!d) return h('div', {}, card('Voice', empty('This deployment has no voice/lines.json yet: it is written by the next build.')));
  const p: Plan = await plan(d.lines, m, d.rules, marks ?? {}, recorded ?? []);
  const by = usage?.by_reason ?? {};

  const head = card('Juniper\'s voice',
    m.voice ? h('p', {}, 'ElevenLabs voice ', h('code', {}, m.voice), '. Final lines: ', h('code', {}, m.best), ` (${usd(m.bestPrice)} per 1,000 characters). Drafts: `, h('code', {}, m.fast), ` (${usd(m.fastPrice)} per 1,000).`)
      : h('p', { class: 'bad' }, 'Juniper has no ElevenLabs voice ID yet: set narration.voice_juniper in Settings.'),
    h('p', { class: 'muted' }, 'Changing the voice or a model means recording every line again. You\'ll see the total cost first; nothing re-records on its own.'));

  const month = card('Recorded this month', h('div', { class: 'stats' },
    stat('Characters', (usage?.chars ?? 0).toLocaleString('en'), usage?.month),
    stat('New lines', (by.new ?? 0).toLocaleString('en')), stat('Edited lines', (by.edited ?? 0).toLocaleString('en')),
    stat('Final upgrades', (by.final ?? 0).toLocaleString('en')),
    stat('New voice or model', (by.revoice ?? 0).toLocaleString('en')), stat('Landmarks', (by.landmark ?? 0).toLocaleString('en'))),
    h('p', { class: 'muted small' }, 'ElevenLabs Starter is 30,000 credits a month. The best model may use more than one credit a character: check the model list in the Hey Groo tester.'));

  // What would be recorded now.
  const which = h('select', { 'aria-label': 'Which lines' }, h('option', { value: 'all' }, 'Everything waiting'), h('option', { value: 'final' }, 'Final lines only'), h('option', { value: 'draft' }, 'Drafts only'));
  const summary = h('div', {}), progress = h('div', { class: 'progress' });
  const picked = () => p.todo.filter(t => which.value === 'all' || (which.value === 'final') === t.final);
  const show = () => {
    const t = picked(), n = t.reduce((a, x) => a + x.text.length, 0);
    const r = (k: string) => t.filter(x => x.reason === k).reduce((a, x) => a + x.text.length, 0);
    summary.replaceChildren(
      h('div', { class: 'stats' }, stat('Lines', t.length.toLocaleString('en')), stat('Characters', n.toLocaleString('en')), stat('About', usd(cost(t, m))),
        stat('New', r('new').toLocaleString('en')), stat('Edited', r('edited').toLocaleString('en')), stat('Final upgrades', r('final').toLocaleString('en'))),
      r('revoice') ? h('p', { class: 'bad' }, `${chars(r('revoice'))} are here because the voice or a model changed: that is a full re-record.`) : h('span'),
      n > CONFIRM_OVER ? h('p', { class: 'warn' }, `Over ${CONFIRM_OVER.toLocaleString('en')} characters: you'll be asked to OK the count and cost first.`) : h('span'));
    go.disabled = !t.length || !m.voice;
  };
  const go = h('button', { class: 'primary', id: 'record-go', onclick: () => {
    const t = picked(), n = t.reduce((a, x) => a + x.text.length, 0), revoice = t.filter(x => x.reason === 'revoice').length;
    const big = n > CONFIRM_OVER;
    modal(big ? 'OK this batch?' : 'Record these lines?', h('div', {},
      h('p', {}, `${t.length.toLocaleString('en')} lines, ${chars(n)}, about ${usd(cost(t, m))}.`),
      revoice ? h('p', { class: 'bad' }, `${revoice.toLocaleString('en')} of them are a re-record after a voice or model change.`) : h('span'),
      big ? h('p', { class: 'warn' }, `This is over ${CONFIRM_OVER.toLocaleString('en')} characters.`) : h('span'),
      h('p', { class: 'muted' }, 'Recorded with ElevenLabs by the server, a few lines at a time. You can stop at any point; what is recorded stays.')),
      [{ label: 'Cancel' }, { label: big ? `OK: record ${chars(n)}` : 'Record', primary: true, run: () => { void run(t); } }]);
  } }, 'Record');
  let stop = false;
  const run = async (t: Todo[]) => {
    stop = false; go.disabled = true;
    const halt = h('button', { class: 'quiet small', onclick: () => { stop = true; } }, 'Stop');
    let done = 0, spent = 0, failed = 0;
    const bar = h('progress', { max: String(t.length), value: '0' });
    const note = h('span', { class: 'muted' });
    progress.replaceChildren(bar, note, halt);
    for (let i = 0; i < t.length && !stop;) {
      const chunk: Todo[] = []; let c = 0;
      while (i < t.length && chunk.length < 20 && c + t[i].text.length <= 5000) { c += t[i].text.length; chunk.push(t[i++]); }
      if (!chunk.length) chunk.push(t[i++]);   // a line over 5,000 characters is refused by the server, and listed as failed
      try {
        const res = await api.record(chunk.map(x => ({ key: lineKey(x), text: x.text, final: x.final })));
        for (const r of res) { if (r.status === 'failed') failed++; spent += r.chars; }
      } catch (e: any) { toast(e?.message ?? String(e), true); break; }
      done += chunk.length; bar.value = done;
      note.textContent = ` ${done.toLocaleString('en')} of ${t.length.toLocaleString('en')} lines, ${chars(spent)} recorded${failed ? `, ${failed} failed` : ''}`;
    }
    halt.remove();
    progress.append(h('p', {}, stop ? 'Stopped. ' : 'Done. ', 'The game uses the new recordings after its next build. ',
      can(ctx.perms, 'content.publish') ? h('button', { class: 'quiet small', onclick: async () => { if (await api.rebuild()) toast('Rebuilding the game'); else toast('The rebuild did not start', true); } }, 'Rebuild the game now') : null,
      h('button', { class: 'quiet small', onclick: rerender }, 'Refresh')));
  };
  which.onchange = show;
  show();
  const pending = card('Waiting to record',
    p.todo.length ? summary : empty(`Every line is recorded in the current voice and models (${p.done.toLocaleString('en')} lines).`),
    p.todo.length && manage ? h('div', { class: 'toolbar' }, which, go) : !manage ? h('p', { class: 'muted' }, 'Recording needs the assets.manage permission.') : null,
    progress,
    h('p', { class: 'muted small' }, 'Landmarks far from home are recorded the first time a trip comes near them, not here.'));

  const build = card('In the game now (this build)', report && report.cloud !== undefined
    ? h('div', {}, h('div', { class: 'stats' }, stat('Cloud voice', report.cloud), stat('Old voice', report.old_voice), stat('Still Piper', report.piper)),
        report.old_voice_keys?.length ? h('details', {}, h('summary', {}, 'Lines in an old voice'), h('p', { class: 'small' }, report.old_voice_keys.join(', '))) : null,
        report.piper_keys?.length ? h('details', {}, h('summary', {}, 'Lines still in Piper (first 100)'), h('p', { class: 'small' }, report.piper_keys.join(', '))) : null)
    : empty(report?.note || 'This build did not read the cloud recordings.'));

  // Every line, searchable, each with its status and its own Mark final / Mark draft.
  const search = h('input', { type: 'search', id: 'voicesearch', placeholder: 'Find a line by id or words', 'aria-label': 'Find a line' });
  const list = h('div', {});
  const have = new Set((recorded ?? []).map(r => r.hash)), waiting = new Map(p.todo.map(t => [lineKey(t), t]));
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = d.lines.filter(l => !q || l.key.toLowerCase().includes(q) || l.text.toLowerCase().includes(q)).slice(0, 50);
    list.replaceChildren(table([
      { label: 'Line', cell: (l: VoiceLine) => h('code', {}, lineKey(l)) },
      { label: 'Juniper says', cell: l => l.text },
      { label: 'Status', cell: l => isFinal(l, d.rules, marks ?? {}) ? 'Final' : 'Draft' },
      { label: 'Recording', cell: l => waiting.has(lineKey(l)) ? `Waiting (${waiting.get(lineKey(l))!.reason})` : l.kind === 'landmark' && !l.near ? 'On first approach' : have.size ? 'Recorded' : '—' },
      { label: '', cell: l => edit ? h('button', { class: 'quiet small', onclick: async () => {
        const to = isFinal(l, d.rules, marks ?? {}) ? 'draft' : 'final';
        if (await succeeded(() => api.mark([lineKey(l)], to), to === 'final' ? 'Marked final: the best-model recording is waiting' : 'Marked draft')) rerender();
      } }, isFinal(l, d.rules, marks ?? {}) ? 'Mark draft' : 'Mark final') : null },
    ], rows));
  };
  search.oninput = draw;
  draw();
  const lines = card('Lines', h('p', { class: 'muted' }, `${d.lines.length.toLocaleString('en')} lines and names. Final lines use the best model; drafts the fast one. Marking a line final queues its best-model recording.`), search, list);

  return h('div', {}, head, month, pending, build, lines);
}

/** The Library's bulk Mark final / Mark draft: every recorded line of the chosen items (an item's lines are its id, or its id + "_..."). */
export async function linesOf(ids: string[]): Promise<string[]> {
  const d = await voiceLines();
  if (!d) return [];
  const want = new Set(ids);
  return d.lines.filter(l => want.has(l.key) || ids.some(id => l.key.startsWith(id + '_'))).map(l => lineKey(l));
}
