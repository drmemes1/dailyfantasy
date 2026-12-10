// The dashboard pages other than the catalog editors. Each page asks the database for what it shows; numbers are
// real counts or nothing at all, never placeholders that look like data.
import { can } from './api';
import type { ConfigEntry, Preview } from './api';
import { catalogPage } from './catalog';
import { simulatorPage } from './simulator';
import { minigamesPage } from './minigames';
import { reviewPage } from './review';
import { landmarksPage } from './landmarks';
import { financesPage } from './finances';
import { voicePage, rerecordWarning } from './voice';
import { library } from './library';
import { KINDS, problemList, problems, readinessContext, readyPill } from './ready-ui';
import { verdict } from './readiness';
import type { Ctx } from './catalog';
import { attempt, card, empty, h, modal, pill, stat, succeeded, table, toast, when } from './ui';

export interface Page { id: string; label: string; icon: string; allowed: (p: string[]) => boolean; render: (ctx: Ctx) => Promise<HTMLElement> }

const total = (m: Partial<Record<string, number>> = {}) => Object.values(m).reduce<number>((a, b) => a + (b ?? 0), 0);

async function overview(ctx: Ctx) {
  const o = await ctx.api.overview();
  const cat = o.catalog;
  const stats = h('div', { class: 'stats' },
    stat('Published questions', cat.questions?.published ?? 0, `${total(cat.questions)} in all, ${cat.questions?.review ?? 0} waiting for review`),
    stat('Library items', cat.library?.published ?? 0, `facts, surprises and Juniper's lines: ${total(cat.library)} in all, ${cat.library?.review ?? 0} waiting for review`),
    stat('Rides in the garage', cat.vehicles?.published ?? 0, `${total(cat.vehicles)} in all`),
    stat('Collectibles', cat.collectibles?.published ?? 0, `${total(cat.collectibles)} in all`),
    stat('Expeditions', cat.expeditions?.published ?? 0, `${total(cat.expeditions)} in all`),
    stat('Families', o.families, `${o.accounts} grown-up accounts`),
    stat('Gems earned, 7 days', o.gems_earned_7d, `${o.gems_spent_7d} spent`),
    stat('New discoveries, 7 days', o.discoveries_7d),
    stat('Deletion requests', o.deletion_requests_pending, 'waiting'),
  );
  const p = o.latest_publication;
  const review = await attempt(() => ctx.api.list('questions', { status: 'review', limit: 8 })) ?? [];
  // Juniper's recordings this month (Voice page): quiet if the recordings table isn't there yet.
  const v = await ctx.api.voice().usage().catch(() => null), vb = v?.by_reason ?? {};
  const voice = v ? card('Juniper\'s recordings this month', h('div', { class: 'stats' },
    stat('Characters', v.chars.toLocaleString('en'), v.month), stat('Credits', Math.round(v.credits ?? 0).toLocaleString('en')),
    stat('New lines', (vb.new ?? 0).toLocaleString('en'), `${Math.round(v.credits_by_reason?.new ?? 0).toLocaleString('en')} credits`),
    stat('Edited lines', (vb.edited ?? 0).toLocaleString('en'), `${Math.round(v.credits_by_reason?.edited ?? 0).toLocaleString('en')} credits`),
    stat('Final upgrades', (vb.final ?? 0).toLocaleString('en'), `${Math.round(v.credits_by_reason?.final ?? 0).toLocaleString('en')} credits`)),
    h('a', { class: 'button quiet', href: '#/voice' }, 'Voice')) : h('span');
  return h('div', {}, stats, voice,
    h('div', { class: 'grid2' },
      card('Live content',
        p ? h('p', {}, 'Version ', h('code', {}, p.version), ` published ${when(p.published_at)}: `,
              Object.entries(p.item_counts).map(([k, v]) => `${v} ${k}`).join(', '), '.')
          : empty('Nothing published from the dashboard yet. The game uses the content built into it.'),
        can(ctx.perms, 'content.publish') ? h('a', { class: 'button quiet', href: '#/publishing' }, 'Publish changes') : null),
      card('Waiting for review', review.length
        ? h('ul', { class: 'plain' }, ...review.map(r => h('li', {}, r.prompt)))
        : empty('Nothing is waiting for review.'))));
}

