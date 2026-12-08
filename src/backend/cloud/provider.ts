// Cloud sync as a storage provider behind GrooEngine.saved (F7). The game keeps reading and writing `saved` exactly
// as before and never waits for this. When the device is linked to a family and the cloudSync flag is on, this:
//   * watches writes to the synced names (merge.ts) and marks them changed;
//   * a few seconds later, or when the connection comes back, pulls the family's copy, merges each value, puts the
//     merged value into `saved` if it differs, and pushes it if the cloud's differs, naming the version it started
//     from. If another device got there first, the server refuses and returns its value; this merges again.
// Offline, a refusal or an unlinked car only stop the run: everything stays on the device and is tried again later.
import type { Saved } from '../../engine/saved';
import type { CallOutcome } from '../sync';
import { isSynced, merge, same, SYNCED, type Synced } from './merge';

export type CloudOp = 'sync_pull' | 'sync_push';
/** Calls the server: as a linked car (device_call with its secret) or as a signed-in parent. */
export type Call = (op: CloudOp, args: Record<string, unknown>) => Promise<CallOutcome>;

export interface SyncMeta { versions: Partial<Record<Synced, number>>; dirty: Synced[]; lastSync?: number }
export interface MetaStore { load(): SyncMeta; save(m: SyncMeta): void }

export type SyncState = 'idle' | 'syncing' | 'offline' | 'stopped';
export interface SyncStatus { state: SyncState; lastSync?: number; error?: string }

/** Keeps the sync bookkeeping in this browser's localStorage. It holds versions and names only, no progress. */
export function localMeta(storage: Storage | null = globalThis.localStorage ?? null, key = 'groo_sync'): MetaStore {
  return {
    load() {
      try {
        const m = JSON.parse(storage?.getItem(key) ?? 'null');
        if (m && typeof m === 'object') return { versions: m.versions ?? {}, dirty: (m.dirty ?? []).filter(isSynced), lastSync: m.lastSync };
      } catch { /* start again */ }
      return { versions: {}, dirty: [...SYNCED] };   // a device's first sync sends everything it has
    },
    save(m) { try { storage?.setItem(key, JSON.stringify(m)); } catch { /* full or blocked: it is only bookkeeping */ } },
  };
}

export class CloudSync {
  private meta: SyncMeta;
  private status: SyncStatus = { state: 'idle' };
  private listeners = new Set<(s: SyncStatus) => void>();
  private running: Promise<SyncStatus> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private off: Array<() => void> = [];

  constructor(private saved: Saved, private call: Call, private store: MetaStore, private opts: { delayMs?: number; now?: () => number } = {}) {
    this.meta = store.load();
  }

  /** Starts watching `saved` and syncs once now. */
  start(): void {
    this.off.push(this.saved.onChange(name => {
      if (!isSynced(name)) return;
      if (!this.meta.dirty.includes(name)) { this.meta.dirty.push(name); this.store.save(this.meta); }
      this.soon();
    }));
    if (typeof addEventListener === 'function') {
      const online = () => this.soon(0);
      addEventListener('online', online);
      this.off.push(() => removeEventListener('online', online));
    }
    this.soon(0);
  }

  stop(): void {
    this.off.splice(0).forEach(f => f());
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  onStatus(fn: (s: SyncStatus) => void): () => void { this.listeners.add(fn); fn(this.status); return () => { this.listeners.delete(fn); }; }
  current(): SyncStatus { return { ...this.status }; }

  /** One run at a time; a second caller gets the run in progress. */
  sync(): Promise<SyncStatus> {
    if (!this.running) this.running = this.run().finally(() => { this.running = null; });
    return this.running;
  }

  private soon(ms = this.opts.delayMs ?? 5000) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.sync(); }, ms);
  }

  private set(s: SyncStatus) { this.status = s; for (const fn of this.listeners) fn({ ...s }); }

  private async run(): Promise<SyncStatus> {
    this.set({ ...this.status, state: 'syncing' });
    await this.saved.ready;
    const pulled = await this.safe('sync_pull', {});
    if (pulled.kind !== 'ok') return this.fail(pulled);
    const sharedProfile = ((pulled.data.profiles ?? []) as any[]).find(p => p.kind === 'shared');
    if (!sharedProfile) return this.fail({ kind: 'error', error: 'the family has no shared profile' });
    for (const name of SYNCED) {
      const remote = sharedProfile.progress?.[name] as { value: unknown; version: number } | undefined;
      const out = await this.one(name, sharedProfile.id, remote);
      if (out && out.kind !== 'ok') return this.fail(out);
    }
    this.meta.lastSync = (this.opts.now ?? Date.now)();
    this.store.save(this.meta);
    this.set({ state: 'idle', lastSync: this.meta.lastSync });
    return this.current();
  }

  // Merges one value with the cloud's and sends it if the cloud's differs. Tries twice if another device wins the race.
  private async one(name: Synced, profile: string, remote?: { value: unknown; version: number }): Promise<CallOutcome | null> {
    let base = remote?.version ?? 0, theirs = remote?.value;
    for (let attempt = 0; attempt < 3; attempt++) {
      const mine = this.saved.get(name);
      const merged = merge(name, mine, theirs, this.meta.dirty.includes(name));
      if (!same(merged, mine) && !this.saved.receive(name, merged as never)) return { kind: 'error', error: `${name} from the cloud does not fit this version of the game` };
      if (theirs !== undefined && same(merged, theirs)) return this.done(name, base);
      if (merged === undefined || merged === null) return this.done(name, base);   // nothing on either side
      const pushed = await this.safe('sync_push', { p_profile: profile, p_name: name, p_value: merged, p_base_version: base });
      if (pushed.kind !== 'ok') return pushed;
      if (pushed.data.ok) return this.done(name, Number(pushed.data.version));
      if (pushed.data.error !== 'conflict') return { kind: 'error', error: String(pushed.data.error) };
      base = Number(pushed.data.version ?? 0);
      theirs = pushed.data.value;
    }
    return null;   // still racing another device: leave it changed and try on the next run
  }

  private done(name: Synced, version: number): null {
    this.meta.versions[name] = version;
    this.meta.dirty = this.meta.dirty.filter(n => n !== name);
    this.store.save(this.meta);
    return null;
  }

  private async safe(op: CloudOp, args: Record<string, unknown>): Promise<CallOutcome> {
    try { return await this.call(op, args); } catch (e) { return { kind: 'network', error: String((e as Error)?.message ?? e) }; }
  }

  private fail(o: Exclude<CallOutcome, { kind: 'ok' }> | CallOutcome): SyncStatus {
    const error = 'error' in o ? o.error : 'failed';
    this.set({ state: o.kind === 'network' ? 'offline' : 'stopped', lastSync: this.meta.lastSync, error });
    if (o.kind === 'network') this.soon(60_000);
    return this.current();
  }
}
