// The review queue's rules (src/admin/review.ts draws them). Pure functions over question rows, so the tests can run
// them against the real nightly drafts (src/admin/demo-drafts.json).
//
// What a decision does:
//   Approve   adds "human <date>" to reviewed. The item publishes once nothing blocks it, which for AI-written content
//             means the AI review too (docs/CONTENT.md): until then it is "approved", waiting for that review.
//   Send back returns it to draft, with the reason in its tags ("back: <reason>") for whoever writes the next draft.
//   Reject    archives it (nothing is ever deleted), with the reason in its tags ("rejected: <reason>").
import type { Row } from './api';
import { questionProblems, type Problem } from './readiness';

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: Level[] = ['easy', 'medium', 'hard'];
export const BACK_REASONS = ['Check the fact', 'Answer is unclear', 'Too hard for the level', 'Too easy for the level', 'Reads badly aloud'];
export const REJECT_REASONS = ['Wrong or doubtful', 'Not right for children', 'Duplicate', 'Dull'];

/** Today as the reviews write it: 2026-12-09. */
export const today = (d = new Date()) => d.toISOString().slice(0, 10);

/** The level the writer's own difficulty (1 to 3) suggests, when it has one. */
export function levelOfDifficulty(d: unknown): Level | null {
  const n = Number(d);
  return n === 1 ? 'easy' : n === 2 ? 'medium' : n === 3 ? 'hard' : null;
}
/** The writer said one level (difficulty) and the row says another: the reviewer should pick. */
export function levelClash(q: Row): Level | null {
  const want = levelOfDifficulty(q.difficulty);
  return want && want !== q.level ? want : null;
}
/** Setting the level keeps the difficulty number in step, so they can't disagree again. */
export const withLevel = (q: Row, level: Level): Row => ({ ...q, level, difficulty: LEVELS.indexOf(level) + 1 });

/** Which nightly run wrote it ("run-2026-12-09"), if any. */
export const runOf = (q: Row): string | null => (q.tags ?? []).find((t: string) => /^run-\d{4}-\d{2}-\d{2}$/.test(t)) ?? null;
export const isNightly = (q: Row) => (q.tags ?? []).includes('nightly');

/** The queue's groups, newest run first: each nightly run, then anything else waiting. */
export function groups(rows: Row[]): Array<{ id: string; label: string; rows: Row[] }> {
  const runs = new Map<string, Row[]>();
  const other: Row[] = [];
  for (const r of rows) { const run = runOf(r); if (run) runs.set(run, [...(runs.get(run) ?? []), r]); else other.push(r); }
  const out = [...runs.entries()].sort((a, b) => b[0].localeCompare(a[0]))
    .map(([id, rs]) => ({ id, label: `Nightly ${new Date(id.slice(4) + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, rows: rs }));
  if (other.length) out.push({ id: 'other', label: 'Other', rows: other });
  return out;
}

/** What it is waiting for besides you, and what still blocks it (the same checks as the Library and the build). */
export function waiting(q: Row): { ai: boolean; problems: Problem[] } {
  const all = questionProblems(q);
  const ai = (q.origin === 'ai' || q.origin === 'community') && !(q.reviewed ?? []).some((r: string) => r.startsWith('ai '));
  return { ai, problems: all.filter(p => !/AI review|person's review/.test(p.what)) };
}

const tagged = (q: Row, tag: string) => [...(q.tags ?? []).filter((t: string) => !/^(back|rejected): /.test(t)), tag];

export function approve(q: Row, on = today(), canPublish = true): Row {
  const reviewed = [...(q.reviewed ?? []).filter((r: string) => !r.startsWith('human ')), `human ${on}`];
  const r = { ...q, reviewed, tags: (q.tags ?? []).filter((t: string) => !/^(back|rejected): /.test(t)) };
  // Published once nothing blocks it; the next publish takes it to families. Otherwise approved, waiting.
  return { ...r, status: canPublish && !questionProblems(r).some(p => p.level === 'blocks') ? 'published' : 'approved' };
}
export const sendBack = (q: Row, reason: string): Row => ({ ...q, status: 'draft', tags: tagged(q, `back: ${reason}`) });
export const reject = (q: Row, reason: string): Row => ({ ...q, status: 'archived', tags: tagged(q, `rejected: ${reason}`) });

/** "Also accepted": trimmed, lower-case, no repeats, never the answer itself. */
export function accepted(list: string[], answer: string): string[] {
  const a = answer.trim().toLowerCase(), seen = new Set<string>();
  return list.map(x => x.trim().toLowerCase()).filter(x => x && x !== a && !seen.has(x) && (seen.add(x), true));
}
