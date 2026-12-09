// Review: the questions waiting for a person, one at a time, made for a phone first (docs/CONTENT.md, "Writing and
// reviewing content"). Each card shows everything a reviewer needs and lets them fix it where it stands: the level,
// the question, the answer, the other answers Juniper accepts, what she says after, the places it suits and its
// sources. Approve, Send back (with a reason) or Reject (with a reason) saves the card and moves on; the last decision
// can be undone. The rules are in review-core.ts; the database checks them again (review rules, permissions).
import { can, type Row } from './api';
import type { Ctx } from './catalog';
import { accepted, approve, BACK_REASONS, groups, LEVELS, levelClash, REJECT_REASONS, reject, runOf, sendBack, waiting, withLevel, type Level } from './review-core';
import { empty, h, succeeded, toast } from './ui';
import schema from '../../content/schema.json';

const PLACES = schema.placeKinds as string[];
const TOPICS = schema.topics as string[];
const LEVEL_WORD: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

/** Reads the card aloud with the phone's own voice (nothing is sent anywhere), to hear how it sounds in the car. */
function speak(q: Row) {
  const s = globalThis.speechSynthesis;
  if (!s) { toast('This browser has no voice to read with', true); return; }
  s.cancel();
  for (const t of [q.prompt, q.answer, q.explanation]) if (t) s.speak(Object.assign(new SpeechSynthesisUtterance(String(t)), { rate: 0.95 }));
}

