// Demo data for the dashboard when no backend is configured (and for the browser tests). Everything stays in this
// tab's memory and is gone on reload; nothing is sent anywhere. The questions and rides come from the game's own
// content files, so the demo never holds content of its own. The rules it imitates (permissions, review before
// publishing, reasons for support lookups) mirror the database; the database remains the authority.
import type {
  AdminApi, AuditEntry, CatalogTable, ConfigEntry, ConfigVersion, DeletionRequest, DraftAsk, DraftRequest, Flag, ManifestWarning, Overview, Preview, Publication, Revision,
  Role, Row, StaffMember, Status,
} from './api';
import { AdminError } from './api';
import { demoLandmarks } from './landmarks';
import { demoVoice } from './voice';
import SCHEMA from '../../content/schema.json';

const now = () => new Date().toISOString();
const ROLES: Role[] = [
  { id: 'super_admin', name: 'Super Admin', description: 'Everything, including granting roles', permissions: ['*'] },
  { id: 'content_manager', name: 'Content Manager', description: 'Writes, reviews and publishes content and assets', permissions: ['analytics.read', 'assets.manage', 'content.edit', 'content.publish', 'content.read'] },
  { id: 'game_designer', name: 'Game Designer', description: 'Designs content, economy and configuration; does not publish', permissions: ['analytics.read', 'assets.manage', 'config.manage', 'config.read', 'content.edit', 'content.read', 'economy.manage', 'economy.read'] },
  { id: 'support_admin', name: 'Support Administrator', description: 'Helps families: summaries, wallet adjustments, privacy requests', permissions: ['audit.read', 'economy.adjust', 'economy.read', 'families.read', 'privacy.manage'] },
  { id: 'analyst', name: 'Analyst', description: 'Reads aggregate metrics', permissions: ['analytics.read', 'config.read', 'content.read', 'economy.read'] },
  { id: 'developer', name: 'Developer', description: 'Reads system health, configuration and the audit log', permissions: ['analytics.read', 'audit.read', 'config.read', 'content.read', 'system.read'] },
];

