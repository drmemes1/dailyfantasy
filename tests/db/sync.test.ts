// The browser's sync engine against the real database functions: offline play, lost replies, two devices.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MemoryOutboxStore } from '../../src/backend/outbox';
import { SyncEngine, type CallOutcome, type Transport } from '../../src/backend/sync';
import { classify } from '../../src/backend/client';
import { connect, newFamily, newStaff, rpc, sudo, type Caller } from './helpers';

let c: pg.Client;
beforeAll(async () => {
  c = await connect();
  await sudo(c, `insert into public.collectibles (id, name, category_id, duplicate_reward, status) values
    ('sync_fox', 'Fox', 'wildlife', 5, 'published'), ('sync_owl', 'Owl', 'wildlife', 5, 'published') on conflict do nothing`);
  await sudo(c, `insert into public.vehicles (id, name, category, price_gems, status) values ('sync_boat', 'Ripple', 'boat', 25, 'published') on conflict do nothing`);
});
afterAll(async () => { await c.end(); });

// Calls the database as PostgREST would, and can lose the reply after the server has committed.
class PgTransport implements Transport {
  online = true;
  loseNextReply = false;
  constructor(private who: Caller) {}
  async call(op: any, args: Record<string, unknown>): Promise<CallOutcome> {
    if (!this.online) return { kind: 'network', error: 'offline' };
    let out: CallOutcome;
    try {
      out = classify(null, await rpc(c, this.who, op, args));
    } catch (e: any) {
      out = classify({ code: e.code, message: e.message }, null);
    }
    if (this.loseNextReply) { this.loseNextReply = false; return { kind: 'network', error: 'reply lost' }; }
    return out;
  }
}

const ledger = (p: string) => sudo(c, 'select kind, amount from public.wallet_transactions where profile_id = $1 order by seq', [p]);

describe('sync', () => {
  it('confirms offline discoveries once, even when a reply is lost and a second device sends the same reward', async () => {
    const f = await newFamily(c);
    const carNet = new PgTransport(f.parent);
    const phoneNet = new PgTransport(f.parent);
    const car = new SyncEngine(new MemoryOutboxStore(), carNet);
    const phone = new SyncEngine(new MemoryOutboxStore(), phoneNet);

    // In a tunnel: the car queues two discoveries.
    carNet.online = false;
    await car.enqueue('discover_collectible', f.profileId, 'session:s1:encounter:1', { p_collectible: 'sync_fox' });
    await car.enqueue('discover_collectible', f.profileId, 'session:s1:encounter:2', { p_collectible: 'sync_owl' });
    expect(await car.flush()).toMatchObject({ stoppedBy: 'network' });
    expect(await ledger(f.profileId)).toEqual([]);

    // Back online, but the first reply is lost after the server committed.
    carNet.online = true;
    carNet.loseNextReply = true;
    expect(await car.flush()).toMatchObject({ stoppedBy: 'network' });
    expect(await ledger(f.profileId)).toHaveLength(1);

    // The phone, sharing the drive, sends the same first reward.
    await phone.enqueue('discover_collectible', f.profileId, 'session:s1:encounter:1', { p_collectible: 'sync_fox' });
    const phoneSettled: any[] = [];
    phone.onSettled(o => phoneSettled.push(o.result));
    await phone.flush();
    expect(phoneSettled[0]).toMatchObject({ ok: true, new: true, replayed: true });

    // The car retries and finishes.
    expect(await car.flush()).toEqual({ sent: 2, confirmed: 2, rejected: 0 });
    expect(await ledger(f.profileId)).toEqual([{ kind: 'discovery', amount: 10 }, { kind: 'discovery', amount: 10 }]);
  });

  it('confirms an earning before the purchase that spends it, and rejects a purchase the gems cannot cover', async () => {
    const f = await newFamily(c);
    const support = await newStaff(c, 'support_admin');
    await rpc(c, support, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: 10, p_reason: 'Starting gems for the test', p_key: 'adj:sync-test' });
    const net = new PgTransport(f.parent);
    const device = new SyncEngine(new MemoryOutboxStore(), net);
    await device.enqueue('discover_collectible', f.profileId, 'session:s2:encounter:1', { p_collectible: 'sync_fox' });
    await device.enqueue('purchase_item', f.profileId, 'purchase:a', { p_item_type: 'vehicle', p_item_id: 'sync_boat' });
    await device.enqueue('purchase_item', f.profileId, 'purchase:b', { p_item_type: 'vehicle', p_item_id: 'sync_boat' });
    const settled: string[] = [];
    device.onSettled(o => settled.push(`${o.key}:${o.state}:${o.result?.error ?? 'ok'}`));
    await device.flush();
    // 10 + 10 = 20 gems is not enough for a 25-gem boat; the second attempt finds nothing new either.
    expect(settled).toEqual(['session:s2:encounter:1:confirmed:ok', 'purchase:a:rejected:insufficient_funds', 'purchase:b:rejected:insufficient_funds']);
    expect((await ledger(f.profileId)).map(t => t.amount)).toEqual([10, 10]);
  });
});
