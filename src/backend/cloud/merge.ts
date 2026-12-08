// How a value on this device and the same value from the family's cloud copy come together (F7, docs/ARCHITECTURE.md
// section 5). Pure functions: the same inputs always give the same answer, whichever device runs them, so two devices
// that merge each other's values end up equal. Nothing is ever lost from a book or a list: they merge as sets.
//
// Gems are not here: the server ledger is the balance, and rewards reach it through the outbox with their reward keys.
import type { SavedName } from '../../engine/saved';

/** The saved values that sync, and the profile_progress names they use. Everything else stays on the device. */
export const SYNCED = ['collection', 'found', 'asked', 'disc', 'score', 'ride', 'used'] as const satisfies readonly SavedName[];
export type Synced = (typeof SYNCED)[number];
export const isSynced = (n: string): n is Synced => (SYNCED as readonly string[]).includes(n);

type Owned = Record<string, { first: string; finds: number }>;
type Book = { owned: Owned; keys: string[] };

const KEYS_KEPT = 1000;   // the saved schema's limit on remembered reward keys

/** Items of both lists without repeats: the cloud's in its order, then the device's new ones. Following the cloud's
 *  order means a device that has nothing new merges to exactly the cloud's value and sends nothing back. */
function union<T>(cloud: T[] = [], device: T[] = []): T[] {
  const seen = new Set(cloud.map(x => JSON.stringify(x)));
  return [...cloud, ...device.filter(x => { const k = JSON.stringify(x); if (seen.has(k)) return false; seen.add(k); return true; })];
}

function books(a: Book, b: Book): Book {   // a: the device's, b: the cloud's
  const owned: Owned = {};
  for (const id of new Set([...Object.keys(a.owned ?? {}), ...Object.keys(b.owned ?? {})])) {
    const x = a.owned?.[id], y = b.owned?.[id];
    owned[id] = !x ? { ...y! } : !y ? { ...x } : { first: x.first <= y.first ? x.first : y.first, finds: Math.max(x.finds, y.finds) };
  }
  return { owned, keys: union(b.keys, a.keys).slice(-KEYS_KEPT) };
}

function maxRecord(a: Record<string, number | undefined> = {}, b: Record<string, number | undefined> = {}) {
  const out: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const v = Math.max(a[k] ?? -Infinity, b[k] ?? -Infinity);
    if (Number.isFinite(v)) out[k] = v;
  }
  return out;
}

/**
 * The merged value. `localNewer` says the device changed this value since it last synced: for values that can't be
 * merged (the chosen ride), the device's choice then wins; otherwise the cloud's does.
 */
export function merge(name: Synced, local: unknown, remote: unknown, localNewer: boolean): unknown {
  if (empty(remote)) return local;
  if (empty(local)) return remote;   // a device that never had this (an empty default) never overwrites the family's
  switch (name) {
    case 'collection': return books(local as Book, remote as Book);
    case 'found': case 'asked': case 'used': return union(remote as unknown[], local as unknown[]);
    case 'disc': case 'score': return maxRecord(local as Record<string, number>, remote as Record<string, number>);
    case 'ride': return localNewer ? local : remote;
  }
}

/** Nothing there: missing, an empty list or object, or an empty card book. */
export function empty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('owned' in o && 'keys' in o) return !Object.keys(o.owned ?? {}).length && !(o.keys as unknown[] ?? []).length;
    return Object.keys(o).length === 0;
  }
  return false;
}

/** True when two values are the same, ignoring key order. */
export function same(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
