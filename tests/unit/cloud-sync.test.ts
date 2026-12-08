// Cloud sync (F7) as a storage provider behind GrooEngine.saved: merge rules, and two devices against one fake server
// that follows the database's rules (versions, conflicts). Synthetic data only.
import { describe, expect, it, vi } from 'vitest';
import { createSaved } from '../../src/engine/saved';
import { merge, same, SYNCED } from '../../src/backend/cloud/merge';
import { CloudSync, type Call, type MetaStore, type SyncMeta } from '../../src/backend/cloud/provider';

const card = (first: string, finds: number) => ({ first, finds });

describe('merge rules', () => {
  it('joins card books: every card from either side, the earliest first find, the most finds, every reward key', () => {
    const phone = { owned: { owl: card('2026-12-01', 2), fox: card('2026-12-03', 1) }, keys: ['a', 'b'] };
    const car = { owned: { owl: card('2026-11-30', 1), deer: card('2026-12-02', 4) }, keys: ['b', 'c'] };
    const m = merge('collection', phone, car, false) as any;
    expect(m.owned).toEqual({ owl: card('2026-11-30', 2), fox: card('2026-12-03', 1), deer: card('2026-12-02', 4) });
    expect(m.keys).toEqual(['b', 'c', 'a']);   // the cloud's order, then what only this device has
    const other = merge('collection', car, phone, true) as any;
    expect(same(m.owned, other.owned) && same([...m.keys].sort(), [...other.keys].sort())).toBe(true);   // the same cards whichever side merges
    expect(same(merge('collection', car, m, false), m)).toBe(true);   // nothing new on the device: nothing to send back
  });

  it('joins lists as sets, takes the larger count, and lets the latest ride choice win', () => {
    expect(merge('found', [1, 2], [2, 3], false)).toEqual([2, 3, 1]);
    expect(merge('ride', {}, { shape: 'jeep' }, true)).toEqual({ shape: 'jeep' });   // an empty default never wins
    expect(merge('score', { calm: 3, hearts: 1 }, { calm: 2, spots: 5 }, false)).toEqual({ calm: 3, hearts: 1, spots: 5 });
    expect(merge('ride', { shape: 'van' }, { shape: 'jeep' }, true)).toEqual({ shape: 'van' });
    expect(merge('ride', { shape: 'van' }, { shape: 'jeep' }, false)).toEqual({ shape: 'jeep' });
    expect(merge('used', ['x'], undefined, false)).toEqual(['x']);
  });

  it('never syncs names, drawings, the journal, moments or map settings', () => {
    for (const n of ['family', 'drawing', 'journal', 'journalOn', 'moments', 'map', 'mapstyle', 'tileurl', 'nick', 'gems']) {
      expect(SYNCED as readonly string[]).not.toContain(n);
    }
  });
});

// The database's sync_pull / sync_push, in memory.
function fakeServer() {
  const progress: Record<string, { value: unknown; version: number }> = {};
  let online = true;
  const calls: string[] = [];
  const call: Call = async (op, args) => {
    calls.push(op);
    if (!online) return { kind: 'network', error: 'offline' };
    if (op === 'sync_pull') return { kind: 'ok', data: { profiles: [{ id: 'shared-1', kind: 'shared', progress: JSON.parse(JSON.stringify(progress)) }] } };
    const name = String(args.p_name), cur = progress[name];
    if ((cur?.version ?? 0) !== args.p_base_version) return { kind: 'ok', data: { ok: false, error: 'conflict', version: cur?.version ?? null, value: cur?.value ?? null } };
    progress[name] = { value: JSON.parse(JSON.stringify(args.p_value)), version: (cur?.version ?? 0) + 1 };
    return { kind: 'ok', data: { ok: true, version: progress[name].version } };
  };
  return { call, progress, calls, setOnline: (v: boolean) => { online = v; } };
}

function memMeta(): MetaStore & { m: SyncMeta | null } {
  const s = { m: null as SyncMeta | null, load: () => s.m ? JSON.parse(JSON.stringify(s.m)) : { versions: {}, dirty: [...SYNCED] }, save: (m: SyncMeta) => { s.m = JSON.parse(JSON.stringify(m)); } };
  return s;
}
const device = () => createSaved({ idb: null, local: null });

