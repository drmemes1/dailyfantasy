// The Library (Studio Library, stage 1): every kind of content on one page, edited like a spreadsheet. Click a cell
// (or press Enter on it) to edit; Enter and Tab save and move on, Escape cancels. Every change is saved at once, and
// nothing reaches the game until it is published on the Publishing page. The database still decides what is allowed
// (drafts, review rules, who may publish or archive) and keeps every version.
import {communityRow} from '../contribute/draft';
import {norm} from './library-core';
import { can, STATUSES } from './api';
import type { Row } from './api';
import type { Ctx } from './catalog';
import { editItem } from './catalog';
import { coverage, requests } from './knowledge';
import type { Dim } from './knowledge';
import { attempt, empty, h, modal, toast } from './ui';
import { linesOf } from './voice';
import {
  CARD_MAX, closest, get, haystack, itemProblems, labelOf, LEVEL_LABEL, LIMITS, newId, parseList, parsePaste, PLACES, rowsOf, set, show, STATUS_LABEL, TYPES, typeOf,
} from './library-core';
import type { ColDef, LibType, Pasted, TypeDef } from './library-core';

type SortKey = string;
interface State { search: string; place: string; level: string; status: string; flagged: boolean; sort: SortKey; desc: boolean }
const STATE_KEY = 'groo-studio-library';
const loadState = (): State => {
  const base: State = { search: '', place: '', level: '', status: '', flagged: false, sort: '', desc: false };
  try { return { ...base, ...JSON.parse(sessionStorage.getItem(STATE_KEY) ?? '{}'), search: '' }; } catch { return base; }
};

const levelChip = (l: string | null | undefined) => h('span', { class: `lvl lvl-${l || 'any'}` }, l ? LEVEL_LABEL[l] : 'Any level');
const statusChip = (s: string) => h('span', { class: `st st-${s}` }, STATUS_LABEL[s] ?? s);

// --- Hearing an item: Juniper's recording when it is live, else the browser's own voice (stage 2 brings Juniper's) ---
let playing: { stop: () => void } | null = null;
export function hear(t: TypeDef, r: Row, changed: boolean) {
  if (playing) { playing.stop(); playing = null; return; }
  const clips = t.clips(r).filter(c => c.text.trim());
  if (!clips.length) { toast('Nothing to hear yet'); return; }
  let stopped = false, audio: HTMLAudioElement | null = null;
  const speak = (text: string) => new Promise<void>(res => {
    if (!('speechSynthesis' in window)) return res();
    const u = new SpeechSynthesisUtterance(text);
    u.onend = () => res(); u.onerror = () => res();
    speechSynthesis.speak(u);
  });
  const play = (clip: string) => new Promise<boolean>(res => {
    audio = new Audio(`/audio/${encodeURIComponent(clip)}.mp3`);
    audio.onended = () => res(true); audio.onerror = () => res(false);
    audio.play().catch(() => res(false));
  });
  const live = r.status === 'published' && !changed;
  if (!live) toast('Browser voice for now: Juniper records it when it is published');
  playing = { stop: () => { stopped = true; audio?.pause(); if ('speechSynthesis' in window) speechSynthesis.cancel(); } };
  void (async () => {
    for (const c of clips) {
      if (stopped) break;
      if (!(live && await play(c.clip)) && !stopped) await speak(c.text);
    }
    playing = null;
  })();
}

