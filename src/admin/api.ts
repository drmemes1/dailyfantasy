// Everything the dashboard reads and writes goes through AdminApi. The live version talks to Supabase with the
// signed-in staff member's session, so the database (Row Level Security and the admin_* functions) decides what is
// allowed: the dashboard only hides what it knows will be refused. The demo version (demo.ts) keeps data in memory.
import type { SupabaseClient } from '@supabase/supabase-js';
import { liveLandmarks, type LandmarkApi } from './landmarks';
import { liveVoice, type VoiceApi } from './voice';

export type Status = 'draft' | 'review' | 'approved' | 'published' | 'archived';
export const STATUSES: Status[] = ['draft', 'review', 'approved', 'published', 'archived'];

export type CatalogTable = 'questions' | 'vehicles' | 'collectibles' | 'expeditions' | 'reward_definitions'
  | 'question_categories' | 'collectible_categories' | 'content_items';
export type Row = Record<string, any>;

export interface Overview {
  catalog: Record<string, Partial<Record<Status, number>>>;
  families: number; accounts: number; player_profiles: number;
  gems_earned_7d: number; gems_spent_7d: number; discoveries_7d: number;
  deletion_requests_pending: number;
  latest_publication: { version: string; published_at: string; item_counts: Record<string, number> } | null;
}
export interface Revision { version: number; data: Row; changed_by: string | null; changed_at: string }
export interface Publication { version: string; published_at: string; item_counts: Record<string, number>; warnings: unknown[]; note: string }
export interface ManifestWarning { entity: string; id: string; problem: string }
export interface Preview {
  live_version: string | null;
  counts: Record<string, number>;
  warnings: ManifestWarning[];
  changes: { added: number; removed: number; changed: number; entries: Array<{ section: string; id: string; change: 'added' | 'removed' | 'changed' }> };
}
export type Difficulty = 'easy' | 'medium' | 'hard';
export interface DraftRequest {
  id: string; kind: string; difficulty: Difficulty; place_kind: string | null; category_id: string | null; wanted: number; note: string;
  status: 'open' | 'closed'; requested_by: string | null; created_at: string; closed_at: string | null;
}
export type DraftAsk = Pick<DraftRequest, 'kind' | 'difficulty' | 'place_kind' | 'category_id' | 'wanted' | 'note'>;

export interface ConfigEntry {
  key: string; value_type: string; default_value: unknown; min_value: number | null; max_value: number | null;
  description: string; is_public: boolean; is_locked: boolean; value: unknown; version: number | null;
}
export interface ConfigVersion { version: number; value: unknown; note: string; created_by: string | null; created_at: string }
export interface Flag { key: string; description: string; enabled: boolean }
export interface StaffMember { user_id: string; email: string; roles: string[]; granted_at: string }
export interface Role { id: string; name: string; description: string; permissions: string[] }
export interface AuditEntry { id: number; actor_id: string | null; action: string; target_type: string; target_id: string; details: Row; created_at: string }
export interface DeletionRequest { id: string; user_id: string | null; status: string; requested_at: string; processed_at: string | null }
export interface WalletCheck { profile_id: string; cached_balance: number; ledger_sum: number; last_balance_after: number }