async function economy(ctx: Ctx) {
  const rewards = await catalogPage(ctx, 'reward_definitions', 'Gems are earned by playing together and spent on rides. They are never sold for money, and nothing rewards speed.');
  const cfg = (await attempt(() => ctx.api.config()) ?? []).filter(c => c.key.startsWith('economy.'));
  const out = h('div', {}, card('Limits', cfg.length ? configTable(ctx, cfg) : empty('You can\'t see the economy settings.')), card('Rewards', rewards));
  if (can(ctx.perms, 'content.read')) {
    const [rw, vs] = await Promise.all([attempt(() => ctx.api.list('reward_definitions', { status: 'published' })), attempt(() => ctx.api.list('vehicles', { status: 'published' }))]);
    const cap = Number(cfg.find(c => c.key === 'economy.daily_earn_cap')?.value ?? 300);
    out.insertBefore(simulator(ctx, rw ?? [], vs ?? [], cap), out.firstChild);
  }
  if (can(ctx.perms, 'economy.read')) {
    const result = h('div', {});
    out.append(card('Check wallets',
      h('p', { class: 'muted' }, 'Compares every cached balance with the sum of its ledger. Differences mean a bug, never a reason to edit a balance by hand.'),
      h('button', { class: 'quiet', onclick: async () => {
        const rows = await attempt(() => ctx.api.reconcile());
        if (!rows) return;
        const bad = rows.filter(r => r.cached_balance !== r.ledger_sum || r.ledger_sum !== r.last_balance_after);
        result.replaceChildren(h('p', {}, `${rows.length} wallets checked. `, bad.length ? h('strong', { class: 'bad' }, `${bad.length} differ.`) : 'All match.'));
      } }, 'Check now'), result));
  }
  if (can(ctx.perms, 'economy.adjust')) {
    const profile = h('input', { placeholder: 'Player profile id', 'aria-label': 'Player profile id' });
    const amount = h('input', { type: 'number', placeholder: 'Gems, + or −', 'aria-label': 'Gems' });
    const reason = h('input', { placeholder: 'Reason (at least 10 characters)', 'aria-label': 'Reason' });
    out.append(card('Adjust a wallet',
      h('p', { class: 'muted' }, 'For support: a correction is a new ledger entry with your name and reason on it. Get the profile id from a family summary.'),
      h('div', { class: 'toolbar' }, profile, amount, reason,
        h('button', { class: 'quiet', onclick: () => succeeded(() => ctx.api.adjustWallet(profile.value.trim(), Number(amount.value), reason.value), 'Adjusted') }, 'Adjust'))));
  }
  return out;
}

async function families(ctx: Ctx) {
  const out = h('div', {}, h('p', { class: 'intro' }, 'Support sees counts, roles and dates, never nicknames or children\'s data. Every lookup is logged with its reason.'));
  if (can(ctx.perms, 'families.read')) {
    const email = h('input', { type: 'email', placeholder: 'Parent\'s email', 'aria-label': 'Parent\'s email' });
    const reason = h('input', { placeholder: 'Reason, like the support ticket', 'aria-label': 'Reason' });
    const result = h('div', {});
    const summary = async (id: string) => {
      const s = await attempt(() => ctx.api.familySummary(id, reason.value));
      if (!s) return;
      result.append(card(`Family ${id.slice(0, 8)}`,
        h('p', {}, `Created ${when(s.created_at)} · ${s.adults} grown-up${s.adults === 1 ? '' : 's'}`),
        table([
          { label: 'Profile', cell: (p: any) => h('code', {}, p.id) }, { label: 'Kind', cell: (p: any) => p.kind },
          { label: 'Gems', cell: (p: any) => p.balance }, { label: 'Collectibles', cell: (p: any) => p.collectibles }, { label: 'Rides', cell: (p: any) => p.vehicles },
        ], s.players ?? []),
        h('p', { class: 'muted' }, `Consents: ${(s.consents ?? []).map((c: any) => `${c.purpose}${c.revoked_at ? ' (revoked)' : ''}`).join(', ') || 'none'}`)));
    };
    out.append(card('Find a family',
      h('div', { class: 'toolbar' }, email, reason, h('button', { class: 'primary', onclick: async () => {
        const found = await attempt(() => ctx.api.findFamilies(email.value, reason.value));
        if (!found) return;
        result.replaceChildren(found.length
          ? table([{ label: 'Family', cell: (f: any) => h('code', {}, f.family_id) }, { label: 'Their role', cell: (f: any) => f.role }, { label: 'Since', cell: (f: any) => when(f.joined_at) }], found, f => void summary(f.family_id))
          : empty('No family for that email.'));
      } }, 'Find')), result));
  }
  if (can(ctx.perms, 'privacy.manage')) {
    const list = h('div', {});
    const load = async () => {
      const rows = await attempt(() => ctx.api.deletionRequests()) ?? [];
      list.replaceChildren(rows.length ? table([
        { label: 'Requested', cell: r => when(r.requested_at) }, { label: 'Status', cell: r => pill(r.status) },
        { label: '', cell: r => r.status === 'pending' ? h('button', { class: 'danger small', onclick: (e: Event) => { e.stopPropagation(); modal('Delete this account?',
          h('p', {}, 'This deletes every family where this person is the only grown-up, hands the others to another grown-up, then deletes the sign-in. It cannot be undone.'),
          [{ label: 'Cancel' }, { label: 'Delete account', danger: true, run: async () => { if (!await succeeded(() => ctx.api.processDeletion(r.id), 'Deleted')) return false; await load(); } }]); } }, 'Process') : when(r.processed_at) },
      ], rows) : empty('No deletion requests.'));
    };
    await load();
    out.append(card('Deletion requests', list));
  }
  return out;
}

