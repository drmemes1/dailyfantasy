// Helpers the content-driven games share: an item's own lines (its recordings are named from its id, the same way the
// content build and the Studio Library name them: docs/MINIGAMES.md), and picking content for a rider's level.
import type { Ctx, Item, Level, Line } from '../engine';

/** An item's own line: the recording `${id}${suffix}` with its words. */
export const own = (it: Item, suffix: string, text: unknown): Line => ({ clip: it.id + suffix, text: String(text ?? '') });
/** An item's list field (hints, sounds, creatures, clues). */
export const list = (v: unknown): string[] => (Array.isArray(v) ? v : []).map(x => String(x ?? '').trim()).filter(Boolean);
export const pickOne = <T,>(rand: () => number, a: readonly T[]): T => a[Math.floor(rand() * a.length) % a.length];

/** The item's level (easy, medium or hard), or null when it suits everyone. */
export const levelOf = (it: Item): Level | null => (it.difficulty === 'easy' || it.difficulty === 'medium' || it.difficulty === 'hard' ? it.difficulty : null);

/**
 * Content for a rider: one at their level if there is one, else one for everybody, else the nearest level. Items
 * already used in this game (`used`) are skipped while others remain.
 */
export function forLevel(items: readonly Item[], level: Level, rand: () => number, used: ReadonlySet<string> = new Set()): Item | null {
  const fresh = items.filter(i => !used.has(i.id)), pool = fresh.length ? fresh : items;
  if (!pool.length) return null;
  const order: Level[] = level === 'easy' ? ['easy', 'medium', 'hard'] : level === 'hard' ? ['hard', 'medium', 'easy'] : ['medium', 'easy', 'hard'];
  const exact = pool.filter(i => levelOf(i) === level);
  if (exact.length) return pickOne(rand, exact);
  const any = pool.filter(i => levelOf(i) === null);
  if (any.length) return pickOne(rand, any);
  for (const l of order) { const p = pool.filter(i => levelOf(i) === l); if (p.length) return pickOne(rand, p); }
  return pickOne(rand, pool);
}

/** Items of a type that are playable (the check is the game's own: enough hints, notes that can be read…). */
export const usable = (ctx: Ctx, type: string, ok: (it: Item) => boolean) => ctx.items(type).filter(i => { try { return ok(i); } catch { return false; } });
