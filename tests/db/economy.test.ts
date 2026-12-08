// The gem economy: ownership, duplicate rewards, idempotency, the daily cap, purchases, adjustments, reconciliation
// and guest import. Amounts always come from the database, never from the caller.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, connect, denied, key, newFamily, newStaff, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => {
  c = await connect();
  await sudo(c, `insert into public.collectibles (id, name, category_id, duplicate_reward, status) values
    ('red_fox', 'Red Fox', 'wildlife', 5, 'published'),
    ('golden_egg', 'Golden Egg', 'creatures', 1000, 'published'),
    ('secret_draft', 'Secret', 'creatures', 5, 'draft') on conflict do nothing`);
  await sudo(c, `insert into public.vehicles (id, name, category, price_gems, status) values
    ('rocket', 'Comet', 'spacecraft', 50, 'published') on conflict do nothing`);
  await sudo(c, `insert into public.vehicle_accessories (id, name, slot, price_gems, status) values
    ('stripes', 'Racing stripes', 'decal', 20, 'published') on conflict do nothing`);
});
afterAll(async () => { await c.end(); });

const ledger = (profile: string) => sudo(c, 'select amount, kind, balance_after from public.wallet_transactions where profile_id = $1 order by seq', [profile]);

describe('discoveries', () => {
  it('adds a collectible once, then gives the duplicate reward', async () => {
    const f = await newFamily(c);
    const first = await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: key('d') });
    expect(first).toMatchObject({ ok: true, new: true, gems_awarded: 10, balance: 10, replayed: false });
    const again = await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: key('d') });
    expect(again).toMatchObject({ ok: true, new: false, gems_awarded: 5, balance: 15 });
    const [own] = await sudo(c, 'select times_found from public.player_collectibles where profile_id = $1', [f.profileId]);
    expect(own.times_found).toBe(2);
    expect(await ledger(f.profileId)).toEqual([
      { amount: 10, kind: 'discovery', balance_after: 10 }, { amount: 5, kind: 'duplicate', balance_after: 15 }]);
  });

  it('never counts the same reward key twice', async () => {
    const f = await newFamily(c);
    const k = key('session:1:encounter:3');
    const a = await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: k });
    const b = await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: k });
    expect(b).toEqual({ ...a, replayed: true });
    expect(await ledger(f.profileId)).toHaveLength(1);
  });

  it('never counts a key twice even when two devices send it at the same moment', async () => {
    const f = await newFamily(c);
    const k = key('race');
    const c2 = await connect();
    try {
      const results = await Promise.all([c, c2].map(cl =>
        rpc(cl, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: k })));
      expect(results.map(r => r.replayed).sort()).toEqual([false, true]);
    } finally {
      await c2.end();
    }
    expect(await ledger(f.profileId)).toHaveLength(1);
  });

  it('refuses unpublished collectibles and a key reused for another operation', async () => {
    const f = await newFamily(c);
    expect(await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'secret_draft', p_key: key() }))
      .toEqual({ ok: false, error: 'not_found' });
    const k = key();
    await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: k });
    await denied(rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'vehicle', p_item_id: 'rocket', p_key: k }), '23505');
  });

  it('caps what one profile can earn in a day, whatever the client claims', async () => {
    const f = await newFamily(c);
    const r1 = await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'golden_egg', p_key: key() });
    const r2 = await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'golden_egg', p_key: key() });
    const r3 = await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'golden_egg', p_key: key() });
    expect([r1.gems_awarded, r2.gems_awarded, r3.gems_awarded]).toEqual([10, 290, 0]);
    expect([r2.capped, r3.capped]).toEqual([true, true]);
    expect(r3.balance).toBe(300);
  });

  it('only lets the family record discoveries for its profiles', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    await denied(rpc(c, b.parent, 'discover_collectible', { p_profile: a.profileId, p_collectible: 'red_fox', p_key: key() }));
    await denied(rpc(c, b.parent, 'purchase_item', { p_profile: a.profileId, p_item_type: 'vehicle', p_item_id: 'rocket', p_key: key() }));
  });
});