/** One card per setting, stacked so it fits any screen: what it is, its current value, the right control for its type,
 *  a note, Save (with a confirmation) and its history. */
function configTable(ctx: Ctx, rows: ConfigEntry[]) {
  const manage = can(ctx.perms, 'config.manage');
  const show = (v: unknown) => typeof v === 'string' ? (v ? v : '(empty)') : typeof v === 'boolean' ? (v ? 'On' : 'Off') : JSON.stringify(v);
  const list = h('div', { class: 'settings-list' });
  for (const c of rows) {
    const id = 'cfg-' + c.key.replace(/[^a-z0-9]/g, '-');
    const status = c.is_locked ? 'Locked: changes only by a migration' : c.version ? `Changed (version ${c.version})` : 'Default';
    const box = h('div', { class: 'setting', id }, h('div', { class: 'setting-head' }, h('code', {}, c.key), h('span', { class: 'muted small' }, status)),
      h('p', { class: 'muted' }, c.description, c.min_value != null ? ` Allowed: ${c.min_value} to ${c.max_value}.` : ''),
      h('p', {}, 'Now: ', h('strong', {}, show(c.value))));
    if (manage && !c.is_locked) {
      const input = c.value_type === 'boolean'
        ? h('input', { type: 'checkbox', checked: c.value === true, 'aria-label': 'New value for ' + c.key }) as HTMLInputElement
        : h('input', { type: c.value_type === 'string' || c.value_type === 'json' ? 'text' : 'number', value: c.value_type === 'string' ? String(c.value ?? '') : JSON.stringify(c.value),
            step: c.value_type === 'integer' ? '1' : 'any', min: c.min_value ?? undefined, max: c.max_value ?? undefined, 'aria-label': 'New value for ' + c.key }) as HTMLInputElement;
      const note = h('input', { placeholder: 'Why you changed it (kept in the history)', 'aria-label': 'Note for ' + c.key }) as HTMLInputElement;
      const read = (): { ok: true; v: unknown } | { ok: false; why: string } => {
        if (c.value_type === 'boolean') return { ok: true, v: input.checked };
        if (c.value_type === 'string') return { ok: true, v: input.value.trim() };
        if (c.value_type === 'json') { try { return { ok: true, v: JSON.parse(input.value) }; } catch { return { ok: false, why: 'That is not valid JSON.' }; } }
        const n = Number(input.value);
        if (input.value.trim() === '' || !isFinite(n)) return { ok: false, why: 'Enter a number.' };
        if (c.value_type === 'integer' && !Number.isInteger(n)) return { ok: false, why: 'Enter a whole number.' };
        if ((c.min_value != null && n < c.min_value) || (c.max_value != null && n > c.max_value)) return { ok: false, why: `Enter a number from ${c.min_value} to ${c.max_value}.` };
        return { ok: true, v: n };
      };
      const save = h('button', { class: 'primary small', onclick: () => {
        const r = read();
        if (!r.ok) { toast(r.why, true); return; }
        if (JSON.stringify(r.v) === JSON.stringify(c.value)) { toast('That is already the value.'); return; }
        if (note.value.trim().length < 5) { toast('Add a short note saying why (5 letters or more).', true); note.focus(); return; }
        void rerecordWarning(ctx, c.key).then(warn => modal('Change this setting?', h('div', {}, h('p', {}, h('code', {}, c.key)), h('p', {}, `From ${show(c.value)} to ${show(r.v)}.`), h('p', { class: 'muted' }, note.value),
          warn ? h('p', { class: 'bad' }, warn) : h('span')),
          [{ label: 'Cancel' }, { label: 'Save', primary: true, run: async () => {
            if (!await succeeded(() => ctx.api.setConfig(c.key, r.v, note.value.trim()), 'Saved')) return false;
            void render();
          } }]));
      } }, 'Save');
      box.append(h('div', { class: 'setting-edit' }, h('label', {}, 'New value', input), h('label', {}, 'Note', note), save));
    }
    const hist = h('div', { class: 'history' });
    box.append(h('button', { class: 'quiet small', onclick: () => {
      void ctx.api.configHistory(c.key).then(vs => hist.replaceChildren(vs.length
        ? h('ol', {}, ...vs.map(v => h('li', {}, `v${v.version}: ${show(v.value)} · ${v.note} · ${when(v.created_at)} `,
            manage && !c.is_locked && v.version !== c.version ? h('button', { class: 'quiet small', onclick: () => modal('Go back to version ' + v.version + '?', h('p', {}, `${c.key}: ${show(v.value)}`),
              [{ label: 'Cancel' }, { label: 'Use this', primary: true, run: async () => { if (!await succeeded(() => ctx.api.rollbackConfig(c.key, v.version), 'Rolled back')) return false; void render(); } }]) }, 'Use this') : null)))
        : empty('Never changed: using the default.')));
    } }, 'History'), hist);
    list.append(box);
  }
  return list;
}

