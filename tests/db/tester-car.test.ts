// The owner's tester car pass ("Hey Groo") and the monthly spending ledger.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newStaff, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); await sudo(c, 'delete from public.paid_spend'); });
afterAll(async () => { await c.end(); });

describe('tester car pass', () => {
  it('only the owner (every permission) can issue one; only its hash is kept', async () => {
    const someone = await newUser(c), editor = await newStaff(c, 'content_manager');
    await denied(rpc(c, someone, 'tester_car_issue'));
    await denied(rpc(c, editor, 'tester_car_issue'));
    await denied(rpc(c, anon, 'tester_car_issue'));
    const boss = await newStaff(c, 'super_admin');
    const t = await rpc(c, boss, 'tester_car_issue');
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    const kept = await sudo(c, 'select token_hash from public.tester_cars where owner_id = $1', [boss.id]);
    expect(kept.length).toBe(1);
    expect(Buffer.from(kept[0].token_hash).toString('hex')).not.toContain(t);
    await denied(rows(c, anon, 'select * from public.tester_cars'));
  });

  it('a new pass revokes the old one; revoke ends it', async () => {
    const boss = await newStaff(c, 'super_admin');
    const a = await rpc(c, boss, 'tester_car_issue'), b = await rpc(c, boss, 'tester_car_issue');
    expect((await rpc(c, anon, 'tester_car_budget', { p_token: a, p_cap_micro: 10_000_000 })).ok).toBe(false);
    expect((await rpc(c, anon, 'tester_car_budget', { p_token: b, p_cap_micro: 10_000_000 })).ok).toBe(true);
    await rpc(c, boss, 'tester_car_revoke');
    expect((await rpc(c, anon, 'tester_car_budget', { p_token: b, p_cap_micro: 10_000_000 })).why).toBe('not a tester car');
  });

  it('spending adds up per month and stops at the cap; only a pass can add to it', async () => {
    const boss = await newStaff(c, 'super_admin');
    const t = await rpc(c, boss, 'tester_car_issue');
    await denied(rpc(c, anon, 'tester_car_spend', { p_token: 'nope', p_service: 'ai', p_micro: 5 }));
    await denied(rpc(c, anon, 'tester_car_spend', { p_token: t, p_service: 'ai', p_micro: 2_000_000 }), '22023');
    await rpc(c, anon, 'tester_car_spend', { p_token: t, p_service: 'ai', p_micro: 600 });
    await rpc(c, anon, 'tester_car_spend', { p_token: t, p_service: 'tts', p_micro: 400 });
    const ok = await rpc(c, anon, 'tester_car_budget', { p_token: t, p_cap_micro: 2000 });
    expect(ok).toMatchObject({ ok: true, spent_micro: 1000 });
    const over = await rpc(c, anon, 'tester_car_budget', { p_token: t, p_cap_micro: 1000 });
    expect(over).toMatchObject({ ok: false, why: 'monthly cap reached' });
    const r = await sudo(c, "select service, micro_usd::int, calls from public.paid_spend order by service");
    expect(r).toEqual([{ service: 'ai', micro_usd: 600, calls: 1 }, { service: 'tts', micro_usd: 400, calls: 1 }]);
    await denied(rows(c, anon, 'select * from public.paid_spend'));
  });
});