export class DemoAdminApi implements AdminApi {
  readonly mode = 'demo' as const;
  private lm = demoLandmarks();
  landmarks() { return this.lm; }
  private vo = demoVoice();
  voice() { return this.vo; }
  private tables: Record<CatalogTable, Row[]> = {
    questions: [], vehicles: [], collectibles: [], expeditions: [], reward_definitions: [], question_categories: [], collectible_categories: [],
    content_items: [],
  };
  private revisions: Array<Revision & { entity: string; entity_id: string }> = [];
  private log: AuditEntry[] = [];
  private pubs: Publication[] = [];
  private snapshots: Record<string, Record<string, string>> = {};   // what each version held, by section:id
  private cfg: ConfigEntry[] = [
    { key: 'economy.daily_earn_cap', value_type: 'integer', default_value: 300, min_value: 0, max_value: 5000, description: 'Most gems one profile can earn from gameplay per UTC day', is_public: true, is_locked: false, value: 300, version: null },
    { key: 'privacy.child_cloud_sync', value_type: 'boolean', default_value: false, min_value: null, max_value: null, description: 'Child profiles may be stored in the cloud (decision D2). Locked.', is_public: true, is_locked: true, value: false, version: null },
    { key: 'encounters.quiet_min_seconds', value_type: 'integer', default_value: 15, min_value: 5, max_value: 600, description: 'Lively (the default): shortest quiet time between beats, in seconds', is_public: true, is_locked: false, value: 15, version: null },
    { key: 'finances.costs', value_type: 'json', default_value: null, min_value: null, max_value: null, description: 'Running costs by month for the Finances page. Private: never sent to the game.', is_public: false, is_locked: false, version: null,
      value: { currency: 'USD', items: [
        { service: 'Vercel', plan: 'Pro', monthly: 20, from: '2026-12', to: null, note: 'Hosting' },
        { service: 'ElevenLabs', plan: '', monthly: 1, from: '2026-12', to: '2026-12', note: 'Voice: first month' },
        { service: 'ElevenLabs', plan: '', monthly: 6, from: '2027-01', to: null, note: 'Voice' }] } },
    { key: 'narration.voice_juniper', value_type: 'string', default_value: '', min_value: null, max_value: null, description: 'Juniper\'s ElevenLabs voice ID', is_public: true, is_locked: false, value: 'DemoVoice1234', version: null },
    { key: 'narration.model_recorded', value_type: 'string', default_value: 'eleven_v4', min_value: null, max_value: null, description: 'ElevenLabs model for final lines', is_public: true, is_locked: false, value: 'eleven_v4_turbo', version: null },
    { key: 'narration.recorded_credits_per_char', value_type: 'number', default_value: 1, min_value: 0, max_value: 10, description: 'ElevenLabs credits per character with the recorded model', is_public: true, is_locked: false, value: 0.5, version: null },
    { key: 'narration.recorded_usd_per_1k', value_type: 'number', default_value: 0.2, min_value: 0, max_value: 10, description: 'USD per 1,000 characters with the recorded model', is_public: true, is_locked: false, value: 0.1, version: null },
    { key: 'narration.model_live', value_type: 'string', default_value: 'eleven_v4_turbo', min_value: null, max_value: null, description: 'ElevenLabs model for drafts and live answers', is_public: true, is_locked: false, value: 'eleven_v4_turbo', version: null },
    { key: 'game.maintenance_mode', value_type: 'boolean', default_value: false, min_value: null, max_value: null, description: 'Show a maintenance note on parked screens', is_public: true, is_locked: false, value: false, version: null },
  ];
  private cfgVersions: Record<string, ConfigVersion[]> = {};
  private flagList: Flag[] = [];
  private staffList: StaffMember[] = [{ user_id: 'demo-you', email: 'you@demo.groo', roles: ['super_admin'], granted_at: now() }];
  private deletions: DeletionRequest[] = [{ id: 'demo-request-1', user_id: 'demo-parent', status: 'pending', requested_at: now(), processed_at: null }];
  private requests: DraftRequest[] = [];
  private loaded: Promise<void>;

  constructor(private perms: string[] = ['*']) { this.loaded = this.load(); }

