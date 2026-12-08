// The outbox: operations the game has done locally that the server must confirm (discoveries, rewards, purchases,
// guest import). Each carries an idempotency key, so sending it twice, from one device or two, is harmless: the
// server returns the first result. Kept in IndexedDB so it survives a closed browser, a tunnel or a dead battery.
//
// Nothing here talks to the network. The sync engine (sync.ts) reads the outbox and sends what is pending.

export type OperationName = 'discover_collectible' | 'claim_reward' | 'purchase_item' | 'import_guest_progress';

export type OperationState =
  | 'pending'     // done locally (provisional), not yet confirmed by the server
  | 'confirmed'   // the server applied it (or had already applied it)
  | 'rejected';   // the server refused it for good; the local provisional change must be undone

export interface Operation {
  key: string;                       // idempotency key: the game's rewardKey, or purchase:<profile>:<uuid>
  op: OperationName;
  profileId: string;
  args: Record<string, unknown>;     // the operation's own arguments, without profile and key
  createdAt: number;
  seq: number;                       // queue order on this device; timestamps can tie
  state: OperationState;
  attempts: number;
  result?: Record<string, unknown>;  // the server's answer once settled
  lastError?: string;
}

export interface OutboxStore {
  get(key: string): Promise<Operation | undefined>;
  put(op: Operation): Promise<void>;
  all(): Promise<Operation[]>;
  remove(key: string): Promise<void>;
}

export class MemoryOutboxStore implements OutboxStore {
  private items = new Map<string, Operation>();
  async get(key: string) { const o = this.items.get(key); return o && structuredClone(o); }
  async put(op: Operation) { this.items.set(op.key, structuredClone(op)); }
  async all() { return [...this.items.values()].map(o => structuredClone(o)); }
  async remove(key: string) { this.items.delete(key); }
}

// IndexedDB store. Falls back to memory when IndexedDB is missing or blocked (private windows, some car browsers);
// the game keeps working, the queue just doesn't survive a reload.
export class IdbOutboxStore implements OutboxStore {
  private db: Promise<IDBDatabase | null>;
  private fallback = new MemoryOutboxStore();

  constructor(name = 'groo-sync') {
    this.db = new Promise(resolve => {
      try {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore('outbox', { keyPath: 'key' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await this.db;
    if (!db) return undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('outbox', mode);
      const req = fn(tx.objectStore('outbox'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  async get(key: string) { return (await this.db) ? this.run('readonly', s => s.get(key)) as Promise<Operation | undefined> : this.fallback.get(key); }
  async put(op: Operation) { if (await this.db) await this.run('readwrite', s => s.put(op)); else await this.fallback.put(op); }
  async all() { return (await this.db) ? ((await this.run('readonly', s => s.getAll())) as Operation[]) ?? [] : this.fallback.all(); }
  async remove(key: string) { if (await this.db) await this.run('readwrite', s => s.delete(key)); else await this.fallback.remove(key); }
}

export function purchaseKey(profileId: string): string {
  return `purchase:${profileId}:${crypto.randomUUID()}`;
}
