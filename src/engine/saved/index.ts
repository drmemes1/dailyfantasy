// Saved data (step F3): one store for everything Groo keeps on this device, in IndexedDB with a schema version.
//
// Reads and writes are synchronous, from memory, so the game code stays simple. Every write goes on to IndexedDB.
// `ready` resolves once IndexedDB is open and migrated; read anything that matters after it.
//
// For one release the old localStorage keys are kept up to date as well (the mirror), so rolling back to the
// version before F3 finds its data. Remove the mirror, and `fromLocal` below, in the release after F3.
// Nothing here leaves the device.
import { SAVED, check, type SavedName, type SavedValue } from './schemas';

export { SAVED, check };
export type { SavedName, SavedValue };

/** The schema version of the store. Add a migration below whenever this goes up. */
export const VERSION = 1;
const DB = 'groo', STORE = 'saved', META = '_version';
const NAMES = Object.keys(SAVED) as SavedName[];

type Values = Partial<{ [K in SavedName]: SavedValue<K> }>;
/** MIGRATIONS[n] turns version n into version n + 1. Version 0 means nothing has been saved in IndexedDB yet. */
const MIGRATIONS: ((v: Values, local: Storage | null) => Values)[] = [
  // 0 → 1: bring in everything the game kept in localStorage before F3.
  (v, local) => ({ ...fromLocal(local), ...v }),
];

export interface Saved {
  get<K extends SavedName>(name: K): SavedValue<K>;
  set<K extends SavedName>(name: K, value: SavedValue<K>): boolean;
  remove(name: SavedName): void;
  /** Resolves when IndexedDB is open, migrated and read. Never rejects. */
  ready: Promise<void>;
  /** Where values are kept: 'indexeddb', or 'localstorage' / 'memory' when IndexedDB can't be used. */
  backend(): string;
  /** Resolves when every write so far has reached IndexedDB (for tests). */
  flush(): Promise<void>;
  /** For a storage provider such as cloud sync (F7): told the name after every set() or remove() on this device. */
  onChange(fn: (name: SavedName) => void): () => void;
  /** For a storage provider: puts in a value that came from elsewhere, checked like set(), without calling onChange. */
  receive<K extends SavedName>(name: K, value: SavedValue<K>): boolean;
}

function readLocal(local: Storage | null, name: SavedName): unknown {
  const raw = local?.getItem(SAVED[name].old);
  if (raw == null) return undefined;
  if (!SAVED[name].json) return raw;
  try { return JSON.parse(raw); } catch { return undefined; }
}

/** Every valid value from the old localStorage keys. */
export function fromLocal(local: Storage | null): Values {
  const v: Record<string, unknown> = {};
  for (const n of NAMES) {
    const x = check(n, readLocal(local, n));
    if (x !== undefined) v[n] = x;
  }
  return v as Values;
}

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });

function openDB(idb: IDBFactory): Promise<IDBDatabase> {
  const r = idb.open(DB, 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
  return req(r);
}

export function createSaved(opts: { idb?: IDBFactory | null; local?: Storage | null } = {}): Saved {
  const local = opts.local === undefined ? safe(() => globalThis.localStorage) : opts.local;
  const idb = opts.idb === undefined ? safe(() => globalThis.indexedDB) : opts.idb;
  // Start from localStorage at once, so anything read before `ready` still sees the family and progress.
  const cache: Values = fromLocal(local);
  let db: IDBDatabase | null = null, kind = local ? 'localstorage' : 'memory';
  let queue: Promise<void> = Promise.resolve();
  // Writes made before IndexedDB opened, applied once it has.
  const pending: Values = {}, removed = new Set<SavedName>();

  const write = (name: SavedName, value: unknown) => {
    if (!db) return;
    const d = db;
    queue = queue.then(() => {
      const t = d.transaction(STORE, 'readwrite');
      value === undefined ? t.objectStore(STORE).delete(name) : t.objectStore(STORE).put(value, name);
      return done(t);
    }).catch(e => console.warn('Groo could not save', name, e));
  };
  const mirror = (name: SavedName, value: unknown) => {
    try {
      const key = SAVED[name].old;
      if (value === undefined) local?.removeItem(key);
      else local?.setItem(key, SAVED[name].json ? JSON.stringify(value) : String(value));
      return true;
    } catch { return false; }   // full or blocked: IndexedDB still has it
  };

  const ready = (async () => {
    if (!idb) return;
    try {
      const d = await openDB(idb);
      const t = d.transaction(STORE, 'readonly'), s = t.objectStore(STORE);
      const [keys, values] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
      let stored: Values = {}, version = 0;
      keys.forEach((k, i) => {
        if (k === META) version = Number(values[i]) || 0;
        else if (NAMES.includes(k as SavedName)) {
          const x = check(k as SavedName, values[i]);
          if (x !== undefined) (stored as Record<string, unknown>)[k as string] = x;
        }
      });
      for (let n = version; n < VERSION; n++) stored = MIGRATIONS[n](stored, local);
      // While the mirror is kept, a value in localStorage wins: it was written by this version or by a rolled-back one.
      Object.assign(stored, fromLocal(local), pending);
      Object.assign(cache, stored);
      for (const n of removed) delete cache[n];
      db = d; kind = 'indexeddb';
      const w = d.transaction(STORE, 'readwrite'), o = w.objectStore(STORE);
      for (const n of NAMES) n in cache ? o.put(cache[n], n) : o.delete(n);
      o.put(VERSION, META);
      await done(w);
    } catch (e) {
      console.warn('Groo is keeping saved data in localStorage only', e);
    }
  })();

  const listeners = new Set<(name: SavedName) => void>();
  const changed = (name: SavedName) => { for (const fn of listeners) { try { fn(name); } catch (e) { console.warn('Groo saved-data listener failed', e); } } };
  const put = (name: SavedName, value: unknown) => {
    const x = check(name, value);
    if (x === undefined) { console.warn('Groo did not save', name, 'because it does not fit its schema'); return false; }
    (cache as Record<string, unknown>)[name] = x;
    if (!db) { (pending as Record<string, unknown>)[name] = x; removed.delete(name); }
    write(name, x);
    return mirror(name, x) || !!db || !local;
  };

  return {
    get(name) {
      const v = cache[name];
      return copy(v === undefined ? SAVED[name].empty : v) as never;   // a copy: change it, then set() it
    },
    set(name, value) {
      const ok = put(name, value);
      if (ok) changed(name);
      return ok;
    },
    remove(name) {
      delete cache[name];
      if (!db) { delete pending[name]; removed.add(name); }
      write(name, undefined);
      mirror(name, undefined);
      changed(name);
    },
    onChange(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    receive: (name, value) => put(name, value),
    ready,
    backend: () => kind,
    flush: async () => { await ready; await queue; },
  };
}

function safe<T>(f: () => T): T | null { try { return f() ?? null; } catch { return null; } }
function copy<T>(v: T): T { return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; }