export interface AdminApi {
  readonly mode: 'live' | 'demo';
  me(): Promise<{ email: string; permissions: string[] }>;
  overview(): Promise<Overview>;
  list(table: CatalogTable, opts?: { status?: Status | ''; search?: string; limit?: number }): Promise<Row[]>;
  save(table: CatalogTable, row: Row, isNew: boolean): Promise<Row>;
  history(table: CatalogTable, id: string): Promise<Revision[]>;
  publish(note: string): Promise<{ version: string; counts: Record<string, number>; warnings: unknown[] }>;
  publications(): Promise<Publication[]>;
  preview(): Promise<Preview>;
  republish(version: string, note: string): Promise<{ version: string; from: string; counts: Record<string, number> }>;
  draftRequests(): Promise<DraftRequest[]>;
  requestDrafts(ask: DraftAsk): Promise<string>;
  closeDraftRequest(id: string): Promise<void>;
  config(): Promise<ConfigEntry[]>;
  configHistory(key: string): Promise<ConfigVersion[]>;
  setConfig(key: string, value: unknown, note: string): Promise<void>;
  rollbackConfig(key: string, version: number): Promise<void>;
  flags(): Promise<Flag[]>;
  setFlag(key: string, enabled: boolean): Promise<void>;
  /** The family's Tesla (docs/TESLA.md): today's paid requests against the cap, and the one-time domain registration. */
  teslaUsage(): Promise<{ requests: number; cap: number; families_linked: number; cars_linked?: number }>;
  teslaRegister(): Promise<{ ok: boolean; status: number; body: Row }>;
  staff(): Promise<StaffMember[]>;
  roles(): Promise<Role[]>;
  grantRole(email: string, role: string): Promise<void>;
  revokeRole(userId: string, role: string): Promise<void>;
  audit(opts?: { action?: string; limit?: number }): Promise<AuditEntry[]>;
  findFamilies(email: string, reason: string): Promise<Array<{ family_id: string; role: string; joined_at: string }>>;
  familySummary(familyId: string, reason: string): Promise<Row>;
  deletionRequests(): Promise<DeletionRequest[]>;
  processDeletion(id: string): Promise<void>;
  reconcile(): Promise<WalletCheck[]>;
  adjustWallet(profileId: string, amount: number, reason: string): Promise<void>;
  /** Landmark art (docs/LANDMARKS.md): its own small API, in src/admin/landmarks.ts. */
  landmarks(): LandmarkApi;
  /** Juniper's recorded voice (src/admin/voice.ts). */
  voice(): VoiceApi;
}

// A database refusal, shown to staff as it is: the message says which permission or rule refused.
export class AdminError extends Error {
  constructor(message: string, public code = '') { super(message); }
}

function check<T>(r: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (r.error) throw new AdminError(r.error.message, r.error.code);
  return r.data as T;
}

const SEARCH_COLUMN: Partial<Record<CatalogTable, string>> = { questions: 'prompt', content_items: 'id' };

export class LiveAdminApi implements AdminApi {
  readonly mode = 'live' as const;
  constructor(private sb: SupabaseClient) {}

  landmarks() { return liveLandmarks(this.sb); }
  voice() { return liveVoice(this.sb); }

  async me() {
    const { data } = await this.sb.auth.getUser();
    const permissions = check(await this.sb.rpc('my_admin_permissions')) as string[];
    return { email: data.user?.email ?? '', permissions };
  }

  async overview() { return check(await this.sb.rpc('admin_overview')) as Overview; }

  async list(table: CatalogTable, opts: { status?: Status | ''; search?: string; limit?: number } = {}) {
    let q = this.sb.from(table).select('*');
    if (opts.status) q = q.eq('status', opts.status);
    const col = SEARCH_COLUMN[table] ?? 'name';
    if (opts.search) q = q.ilike(col, `%${opts.search.replace(/[%_]/g, '')}%`);
    const order = table === 'vehicles' ? 'sort_order' : table.endsWith('categories') ? 'id' : 'updated_at';
    return check(await q.order(order, { ascending: order !== 'updated_at' }).limit(opts.limit ?? 500)) as Row[];
  }

  async save(table: CatalogTable, row: Row, isNew: boolean) {
    const clean = Object.fromEntries(Object.entries(row).filter(([k]) =>
      !['created_at', 'updated_at', 'updated_by', 'published_at', 'archived_at', 'content_version', 'prompt_key'].includes(k)));
    const r = isNew
      ? await this.sb.from(table).insert(clean).select().single()
      : await this.sb.from(table).update(clean).eq('id', row.id).select().single();
    return check(r) as Row;
  }

  async history(table: CatalogTable, id: string) {
    return check(await this.sb.from('content_revisions').select('version, data, changed_by, changed_at')
      .eq('entity', table).eq('entity_id', id).order('version', { ascending: false }).limit(50)) as Revision[];
  }

  async publish(note: string) { const r = check(await this.sb.rpc('publish_content_manifest', { p_note: note })) as any; await this.rebuild(); return r; }