  private async load() {
    const get = async (url: string) => { try { const r = await fetch(url); return r.ok ? await r.json() : null; } catch { return null; } };
    const [bundle, rides, flags, library] = await Promise.all([get('/content/bundle.json'), get('/rides.json'), get('/flags.json'), get('/content/library.json')]);
    const mg = bundle?.config?.minigames;
    if (mg) this.cfg.push({ key: 'minigames.config', value_type: 'json', default_value: mg, min_value: null, max_value: null, description: 'Chest mini-games: which are on, which chest rarities drop each and how often, and the gems. Never anything for speed.', is_public: true, is_locked: false, value: mg, version: null });
    const stamp = now();
    // The Library's facts, surprise beats and Juniper's lines, as the seed puts them in the database (content/library.json).
    for (const it of library?.items ?? []) this.tables.content_items.push({ ...it, place_kinds: [], sources: [], content_version: 1, updated_at: stamp });
    for (const it of (bundle?.items ?? []).filter((i: any) => i.type === 'trivia')) {
      this.tables.questions.push({ id: it.id, kind: 'trivia', prompt: it.text, answer: it.answer, accepted_answers: it.accept ?? [], explanation: it.fact ?? '',
        level: it.difficulty ?? 'medium', difficulty: 2, category_id: it.topic, place_kinds: it.place?.kind ? [it.place.kind] : [], origin: it.origin ?? 'team',
        reviewed: it.reviewed ?? [], status: it.status === 'published' ? 'published' : 'draft', content_version: 1, updated_at: stamp });
    }
    (rides?.rides ?? []).forEach((r: any, i: number) => this.tables.vehicles.push({ id: r.id, name: r.name, category: String(r.kind ?? 'other').toLowerCase(),
      description: '', legacy_sprite: r.id, map_width: r.mapWidth ?? 84, price_gems: 0, default_owned: true, rarity: 'common', sort_order: i + 1,
      status: r.status === 'ready' ? 'published' : 'draft', content_version: 1, updated_at: stamp }));
    // The game's cards (B4), as the seed puts them in the database.
    for (const it of (bundle?.items ?? []).filter((i: any) => i.type === 'collectible')) {
      const d = it.data ?? {};
      this.tables.collectibles.push({ id: it.id, name: it.text, category_id: d.category, rarity: it.rarity ?? 'common', icon: d.icon ?? '', fact: it.fact ?? '',
        question: d.question ?? '', answer: it.answer ?? '', hint: d.hint ?? '', habitats: d.places ?? [], often: d.often ?? [], unlock_conditions: d.unlock ?? {},
        sound: d.sound ?? null, duplicate_reward: 5, origin: it.origin ?? 'team', reviewed: it.reviewed ?? [], status: it.status === 'published' ? 'published' : 'draft',
        content_version: 1, updated_at: stamp });
    }
    for (const [i, c] of (SCHEMA.categories as string[]).entries())
      this.tables.collectible_categories.push({ id: c, name: c[0].toUpperCase() + c.slice(1), sort_order: i, status: 'published', content_version: 1, updated_at: stamp });
    this.flagList = Object.entries(flags?.flags ?? {}).map(([key, enabled]) => ({ key, description: '', enabled: !!enabled }));
    // The same categories the database's reference data creates: the content schema's topics.
    for (const t of SCHEMA.topics as string[]) this.tables.question_categories.push({ id: t, name: t[0].toUpperCase() + t.slice(1), status: 'published', content_version: 1, updated_at: stamp });
    this.tables.reward_definitions.push({ id: 'first_discovery', description: 'Gems for the first discovery of a collectible', amount: 10, client_claimable: false, status: 'published', content_version: 1, updated_at: stamp });
  }

  private need(p: string) {
    if (!this.perms.includes('*') && !this.perms.includes(p)) throw new AdminError(`permission ${p} required`, '42501');
  }
  private record(action: string, target_type: string, target_id: string, details: Row = {}) {
    this.log.unshift({ id: this.log.length + 1, actor_id: 'demo-you', action, target_type, target_id, details, created_at: now() });
  }

  async me() { await this.loaded; return { email: 'you@demo.groo', permissions: this.perms }; }

  async overview(): Promise<Overview> {
    this.need('analytics.read'); await this.loaded;
    const counts = (t: CatalogTable) => this.tables[t].reduce((a, r) => ({ ...a, [r.status]: (a[r.status as Status] ?? 0) + 1 }), {} as Partial<Record<Status, number>>);
    const p = this.pubs[0];
    return { catalog: { questions: counts('questions'), vehicles: counts('vehicles'), collectibles: counts('collectibles'), expeditions: counts('expeditions'), library: counts('content_items') },
      families: 0, accounts: 0, player_profiles: 0, gems_earned_7d: 0, gems_spent_7d: 0, discoveries_7d: 0,
      deletion_requests_pending: this.deletions.filter(d => d.status === 'pending').length,
      latest_publication: p ? { version: p.version, published_at: p.published_at, item_counts: p.item_counts } : null };
  }

  async list(table: CatalogTable, opts: { status?: Status | ''; search?: string; limit?: number } = {}) {
    this.need('content.read'); await this.loaded;
    const s = opts.search?.toLowerCase();
    return this.tables[table]
      .filter(r => !opts.status || r.status === opts.status)
      .filter(r => !s || String(r.prompt ?? r.name ?? r.id).toLowerCase().includes(s))
      .slice(0, opts.limit ?? 500).map(r => ({ ...r }));
  }

