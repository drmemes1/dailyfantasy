// The family's Tesla (docs/TESLA.md): only a sealed blob is kept, only the family's parents and linked cars reach it,
// nobody reaches the tables directly, and paid requests stop at the daily cap. Synthetic data only.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, as, connect, server, denied, newFamily, newStaff, newUser, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

const BLOB = 'v1.' + 'x'.repeat(60);
async function pairedCar(f: Awaited<ReturnType<typeof newFamily>>) {
  const start = await rpc(c, anon, 'pair_start', { p_label: 'Test car' });
  await rpc(c, f.parent, 'pair_approve', { p_code: start.code, p_family: f.familyId });
  return start.token as string;
}

describe('tesla link', () => {
  it('lets a parent link, see the status and unlink, and keeps only the sealed blob', async () => {
    const a = await newFamily(c, 'a');
    expect(await rpc(c, a.parent, 'tesla_link_status', { p_family: a.familyId })).toEqual({ linked: false });
    await rpc(c, a.parent, 'tesla_link_save', { p_family: a.familyId, p_sealed: BLOB });
    const st = await rpc(c, a.parent, 'tesla_link_status', { p_family: a.familyId });
    expect(st.linked).toBe(true);
    expect(JSON.stringify(st)).not.toContain(BLOB);
    expect(await rpc(c, a.parent, 'tesla_link_get', { p_family: a.familyId })).toBe(BLOB);
    const cols = await sudo(c, "select column_name from information_schema.columns where table_schema = 'private' and table_name = 'tesla_links'");
    expect(cols.map(r => r.column_name).sort()).toEqual(['family_id', 'linked_at', 'linked_by', 'sealed', 'updated_at']);
    await rpc(c, a.parent, 'tesla_unlink', { p_family: a.familyId });
    expect(await rpc(c, a.parent, 'tesla_link_get', { p_family: a.familyId })).toBeNull();
  });

  it('keeps another family, a stranger and anyone signed out away from it', async () => {
    const a = await newFamily(c, 'a'), b = await newFamily(c, 'b'), stranger = await newUser(c, 'x');
    await rpc(c, a.parent, 'tesla_link_save', { p_family: a.familyId, p_sealed: BLOB });
    for (const who of [b.parent, stranger]) {
      await denied(rpc(c, who, 'tesla_link_get', { p_family: a.familyId }));
      await denied(rpc(c, who, 'tesla_link_save', { p_family: a.familyId, p_sealed: BLOB }));
      await denied(rpc(c, who, 'tesla_link_status', { p_family: a.familyId }));
      await denied(rpc(c, who, 'tesla_unlink', { p_family: a.familyId }));
      await denied(rpc(c, who, 'tesla_spend', { p_family: a.familyId, p_n: 1 }));
    }
    await denied(rpc(c, anon, 'tesla_link_get', { p_family: a.familyId }));
    await denied(as(c, a.parent, () => c.query('select * from private.tesla_links')));
    await denied(as(c, a.parent, () => c.query('select * from private.tesla_usage')));
  });

  it('lets a car the family linked read and save the blob and spend, but not unlink or see the status', async () => {
    const a = await newFamily(c, 'a'), b = await newFamily(c, 'b');
    await rpc(c, a.parent, 'tesla_link_save', { p_family: a.familyId, p_sealed: BLOB });
    const car = await pairedCar(a), other = await pairedCar(b);
    expect(await rpc(c, anon, 'device_call', { p_token: car, p_op: 'tesla_get', p_args: {} })).toBe(BLOB);
    await rpc(c, anon, 'device_call', { p_token: car, p_op: 'tesla_save', p_args: { p_sealed: BLOB + 'y' } });
    expect(await rpc(c, a.parent, 'tesla_link_get', { p_family: a.familyId })).toBe(BLOB + 'y');
    expect(await rpc(c, anon, 'device_call', { p_token: other, p_op: 'tesla_get', p_args: {} })).toBeNull();   // its own family has none
    await denied(rpc(c, anon, 'device_call', { p_token: other, p_op: 'tesla_spend', p_args: { p_n: 1 } }));
    await denied(rpc(c, anon, 'device_call', { p_token: 'x'.repeat(40), p_op: 'tesla_get', p_args: {} }));
  });

  it('stops paid requests at the daily cap, for every family together', async () => {
    const a = await newFamily(c, 'a');
    await rpc(c, a.parent, 'tesla_link_save', { p_family: a.familyId, p_sealed: BLOB });
    await sudo(c, "insert into public.game_config_versions (key, version, value) values ('tesla.daily_requests', 999, '4')");
    await sudo(c, 'delete from private.tesla_usage');
    expect(await rpc(c, a.parent, 'tesla_spend', { p_family: a.familyId, p_n: 3 })).toBe(true);
    expect(await rpc(c, a.parent, 'tesla_spend', { p_family: a.familyId, p_n: 2 })).toBe(false);
    expect(await rpc(c, a.parent, 'tesla_spend', { p_family: a.familyId, p_n: 1 })).toBe(true);
    expect(await rpc(c, a.parent, 'tesla_spend', { p_family: a.familyId, p_n: 1 })).toBe(false);
    await denied(rpc(c, a.parent, 'tesla_spend', { p_family: a.familyId, p_n: 50 }), '22023');
    const dev = await newStaff(c, 'developer');
    expect(await rpc(c, dev, 'tesla_usage_today')).toMatchObject({ requests: 4, cap: 4 });
    await denied(rpc(c, a.parent, 'tesla_usage_today'));
    await sudo(c, "insert into public.game_config_versions (key, version, value) values ('tesla.daily_requests', 1000, '300')");   // append-only: back to the default
  });

  it('goes with the family', async () => {
    const a = await newFamily(c, 'a');
    await rpc(c, a.parent, 'tesla_link_save', { p_family: a.familyId, p_sealed: BLOB });
    await sudo(c, 'delete from public.families where id = $1', [a.familyId]);
    expect((await sudo(c, 'select count(*)::int as n from private.tesla_links where family_id = $1', [a.familyId]))[0].n).toBe(0);
  });
});