async function settings(ctx: Ctx, tab = location.hash.split('/')[2] ?? '') {
  const tabs = [
    { id: 'config', label: 'Configuration', ok: can(ctx.perms, 'config.read') },
    { id: 'flags', label: 'Feature flags', ok: true },
    { id: 'staff', label: 'Staff and roles', ok: can(ctx.perms, 'admin.roles.read') },
    { id: 'tesla', label: 'Tesla', ok: can(ctx.perms, 'system.read') || can(ctx.perms, 'config.manage') },
    { id: 'audit', label: 'Audit log', ok: can(ctx.perms, 'audit.read') },
  ].filter(t => t.ok);
  const current = tabs.find(t => t.id === tab) ?? tabs[0];
  const nav = h('nav', { class: 'tabs' }, ...tabs.map(t => h('a', { href: `#/settings/${t.id}`, class: t === current ? 'active' : undefined }, t.label)));
  let body: HTMLElement;
  switch (current.id) {
    case 'config': body = configTable(ctx, await ctx.api.config()); break;
    case 'flags': {
      const flags = await ctx.api.flags();
      body = h('div', {}, h('p', { class: 'intro' }, 'Features that are built but not live stay off. The game\'s built-in defaults are in flags.json; these override them once the game reads them.'),
        table([
          { label: 'Flag', cell: f => h('div', {}, h('code', {}, f.key), h('div', { class: 'muted' }, f.description)) },
          { label: 'On', cell: f => h('input', { type: 'checkbox', checked: f.enabled, disabled: !can(ctx.perms, 'config.manage'), 'aria-label': f.key,
              onchange: async (e: Event) => { const el = e.target as HTMLInputElement; if (!await succeeded(() => ctx.api.setFlag(f.key, el.checked), `${f.key} ${el.checked ? 'on' : 'off'}`)) el.checked = !el.checked; } }) },
        ], flags));
      break;
    }
    case 'tesla': {
      // docs/TESLA.md. Registering tells Tesla our domain; Tesla checks the public key there. Once per region.
      const usage = can(ctx.perms, 'system.read') ? await ctx.api.teslaUsage().catch(() => null) : null;
      const out = h('pre', { class: 'muted', id: 'teslaout' });
      body = h('div', {},
        h('p', { class: 'intro' }, 'Families link their Tesla on the account page; Groo then reads the gear and the route, live and read-only. Each read is a paid request to Tesla, stopped at the daily cap (the configuration key tesla.daily_requests).'),
        usage ? h('div', { class: 'stats' }, stat('Requests today', usage.requests), stat('Daily cap', usage.cap), stat('Families linked', usage.families_linked), stat('Cars linked', usage.cars_linked ?? 0)) : null,
        h('h3', {}, 'Register with Tesla'),
        h('p', { class: 'muted' }, 'Once, before any family can link (and again if the site moves). Needs GROO_TESLA=on in Vercel and the public key live at /.well-known/appspecific/com.tesla.3p.public-key.pem.'),
        h('button', { class: 'primary', id: 'teslareg', disabled: !can(ctx.perms, 'config.manage'), onclick: async () => {
          out.textContent = 'Asking Tesla…';
          const r: { ok: boolean; status: number; body: Record<string, any> } = await ctx.api.teslaRegister().catch(e => ({ ok: false, status: 0, body: { error: String(e) } }));
          out.textContent = r.ok ? `Registered ${r.body.domain} (${r.body.region}). Tesla has our public key on file.` : `Not registered (${r.status}): ${JSON.stringify(r.body)}`;
          toast(r.ok ? 'Registered with Tesla' : 'Tesla registration failed', !r.ok);
        } }, 'Register with Tesla'),
        out);
      break;
    }
    case 'staff': {
      const [staff, roles] = await Promise.all([ctx.api.staff(), ctx.api.roles()]);
      const manage = can(ctx.perms, 'admin.roles.manage');
      const email = h('input', { type: 'email', placeholder: 'Their email (they sign in once first)', 'aria-label': 'Email' });
      const role = h('select', { 'aria-label': 'Role' }, ...roles.map(r => h('option', { value: r.id }, r.name)));
      body = h('div', {},
        manage ? h('div', { class: 'toolbar' }, email, role, h('button', { class: 'primary', onclick: async () => {
          if (await succeeded(() => ctx.api.grantRole(email.value, role.value), 'Role granted')) void render();
        } }, 'Grant role')) : null,
        table([
          { label: 'Email', cell: s => s.email },
          { label: 'Roles', cell: s => h('div', { class: 'chips' }, ...s.roles.map(r => h('span', { class: 'chip' }, roles.find(x => x.id === r)?.name ?? r,
              manage ? h('button', { class: 'chip-x', 'aria-label': `Remove ${r}`, onclick: async () => { if (await succeeded(() => ctx.api.revokeRole(s.user_id, r), 'Role removed')) void render(); } }, '×') : null))) },
          { label: 'Since', cell: s => when(s.granted_at) },
        ], staff),
        h('h3', {}, 'What each role can do'),
        table([{ label: 'Role', cell: r => h('div', {}, h('div', { class: 'strong' }, r.name), h('div', { class: 'muted' }, r.description)) },
               { label: 'Permissions', cell: r => r.permissions.join(', ') }], roles),
        h('p', { class: 'muted' }, 'Every admin permission needs a second factor. The last super admin can\'t be removed.'));
      break;
    }
    default: {
      const entries = await ctx.api.audit({ limit: 200 });
      body = entries.length ? table([
        { label: 'When', cell: e => when(e.created_at) }, { label: 'Action', cell: e => h('code', {}, e.action) },
        { label: 'Target', cell: e => `${e.target_type} ${e.target_id}`.trim() },
        { label: 'Who', cell: e => e.actor_id ? h('code', {}, e.actor_id.slice(0, 8)) : 'system' },
        { label: 'Details', cell: e => h('span', { class: 'muted' }, JSON.stringify(e.details).slice(0, 140)) },
      ], entries) : empty('Nothing logged yet.');
    }
  }
  return h('div', {}, nav, body);
}

