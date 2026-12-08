// Difficulty and draft-request matching for Knowledge (pure, so the unit tests can run it).
import type { Difficulty, DraftRequest, Row } from './api';

// Difficulty is how the game's age bands read to grown-ups: easy = 4-6, medium = 7-10, hard = grown-up.
// A question for everyone ("all") counts in every column.
export const DIFFICULTIES: Array<{ id: Difficulty; label: string; ages: string[]; write: string[] }> = [
  { id: 'easy', label: 'Easy', ages: ['4-6'], write: ['4-6'] },
  { id: 'medium', label: 'Medium', ages: ['7-10', '11-13'], write: ['7-10'] },
  { id: 'hard', label: 'Hard', ages: ['14-17', 'grown-up'], write: ['grown-up'] },
];
export const fits = (ages: string[] | null | undefined, d: Difficulty) => {
  const a = ages?.length ? ages : ['all'];
  return a.includes('all') || DIFFICULTIES.find(x => x.id === d)!.ages.some(b => a.includes(b));
};

// Does this question answer this request? Same kind, difficulty, place (none = anywhere) and category (none = any).
export function answers(q: Row, r: Pick<DraftRequest, 'kind' | 'difficulty' | 'place_kind' | 'category_id'>) {
  return (q.kind ?? 'trivia') === r.kind && fits(q.ages, r.difficulty)
    && (r.place_kind ? (q.place_kinds ?? []).includes(r.place_kind) : !(q.place_kinds ?? []).length)
    && (!r.category_id || q.category_id === r.category_id);
}

