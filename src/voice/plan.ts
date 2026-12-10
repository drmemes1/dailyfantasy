// Which of Juniper's recorded lines need recording, and with which model (owner's decision, December 2026).
//
// - A recording is filed by the exact text + voice + model: hash = sha256("text|voice|model"). Unchanged lines are
//   never recorded again, whatever deploys or rebuilds happen; editing a line re-records only that line.
// - A line is final (best model) or a draft (fast model), in Juniper's voice either way. content/recording.json says
//   which start final; the Studio's Library marks override it (voice_line_status). Names are always final.
// - Landmarks are recorded on first approach, except those near home (the build marks them `near`).
// - build.py mirrors clipHash and isFinal in Python: change both together (tests/unit/voice-plan.test.ts checks them).

export interface VoiceLine { key: string; text: string; kind: 'line' | 'name' | 'landmark'; near?: boolean; weight?: number }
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

// ---- This month's recording, within the plan's credits (owner's order, December 2026) ----
// 1. every final line; 2. drafts for questions, answers, gags, dares, would-you-rathers and mini-games, most-played
// first; 3. landmark lines near home, only if credits remain. Recording stops while `reserve` credits are left (kept
// for live answers). Everything else waits for next month. There are no play counts in the cloud (children's play
// stays on the device), so "most-played" is how often the game schedules each kind, then each beat's own weight.
export interface Rates { bestCredits: number; fastCredits: number; bestPrice: number; fastPrice: number }
export const credits = (t: Pick<Todo, 'text' | 'final'>, r: Rates) => t.text.length * (t.final ? r.bestCredits : r.fastCredits);
export const dollars = (t: Pick<Todo, 'text' | 'final'>, r: Rates) => t.text.length / 1000 * (t.final ? r.bestPrice : r.fastPrice);

const KIND_ORDER: [RegExp, string][] = [
  [/^t-/, 'questions and answers'], [/^gag-/, 'gags'], [/^dare-/, 'dares'], [/^wyr[-_]/, 'would-you-rathers'], [/^(mg_|g-)/, 'mini-games'],
];
/** Step 2's kind for a draft line (null: not in step 2) and its place in the order. */
export function draftKind(key: string): { rank: number; what: string } | null {
  const i = KIND_ORDER.findIndex(([re]) => re.test(key));
  return i < 0 ? null : { rank: i, what: KIND_ORDER[i][1] };
}

export interface MonthStep { step: 1 | 2 | 3 | 4; what: string; todo: Todo[] }
export interface MonthPlan {
  now: Todo[]; later: Todo[]; budget: number;
  steps: { step: number; what: string; lines: number; chars: number; credits: number; dollars: number; nowLines: number; nowCredits: number }[];
}

/** Orders what is waiting and fills this month up to `available - reserve` credits, in order, skipping nothing ahead of
 *  its turn: once a line doesn't fit, everything after it waits too, so the order is never jumped. */
export function monthPlan(todo: Todo[], available: number, reserve: number, r: Rates): MonthPlan {
  const step = (t: Todo): 1 | 2 | 3 | 4 => t.final ? 1 : t.kind === 'landmark' ? 3 : draftKind(t.key) ? 2 : 4;
  const order = todo.map((t, i) => ({ t, i, s: step(t), k: step(t) === 2 ? draftKind(t.key)!.rank : 0, w: step(t) === 2 ? -(t.weight ?? 1) : 0 }))
    .sort((a, b) => a.s - b.s || a.k - b.k || a.w - b.w || a.i - b.i).map(x => x.t);
  const budget = Math.max(0, available - reserve);
  const now: Todo[] = [], later: Todo[] = [];
  let used = 0, full = false;
  for (const t of order) {
    const c = credits(t, r);
    if (!full && step(t) !== 4 && used + c <= budget) { now.push(t); used += c; } else { full = full || step(t) !== 4; later.push(t); }
  }
  const names = ['', 'Final lines', 'Drafts: questions, answers, gags, dares, would-you-rathers, mini-games', 'Landmarks near home', 'Other drafts (next month)'];
  const inNow = new Set(now);
  const steps = [1, 2, 3, 4].map(s => {
    const ts = order.filter(t => step(t) === s), ns = ts.filter(t => inNow.has(t));
    return { step: s, what: names[s], lines: ts.length, chars: ts.reduce((a, t) => a + t.text.length, 0), credits: ts.reduce((a, t) => a + credits(t, r), 0),
      dollars: ts.reduce((a, t) => a + dollars(t, r), 0), nowLines: ns.length, nowCredits: ns.reduce((a, t) => a + credits(t, r), 0) };
  });
  return { now, later, budget, steps };
}

// ---- Comparing models (tester.html): what one model would cost for the library and for live answers ----
export interface PricePlan { limit: number; reserve: number; usd_per_1k_credits: number }
/** Credits and dollars for `libChars` of library and `liveChars` of live answers at `creditsPerChar`; months of the plan
 *  the library takes, keeping the reserve back each month. */
export function priceModel(creditsPerChar: number, plan: PricePlan, libChars: number, liveChars: number) {
  const per = plan.usd_per_1k_credits / 1000, usable = Math.max(1, plan.limit - plan.reserve);
  const lib = libChars * creditsPerChar, live = liveChars * creditsPerChar;
  return { per1k: 1000 * creditsPerChar * per, lib, libUsd: lib * per, months: Math.ceil(lib / usable), live, liveUsd: live * per };
}