// What this deployment of the game carries: the build records it in content/bundle.json (tools/published.py).
async function deployed(): Promise<{ source: string; version?: string; fallback?: string; questions?: number; bundle?: string } | null> {
  try {
    const r = await fetch('/content/bundle.json', { cache: 'no-store' });
    if (!r.ok) return null;
    const b = await r.json();
    return { ...(b.publication ?? { source: 'files' }), bundle: b.version };
  } catch { return null; }
}

// Every change, the first few in view and the rest a click away (the database sends at most 500).
function changeList(entries: Preview['changes']['entries']) {
  const li = (e: Preview['changes']['entries'][number]) => h('li', {}, pill(e.change), ` ${e.section} `, h('code', {}, e.id));
  const shown = h('ul', { class: 'plain changes' }, ...entries.slice(0, 12).map(li));
  return entries.length <= 12 ? shown
    : h('div', {}, shown, h('details', {}, h('summary', {}, `Show all ${entries.length}`), h('ul', { class: 'plain changes' }, ...entries.slice(12).map(li))));
}

// Everything not archived, by kind: how much is ready, and what the rest still needs.
async function readinessCard(ctx: Ctx) {
  const rctx = await readinessContext(ctx.api, KINDS);
  const names = { questions: 'Questions', collectibles: 'Collectibles', vehicles: 'Rides', expeditions: 'Expeditions' } as const;
  const sections = await Promise.all(KINDS.map(async kind => {
    const rows = ((await attempt(() => ctx.api.list(kind, { limit: 5000 }))) ?? []).filter(r => r.status !== 'archived');
    const checked = rows.map(r => ({ r, list: problems(kind, r, rctx) }));
    const count = (v: string) => checked.filter(x => verdict(x.list) === v).length;
    const todo = checked.filter(x => ['blocks', 'missing'].includes(verdict(x.list)));
    return { kind, rows, checked, todo, ready: count('ready') + count('note'), missing: count('missing'), blocks: count('blocks') };
  }));
  return card('Readiness',
    h('p', { class: 'muted' }, 'Everything not archived, checked with the same rules as the game build. Blocked: the build would leave it out or publishing would refuse it. Unfinished: artwork, narration or details still to add.'),
    table([
      { label: 'Kind', cell: s => names[s.kind] },
      { label: 'Ready', cell: s => h('span', { class: 'ok' }, String(s.ready)) },
      { label: 'Unfinished', cell: s => h('span', { class: s.missing ? 'thin' : 'ok' }, String(s.missing)) },
      { label: 'Blocked', cell: s => h('span', { class: s.blocks ? 'gap' : 'ok' }, String(s.blocks)) },
    ], sections),
    ...sections.filter(s => s.todo.length).map(s => h('details', { class: 'todo' }, h('summary', {}, `${names[s.kind]}: ${s.todo.length} to finish`),
      h('ul', { class: 'plain todo-list' }, ...s.todo.slice(0, 200).map(x => h('li', {}, readyPill(x.list), ' ', h('code', {}, x.r.id), ' ', h('span', { class: 'muted' }, x.r.name ?? x.r.prompt ?? ''), problemList(x.list.filter(p => p.level !== 'note'))))),
      s.todo.length > 200 ? h('p', { class: 'muted' }, `and ${s.todo.length - 200} more`) : null)));
}