describe('no direct writes', () => {
  it('refuses every direct change to wallets, ledger and ownership', async () => {
    const f = await newFamily(c);
    const attempts = [
      ["insert into public.wallet_transactions (profile_id, currency_id, amount, balance_after, kind, idempotency_key) values ($1, 'gems', 1000, 1000, 'reward', 'free-gems-please')", [f.profileId]],
      ["insert into public.player_wallets (profile_id, currency_id, balance) values ($1, 'gems', 1000)", [f.profileId]],
      ["insert into public.player_collectibles (profile_id, collectible_id, content_version) values ($1, 'golden_egg', 1)", [f.profileId]],
      ["insert into public.player_vehicles (profile_id, vehicle_id, source) values ($1, 'rocket', 'purchase')", [f.profileId]],
      ["insert into public.processed_operations (profile_id, idempotency_key, operation, result) values ($1, 'abcdefgh', 'x', '{}')", [f.profileId]],
    ] as const;
    for (const [sql, params] of attempts) await denied(as(c, f.parent, () => c.query(sql, [...params])));
    await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: key() });
    const u = await as(c, f.parent, () => c.query('update public.player_wallets set balance = 99999 where profile_id = $1', [f.profileId]));
    expect(u.rowCount).toBe(0);
    await expect(sudo(c, 'update public.wallet_transactions set amount = 999 where profile_id = $1', [f.profileId])).rejects.toThrow(/append-only/);
  });

  it('only lets a profile drive a vehicle it owns, and gives new profiles the free rides', async () => {
    const f = await newFamily(c);
    const owned = await rows(c, f.parent, 'select vehicle_id from public.player_vehicles where profile_id = $1 order by vehicle_id', [f.profileId]);
    expect(owned.map(r => r.vehicle_id)).toEqual(['atv', 'hatch', 'jetski', 'pickup', 'plane', 'sedan', 'suv', 'van']);
    await as(c, f.parent, () => c.query("update public.player_profiles set selected_vehicle_id = 'van' where id = $1", [f.profileId]));
    await denied(as(c, f.parent, () => c.query("update public.player_profiles set selected_vehicle_id = 'rocket' where id = $1", [f.profileId])));
  });
});

describe('purchases', () => {
  it('charges the catalog price once, atomically, and never twice for the same item', async () => {
    const f = await newFamily(c);
    const support = await newStaff(c, 'support_admin');
    const k = key('buy');
    expect(await rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'vehicle', p_item_id: 'rocket', p_key: k }))
      .toMatchObject({ ok: false, error: 'insufficient_funds', price: 50, balance: 0 });
    await rpc(c, support, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: 60, p_reason: 'Lost gems after a sync bug', p_key: key('adj') });
    // The refused attempt was not stored, so the same key can be used once there are enough gems.
    const ok = await rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'vehicle', p_item_id: 'rocket', p_key: k });
    expect(ok).toMatchObject({ ok: true, price: 50, balance: 10, replayed: false });
    expect(await rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'vehicle', p_item_id: 'rocket', p_key: k }))
      .toMatchObject({ ok: true, balance: 10, replayed: true });
    expect(await rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'vehicle', p_item_id: 'rocket', p_key: key() }))
      .toMatchObject({ ok: false, error: 'already_owned', balance: 10 });
    expect(await rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'accessory', p_item_id: 'stripes', p_key: key() }))
      .toMatchObject({ ok: false, error: 'insufficient_funds' });
    expect((await ledger(f.profileId)).map(t => t.amount)).toEqual([60, -50]);
    await as(c, f.parent, () => c.query("update public.player_profiles set selected_vehicle_id = 'rocket' where id = $1", [f.profileId]));
  });

  it('refuses unknown or unpublished items', async () => {
    const f = await newFamily(c);
    expect(await rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'vehicle', p_item_id: 'sub-none', p_key: key() }))
      .toEqual({ ok: false, error: 'not_found' });
    expect(await rpc(c, f.parent, 'purchase_item', { p_profile: f.profileId, p_item_type: 'house', p_item_id: 'x', p_key: key() }))
      .toEqual({ ok: false, error: 'unknown_item_type' });
  });
});