  async save(table: CatalogTable, row: Row, isNew: boolean) {
    this.need('content.edit');
    const list = this.tables[table];
    const old = list.find(r => r.id === row.id);
    if (isNew && old) throw new AdminError(`${row.id} already exists`, '23505');
    if (!isNew && !old) throw new AdminError(`no ${row.id}`, 'P0002');
    if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(row.id)) throw new AdminError('id: lower-case letters, digits, - and _ only', '23514');
    const key = (r: Row) => String(table === 'questions' ? r.prompt : r.data?.card || r.data?.fact || r.data?.say || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if ((table === 'questions' || (table === 'content_items' && row.type !== 'line')) && row.status !== 'archived'
        && list.some(r => r.id !== row.id && r.status !== 'archived' && (table === 'questions' || r.type === row.type) && key(r) === key({ ...old, ...row }))) {
      throw new AdminError('duplicate key value violates unique constraint: the same words are already in the library', '23505');
    }
    const goingLive = row.status === 'published' || row.status === 'archived' || old?.status === 'published';
    if (goingLive && (row.status !== old?.status || old?.status === 'published')) this.need('content.publish');
    if (row.status === 'published') {
      const reviewed: string[] = row.reviewed ?? [];
      const ai = reviewed.some(r => r.startsWith('ai ')), human = reviewed.some(r => r.startsWith('human '));
      if ((row.origin === 'ai' && !ai) || (row.origin === 'community' && !(ai && human))) {
        throw new AdminError(`review rules: ${row.origin} content needs ${row.origin === 'community' ? 'an AI and a human review' : 'an AI review'}`, 'P0001');
      }
    }
    const version = (old?.content_version ?? 0) + 1;
    const saved = { ...old, ...row, content_version: version, updated_at: now() };
    if (old) Object.assign(old, saved); else list.unshift(saved);
    this.revisions.unshift({ entity: table, entity_id: row.id, version, data: { ...saved }, changed_by: 'demo-you', changed_at: now() });
    return { ...saved };
  }

  async history(table: CatalogTable, id: string) {
    this.need('content.read');
    return this.revisions.filter(r => r.entity === table && r.entity_id === id);
  }

  // What publishing would put live now, by section:id, without the bookkeeping fields (as the database compares them).
  private snapshot() {
    const out: Record<string, string> = {};
    const sections: Array<[string, CatalogTable]> = [['questions', 'questions'], ['collectibles', 'collectibles'], ['vehicles', 'vehicles'], ['expeditions', 'expeditions'], ['rewards', 'reward_definitions'], ['library', 'content_items']];
    for (const [section, t] of sections) {
      for (const r of this.tables[t].filter(x => x.status === 'published')) {
        const { updated_at: _u, content_version: _v, ...body } = r;
        out[`${section}:${r.id}`] = JSON.stringify(body, Object.keys(body).sort());
      }
    }
    return out;
  }
  private warnings(): ManifestWarning[] {
    return this.tables.questions.filter(q => q.status === 'published').flatMap(q =>
      (q.kind ?? 'trivia') !== 'trivia' ? [{ entity: 'question', id: q.id, problem: 'the game only plays trivia so far: left out of the build' }]
      : !String(q.answer ?? '').trim() || !String(q.explanation ?? '').trim() ? [{ entity: 'question', id: q.id, problem: 'no answer or nothing for Juniper to say after it: left out of the build' }]
      : []);
  }
  private counts() {
    const live = (t: CatalogTable) => this.tables[t].filter(r => r.status === 'published').length;
    return { questions: live('questions'), collectibles: live('collectibles'), vehicles: live('vehicles'), accessories: 0, expeditions: live('expeditions'), library: live('content_items') };
  }