const historyCard = (el: HTMLElement) => { el.classList.add('pub-history'); return el; };

async function publishing(ctx: Ctx) {
  const publish = can(ctx.perms, 'content.publish');
  const [pubs, preview, here] = await Promise.all([attempt(() => ctx.api.publications()), attempt(() => ctx.api.preview()), deployed()]);
  const live = pubs?.[0];
  const carries = !here ? empty('Could not read what this deployment carries.')
    : here.source === 'database'
      ? h('p', {}, 'Published version ', h('code', {}, here.version ?? '?'), `: ${here.questions ?? 0} questions from the database.`)
      : h('p', {}, 'The questions in the content files (bundle ', h('code', {}, here.bundle ?? '?'), ').',
          here.fallback ? h('span', { class: 'muted' }, ` The build tried the database but ${here.fallback}.`) : '');
  const behind = live && here && (here.source !== 'database' || here.version !== live.version);
  const out = h('div', {},
    h('p', { class: 'intro' }, 'Publishing writes one new version of everything marked published. The game picks it up at its next build: the build checks every question again and Juniper records it, so the car never reads the database. Earlier versions stay, so going back is publishing one of them again.'),
    h('div', { class: 'grid2' },
      card('This deployment carries', carries,
        behind ? h('p', { class: 'warn' }, 'Version ', h('code', {}, live!.version), ' is live in the database but not in this deployment yet. Deploy again to put it in the car.') : null),
      card('Live in the database', live
        ? h('p', {}, h('code', {}, live.version), ` published ${when(live.published_at)}: `, Object.entries(live.item_counts).map(([k, v]) => `${v} ${k}`).join(', '), '.')
        : empty('Nothing published yet. The game uses the content files.'))));

  out.append(await readinessCard(ctx));
  if (preview) {
    const c = preview.changes;
    const nothing = c.added + c.removed + c.changed === 0;
    const note = h('input', { placeholder: 'What changed', 'aria-label': 'What changed' });
    out.append(card('Ready to publish',
      h('p', {}, nothing ? 'Nothing has changed since the live version.' : `${c.added} added, ${c.changed} changed, ${c.removed} removed since ${preview.live_version ?? 'nothing was published'}.`,
        ' Would publish ', Object.entries(preview.counts).map(([k, v]) => `${v} ${k}`).join(', '), '.'),
      preview.live_version && c.entries.length ? changeList(c.entries) : null,
      preview.warnings.length ? h('div', { class: 'warnings' }, h('h3', {}, `${preview.warnings.length} to fix (they don't stop publishing)`),
        h('ul', { class: 'plain' }, ...preview.warnings.slice(0, 40).map(w => h('li', {}, `${w.entity} `, h('code', {}, w.id), `: ${w.problem}`)))) : null,
      publish ? h('div', { class: 'toolbar' }, note, h('button', { class: 'primary', disabled: nothing && !!live, onclick: async () => {
        const r = await attempt(() => ctx.api.publish(note.value));
        if (r) { toast(`Published ${r.version}${r.warnings.length ? ` with ${r.warnings.length} warnings` : ''}`); void render(); }
      } }, 'Publish now')) : h('p', { class: 'muted' }, 'You can see what would change; publishing needs the content.publish permission.')));
  }

  out.append(historyCard(card('History', pubs?.length ? table([
    { label: 'Version', cell: p => h('code', {}, p.version) }, { label: 'When', cell: p => when(p.published_at) },
    { label: 'Contents', cell: p => Object.entries(p.item_counts).map(([k, v]) => `${v} ${k}`).join(', ') },
    { label: 'Warnings', cell: p => String(p.warnings.length) }, { label: 'Note', cell: p => p.note },
    { label: '', cell: p => publish && p !== live ? h('button', { class: 'quiet small', onclick: () => modal(`Go back to ${p.version}?`,
        h('p', {}, 'This publishes that version\'s content again, as a new version. Nothing is deleted. The dashboard keeps your later edits, so the next publish brings them back unless you change them first.'),
        [{ label: 'Cancel' }, { label: 'Go back', primary: true, run: async () => {
          if (!await attempt(() => ctx.api.republish(p.version, ''), `Back to ${p.version}`)) return false;
          void render();
        } }]) }, 'Go back to this') : p === live ? pill('live') : '' },
  ], pubs) : empty('Nothing published yet.'))));
  return out;
}

