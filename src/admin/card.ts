// The card as the game's card book draws it (src/screens/CardBook.tsx: a found card in colour, a missing one grey
// with "?" and its hint), for the Collection Studio's grid and live preview. Same markup and class names; the CSS in
// admin.html is the game's .cardx rules (tests/unit/collection-studio.test.ts keeps the two the same).
import { h } from './ui';
import type { Row } from './api';

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;

/** One card face. `got`: how a family sees it once found; otherwise the grey card with its hint. */
export function cardFace(c: Row, got: boolean): HTMLElement {
  return got
    ? h('div', { class: 'cardx got' }, h('span', { class: 'ic' }, c.icon || '?'), h('b', {}, c.name || 'Name'), h('small', {}, 'Found today'))
    : h('div', { class: 'cardx' }, h('span', { class: 'ic' }, '?'), h('b', {}, (c.rarity ?? 'common') === 'common' ? 'Not found yet' : cap(c.rarity)), h('small', {}, c.hint || 'Hint'));
}

/** Both faces side by side, as the preview beside the editor. */
export function cardPreview(c: Row): HTMLElement {
  return h('div', { class: 'cardprev' },
    h('div', {}, cardFace(c, true), h('small', { class: 'muted' }, 'Found')),
    h('div', {}, cardFace(c, false), h('small', { class: 'muted' }, 'Not found yet')));
}

const UNLOCK_KINDS = ['', 'night', 'allCommon', 'found'];
export const UNLOCK_HELP = 'Empty: found at its places. night: only after dark. allCommon: after every common card of its category. found: after a number of its category';

/** The unlock as two plain fields for the form (no JSON): which kind, and the number for "found". */
export function unlockToForm(row: Row): Row {
  const u = (row.unlock_conditions ?? {}) as Record<string, unknown>;
  const kind = UNLOCK_KINDS.find(k => k && k in u) ?? '';
  return { ...row, unlock_kind: kind, unlock_found: kind === 'found' ? Number(u.found) || 3 : null };
}

export function unlockFromForm(data: Row): Row {
  const { unlock_kind: kind, unlock_found: n, ...rest } = data;
  const unlock_conditions = kind === 'found' ? { found: Math.max(1, Math.min(50, Number(n) || 3)) } : kind ? { [kind]: true } : {};
  return { ...rest, unlock_conditions };
}

export { UNLOCK_KINDS };