describe('a car\'s own tesla link (one tap, no family)', () => {
  const T = (ch: string) => ch.repeat(43);

  it('works only with the car\'s secret, keeps only its hash, and can be forgotten', async () => {
    await sudo(c, 'delete from private.tesla_car_links');
    await rpc(c, server, 'tesla_car_create', { p_token: T('a'), p_sealed: BLOB });
    expect(await rpc(c, anon, 'tesla_car_get', { p_token: T('a') })).toBe(BLOB);
    expect(await rpc(c, anon, 'tesla_car_get', { p_token: T('b') })).toBeNull();
    const rows = await sudo(c, 'select token_hash from private.tesla_car_links');
    expect(rows).toHaveLength(1);
    expect(Buffer.isBuffer(rows[0].token_hash)).toBe(true);
    await rpc(c, anon, 'tesla_car_save', { p_token: T('a'), p_sealed: BLOB + 'y' });
    expect(await rpc(c, anon, 'tesla_car_get', { p_token: T('a') })).toBe(BLOB + 'y');
    await denied(rpc(c, anon, 'tesla_car_save', { p_token: T('b'), p_sealed: BLOB }));   // never creates
    await denied(rpc(c, anon, 'tesla_car_spend', { p_token: T('b'), p_n: 1 }));
    await denied(rpc(c, server, 'tesla_car_create', { p_token: 'short', p_sealed: BLOB }), '22023');
    await rpc(c, anon, 'tesla_car_forget', { p_token: T('b') });   // someone else's secret: nothing happens
    expect(await rpc(c, anon, 'tesla_car_get', { p_token: T('a') })).toBe(BLOB + 'y');
    await rpc(c, anon, 'tesla_car_forget', { p_token: T('a') });
    expect(await rpc(c, anon, 'tesla_car_get', { p_token: T('a') })).toBeNull();
    await denied(as(c, anon, () => c.query('select * from private.tesla_car_links')));
  });

  it('lets only our server create a link: not anyone signed out, not a signed-in parent', async () => {
    await sudo(c, 'delete from private.tesla_car_links');
    const a = await newFamily(c, 'a');
    await denied(rpc(c, anon, 'tesla_car_create', { p_token: T('h'), p_sealed: BLOB }));
    await denied(rpc(c, a.parent, 'tesla_car_create', { p_token: T('h'), p_sealed: BLOB }));
    expect((await sudo(c, 'select count(*)::int as n from private.tesla_car_links'))[0].n).toBe(0);
    await rpc(c, server, 'tesla_car_create', { p_token: T('h'), p_sealed: BLOB });
    expect(await rpc(c, anon, 'tesla_car_get', { p_token: T('h') })).toBe(BLOB);
  });

  it('caps new links per hour and shares the daily request cap', async () => {
    await sudo(c, 'delete from private.tesla_car_links');
    await sudo(c, "insert into public.game_config_versions (key, version, value) values ('tesla.car_links_per_hour', 999, '2')");
    await rpc(c, server, 'tesla_car_create', { p_token: T('c'), p_sealed: BLOB });
    await rpc(c, server, 'tesla_car_create', { p_token: T('d'), p_sealed: BLOB });
    await denied(rpc(c, server, 'tesla_car_create', { p_token: T('e'), p_sealed: BLOB }));
    await sudo(c, "insert into public.game_config_versions (key, version, value) values ('tesla.car_links_per_hour', 1000, '20')");
    await sudo(c, 'delete from private.tesla_usage');
    expect(await rpc(c, anon, 'tesla_car_spend', { p_token: T('c'), p_n: 2 })).toBe(true);
    const dev = await newStaff(c, 'developer');
    expect(await rpc(c, dev, 'tesla_usage_today')).toMatchObject({ requests: 2, cars_linked: 2 });
  });

  it('forgets a link nobody has used for 90 days', async () => {
    await sudo(c, 'delete from private.tesla_car_links');
    await rpc(c, server, 'tesla_car_create', { p_token: T('f'), p_sealed: BLOB });
    await sudo(c, "update private.tesla_car_links set used_at = now() - interval '91 days', linked_at = now() - interval '91 days'");
    expect(await rpc(c, anon, 'tesla_car_get', { p_token: T('f') })).toBeNull();
    await rpc(c, server, 'tesla_car_create', { p_token: T('g'), p_sealed: BLOB });   // the next new link sweeps it away
    expect((await sudo(c, 'select count(*)::int as n from private.tesla_car_links'))[0].n).toBe(1);
  });
});