const worldFile = (): Promise<any> => fetch('/world.json').then(r => r.ok ? r.json() : null).catch(() => null);

// The kinds of real place the game can recognise on the road, from world.json, and what Juniper says on arriving.
// Groo uses only real places: the name a family sees comes from the map. They describe the road, never players.
async function world(ctx: Ctx) {
  const [w, qs] = await Promise.all([worldFile(), ctx.api.list('questions', { status: 'published', limit: 5000 })]);
  const places = Object.entries((w?.places ?? {}) as Record<string, { say: string }>);
  const at = (kind: string) => qs.filter(q => (q.place_kinds ?? []).includes(kind)).length;
  const mentioned = [...new Set(qs.flatMap(q => q.place_kinds ?? []))].filter(k => !(w?.places ?? {})[k]).sort();
  return h('div', {},
    h('p', { class: 'intro' }, 'The kinds of place Groo recognises from the map on this device. Places describe the road, never players: Groo keeps no location history.'),
    card('Places on the road', places.length ? table([
      { label: 'Kind of place', cell: ([k]) => h('div', { class: 'strong' }, k) },
      { label: 'Juniper says', cell: ([, p]) => h('span', { class: 'muted' }, p.say) },
      { label: 'Questions', cell: ([k]) => { const n = at(k); return h('a', { href: '#/library/coverage', class: n === 0 ? 'gap' : n < 3 ? 'thin' : 'ok' }, String(n)); } },
    ], places) : empty('Could not read world.json from this deployment.')),
    mentioned.length ? card('Places questions mention but the map can\'t find', h('p', {}, `${mentioned.join(', ')}: those questions still play anywhere, but never as the question for that place.`)) : h('span'));
}

