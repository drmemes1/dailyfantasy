// Which of Juniper's recorded lines need recording, and with which model (owner's decision, December 2026).
//
// - A recording is filed by the exact text + voice + model: hash = sha256("text|voice|model"). Unchanged lines are
//   never recorded again, whatever deploys or rebuilds happen; editing a line re-records only that line.
// - A line is final (best model) or a draft (fast model), in Juniper's voice either way. content/recording.json says
//   which start final; the Studio's Library marks override it (voice_line_status). Names are always final.
// - Landmarks are recorded on first approach, except those near home (the build marks them `near`).
// - build.py mirrors clipHash and isFinal in Python: change both together (tests/unit/voice-plan.test.ts checks them).

export interface VoiceLine { key: string; text: string; kind: 'line' | 'name' | 'landmark'; near?: boolean }
export interface Recorded { hash: string; line_key: string; text_hash: string; voice_id: string; model: string }
export interface Rules { final: { what: string; match: string }[] }
export interface Models { voice: string; best: string; fast: string }
export type Reason = 'new' | 'edited' | 'final' | 'revoice' | 'landmark';
export interface Todo extends VoiceLine { final: boolean; model: string; hash: string; text_hash: string; reason: Reason }

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export const clipHash = (text: string, voice: string, model: string) => sha256(`${text}|${voice}|${model}`);

/** The line's id as the recordings table files it: names are `name:<key>` so they never clash with a line's id. */
export const lineKey = (l: Pick<VoiceLine, 'key' | 'kind'>) => l.kind === 'name' ? 'name:' + l.key : l.key;

export function isFinal(l: Pick<VoiceLine, 'key' | 'kind'>, rules: Rules, marks: Record<string, string> = {}): boolean {
  const mark = marks[lineKey(l)];
  if (mark === 'final' || mark === 'draft') return mark === 'final';
  if (l.kind === 'name') return true;
  return rules.final.some(r => new RegExp(r.match).test(l.key));
}

/** Lines that go in a batch: every line and name, and only the landmarks near home. */
export const inBatch = (l: VoiceLine) => l.kind !== 'landmark' || !!l.near;

export interface Plan {
  todo: Todo[];
  done: number;
  chars: Record<Reason, number>;
  total: number;
}

/** What a batch would record now, and why: the same reasons the database files (admin_voice_clip_add). */
export async function plan(lines: VoiceLine[], m: Models, rules: Rules, marks: Record<string, string>, recorded: Recorded[]): Promise<Plan> {
  const have = new Set(recorded.map(r => r.hash));
  const byLine = new Map<string, Recorded[]>();
  for (const r of recorded) (byLine.get(r.line_key) ?? byLine.set(r.line_key, []).get(r.line_key)!).push(r);
  const out: Plan = { todo: [], done: 0, chars: { new: 0, edited: 0, final: 0, revoice: 0, landmark: 0 }, total: 0 };
  for (const l of lines.filter(inBatch)) {
    const final = isFinal(l, rules, marks), model = final ? m.best : m.fast;
    const hash = await clipHash(l.text, m.voice, model);
    if (have.has(hash)) { out.done++; continue; }
    const text_hash = await sha256(l.text), past = byLine.get(lineKey(l)) ?? [];
    const reason: Reason = l.kind === 'landmark' ? 'landmark' : !past.length ? 'new'
      : !past.some(r => r.text_hash === text_hash) ? 'edited'
      : final && past.some(r => r.text_hash === text_hash && r.voice_id === m.voice) ? 'final'
      : 'revoice';
    out.todo.push({ ...l, final, model, hash, text_hash, reason });
    out.chars[reason] += l.text.length;
    out.total += l.text.length;
  }
  return out;
}

/** What a change of voice or model would cost: every line in the batch, recorded again. */
export function fullRerecord(lines: VoiceLine[]) {
  const ls = lines.filter(inBatch);
  return { lines: ls.length, chars: ls.reduce((a, l) => a + l.text.length, 0) };
}

/** The owner's rule: a batch over this many characters waits for an explicit OK. */
export const CONFIRM_OVER = 20000;
