// Small DOM helpers for the dashboard. Text always goes in through textContent, never innerHTML, so content and
// database messages can't inject markup.

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | ((e: any) => void) | undefined | null>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as any);
    else if (k === 'class') el.className = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

export function toast(text: string, bad = false) {
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: bad ? 'alert' : 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), bad ? 7000 : 3500);
}

// Runs an action, showing the database's message if it refuses.
export async function attempt<T>(fn: () => Promise<T>, done?: string): Promise<T | undefined> {
  try {
    const r = await fn();
    if (done) toast(done);
    return r;
  } catch (e: any) {
    toast(e?.message ?? String(e), true);
    return undefined;
  }
}

// The same, for actions that return nothing: true when it worked.
export async function succeeded(fn: () => Promise<unknown>, done?: string): Promise<boolean> {
  try {
    await fn();
    if (done) toast(done);
    return true;
  } catch (e: any) {
    toast(e?.message ?? String(e), true);
    return false;
  }
}

export function modal(title: string, body: Node, actions: Array<{ label: string; primary?: boolean; danger?: boolean; run?: () => Promise<boolean | void> | boolean | void }>) {
  const close = () => back.remove();
  const back = h('div', { class: 'modal-back', onclick: (e: MouseEvent) => { if (e.target === back) close(); } },
    h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('header', {}, h('h2', {}, title), h('button', { class: 'icon', 'aria-label': 'Close', onclick: close }, '×')),
      h('div', { class: 'modal-body' }, body),
      h('footer', {}, ...actions.map(a => h('button', {
        class: a.primary ? 'primary' : a.danger ? 'danger' : 'quiet',
        onclick: async (e: MouseEvent) => {
          const b = e.currentTarget as HTMLButtonElement;
          b.disabled = true;
          try { if ((await a.run?.()) !== false) close(); } finally { b.disabled = false; }
        },
      }, a.label)))));
  document.body.append(back);
  (back.querySelector('input, textarea, select, button.primary') as HTMLElement | null)?.focus();
  return close;
}

export function pill(status: string) {
  return h('span', { class: `pill s-${status}` }, status);
}

export function stat(label: string, value: string | number, sub?: string) {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, String(value)), sub ? h('div', { class: 'stat-sub' }, sub) : null);
}

export function card(title: string, ...children: Child[]) {
  return h('section', { class: 'card' }, h('h2', {}, title), ...children);
}

export function empty(text: string) { return h('p', { class: 'empty' }, text); }

export function table<T>(cols: Array<{ label: string; cell: (r: T) => Child; class?: string }>, rows: T[], onRow?: (r: T) => void) {
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ...cols.map(c => h('th', { class: c.class }, c.label)))),
    h('tbody', {}, ...rows.map(r => h('tr', { class: onRow ? 'clickable' : undefined, tabindex: onRow ? 0 : undefined,
      onclick: onRow ? () => onRow(r) : undefined, onkeydown: onRow ? (e: KeyboardEvent) => { if (e.key === 'Enter') onRow(r); } : undefined },
      ...cols.map(c => h('td', { class: c.class }, c.cell(r))))))));
}

export const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

// Form fields described as data, read back into a row.
export type Field = {
  name: string; label: string; help?: string;
  type: 'text' | 'textarea' | 'number' | 'select' | 'list' | 'checkbox' | 'checks' | 'json';
  options?: string[]; required?: boolean; readOnlyAfterCreate?: boolean; min?: number; max?: number;
};

export function form(fields: Field[], row: Record<string, any>, isNew: boolean) {
  const el = h('div', { class: 'form' });
  for (const f of fields) {
    const id = `f-${f.name}`;
    const v = row[f.name];
    let input: HTMLElement;
    if (f.type === 'textarea' || f.type === 'json') {
      input = h('textarea', { id, name: f.name, rows: f.type === 'json' ? 4 : 3, required: f.required });
      (input as HTMLTextAreaElement).value = f.type === 'json' ? JSON.stringify(v ?? null, null, 2) : v ?? '';
    } else if (f.type === 'select') {
      input = h('select', { id, name: f.name }, ...(f.options ?? []).map(o => h('option', { value: o, selected: o === (v ?? '') }, o || '—')));
      (input as HTMLSelectElement).value = v ?? '';
    } else if (f.type === 'checkbox') {
      input = h('input', { id, name: f.name, type: 'checkbox', checked: !!v });
    } else if (f.type === 'checks') {   // pick any of a fixed list: no typing, no JSON
      const on = new Set<string>(v ?? []);
      input = h('div', { id, class: 'checks', 'data-name': f.name, role: 'group', 'aria-label': f.label },
        ...(f.options ?? []).map(o => h('label', { class: 'chk' }, h('input', { type: 'checkbox', value: o, checked: on.has(o) }), o)));
    } else {
      input = h('input', { id, name: f.name, type: f.type === 'number' ? 'number' : 'text', required: f.required, min: f.min, max: f.max });
      (input as HTMLInputElement).value = f.type === 'list' ? (v ?? []).join(', ') : v ?? '';
    }
    if (f.readOnlyAfterCreate && !isNew) input.setAttribute('disabled', '');
    if (f.type === 'checks') { el.append(h('div', { class: 'label' }, f.label, f.help ? h('small', {}, f.help) : null), input); continue; }
    el.append(h('label', { for: id, class: f.type === 'checkbox' ? 'check' : undefined }, f.label, f.help ? h('small', {}, f.help) : null), input);
  }
  return {
    el,
    read(): Record<string, any> {
      const out: Record<string, any> = {};
      for (const f of fields) {
        if (f.type === 'checks') {
          out[f.name] = [...el.querySelectorAll<HTMLInputElement>(`[data-name="${f.name}"] input:checked`)].map(i => i.value);
          continue;
        }
        const input = el.querySelector(`[name="${f.name}"]`) as HTMLInputElement;
        const raw = input.value;
        if (f.type === 'checkbox') out[f.name] = input.checked;
        else if (f.type === 'number') out[f.name] = raw === '' ? null : Number(raw);
        else if (f.type === 'list') out[f.name] = raw.split(',').map(s => s.trim()).filter(Boolean);
        else if (f.type === 'json') out[f.name] = raw.trim() ? JSON.parse(raw) : null;
        else out[f.name] = raw === '' && !f.required ? null : raw;
      }
      return out;
    },
  };
}