// Arithmetic, not data: how many weeks of play each ride costs for a family that plays this much.
function simulator(ctx: Ctx, rewards: any[], vehicles: any[], cap: number) {
  const perFind = rewards.find(r => r.id === 'first_discovery')?.amount ?? 10;
  const num = (label: string, value: number) => { const el = h('input', { type: 'number', min: '0', value: String(value), 'aria-label': label }); return [h('label', {}, label, el), el] as const; };
  const [l1, drives] = num('Drives a week', 3), [l2, finds] = num('Discoveries a drive', 3), [l3, gems] = num('Gems a discovery', perFind), [l4, capEl] = num('Daily cap', cap);
  const result = h('div', {});
  const priced = vehicles.filter(v => (v.price_gems ?? 0) > 0).sort((a, b) => a.price_gems - b.price_gems);
  const update = () => {
    const d = Math.max(0, Number(drives.value)), perDrive = Math.max(0, Number(finds.value)) * Math.max(0, Number(gems.value)), c = Math.max(0, Number(capEl.value));
    const week = d <= 7 ? d * Math.min(perDrive, c) : 7 * Math.min((d / 7) * perDrive, c);
    const weeks = (price: number) => week > 0 ? price / week : Infinity;
    result.replaceChildren(h('p', {}, h('strong', {}, `${Math.round(week)} gems a week.`), week < d * perDrive ? h('span', { class: 'muted' }, ' The daily cap is holding this family back.') : ''),
      priced.length ? table([
        { label: 'Ride', cell: v => v.name }, { label: 'Price', cell: v => `${v.price_gems} gems` },
        { label: 'Time to earn', cell: v => { const w = weeks(v.price_gems); return h('span', { class: w > 12 ? 'gap' : w > 4 ? 'thin' : 'ok' }, w === Infinity ? 'never' : w < 1 ? 'under a week' : `${w.toFixed(1)} weeks`); } },
      ], priced) : empty('No ride has a price yet: every ride is free.'));
  };
  for (const el of [drives, finds, gems, capEl]) el.addEventListener('input', update);
  update();
  return card('How long rides take to earn',
    h('p', { class: 'muted' }, 'A sum, not a measurement: try a family that drives less to see what they would feel. Nothing here changes the game.'),
    h('div', { class: 'toolbar sim' }, l1, l2, l3, l4), result);
}

// The Studio's sections, in the owner's order. A section appears only once it does something real.
export const PAGES: Page[] = [
  { id: 'overview', label: 'Overview', icon: '◎', allowed: p => can(p, 'analytics.read'), render: overview },
  { id: 'review', label: 'Review', icon: '✓', allowed: p => can(p, 'content.read'), render: reviewPage },
  { id: 'library', label: 'Library', icon: '?', allowed: p => can(p, 'content.read'), render: c => library(c) },
  { id: 'world', label: 'World', icon: '◍', allowed: p => can(p, 'content.read'), render: world },
  { id: 'collections', label: 'Collections', icon: '◆', allowed: p => can(p, 'content.read'), render: c => catalogPage(c, 'collectibles', 'The cards in the family card book, drawn here as the game draws them. Finding one again gives a few gems; nothing depends on speed or distance. Hints say where a card lives, never where to drive.') },
  { id: 'landmarks', label: 'Landmarks', icon: '⌂', allowed: p => can(p, 'content.read'), render: c => landmarksPage(c, () => void render()) },
  { id: 'voice', label: 'Voice', icon: '♪', allowed: p => can(p, 'content.read'), render: c => voicePage(c, () => void render()) },
  { id: 'garage', label: 'Garage', icon: '▣', allowed: p => can(p, 'content.read'), render: c => catalogPage(c, 'vehicles', 'The rides children pick. Pictures live in assets/cars/ until the asset library arrives.') },
  { id: 'expeditions', label: 'Expeditions', icon: '⚑', allowed: p => can(p, 'content.read'), render: c => catalogPage(c, 'expeditions', 'Themed journeys. They stay drafts until the expedition feature is switched on.') },
  { id: 'minigames', label: 'Mini-games', icon: '✦', allowed: p => can(p, 'config.read') || can(p, 'content.read'), render: minigamesPage },
  { id: 'economy', label: 'Economy', icon: '◇', allowed: p => can(p, 'economy.read') || can(p, 'content.read'), render: economy },
  { id: 'simulator', label: 'Simulator', icon: '▶', allowed: p => can(p, 'content.read'), render: simulatorPage },
  { id: 'finances', label: 'Finances', icon: '$', allowed: p => can(p, 'config.read'), render: financesPage },
  { id: 'families', label: 'Families', icon: '♥', allowed: p => can(p, 'families.read') || can(p, 'privacy.manage'), render: families },
  { id: 'publishing', label: 'Publishing', icon: '↑', allowed: p => can(p, 'content.read'), render: publishing },
  { id: 'settings', label: 'Settings', icon: '⚙', allowed: () => true, render: c => settings(c) },
];

// Old addresses from before the Studio, so bookmarks still land somewhere sensible.
export const ALIASES: Record<string, string> = { questions: 'library', ai: 'library', knowledge: 'library' };

let render: () => Promise<void> = async () => {};
export function setRender(fn: () => Promise<void>) { render = fn; }