describe('rewards and adjustments', () => {
  it('pays only claimable rewards, at the published amount', async () => {
    const f = await newFamily(c);
    expect(await rpc(c, f.parent, 'claim_reward', { p_profile: f.profileId, p_reward: 'kindness', p_ref: 'k-share', p_key: key() }))
      .toMatchObject({ ok: true, gems_awarded: 5 });
    expect(await rpc(c, f.parent, 'claim_reward', { p_profile: f.profileId, p_reward: 'first_discovery', p_ref: '', p_key: key() }))
      .toEqual({ ok: false, error: 'not_claimable' });
  });

  it('needs economy.adjust, a reason, and never goes below zero; every adjustment is audited', async () => {
    const f = await newFamily(c);
    const analyst = await newStaff(c, 'analyst');
    const support = await newStaff(c, 'support_admin');
    await denied(rpc(c, f.parent, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: 100, p_reason: 'I deserve it, really', p_key: key() }));
    await denied(rpc(c, analyst, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: 100, p_reason: 'Analyst trying it', p_key: key() }));
    await denied(rpc(c, support, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: 100, p_reason: 'short', p_key: key() }), '22023');
    expect(await rpc(c, support, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: -5, p_reason: 'Testing a negative balance', p_key: key() }))
      .toMatchObject({ ok: false, error: 'insufficient_funds' });
    const k = key('adj');
    await rpc(c, support, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: 25, p_reason: 'Refund for a missed reward', p_key: k });
    await rpc(c, support, 'admin_adjust_wallet', { p_profile: f.profileId, p_amount: 25, p_reason: 'Refund for a missed reward', p_key: k });
    expect((await ledger(f.profileId)).map(t => t.amount)).toEqual([25]);
    const audit = await sudo(c, "select actor_id, details->>'reason' as reason from public.admin_audit_logs where action = 'economy.wallet_adjusted' and target_id = $1", [f.profileId]);
    expect(audit).toEqual([{ actor_id: support.id, reason: 'Refund for a missed reward' }]);
  });
});

describe('reconciliation', () => {
  it('finds wallets whose balance does not match the ledger', async () => {
    const f = await newFamily(c);
    const support = await newStaff(c, 'support_admin');
    await rpc(c, f.parent, 'discover_collectible', { p_profile: f.profileId, p_collectible: 'red_fox', p_key: key() });
    const mismatched = async () => (await rows(c, support, 'select * from public.admin_reconcile_wallets()')).filter(r => r.profile_id === f.profileId);
    expect(await mismatched()).toEqual([]);
    await sudo(c, "update public.player_wallets set balance = 999 where profile_id = $1", [f.profileId]);   // simulated corruption
    expect(await mismatched()).toEqual([{ profile_id: f.profileId, cached_balance: 999, ledger_sum: 10, last_balance_after: 10 }]);
    await sudo(c, "update public.player_wallets set balance = 10 where profile_id = $1", [f.profileId]);
    await denied(rows(c, f.parent, 'select * from public.admin_reconcile_wallets()'));
  });
});

describe('guest import', () => {
  it('imports once, caps gems, skips paid vehicles and unpublished collectibles', async () => {
    const f = await newFamily(c);
    const payload = { collectibles: ['red_fox', 'secret_draft', 'made_up'], vehicles: ['rocket', 'van'], gems: 5000 };
    const k = key('guest');
    const r = await rpc(c, f.parent, 'import_guest_progress', { p_profile: f.profileId, p_payload: payload, p_key: k });
    expect(r).toMatchObject({ ok: true, collectibles_imported: 1, vehicles_imported: 0, gems_imported: 100, balance: 100 });
    expect(await rpc(c, f.parent, 'import_guest_progress', { p_profile: f.profileId, p_payload: payload, p_key: k })).toMatchObject({ replayed: true });
    expect(await rpc(c, f.parent, 'import_guest_progress', { p_profile: f.profileId, p_payload: payload, p_key: key() }))
      .toEqual({ ok: false, error: 'already_imported' });
    expect(await rpc(c, f.parent, 'import_guest_progress', { p_profile: (await newFamily(c)).profileId, p_payload: payload, p_key: key() }).catch(e => e.code)).toBe('42501');
  });

  it('rejects malformed payloads without changing anything', async () => {
    const f = await newFamily(c);
    expect(await rpc(c, f.parent, 'import_guest_progress', { p_profile: f.profileId, p_payload: { gems: 'lots' }, p_key: key() }))
      .toEqual({ ok: false, error: 'invalid_payload' });
    expect(await ledger(f.profileId)).toEqual([]);
  });
});