export async function reviewPage(ctx: Ctx): Promise<HTMLElement> {
  const canEdit = can(ctx.perms, 'content.edit'), canPublish = can(ctx.perms, 'content.publish');
  let rows: Row[] = (await ctx.api.list('questions', { status: 'review', limit: 1000 }))
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')) || String(a.id).localeCompare(String(b.id)));
  let group = groups(rows)[0]?.id ?? '';
  let at = 0;
  let last: { before: Row; label: string } | null = null;
  let draft: Row | null = null;   // the card as edited, until it is saved

  const root = h('div', { class: 'review' });
  const inGroup = () => groups(rows).find(g => g.id === group)?.rows ?? [];

  async function save(next: Row, label: string): Promise<boolean> {
    const before = rows.find(r => r.id === next.id)!;
    const ok = await succeeded(() => ctx.api.save('questions', next, false));
    if (!ok) return false;
    rows = rows.filter(r => r.id !== next.id);
    last = { before, label };
    draft = null;
    draw();
    return true;
  }
  async function undo() {
    if (!last) return;
    const { before } = last;
    if (await succeeded(() => ctx.api.save('questions', { ...before }, false), 'Undone: back in the queue')) {
      rows = [before, ...rows.filter(r => r.id !== before.id)];
      group = runOf(before) ?? 'other'; at = inGroup().findIndex(r => r.id === before.id); last = null; draft = null; draw();
    }
  }

  function reasons(title: string, list: string[], go: (why: string) => void) {
    const other = h('input', { type: 'text', placeholder: 'Or say why', 'aria-label': `${title}: another reason`, maxlength: '80' });
    const sheet = h('div', { class: 'rv-sheet', role: 'dialog', 'aria-label': title },
      h('h3', {}, title),
      h('div', { class: 'rv-reasons' }, ...list.map(r => h('button', { type: 'button', class: 'quiet', onclick: () => { sheet.remove(); go(r); } }, r))),
      h('div', { class: 'rv-other' }, other, h('button', { type: 'button', class: 'primary', onclick: () => { const t = other.value.trim(); if (t) { sheet.remove(); go(t); } } }, 'Done')),
      h('button', { type: 'button', class: 'quiet rv-cancel', onclick: () => sheet.remove() }, 'Cancel'));
    root.append(sheet);
    (sheet.querySelector('button') as HTMLButtonElement)?.focus();
  }

  function cardFor(src: Row, n: number, of: number) {
    const q = draft && draft.id === src.id ? draft : (draft = { ...src });
    const set = (patch: Row) => { draft = { ...q, ...patch }; dirty.hidden = false; };
    const dirty = h('span', { class: 'rv-dirty', hidden: true }, 'Edited: saved when you decide');
    const clash = levelClash(q);
    const w = waiting(q);

    const levels = h('div', { class: 'rv-levels', role: 'radiogroup', 'aria-label': 'Level' }, ...LEVELS.map(l => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(q.level === l), class: `lvl-${l}${q.level === l ? ' on' : ''}`, disabled: !canEdit,
      onclick: () => { draft = withLevel(q, l); dirty.hidden = false; draw(); },
    }, LEVEL_WORD[l])));
    const clashNote = clash ? h('p', { class: 'rv-warn' }, `The writer meant this as ${clash} (difficulty ${q.difficulty}), but it is set to ${q.level}. Pick the level that's right.`) : null;

    const area = (label: string, key: string, rowsN: number) => {
      const t = h('textarea', { rows: String(rowsN), 'aria-label': label, disabled: !canEdit }) as HTMLTextAreaElement;
      const fit = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
      t.value = String(q[key] ?? ''); t.oninput = () => { set({ [key]: t.value }); fit(); };
      requestAnimationFrame(fit);
      return h('label', { class: 'rv-field' }, h('span', {}, label), t);
    };
    const answer = h('input', { type: 'text', 'aria-label': 'Answer', disabled: !canEdit }) as HTMLInputElement;
    answer.value = String(q.answer ?? ''); answer.oninput = () => set({ answer: answer.value });

    // Also accepted: what Juniper counts as right besides the answer, including how a child might say it.
    const chips = h('div', { class: 'chips rv-accept' });
    const drawChips = () => chips.replaceChildren(...(draft!.accepted_answers ?? []).map((a: string) => h('span', { class: 'chip' }, a,
      canEdit ? h('button', { type: 'button', class: 'chip-x', 'aria-label': `Stop accepting ${a}`, onclick: () => { set({ accepted_answers: (draft!.accepted_answers ?? []).filter((x: string) => x !== a) }); drawChips(); } }, '×') : null)));
    drawChips();
    const add = h('input', { type: 'text', placeholder: 'Add another', 'aria-label': 'Add an accepted answer', disabled: !canEdit }) as HTMLInputElement;
    const addIt = () => { const v = add.value.trim(); if (!v) return; set({ accepted_answers: accepted([...(draft!.accepted_answers ?? []), v], String(draft!.answer ?? '')) }); add.value = ''; drawChips(); };
    add.onkeydown = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); addIt(); } };

    const places = h('div', { class: 'chips rv-places' }, ...PLACES.map(p => {
      const on = (q.place_kinds ?? []).includes(p);
      return h('button', { type: 'button', class: `chip${on ? ' on' : ''}`, 'aria-pressed': String(on), disabled: !canEdit, onclick: (e: MouseEvent) => {
        const now = !(draft!.place_kinds ?? []).includes(p);
        set({ place_kinds: now ? [...(draft!.place_kinds ?? []), p] : (draft!.place_kinds ?? []).filter((x: string) => x !== p) });
        (e.currentTarget as HTMLElement).classList.toggle('on', now); (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(now));
      } }, p);
    }));
    const topic = h('select', { 'aria-label': 'Category', disabled: !canEdit }, ...TOPICS.map(t => h('option', { value: t, selected: q.category_id === t }, t))) as HTMLSelectElement;
    topic.onchange = () => set({ category_id: topic.value });

    const blockers = w.problems.filter(p => p.level !== 'note');
    return h('article', { class: 'rv-card', 'aria-label': `Question ${n} of ${of}` },
      h('header', { class: 'rv-head' },
        h('span', { class: 'rv-count' }, `${n} of ${of}`),
        h('span', { class: 'pill' }, q.origin === 'ai' ? 'AI-written' : q.origin),
        w.ai ? h('span', { class: 'pill r-missing', title: 'The AI reviewer has not passed it yet: it publishes once it has.' }, 'AI review to come') : null,
        h('button', { type: 'button', class: 'quiet rv-hear', onclick: () => speak(draft!) }, '🔊 Hear it')),
      area('Question', 'prompt', 2),
      h('label', { class: 'rv-field' }, h('span', {}, 'Answer'), answer),
      h('div', { class: 'rv-field' }, h('span', {}, 'Level'), levels), clashNote,
      h('div', { class: 'rv-field' }, h('span', {}, 'Also accepted'), chips, canEdit ? h('div', { class: 'rv-add' }, add, h('button', { type: 'button', class: 'quiet', onclick: addIt }, 'Add')) : null,
        h('p', { class: 'muted small' }, 'Words a child might say, including how they might say it. Take out anything that means something else.')),
      area('Juniper says after', 'explanation', 2),
      h('div', { class: 'rv-field' }, h('span', {}, 'Category'), topic),
      h('div', { class: 'rv-field' }, h('span', {}, 'Places it suits'), places),
      h('div', { class: 'rv-field' }, h('span', {}, 'Sources'), (q.sources ?? []).length
        ? h('ul', { class: 'rv-sources' }, ...(q.sources as string[]).map(u => h('li', {}, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, host(u)))))
        : h('p', { class: 'muted small' }, 'No source given.')),
      blockers.length ? h('ul', { class: 'rv-problems' }, ...blockers.map(p => h('li', { class: `r-${p.level}` }, p.what))) : null,
      dirty);
  }

  function draw() {
    const gs = groups(rows);
    if (!gs.some(g => g.id === group)) { group = gs[0]?.id ?? ''; at = 0; }
    const list = inGroup();
    at = Math.max(0, Math.min(at, list.length - 1));
    const q = list[at];
    if (q && draft && draft.id !== q.id) draft = null;

    const tabs = h('div', { class: 'rv-groups', role: 'tablist' }, ...gs.map(g => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(g.id === group), class: g.id === group ? 'on' : '',
      onclick: () => { group = g.id; at = 0; draft = null; draw(); },
    }, `${g.label} · ${g.rows.length}`)));
    const undoBar = last ? h('div', { class: 'rv-undo', role: 'status' }, last.label, h('button', { type: 'button', class: 'quiet', onclick: undo }, 'Undo')) : null;

    if (!q) {
      root.replaceChildren(undoBar ?? h('span'),
        empty('Nothing is waiting for review. New drafts from the nightly task appear here in the morning.'));
      return;
    }
    const nav = h('div', { class: 'rv-nav' },
      h('button', { type: 'button', class: 'quiet', disabled: at === 0, 'aria-label': 'Previous', onclick: () => { at--; draft = null; draw(); } }, '‹'),
      h('button', { type: 'button', class: 'quiet', disabled: at >= list.length - 1, 'aria-label': 'Next', onclick: () => { at++; draft = null; draw(); } }, '›'));
    const decide = h('div', { class: 'rv-actions' },
      h('button', { type: 'button', class: 'danger', disabled: !canPublish, title: canPublish ? '' : 'Rejecting needs the publish permission',
        onclick: () => reasons('Why reject it?', REJECT_REASONS, why => void save(reject(draft ?? q, why), `Rejected: ${why}`)) }, 'Reject'),
      h('button', { type: 'button', class: 'quiet', disabled: !canEdit,
        onclick: () => reasons('What needs changing?', BACK_REASONS, why => void save(sendBack(draft ?? q, why), `Sent back: ${why}`)) }, 'Send back'),
      h('button', { type: 'button', class: 'primary', disabled: !canEdit, onclick: () => {
        const next = approve(draft ?? q, undefined, canPublish);
        void save(next, next.status === 'published' ? 'Approved and published' : 'Approved: publishes once the AI review is in');
      } }, 'Approve'));

    const side = h('ol', { class: 'rv-list', 'aria-label': 'In this group' }, ...list.map((r, i) => h('li', {}, h('button', {
      type: 'button', class: i === at ? 'on' : '', onclick: () => { at = i; draft = null; draw(); },
    }, h('span', { class: `lvl lvl-${r.level}` }, LEVEL_WORD[r.level as Level] ?? r.level), ' ', r.prompt, levelClash(r) ? h('span', { class: 'rv-flag', title: 'Level and difficulty disagree' }, ' ⚑') : null))));

    root.replaceChildren(
      h('div', { class: 'rv-top' }, tabs, nav),
      undoBar ?? h('span'),
      h('div', { class: 'rv-body' }, cardFor(q, at + 1, list.length), side),
      decide);
  }

  if (!rows.length) root.append(empty('Nothing is waiting for review.'));
  draw();
  return root;
}
