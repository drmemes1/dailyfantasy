// Levels and draft-request matching for the Library (pure, so the unit tests can run it).
import type { Difficulty, DraftRequest, Row } from './api';

// Level replaced age bands (Studio Library, stage 1): easy, medium or hard, the way the game asks.
export const DIFFICULTIES: Array<{ id: Difficulty; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];
export const LEVELS = DIFFICULTIES.map(d => d.id);
/** Is this item at this level? Library items with no level are for everyone and count at every level. */
export const fits = (level: string | null | undefined, d: Difficulty) => !level || level === d;

// Does this question answer this request? Same kind, level, place (none = anywhere) and category (none = any).
export function answers(q: Row, r: Pick<DraftRequest, 'kind' | 'difficulty' | 'place_kind' | 'category_id'>) {
  return (q.kind ?? 'trivia') === r.kind && q.level === r.difficulty
    && (r.place_kind ? (q.place_kinds ?? []).includes(r.place_kind) : !(q.place_kinds ?? []).length)
    && (!r.category_id || q.category_id === r.category_id);
}