describe('two devices in one family', () => {
  it('end up with the same book, whoever syncs first', async () => {
    const server = fakeServer();
    const car = device(), phone = device();
    car.set('collection', { owned: { owl: card('2026-12-01', 1) }, keys: ['card:owl:1'] });
    car.set('ride', { shape: 'van' });
    phone.set('collection', { owned: { fox: card('2026-12-02', 1) }, keys: ['card:fox:1'] });
    const a = new CloudSync(car, server.call, memMeta()), b = new CloudSync(phone, server.call, memMeta());
    expect((await a.sync()).state).toBe('idle');
    expect((await b.sync()).state).toBe('idle');
    await a.sync();
    for (const d of [car, phone]) {
      expect(Object.keys(d.get('collection').owned).sort()).toEqual(['fox', 'owl']);
      expect(d.get('collection').keys.sort()).toEqual(['card:fox:1', 'card:owl:1']);
    }
    expect(phone.get('ride')).toEqual({ shape: 'van' });
    expect(server.progress.collection.version).toBe(2);
  });

  it('merges again when another device wrote in between', async () => {
    const server = fakeServer();
    const car = device(), phone = device();
    const a = new CloudSync(car, server.call, memMeta()), b = new CloudSync(phone, server.call, memMeta());
    car.set('found', [1]); await a.sync();
    phone.set('found', [2]); await b.sync();           // phone pulled [1], pushed [2, 1]
    car.set('found', [1, 3]);                          // the car still thinks version 1 is current
    await a.sync();
    expect(new Set(server.progress.found.value as number[])).toEqual(new Set([1, 2, 3]));
    expect(new Set(car.get('found'))).toEqual(new Set([1, 2, 3]));
  });

  it('keeps playing offline and catches up when the connection is back', async () => {
    const server = fakeServer();
    const car = device();
    const s = new CloudSync(car, server.call, memMeta());
    server.setOnline(false);
    car.set('asked', ['q1']);
    expect((await s.sync()).state).toBe('offline');
    expect(car.get('asked')).toEqual(['q1']);           // the game's own copy is untouched
    server.setOnline(true);
    expect((await s.sync()).state).toBe('idle');
    expect(server.progress.asked.value).toEqual(['q1']);
  });

  it('stops, keeping everything on the device, when the car is unlinked or the family turned sync off', async () => {
    const car = device();
    car.set('found', [7]);
    const refused: Call = async () => ({ kind: 'auth', error: 'not a linked device' });
    const s = new CloudSync(car, refused, memMeta());
    expect(await s.sync()).toMatchObject({ state: 'stopped', error: 'not a linked device' });
    expect(car.get('found')).toEqual([7]);
  });

  it('sends only after a change, a few seconds later, and never the names that stay on the device', async () => {
    vi.useFakeTimers();
    try {
      const server = fakeServer();
      const car = device();
      const meta = memMeta();
      meta.save({ versions: {}, dirty: [] });
      const s = new CloudSync(car, server.call, meta, { delayMs: 3000 });
      s.start();
      await vi.advanceTimersByTimeAsync(10);
      const first = server.calls.length;
      car.set('family', { riders: [{ name: 'Kit' }] });
      car.set('journal', [{ name: 'Lake', date: '2026-12-08' }]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(server.calls.length).toBe(first);         // nothing synced for names or the journal
      car.set('disc', { lake: 1 });
      await vi.advanceTimersByTimeAsync(3500);
      expect(server.progress.disc.value).toEqual({ lake: 1 });
      expect(JSON.stringify(server.progress)).not.toContain('Kit');
      s.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the saved-data hook', () => {
  it('tells a provider about every set and remove, but not about values it puts in itself', () => {
    const d = device();
    const seen: string[] = [];
    d.onChange(n => seen.push(n));
    d.set('found', [1]);
    d.remove('found');
    expect(d.receive('asked', ['q'])).toBe(true);
    expect(d.receive('asked', 'not a list' as never)).toBe(false);
    expect(seen).toEqual(['found', 'found']);
    expect(d.get('asked')).toEqual(['q']);
  });
});
