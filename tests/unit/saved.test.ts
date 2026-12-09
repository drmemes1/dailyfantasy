// Saved data (F3): IndexedDB with a schema version, the one-time move from localStorage, and the mirror kept for rollback.
import { describe, expect, test } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createSaved, fromLocal, VERSION } from '../../src/engine/saved';
import snapshot from '../fixtures/saved-before-f3.json';

function memoryLocal(seed: Record<string, string> = {}) {
  const m = new Map(Object.entries(seed).filter(([k]) => !k.startsWith('_')));
  return {
    m,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
    key: () => null,
    get length() { return m.size; },
  } as Storage & { m: Map<string, string> };
}

async function rawIdb(idb: IDBFactory) {
  const db: IDBDatabase = await new Promise((ok, no) => { const r = idb.open('groo'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const s = db.transaction('saved').objectStore('saved');
  const all: Record<string, unknown> = {};
  await new Promise<void>(ok => {
    s.openCursor().onsuccess = e => {
      const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (c) { all[String(c.key)] = c.value; c.continue(); } else ok();
    };
  });
  db.close();
  return all;
}

describe('upgrading a browser that has data from before F3', () => {
  test('keeps the family, rides, moments and progress, and moves them into IndexedDB', async () => {
    const idb = new IDBFactory(), local = memoryLocal(snapshot);
    const s = createSaved({ idb, local });
    await s.ready;
    expect(s.backend()).toBe('indexeddb');
    expect(s.get('family').riders!.map(r => r.name)).toEqual(['Mia', 'Dad']);
    expect(s.get('family').energy).toBe('calm');
    expect(s.get('ride')).toEqual({ shape: 'sedan', paint: '#3b82f6' });
    expect(s.get('moments')[0].who).toEqual(['Mia', 'Dad']);
    expect(s.get('found')).toHaveLength(7);
    expect(s.get('score')).toEqual({ calm: 4, hearts: 2, spots: 9 });
    expect(s.get('journal')[0].name).toBe('Golden Gate Park');
    expect(s.get('nick')).toBe('off');
    expect(s.get('mapstyle')).toBe('simple');

    const stored = await rawIdb(idb);
    expect(stored._version).toBe(VERSION);
    expect(Object.keys(stored).length).toBe(Object.keys(snapshot).length);   // every key, plus the version, minus _about
  });


  test('the data survives when localStorage is cleared afterwards', async () => {
    const idb = new IDBFactory(), local = memoryLocal(snapshot);
    await createSaved({ idb, local }).ready;
    local.clear();
    const again = createSaved({ idb, local });
    expect(again.get('found')).toEqual([]);   // before IndexedDB opens, only localStorage is known
    await again.ready;
    expect(again.get('found')).toHaveLength(7);
    expect(again.get('family').riders).toHaveLength(2);
  });

  test('keeps the old keys up to date for one release, so a rollback finds its data', async () => {
    const idb = new IDBFactory(), local = memoryLocal(snapshot);
    const s = createSaved({ idb, local });
    await s.ready;
    s.set('found', [0, 1, 2, 3, 4, 5, 6, 7]);
    s.set('nick', 'on');
    s.remove('journal');
    expect(JSON.parse(local.getItem('tr_found')!)).toHaveLength(8);
    expect(local.getItem('tr_nick')).toBe('on');
    expect(local.getItem('tr_journal')).toBeNull();
    await s.flush();
    const stored = await rawIdb(idb);
    expect(stored.found).toHaveLength(8);
    expect(stored.journal).toBeUndefined();
  });

  test('after a rollback and a drive on the old version, the newer localStorage value wins', async () => {
    const idb = new IDBFactory(), local = memoryLocal(snapshot);
    await createSaved({ idb, local }).ready;
    local.setItem('tr_found', '[0,1,2,3,4,5,6,7,8,9]');   // the old version saved two more treasures
    const s = createSaved({ idb, local });
    await s.ready;
    expect(s.get('found')).toHaveLength(10);
  });
});

describe('saved values are checked', () => {
  test('a value that does not fit its schema is dropped, and the rest is kept', async () => {
    const local = memoryLocal({ ...snapshot, tr_score: 'not json', tr_found: '{"a":1}', tr_nick: 'maybe', groo_used: '[1,2]' });
    const s = createSaved({ idb: new IDBFactory(), local });
    await s.ready;
    expect(s.get('score')).toEqual({});
    expect(s.get('found')).toEqual([]);
    expect(s.get('nick')).toBeNull();
    expect(s.get('used')).toEqual([]);
    expect(s.get('asked')).toHaveLength(3);
  });

  test('set refuses a value that does not fit, and keeps the old one', async () => {
    const s = createSaved({ idb: new IDBFactory(), local: memoryLocal() });
    await s.ready;
    s.set('map', 'off');
    expect(s.set('map', 'sideways' as never)).toBe(false);
    expect(s.get('map')).toBe('off');
  });

  test('more than eight riders never gets stored', () => {
    const s = createSaved({ idb: null, local: memoryLocal() });
    expect(s.set('family', { riders: Array.from({ length: 9 }, () => ({ name: 'x' })) })).toBe(false);
  });

  test('get gives a copy, so a change counts only once it is set', () => {
    const s = createSaved({ idb: null, local: memoryLocal(snapshot) });
    s.get('found').push(99);
    expect(s.get('found')).toHaveLength(7);
  });

  test('fromLocal reads only the keys Groo knows about', () => {
    const v = fromLocal(memoryLocal({ tr_map: 'off', something_else: '1' }));
    expect(v).toEqual({ map: 'off' });
  });
});

describe('without IndexedDB', () => {
  test('writes made before IndexedDB opens are kept', async () => {
    const idb = new IDBFactory(), local = memoryLocal();
    const s = createSaved({ idb, local });
    s.set('used', ['story_chain']);
    s.set('map', 'off');
    s.remove('map');
    await s.flush();
    const stored = await rawIdb(idb);
    expect(stored.used).toEqual(['story_chain']);
    expect(stored.map).toBeUndefined();
  });

  test('falls back to localStorage, then to memory', async () => {
    const l = createSaved({ idb: null, local: memoryLocal(snapshot) });
    await l.ready;
    expect(l.backend()).toBe('localstorage');
    expect(l.get('found')).toHaveLength(7);
    const m = createSaved({ idb: null, local: null });
    await m.ready;
    expect(m.backend()).toBe('memory');
    expect(m.set('found', [1])).toBe(true);
    expect(m.get('found')).toEqual([1]);
  });

  test('an IndexedDB that fails to open leaves the game on localStorage', async () => {
    const broken = { open: () => { throw new Error('blocked'); } } as unknown as IDBFactory;
    const s = createSaved({ idb: broken, local: memoryLocal(snapshot) });
    await s.ready;
    expect(s.backend()).toBe('localstorage');
    expect(s.get('ride').shape).toBe('sedan');
  });
});