  async preview(): Promise<Preview> {
    this.need('content.read'); await this.loaded;
    const now_ = this.snapshot(), live = this.pubs[0] ? this.snapshots[this.pubs[0].version] : {};
    const entries: Preview['changes']['entries'] = [];
    for (const k of new Set([...Object.keys(now_), ...Object.keys(live)])) {
      const [section, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
      const change = !(k in live) ? 'added' : !(k in now_) ? 'removed' : live[k] !== now_[k] ? 'changed' : null;
      if (change) entries.push({ section, id, change });
    }
    entries.sort((a, b) => a.change.localeCompare(b.change) || a.section.localeCompare(b.section) || a.id.localeCompare(b.id));
    const n = (c: string) => entries.filter(e => e.change === c).length;
    return { live_version: this.pubs[0]?.version ?? null, counts: this.counts(), warnings: this.warnings(),
      changes: { added: n('added'), removed: n('removed'), changed: n('changed'), entries: entries.slice(0, 500) } };
  }

  async publish(note: string) {
    this.need('content.publish'); await this.loaded;
    const counts = this.counts(), warnings = this.warnings();
    const version = `demo-${this.pubs.length + 1}`;
    this.snapshots[version] = this.snapshot();
    this.pubs.unshift({ version, published_at: now(), item_counts: counts, warnings, note });
    this.record('content.published', 'content_publication', version, { counts });
    return { version, counts, warnings };
  }

  async republish(from: string, note: string) {
    this.need('content.publish');
    const old = this.pubs.find(p => p.version === from);
    if (!old) throw new AdminError(`no published version ${from}`, 'P0002');
    const version = `demo-${this.pubs.length + 1}`;
    this.snapshots[version] = { ...this.snapshots[from] };
    this.pubs.unshift({ ...old, version, published_at: now(), note: note.trim() || `back to ${from}` });
    this.record('content.republished', 'content_publication', version, { from });
    return { version, from, counts: old.item_counts };
  }
  async publications() { this.need('content.read'); return [...this.pubs]; }

  async draftRequests() { this.need('content.read'); return this.requests.map(r => ({ ...r })); }
  async requestDrafts(a: DraftAsk) {
    this.need('content.edit'); await this.loaded;
    if (!['easy', 'medium', 'hard'].includes(a.difficulty)) throw new AdminError('difficulty must be easy, medium or hard', '23514');
    if (!(a.wanted >= 1 && a.wanted <= 20)) throw new AdminError('ask for between 1 and 20', '23514');
    if (a.note.length > 300) throw new AdminError('the note is too long', '23514');
    if (a.category_id && !this.tables.question_categories.some(c => c.id === a.category_id)) throw new AdminError(`no category ${a.category_id}`, '23503');
    const id = `demo-request-${this.requests.length + 1}`;
    this.requests.unshift({ ...a, kind: a.kind || 'trivia', place_kind: a.place_kind || null, category_id: a.category_id || null, note: a.note.trim(),
      id, status: 'open', requested_by: 'demo-you', created_at: now(), closed_at: null });
    this.record('drafts.requested', 'draft_request', id, { kind: a.kind || 'trivia', difficulty: a.difficulty, place: a.place_kind || null, category: a.category_id || null, wanted: a.wanted });
    return id;
  }
  async closeDraftRequest(id: string) {
    this.need('content.edit');
    const r = this.requests.find(x => x.id === id && x.status === 'open');
    if (!r) throw new AdminError(`no open draft request ${id}`, 'P0002');
    Object.assign(r, { status: 'closed', closed_at: now() });
    this.record('drafts.closed', 'draft_request', id);
  }

  async config() { this.need('config.read'); await this.loaded; return this.cfg.map(c => ({ ...c })); }
  async configHistory(key: string) { this.need('config.read'); return [...(this.cfgVersions[key] ?? [])]; }
  async setConfig(key: string, value: unknown, note: string) {
    this.need('config.manage');
    const c = this.cfg.find(x => x.key === key);
    if (!c) throw new AdminError(`unknown key ${key}`, 'P0002');
    if (c.is_locked) throw new AdminError(`${key} is locked: it changes only by migration`, '42501');
    if (!note.trim()) throw new AdminError('a note is required', '22023');
    if (c.value_type === 'integer' && (!Number.isInteger(value) || (c.min_value != null && (value as number) < c.min_value) || (c.max_value != null && (value as number) > c.max_value))) {
      throw new AdminError(`${key} must be a whole number from ${c.min_value} to ${c.max_value}`, '22023');
    }
    if (c.value_type === 'boolean' && typeof value !== 'boolean') throw new AdminError(`${key} must be true or false`, '22023');
    const version = (c.version ?? 0) + 1;
    (this.cfgVersions[key] ??= []).unshift({ version, value, note, created_by: 'demo-you', created_at: now() });
    this.record('config.set', 'config', key, { before: c.value, after: value, note });
    Object.assign(c, { value, version });
  }
  async rollbackConfig(key: string, version: number) {
    const v = this.cfgVersions[key]?.find(x => x.version === version);
    if (!v) throw new AdminError(`no version ${version} of ${key}`, 'P0002');
    await this.setConfig(key, v.value, `rollback to version ${version}`);
  }

  async teslaUsage() { return { requests: 12, cap: 300, families_linked: 1, cars_linked: 1 }; }
  async teslaRegister() { return { ok: true, status: 200, body: { region: 'na', domain: 'car-groo.vercel.app', registered: true, key_on_file: true } }; }
  async flags() { await this.loaded; return this.flagList.map(f => ({ ...f })); }
  async setFlag(key: string, enabled: boolean) {
    this.need('config.manage');
    const f = this.flagList.find(x => x.key === key)!;
    this.record('feature_flag.update', 'feature_flag', key, { before: { enabled: f.enabled }, after: { enabled } });
    f.enabled = enabled;
  }

  async staff() { this.need('admin.roles.read'); return this.staffList.map(s => ({ ...s, roles: [...s.roles] })); }
  async roles() { this.need('admin.roles.read'); return ROLES; }
  async grantRole(email: string, role: string) {
    this.need('admin.roles.manage');
    if (!ROLES.some(r => r.id === role)) throw new AdminError(`no role ${role}`, 'P0002');
    let s = this.staffList.find(x => x.email === email.toLowerCase().trim());
    if (!s) { s = { user_id: `demo-${this.staffList.length}`, email: email.toLowerCase().trim(), roles: [], granted_at: now() }; this.staffList.push(s); }
    if (!s.roles.includes(role)) s.roles.push(role);
    this.record('admin.role.grant', 'user', s.user_id, { role });
  }
  async revokeRole(userId: string, role: string) {
    this.need('admin.roles.manage');
    if (role === 'super_admin' && this.staffList.filter(s => s.roles.includes('super_admin')).length === 1) throw new AdminError('cannot remove the last super admin', '42501');
    const s = this.staffList.find(x => x.user_id === userId);
    if (s) s.roles = s.roles.filter(r => r !== role);
    this.staffList = this.staffList.filter(x => x.roles.length);
    this.record('admin.role.revoke', 'user', userId, { role });
  }

  async audit(opts: { action?: string; limit?: number } = {}) {
    this.need('audit.read');
    return this.log.filter(e => !opts.action || e.action.startsWith(opts.action)).slice(0, opts.limit ?? 100);
  }

  private reason(r: string) { if (r.trim().length < 10) throw new AdminError('a reason of at least 10 characters is required', '22023'); }
  async findFamilies(email: string, reason: string) { this.need('families.read'); this.reason(reason); this.record('support.families_found', 'user', email, { reason, found: 0 }); return []; }
  async familySummary(familyId: string, reason: string): Promise<Row> { this.need('families.read'); this.reason(reason); throw new AdminError(`no such family ${familyId}`, 'P0002'); }
  async deletionRequests() { this.need('privacy.manage'); return this.deletions.map(d => ({ ...d })); }
  async processDeletion(id: string) {
    this.need('privacy.manage');
    const d = this.deletions.find(x => x.id === id && x.status === 'pending');
    if (!d) throw new AdminError(`no pending request ${id}`, 'P0002');
    Object.assign(d, { status: 'completed', processed_at: now() });
    this.record('privacy.account_deleted', 'deletion_request', id);
  }
  async reconcile() { this.need('economy.read'); return []; }
  async adjustWallet(): Promise<void> { this.need('economy.adjust'); throw new AdminError('No players in the demo', 'P0002'); }
}