  /** After a publish: ask api/publish-hook to rebuild production, so the published pack goes live without a code change. */
  private async rebuild() {
    try {
      const { data } = await this.sb.auth.getSession();
      await fetch('/api/publish-hook', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session?.access_token ?? '') }, body: '{}' });
    } catch { /* published either way; the next deploy picks it up */ }
  }

  async preview() { return check(await this.sb.rpc('admin_preview_manifest')) as Preview; }
  async republish(version: string, note: string) { const r = check(await this.sb.rpc('admin_republish', { p_version: version, p_note: note })) as any; await this.rebuild(); return r; }

  async draftRequests() {
    return check(await this.sb.from('draft_requests').select('*').order('created_at', { ascending: false }).limit(200)) as DraftRequest[];
  }
  async requestDrafts(a: DraftAsk) {
    return check(await this.sb.rpc('admin_request_drafts', { p_kind: a.kind, p_difficulty: a.difficulty, p_place_kind: a.place_kind ?? '',
      p_category: a.category_id ?? '', p_wanted: a.wanted, p_note: a.note })) as string;
  }
  async closeDraftRequest(id: string) { check(await this.sb.rpc('admin_close_draft_request', { p_id: id })); }

  async publications() {
    return check(await this.sb.from('content_publications').select('version, published_at, item_counts, warnings, note')
      .order('id', { ascending: false }).limit(20)) as Publication[];
  }

  async config() {
    const keys = check(await this.sb.from('game_config_keys').select('*').order('key')) as any[];
    const versions = check(await this.sb.from('game_config_versions').select('key, version, value').order('version', { ascending: false })) as any[];
    return keys.map(k => {
      const v = versions.find(x => x.key === k.key);
      return { ...k, value: v ? v.value : k.default_value, version: v ? v.version : null } as ConfigEntry;
    });
  }

  async configHistory(key: string) {
    return check(await this.sb.from('game_config_versions').select('version, value, note, created_by, created_at')
      .eq('key', key).order('version', { ascending: false })) as ConfigVersion[];
  }

  async setConfig(key: string, value: unknown, note: string) { check(await this.sb.rpc('admin_set_config', { p_key: key, p_value: value, p_note: note })); }
  async rollbackConfig(key: string, version: number) { check(await this.sb.rpc('admin_rollback_config', { p_key: key, p_version: version })); }

  async flags() { return check(await this.sb.from('feature_flags').select('key, description, enabled').order('key')) as Flag[]; }
  async setFlag(key: string, enabled: boolean) { check(await this.sb.from('feature_flags').update({ enabled }).eq('key', key).select().single()); }
  async teslaUsage() { return check(await this.sb.rpc('tesla_usage_today')) as { requests: number; cap: number; families_linked: number; cars_linked?: number }; }
  async teslaRegister() {
    const { data } = await this.sb.auth.getSession();
    const r = await fetch('/api/tesla/register', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session?.access_token ?? '') }, body: '{}' });
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) as Row };
  }

  async staff() { return check(await this.sb.rpc('admin_list_staff')) as StaffMember[]; }

  async roles() {
    const roles = check(await this.sb.from('admin_roles').select('id, name, description')) as any[];
    const perms = check(await this.sb.from('admin_role_permissions').select('role_id, permission_id')) as any[];
    return roles.map(r => ({ ...r, permissions: perms.filter(p => p.role_id === r.id).map(p => p.permission_id).sort() }));
  }

  async grantRole(email: string, role: string) { check(await this.sb.rpc('admin_grant_role_by_email', { p_email: email, p_role: role })); }
  async revokeRole(userId: string, role: string) { check(await this.sb.rpc('admin_revoke_role', { p_user: userId, p_role: role })); }

  async audit(opts: { action?: string; limit?: number } = {}) {
    let q = this.sb.from('admin_audit_logs').select('*');
    if (opts.action) q = q.ilike('action', `${opts.action.replace(/[%_]/g, '')}%`);
    return check(await q.order('id', { ascending: false }).limit(opts.limit ?? 100)) as AuditEntry[];
  }

  async findFamilies(email: string, reason: string) { return check(await this.sb.rpc('admin_find_families', { p_email: email, p_reason: reason })) as any; }
  async familySummary(familyId: string, reason: string) { return check(await this.sb.rpc('admin_family_summary', { p_family: familyId, p_reason: reason })) as Row; }
  async deletionRequests() { return check(await this.sb.rpc('admin_list_deletion_requests')) as DeletionRequest[]; }
  async processDeletion(id: string) { check(await this.sb.rpc('admin_process_account_deletion', { p_request: id })); }
  async reconcile() { return check(await this.sb.rpc('admin_reconcile_wallets')) as WalletCheck[]; }

  async adjustWallet(profileId: string, amount: number, reason: string) {
    check(await this.sb.rpc('admin_adjust_wallet', { p_profile: profileId, p_amount: amount, p_reason: reason, p_key: `admin:${crypto.randomUUID()}` }));
  }
}

// What each page needs, so the sidebar shows only what the database would allow.
export const can = (perms: string[], p: string) => perms.includes('*') || perms.includes(p);