export async function library(ctx: Ctx): Promise<HTMLElement> {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const sub = parts[1] ?? '';
  const editable = can(ctx.perms, 'content.edit');

  const [questions, items] = await Promise.all([ctx.api.list('questions', { limit: 5000 }), attempt(() => ctx.api.list('content_items', { limit: 5000 }))]);
  const all: Record<'questions' | 'content_items', Row[]> = { questions, content_items: items ?? [] };
  const count = (t: TypeDef) => rowsOf(t, all[t.table as 'questions' | 'content_items']).filter(r => r.status !== 'archived').length;

  const top = h('div', { class: 'lib-top' });
  const holder = h('div', {});
  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Library' },
    h('a', { href: '#/library', class: !['coverage', 'requests'].includes(sub) ? 'active' : undefined }, 'Items'),
    h('a', { href: '#/library/coverage', class: sub === 'coverage' ? 'active' : undefined }, 'Coverage'),
    h('a', { href: '#/library/requests', class: sub === 'requests' ? 'active' : undefined }, 'Requests'));

  if (sub === 'coverage' || sub === 'requests') {
    const draw = async () => {
      const dim = (['place', 'category', 'encounter'].includes(parts[2] ?? '') ? parts[2] : 'place') as Dim;
      holder.replaceChildren(sub === 'coverage' ? await coverage(ctx, dim, () => void draw()) : await requests(ctx, () => void draw()));
    };
    await draw();
    return h('div', {}, tabs, holder);
  }

  const type = typeOf(sub || sessionStorage.getItem(`${STATE_KEY}-type`) || 'questions');
  try { sessionStorage.setItem(`${STATE_KEY}-type`, type.id); } catch { /* private mode */ }
  const rows = () => rowsOf(type, all[type.table as 'questions' | 'content_items']);
  const state = loadState();
  const keep = () => { try { sessionStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* private mode */ } };
  const selected = new Set<string>();
  const changed = new Set<string>();   // edited this visit: their recordings are out of date
  const pending: Row[] = [];           // new items not saved yet (they need every required field first)

  // --- Type switcher and actions ---
  const switcher = h('div', { class: 'type-switch', role: 'tablist', 'aria-label': 'Content type' }, ...TYPES.map(t =>
    h('a', { href: `#/library/${t.id}`, role: 'tab', 'aria-selected': String(t === type), class: t === type ? 'active' : undefined },
      t.label, ' ', h('span', { class: 'n' }, String(count(t))))));
  const actions = h('div', { class: 'lib-actions' },
    editable && type.paste.length ? h('button', { class: 'quiet', id: 'pastemany', onclick: () => pasteMany() }, 'Paste many') : null,
    editable && type.canCreate ? h('button', { class: 'primary', id: 'newitem', onclick: () => addNew() }, 'New') : null);
  top.append(switcher);

  // --- Filters ---
  const search = h('input', { type: 'search', id: 'libsearch', placeholder: type.table === 'questions' ? 'Search questions, answers, places' : `Search ${type.label.toLowerCase()}`,
    'aria-label': 'Search the library', oninput: () => { state.search = search.value; draw(); } });
  const pick = (label: string, key: 'place' | 'level' | 'status', opts: Array<[string, string]>) => {
    const s = h('select', { 'aria-label': label, onchange: () => { state[key] = s.value; keep(); draw(); } },
      ...opts.map(([v, t]) => h('option', { value: v, selected: state[key] === v }, `${label}: ${t}`)));
    return s;
  };
  const places = [...new Set([...PLACES, ...rows().flatMap(r => r.place_kinds ?? [])])].sort();
  const flagged = h('label', { class: 'check flag-filter' }, h('input', { type: 'checkbox', checked: state.flagged, onchange: (e: Event) => { state.flagged = (e.target as HTMLInputElement).checked; keep(); draw(); } }), 'Flagged');
  const filters = h('div', { class: 'toolbar lib-filters' }, search,
    type.placed ? pick('Place', 'place', [['', 'All'], ['-', 'Anywhere'], ...places.map(p => [p, p] as [string, string])]) : null,
    type.id !== 'line' && type.id !== 'fact' ? pick('Level', 'level', [['', 'All'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ...(type.table === 'questions' ? [] : [['-', 'Any level'] as [string, string]])]) : null,
    pick('Status', 'status', [['', 'All'], ...STATUSES.map(s => [s, STATUS_LABEL[s]] as [string, string])]),
    flagged);

  // --- Bulk bar ---
  const bulk = h('div', { class: 'bulk', role: 'region', 'aria-label': 'Selected items', hidden: true });

  // --- The grid ---
  const cols: Array<{ key: string; label: string; sortable: boolean }> = [
    { key: type.main, label: type.mainLabel, sortable: true },
    ...type.cols.map(c => ({ key: c.key, label: c.label, sortable: true })),
    ...(type.table === 'questions' ? [{ key: 'heard', label: 'Heard right', sortable: false }] : []),
    { key: 'status', label: 'Status', sortable: true },
  ];
  const table = h('table', { class: 'grid', id: 'libgrid' });
  const foot = h('p', { class: 'muted lib-foot', id: 'libfoot' });
  const wrap = h('div', { class: 'table-wrap' }, table);

  const visible = (): Row[] => {
    const q = state.search.trim().toLowerCase();
    let out = [...pending, ...rows()].filter(r =>
      (!q || haystack(type, r).includes(q))
      && (!state.place || (state.place === '-' ? !(r.place_kinds ?? []).length : (r.place_kinds ?? []).includes(state.place)))
      && (!state.level || (state.level === '-' ? !r.level : r.level === state.level))
      && (!state.status || r.status === state.status)
      && (!state.flagged || itemProblems(type, r).length > 0));
    if (state.sort) {
      const val = (r: Row) => state.sort === 'level' ? ['easy', 'medium', 'hard'].indexOf(r.level) : show(get(r, state.sort)).toLowerCase();
      out = out.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (state.desc ? -1 : 1); });
    }
    return out;
  };

  let shown: Row[] = [];
  function draw() {
    shown = visible();
    const head = h('tr', {},
      h('th', { class: 'sel' }, editable ? h('input', { type: 'checkbox', 'aria-label': 'Select every item shown', checked: shown.length > 0 && shown.every(r => selected.has(r.id)),
        onchange: (e: Event) => { const on = (e.target as HTMLInputElement).checked; for (const r of shown) if (on) selected.add(r.id); else selected.delete(r.id); draw(); } }) : null),
      ...cols.map(c => h('th', { 'aria-sort': state.sort === c.key ? (state.desc ? 'descending' : 'ascending') : undefined },
        c.sortable ? h('button', { class: 'sort', onclick: () => { state.desc = state.sort === c.key ? !state.desc : false; state.sort = c.key; keep(); draw(); } },
          c.label, state.sort === c.key ? (state.desc ? ' ↓' : ' ↑') : '') : c.label)),
      h('th', { class: 'acts' }, h('span', { class: 'visually-hidden' }, 'Hear and play')));
    const body = h('tbody', {}, ...shown.map((r, i) => rowEl(r, i)));
    table.replaceChildren(h('thead', {}, head), body);
    const total = rows().length + pending.length;
    foot.textContent = `Showing ${shown.length} of ${total}. Changes save as drafts until you publish.`;
    if (!shown.length) body.append(h('tr', {}, h('td', { colspan: String(cols.length + 2) }, empty(total ? 'Nothing matches these filters.' : `No ${type.label.toLowerCase()} yet.`))));
    drawBulk();
  }

  function rowEl(r: Row, i: number) {
    const tr = h('tr', { 'data-id': r.id, class: [selected.has(r.id) ? 'picked' : '', pending.includes(r) ? 'unsaved' : ''].join(' ').trim() || undefined });
    tr.append(h('td', { class: 'sel' }, editable ? h('input', { type: 'checkbox', 'aria-label': `Select ${show(get(r, type.main)) || 'new item'}`, checked: selected.has(r.id),
      onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) selected.add(r.id); else selected.delete(r.id); tr.classList.toggle('picked'); drawBulk(); } }) : null));
    // The main words, with place and level underneath.
    const mainTd = h('td', { class: 'main-cell' }, cell(r, i, { key: type.main, label: type.mainLabel, edit: 'long' }, 0));
    if (type.placed || type.table === 'questions') {
      const problems = itemProblems(type, r);
      mainTd.append(h('div', { class: 'under' },
        type.placed ? cell(r, i, { key: 'place_kinds', label: 'Place', edit: 'select', options: ['', ...PLACES] }, 0.1) : null,
        type.id !== 'line' ? cell(r, i, { key: 'level', label: 'Level', edit: 'select', options: type.table === 'questions' ? ['easy', 'medium', 'hard'] : ['', 'easy', 'medium', 'hard'] }, 0.2) : null,
        problems.length ? h('span', { class: 'flag', title: problems.join('; ') }, '⚠ ', problems[0]) : null,
        pending.includes(r) ? h('span', { class: 'flag' }, 'Not saved yet: fill in ', type.required.filter(k => !show(get(r, k)).trim()).map(k => labelFor(k)).join(', ') || 'a field') : null));
    } else {
      const problems = itemProblems(type, r);
      if (problems.length) mainTd.append(h('div', { class: 'under' }, h('span', { class: 'flag', title: problems.join('; ') }, '⚠ ', problems[0])));
    }
    tr.append(mainTd);
    type.cols.forEach((c, n) => tr.append(h('td', {}, cell(r, i, c, n + 1))));
    if (type.table === 'questions') tr.append(h('td', { class: 'heard' }, h('span', { class: 'muted' }, 'New')));
    tr.append(h('td', {}, cell(r, i, { key: 'status', label: 'Status', edit: 'select', options: STATUSES }, type.cols.length + 1)));
    tr.append(h('td', { class: 'acts' },
      h('button', { class: 'round', 'aria-label': `Hear ${show(get(r, type.main))}`, title: 'Hear it', onclick: () => hear(type, r, changed.has(r.id) || pending.includes(r)) }, '🔊'),
      h('a', { class: 'round', href: '#/simulator', 'aria-label': 'Play in the Simulator', title: 'Play in the Simulator' }, '▶'),
      // Every field (category, origin, reviews, what Juniper says after) in the full editor, until stage 2's side panel.
      type.table === 'questions' && !pending.includes(r) ? h('button', { class: 'round more', 'aria-label': `All fields: ${show(get(r, type.main))}`, title: 'All fields',
        onclick: () => void editItem(ctx, 'questions', r, false, { after: async () => { const fresh = await attempt(() => ctx.api.list('questions', { limit: 5000 })); if (fresh) all.questions = fresh; changed.add(r.id); draw(); } }) }, '⋯') : null));
    return tr;
  }

  const labelFor = (key: string) => key === type.main ? type.mainLabel.toLowerCase() : type.cols.find(c => c.key === key)?.label.toLowerCase() ?? key.replace(/^data\./, '');

  // One cell: shows the value; click, Enter or typing edits it.
  function cell(r: Row, rowIndex: number, c: ColDef, colIndex: number) {
    const v = c.key === 'place_kinds' ? (r.place_kinds ?? [])[0] ?? '' : get(r, c.key);
    const display = () => {
      if (c.key === 'status') return statusChip(r.status);
      if (c.key === 'level') return levelChip(r.level);
      if (c.key === 'place_kinds') return h('span', { class: 'place' }, v || 'Anywhere');
      if (c.edit === 'list') return (v ?? []).length ? h('span', { class: 'chips' }, ...(v as string[]).map(x => h('span', { class: 'tag' }, x))) : h('span', { class: 'add' }, editable ? '+ Add' : '—');
      const text = show(v);
      return text ? h('span', { class: c.key === type.main ? 'main-text' : undefined }, text) : h('span', { class: 'add' }, editable && c.edit !== 'none' ? '+ Add' : '—');
    };
    const canEdit = editable && c.edit !== 'none';
    const el = h('div', { class: `cell${canEdit ? ' editable' : ''}`, 'data-row': String(rowIndex), 'data-col': String(colIndex), tabindex: canEdit ? '0' : undefined,
      role: canEdit ? 'button' : undefined, 'aria-label': canEdit ? `${c.label}: ${show(v) || 'empty'}. Press Enter to edit` : undefined }, display());
    if (!canEdit) return el;
    const start = (initial?: string) => editCell(el, r, c, initial);
    el.addEventListener('click', (e: MouseEvent) => { if (e.target === el || !el.contains(e.target as Node) || !el.querySelector('.editing')) start(); });
    el.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.target !== el) return;   // keys typed into the editor inside the cell are the editor's
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); start(); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && (c.edit === 'text' || c.edit === 'long' || c.edit === 'number' || c.edit === 'list')) { e.preventDefault(); start(e.key); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(el, e.key === 'ArrowDown' ? 'down' : 'up'); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); move(el, e.key === 'ArrowRight' ? 'right' : 'left'); }
    });
    return el;
  }

  // Focus the next editable cell: down/up keep the column, right/left (and Tab) walk along the row and wrap.
  function move(from: HTMLElement, dir: 'down' | 'up' | 'right' | 'left') {
    const cells = [...table.querySelectorAll<HTMLElement>('.cell.editable')].filter(x => x === from || !x.closest('.under'));   // place and level are reached by click or Tab key
    const at = cells.indexOf(from);
    if (at < 0) return;
    let next: HTMLElement | undefined;
    if (dir === 'right') next = cells[at + 1];
    else if (dir === 'left') next = cells[at - 1];
    else {
      const row = Number(from.dataset.row), col = from.dataset.col;
      next = cells.find(x => Number(x.dataset.row) === row + (dir === 'down' ? 1 : -1) && x.dataset.col === col);
    }
    next?.focus();
  }

  function editCell(el: HTMLElement, r: Row, c: ColDef, initial?: string) {
    if (el.querySelector('input, textarea, select')) return;
    const current = c.key === 'place_kinds' ? (r.place_kinds ?? [])[0] ?? '' : get(r, c.key);
    let input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    const warn = h('div', { class: 'dupe', role: 'status' });
    if (c.edit === 'select') {
      input = h('select', { 'aria-label': c.label }, ...(c.options ?? []).map(o => h('option', { value: o, selected: show(current) === o },
        c.key === 'status' ? STATUS_LABEL[o] : c.key === 'level' ? (o ? LEVEL_LABEL[o] : 'Any level') : c.key === 'place_kinds' ? (o || 'Anywhere') : o)));
    } else if (c.edit === 'long' || (c.edit === 'list' && c.lines)) {
      input = h('textarea', { 'aria-label': c.label, rows: c.lines ? 4 : 2 });
      input.value = initial ?? (c.lines ? (current ?? []).join('\n') : show(current));
      if (c.lines) input.placeholder = 'One on each line';
    } else {
      input = h('input', { 'aria-label': c.label, type: c.edit === 'number' ? 'number' : 'text' });
      input.value = initial ?? (c.edit === 'list' ? (current ?? []).join(', ') : show(current));
      if (c.edit === 'list') input.placeholder = 'Separate with commas';
    }
    if (c.key === type.main) {
      const check = () => {
        const near = closest(input.value, rows(), type.main, r.id);
        warn.replaceChildren(...(near ? ['⚠ Close to an existing one: ', h('q', {}, show(get(near.row, type.main)))] : []));
        const limit = type.table === 'questions' ? LIMITS.question : type.main === 'data.card' ? CARD_MAX : 0;
        if (limit && input.value.length > limit) warn.append(h('div', {}, `Longer than ${limit} letters`));
      };
      input.addEventListener('input', check);
      check();
    }
    const box = h('div', { class: 'editing' }, input, warn);
    el.replaceChildren(box);
    el.classList.add('is-editing');
    input.focus();
    if (initial !== undefined && 'setSelectionRange' in input) { const n = input.value.length; (input as HTMLInputElement).setSelectionRange(n, n); }
    let done = false, id = r.id;   // a new item gets its real id when it is first saved
    const finish = async (save: boolean, then?: 'down' | 'right' | 'left') => {
      if (done) return;
      done = true;
      el.classList.remove('is-editing');
      if (save) {
        const raw = input.value;
        let value: any = raw;
        if (c.edit === 'list') value = c.lines ? raw.split('\n').map(x => x.trim()).filter(Boolean) : parseList(raw);
        else if (c.edit === 'number') value = raw.trim() === '' ? null : Number(raw);
        else if (c.edit !== 'select') value = raw.trim();
        if (c.key === 'level' && value === '') value = null;
        const next = c.key === 'place_kinds' ? { ...r, place_kinds: value ? [value] : [] } : set(r, c.key, value);
        const same = (x: any) => JSON.stringify(x ?? (c.edit === 'list' || c.key === 'place_kinds' ? [] : ''));
        const before = c.key === 'place_kinds' ? r.place_kinds : get(r, c.key), after = c.key === 'place_kinds' ? next.place_kinds : get(next, c.key);
        if (same(before) !== same(after)) id = await commit(r, next);
      }
      if (el.querySelector('.editing')) draw();   // nothing changed: show the value again
      const target = table.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(id)}"] .cell[data-col="${el.dataset.col}"]`);
      if (target) { target.focus(); if (then) move(target, then); }
    };
    input.addEventListener('keydown', (e: Event) => {
      const k = e as KeyboardEvent;
      if (k.key === 'Escape') { k.preventDefault(); void finish(false); }
      else if (k.key === 'Enter' && !((c.edit === 'long' || c.lines) && k.shiftKey)) { k.preventDefault(); void finish(true, 'down'); }
      else if (k.key === 'Tab') { k.preventDefault(); void finish(true, k.shiftKey ? 'left' : 'right'); }
    });
    if (c.edit === 'select') input.addEventListener('change', () => void finish(true));
    input.addEventListener('blur', () => { setTimeout(() => void finish(true), 0); });
  }

  // Save a change. A new item is kept here until it has every required field, then created as a draft.
  async function commit(old: Row, next: Row): Promise<string> {
    const isPending = pending.includes(old);
    const list = all[type.table as 'questions' | 'content_items'];
    if (isPending) {
      const at = pending.indexOf(old);
      if (type.required.some(k => !show(get(next, k)).trim())) { pending[at] = next; draw(); return old.id; }
      next = { ...next, id: newId(type, next) };
      const saved = await attempt(() => ctx.api.save(type.table, next, true), 'Saved as a draft');
      if (!saved) { pending[at] = { ...next, id: old.id }; draw(); return old.id; }
      pending.splice(at, 1);
      list.unshift(saved);
      changed.add(saved.id);
      draw();
      return saved.id;
    }
    const saved = await attempt(() => ctx.api.save(type.table, next, false));
    if (!saved) { draw(); return old.id; }
    const at = list.findIndex(x => x.id === old.id);
    if (at >= 0) list[at] = saved;
    changed.add(saved.id);
    flash(saved.id);
    draw();
    return saved.id;
  }
  const flash = (id: string) => requestAnimationFrame(() => {
    const tr = table.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(id)}"]`);
    tr?.classList.add('saved'); setTimeout(() => tr?.classList.remove('saved'), 1200);
  });

  function addNew() {
    const blank: Row = type.table === 'questions'
      ? { id: `new-${Date.now()}`, kind: 'trivia', prompt: '', answer: '', accepted_answers: [], explanation: '', level: state.level && state.level !== '-' ? state.level : 'medium',
          place_kinds: state.place && state.place !== '-' ? [state.place] : [], origin: 'team', reviewed: [], status: 'draft' }
      : { id: `new-${Date.now()}`, type: type.id, level: state.level && state.level !== '-' ? state.level : null, place_kinds: state.place && state.place !== '-' ? [state.place] : [],
          data: type.id === 'gag' ? { sound: 'boing' } : type.id === 'dare' ? { seconds: 30 } : {}, origin: 'team', reviewed: [], status: 'draft', sources: [] };
    pending.unshift(blank);
    state.search = ''; search.value = '';
    draw();
    table.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(blank.id)}"] .cell[data-col="0"]`)?.click();
  }

  // --- Bulk actions ---
  // Juniper's recordings (Voice page): final lines use the best model, drafts the fast one. Marking final queues the
  // best-model recording; nothing records until someone starts it on the Voice page.
  async function voiceMark(list: Row[], status: 'final' | 'draft') {
    const keys = await linesOf(list.map(r => r.id));
    if (!keys.length) { toast('None of these has a recorded line yet: they get one at the next build.', true); return; }
    modal(status === 'final' ? 'Mark final?' : 'Mark draft?', h('p', {}, status === 'final'
      ? `${keys.length} recorded lines of ${list.length} selected will use the best model. Their recordings wait on the Voice page.`
      : `${keys.length} recorded lines of ${list.length} selected will use the fast model.`), [
      { label: 'Cancel' },
      { label: status === 'final' ? 'Mark final' : 'Mark draft', primary: true, run: async () => {
        if (!await attempt(() => ctx.api.voice().mark(keys, status), status === 'final' ? 'Marked final: see the Voice page to record' : 'Marked draft')) return false;
        selected.clear(); draw();
      } }]);
  }
  function drawBulk() {
    const ids = [...selected].filter(id => rows().some(r => r.id === id));
    bulk.hidden = !ids.length;
    if (!ids.length) { bulk.replaceChildren(); return; }
    const picked = () => rows().filter(r => selected.has(r.id));
    bulk.replaceChildren(h('strong', {}, `${ids.length} selected`), h('div', { class: 'bulk-acts' },
      type.id !== 'line' && type.id !== 'fact' ? h('button', { class: 'ghost', onclick: () => choose('Change level', 'level', type.table === 'questions' ? ['easy', 'medium', 'hard'] : ['', 'easy', 'medium', 'hard'], picked()) }, 'Change level') : null,
      type.placed ? h('button', { class: 'ghost', onclick: () => choose('Change place', 'place_kinds', ['', ...PLACES], picked()) }, 'Change place') : null,
      type.canCreate ? h('button', { class: 'ghost', onclick: () => void duplicate(picked()) }, 'Duplicate') : null,
      h('button', { class: 'ghost', onclick: () => void voiceMark(picked(), 'final') }, 'Mark final'),
      h('button', { class: 'ghost', onclick: () => void voiceMark(picked(), 'draft') }, 'Mark draft'),
      h('button', { class: 'ghost', onclick: () => void archive(picked()) }, 'Archive'),
      h('button', { class: 'ghost', 'aria-label': 'Clear the selection', onclick: () => { selected.clear(); draw(); } }, '×')));
  }

  async function many(list: Row[], change: (r: Row) => Row, done: string, isNew = false) {
    let ok = 0;
    const errors: string[] = [];
    const store = all[type.table as 'questions' | 'content_items'];
    for (const r of list) {
      try {
        const saved = await ctx.api.save(type.table, change(r), isNew);
        if (isNew) store.unshift(saved); else { const at = store.findIndex(x => x.id === r.id); if (at >= 0) store[at] = saved; }
        changed.add(saved.id);
        ok++;
      } catch (e: any) { errors.push(`${show(get(r, type.main)).slice(0, 40)}: ${e?.message ?? e}`); }
    }
    if (ok) toast(`${done}: ${ok}`);
    if (errors.length) toast(`${errors.length} couldn't be saved. ${errors[0]}`, true);
    draw();
  }

  function choose(title: string, key: 'level' | 'place_kinds', options: string[], list: Row[]) {
    const s = h('select', { 'aria-label': title, id: 'bulkpick' }, ...options.map(o => h('option', { value: o },
      key === 'level' ? (o ? LEVEL_LABEL[o] : 'Any level') : (o || 'Anywhere'))));
    modal(title, h('div', { class: 'form' }, h('label', { for: 'bulkpick' }, `For ${list.length} selected`), s), [
      { label: 'Cancel' },
      { label: 'Change', primary: true, run: async () => {
        const v = s.value;
        await many(list, r => key === 'level' ? { ...r, level: v || null } : { ...r, place_kinds: v ? [v] : [] }, 'Changed');
      } }]);
  }

  async function duplicate(list: Row[]) {
    await many(list, r => {
      const words = `${show(get(r, type.main))} (copy)`;
      const copy = set({ ...r, status: 'draft', origin: r.origin === 'ai' ? 'ai' : 'team', reviewed: [] }, type.main, words);
      return { ...copy, id: newId(type, copy) };
    }, 'Duplicated as drafts', true);
    selected.clear(); draw();
  }

  async function archive(list: Row[]) {
    if (type.id === 'line' || type.id === 'fact') {
      toast(type.id === 'line' ? 'Juniper\'s lines can\'t be archived: the game needs every one. Change the words instead.' : 'Place facts can\'t be archived: the map needs them. Change the words instead.', true);
      return;
    }
    modal('Archive these?', h('p', {}, `${list.length} will leave the game at the next publish. Archived items stay in the history and can be brought back.`), [
      { label: 'Cancel' },
      { label: 'Archive', danger: true, run: async () => { await many(list, r => ({ ...r, status: 'archived' }), 'Archived'); selected.clear(); draw(); } }]);
  }

  // --- Paste many ---
  function pasteMany() {
    const area = h('textarea', { id: 'pastebox', rows: 8, 'aria-label': 'Rows to paste', placeholder: type.paste.map(k => labelOf(type, k)).join(' | ') });
    const preview = h('div', { class: 'paste-preview', 'aria-live': 'polite' });
    let parsed: Pasted[] = [];
    const update = () => {
      parsed = parsePaste(type, area.value, rows(), r => newId(type, r));
      const good = parsed.filter(p => !p.problems.length).length;
      preview.replaceChildren(parsed.length ? h('div', {},
        h('p', { class: 'muted' }, `${good} ready to import as drafts, ${parsed.length - good} with problems (left out).`),
        h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ...type.paste.map(k => h('th', {}, labelOf(type, k))), h('th', {}, 'Check'))),
          h('tbody', {}, ...parsed.map(p => h('tr', { class: p.problems.length ? 'bad-row' : undefined },
            ...type.paste.map(k => h('td', {}, k === 'level' ? levelChip(p.row.level) : show(get(p.row, k)))),
            h('td', {}, p.problems.length ? h('span', { class: 'bad' }, p.problems.join('; ')) : h('span', { class: 'ready-ok' }, 'Good')))))))) : h('span'));
    };
    area.addEventListener('input', update);
    modal(`Paste many ${type.label.toLowerCase()}`, h('div', {},
      h('p', { class: 'muted' }, 'Paste rows from a spreadsheet, or type one per line with | between the parts: ', h('code', {}, type.paste.map(k => labelOf(type, k)).join(' | ')),
        '. Level is easy, medium or hard. Good rows are imported as drafts; nothing is published.'),
      area, preview), [
      { label: 'Cancel' },
      { label: 'Import good rows', primary: true, run: async () => {
        update();
        const good = parsed.filter(p => !p.problems.length).map(p => p.row);
        if (!good.length) { toast('No good rows to import', true); return false; }
        await many(good, r => r, 'Imported as drafts', true);
      } }]);
  }

  if(editable&&type.id==='questions'){
    const file=h('input',{type:'file',accept:'.json,application/json',hidden:true,'aria-label':'Community question file'});
    file.onchange=async()=>{
      const item=file.files?.[0];file.value='';
      if(!item)return;
      try{
        if(item.size>8192)throw Error('Choose a single small question file.');
        const draft=communityRow(JSON.parse(await item.text()));
        if(questions.some(q=>norm(q.prompt)===norm(draft.prompt)))throw Error('Already in the library.');
        const row={...draft,id:newId(type,draft)};
        modal('Review community draft',h('div',{},
          h('p',{},'Public contributor · ',draft.sources[1]),h('p',{},'Source · ',draft.sources[0]),
          h('h3',{},draft.prompt),h('p',{},draft.answer),h('p',{},draft.explanation),
          h('p',{},'Check attribution and facts. AI and human reviews are required before publishing.')),
          [{label:'Cancel'},{label:'Save as draft',primary:true,run:async()=>{
            const saved=await attempt(()=>ctx.api.save('questions',row,true),'Community draft saved');
            if(!saved)return false;
            questions.unshift(saved);draw();
          }}]);
      }catch(error){toast(error instanceof SyntaxError?'Invalid question file.':(error as Error).message,true);}
    };
    actions.append(file,h('button',{onclick:()=>file.click()},'Import community question'),
      h('a',{href:'/contribute.html',target:'_blank',rel:'noopener'},'Contributor form'));
  }
  draw();
  return h('div', { class: 'library' }, h('div', { class: 'lib-head' }, tabs, actions), top, filters, bulk, wrap, foot);
}
