// F7 (decision D2, option B): nameless profiles, the shared family profile, progress sync, privacy settings and
// device pairing. Every family table is checked against another family, read and write. Synthetic data only.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, as, connect, denied, key, newFamily, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => {
  c = await connect();
  await sudo(c, "insert into public.collectibles (id, name, category_id, status) values ('owl', 'Owl', 'wildlife', 'published') on conflict do nothing");
});
afterAll(async () => { await c.end(); });

const shared = async (fid: string) => (await sudo(c, "select id from public.player_profiles where family_id = $1 and kind = 'shared'", [fid]))[0]?.id as string;
async function pairedCar(f: Awaited<ReturnType<typeof newFamily>>) {
  const start = await rpc(c, anon, 'pair_start', { p_label: 'Test car' });
  const device = await rpc(c, f.parent, 'pair_approve', { p_code: start.code, p_family: f.familyId });
  return { ...start, device: device as string };
}

describe('profiles and families', () => {
  it('gives every family a shared profile and privacy settings, with children off', async () => {
    const a = await newFamily(c, 'a');
    expect(await shared(a.familyId)).toBeTruthy();
    expect(await rows(c, a.parent, 'select sync_enabled, pairing_enabled, child_cloud_sync from public.family_settings')).toEqual(
      [{ sync_enabled: true, pairing_enabled: true, child_cloud_sync: false }]);
  });

  it('keeps the shared profile while the family exists, and removes everything with the family', async () => {
    const a = await newFamily(c, 'a');
    const sp = await shared(a.familyId);
    await denied(as(c, a.parent, () => c.query('delete from public.player_profiles where id = $1', [sp])));
    const car = await pairedCar(a);
    await rpc(c, anon, 'device_call', { p_token: car.token, p_op: 'sync_push', p_args: { p_profile: sp, p_name: 'found', p_value: [1], p_base_version: 0 } });
    await sudo(c, 'delete from public.families where id = $1', [a.familyId]);
    for (const t of ['player_profiles', 'family_settings', 'paired_devices']) {
      expect((await sudo(c, `select count(*)::int as n from public.${t} where family_id = $1`, [a.familyId]))[0].n, t).toBe(0);
    }
    expect((await sudo(c, 'select count(*)::int as n from public.profile_progress where profile_id = $1', [sp]))[0].n).toBe(0);
    expect((await sudo(c, 'select count(*)::int as n from public.paired_device_secrets where device_id = $1', [car.device]))[0].n).toBe(0);
  });

  it('makes adult profiles from a device or the parent, and refuses children while D2 sync is locked off', async () => {
    const a = await newFamily(c, 'a');
    const id = await rpc(c, a.parent, 'create_player_profile', { p_family: a.familyId, p_kind: 'adult', p_avatar: 'owl' });
    expect(id).toBeTruthy();
    const car = await pairedCar(a);
    const made = await rpc(c, anon, 'device_call', { p_token: car.token, p_op: 'create_player_profile', p_args: { p_kind: 'adult', p_avatar: 'fox' } });
    expect(made.id).toBeTruthy();
    expect(await denied(rpc(c, a.parent, 'create_player_profile', { p_family: a.familyId, p_kind: 'child', p_avatar: '' }))).toMatch(/D2/);
    await denied(rpc(c, anon, 'device_call', { p_token: car.token, p_op: 'create_player_profile', p_args: { p_kind: 'child' } }));
    await denied(rpc(c, a.parent, 'set_family_settings', { p_family: a.familyId, p_sync: null, p_pairing: null, p_children: true }));
  });
});

describe('one family cannot reach another', () => {
  it('hides every family-owned row from another family, in every table that has one', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    const sp = await shared(a.familyId);
    await pairedCar(a);
    await rpc(c, a.parent, 'sync_push', { p_profile: sp, p_name: 'collection', p_value: { owned: {}, keys: [] }, p_base_version: 0 });
    await rpc(c, a.parent, 'discover_collectible', { p_profile: a.profileId, p_collectible: 'owl', p_key: key() });
    await rpc(c, a.parent, 'record_consent', { p_family: a.familyId, p_purpose: 'image_upload', p_notice_version: 'v1' });
    // Every table with a family_id or profile_id column, so a table added later is covered without changing this test.
    const tables = (await sudo(c, `select distinct table_name from information_schema.columns
                                   where table_schema = 'public' and column_name in ('family_id', 'profile_id') order by 1`)).map(r => r.table_name);
    expect(tables).toEqual(expect.arrayContaining(['family_settings', 'paired_devices', 'profile_progress', 'player_profiles', 'wallet_transactions']));
    const secret = [a.familyId, a.profileId, sp];
    for (const t of tables) {
      const seen = JSON.stringify(await rows(c, b.parent, `select * from public.${t}`));
      for (const s of secret) expect(seen.includes(s), `${t} shows family a to family b`).toBe(false);
      expect(JSON.stringify(await rows(c, anon, `select * from public.${t}`).catch(() => [])).includes(a.familyId), `${t} to anon`).toBe(false);
    }
  });

  it('refuses every way of writing into another family', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    const sp = await shared(a.familyId);
    await denied(rpc(c, b.parent, 'sync_push', { p_profile: sp, p_name: 'found', p_value: '[1]', p_base_version: 0 }));
    await denied(rpc(c, b.parent, 'sync_pull', { p_family: a.familyId }));
    await denied(rpc(c, b.parent, 'create_player_profile', { p_family: a.familyId, p_kind: 'adult', p_avatar: '' }));
    await denied(rpc(c, b.parent, 'discover_collectible', { p_profile: sp, p_collectible: 'owl', p_key: key() }));
    await denied(rpc(c, b.parent, 'set_family_settings', { p_family: a.familyId, p_sync: false, p_pairing: null, p_children: null }));
    await denied(rpc(c, b.parent, 'pair_approve', { p_code: (await rpc(c, anon, 'pair_start', {})).code, p_family: a.familyId }));
    const car = await pairedCar(a);
    await denied(rpc(c, b.parent, 'pair_unlink', { p_device: car.device }));
    // Direct table writes are closed to everyone, the family included.
    for (const sql of [
      ["insert into public.profile_progress (profile_id, name, value) values ($1, 'found', '[]')", [sp]],
      ["update public.family_settings set child_cloud_sync = true where family_id = $1", [a.familyId]],
      ["insert into public.paired_devices (family_id) values ($1)", [a.familyId]],
      ["update public.paired_devices set revoked_at = null where family_id = $1", [a.familyId]],
      ['select * from public.paired_device_secrets', []],
      ['select * from public.pairing_codes', []],
    ] as Array<[string, unknown[]]>) {
      await denied(rows(c, a.parent, sql[0], sql[1]));
      await denied(rows(c, b.parent, sql[0], sql[1]));
    }
  });

  it('keeps a plain member (not a parent or guardian) from changing settings or linking cars', async () => {
    const a = await newFamily(c, 'a');
    const grandma = await newUser(c, 'grandma');
    await sudo(c, "insert into public.family_memberships (family_id, user_id, role) values ($1, $2, 'member')", [a.familyId, grandma.id]);
    await denied(rpc(c, grandma, 'set_family_settings', { p_family: a.familyId, p_sync: false, p_pairing: null, p_children: null }));
    await denied(rpc(c, grandma, 'pair_approve', { p_code: (await rpc(c, anon, 'pair_start', {})).code, p_family: a.familyId }));
    expect((await rpc(c, grandma, 'sync_pull', { p_family: a.familyId })).profiles.length).toBe(2);   // members can still play and sync
  });
});

describe('progress sync', () => {
  it('writes a value when the device started from the current version, and hands back the server value when not', async () => {
    const a = await newFamily(c, 'a');
    const sp = await shared(a.familyId);
    const push = (v: unknown, base: number) => rpc(c, a.parent, 'sync_push', { p_profile: sp, p_name: 'found', p_value: JSON.stringify(v), p_base_version: base });
    expect(await push([1, 2], 0)).toEqual({ ok: true, version: 1 });
    expect(await push([1, 2, 3], 1)).toEqual({ ok: true, version: 2 });
    expect(await push([9], 1)).toEqual({ ok: false, error: 'conflict', version: 2, value: [1, 2, 3] });
    const pulled = await rpc(c, a.parent, 'sync_pull', { p_family: a.familyId });
    expect(pulled.profiles.find((p: any) => p.id === sp).progress.found).toEqual({ value: [1, 2, 3], version: 2 });
  });

  it('syncs only the allowed names, within the size limit', async () => {
    const a = await newFamily(c, 'a');
    const sp = await shared(a.familyId);
    for (const name of ['journal', 'family', 'moments', 'drawing', 'location']) {
      await denied(rpc(c, a.parent, 'sync_push', { p_profile: sp, p_name: name, p_value: '[]', p_base_version: 0 }), '23514');
    }
    await denied(rpc(c, a.parent, 'sync_push', { p_profile: sp, p_name: 'used', p_value: JSON.stringify(Array.from({ length: 20000 }, (_, i) => `item-${i}`)), p_base_version: 0 }), '23514');
  });

  it('stops all syncing for a family that turns it off', async () => {
    const a = await newFamily(c, 'a');
    const car = await pairedCar(a);
    await rpc(c, a.parent, 'set_family_settings', { p_family: a.familyId, p_sync: false, p_pairing: null, p_children: null });
    await denied(rpc(c, a.parent, 'sync_pull', { p_family: a.familyId }));
    await denied(rpc(c, a.parent, 'discover_collectible', { p_profile: a.profileId, p_collectible: 'owl', p_key: key() }));
    await denied(rpc(c, anon, 'device_call', { p_token: car.token, p_op: 'sync_pull', p_args: {} }));
  });
});

describe('device pairing', () => {
  it('links a car with a code a parent approves; the database keeps only a hash of its secret', async () => {
    const a = await newFamily(c, 'a');
    const start = await rpc(c, anon, 'pair_start', { p_label: 'Model Y' });
    expect(start.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(start.token.length).toBeGreaterThanOrEqual(40);
    expect((await rpc(c, anon, 'pair_status', { p_token: start.token })).status).toBe('waiting');
    const device = await rpc(c, a.parent, 'pair_approve', { p_code: start.code.toLowerCase(), p_family: a.familyId });
    const st = await rpc(c, anon, 'pair_status', { p_token: start.token });
    expect(st).toMatchObject({ status: 'linked', device_id: device, family_id: a.familyId });
    const stored = JSON.stringify(await sudo(c, "select encode(token_hash, 'hex') as h from public.paired_device_secrets union all select encode(token_hash, 'hex') from public.pairing_codes"));
    expect(stored).not.toContain(start.token);
    expect(await rows(c, a.parent, 'select label from public.paired_devices')).toEqual([{ label: 'Model Y' }]);
    // A code works once.
    const b = await newFamily(c, 'b');
    expect(await rpc(c, b.parent, 'pair_approve', { p_code: start.code, p_family: b.familyId })).toBeNull();
  });

  it('lets a linked car act only for its own family, with the same reward keys', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    const car = await pairedCar(a);
    const call = (op: string, args: Record<string, unknown>) => rpc(c, anon, 'device_call', { p_token: car.token, p_op: op, p_args: args });
    const pulled = await call('sync_pull', {});
    expect(pulled.family_id).toBe(a.familyId);
    const k = key('card:owl');
    const first = await call('discover_collectible', { p_profile: a.profileId, p_collectible: 'owl', p_key: k });
    expect(first).toMatchObject({ ok: true, new: true, replayed: false });
    // The same reward sent again from the parent's phone counts once.
    expect(await rpc(c, a.parent, 'discover_collectible', { p_profile: a.profileId, p_collectible: 'owl', p_key: k })).toMatchObject({ replayed: true });
    expect((await sudo(c, 'select count(*)::int as n from public.wallet_transactions where profile_id = $1', [a.profileId]))[0].n).toBe(1);
    await denied(call('discover_collectible', { p_profile: b.profileId, p_collectible: 'owl', p_key: key() }));
    await denied(call('sync_push', { p_profile: await shared(b.familyId), p_name: 'found', p_value: [1], p_base_version: 0 }));
    await denied(call('drop_everything', {}), '22023');
    await denied(rpc(c, anon, 'device_call', { p_token: 'x'.repeat(64), p_op: 'sync_pull', p_args: {} }));
    // The device setting can't be forged: without a valid secret it grants nothing.
    await denied(rpc(c, anon, 'sync_pull', { p_family: a.familyId }));
  });

  it('tells a linked car its own family and device (for the AI server), and nothing to anyone else', async () => {
    const a = await newFamily(c, 'a');
    const car = await pairedCar(a);
    expect(await rpc(c, anon, 'device_call', { p_token: car.token, p_op: 'whoami', p_args: {} })).toEqual({ family: a.familyId, device: car.device });
    // Works even while the family has syncing off: it says who the car is, and grants nothing else.
    await rpc(c, a.parent, 'set_family_settings', { p_family: a.familyId, p_sync: false, p_pairing: null, p_children: null });
    expect((await rpc(c, anon, 'device_call', { p_token: car.token, p_op: 'whoami', p_args: {} })).device).toBe(car.device);
    await denied(rpc(c, anon, 'device_call', { p_token: 'x'.repeat(64), p_op: 'whoami', p_args: {} }));
    await rpc(c, a.parent, 'pair_unlink', { p_device: car.device });
    await denied(rpc(c, anon, 'device_call', { p_token: car.token, p_op: 'whoami', p_args: {} }));
  });

  it('can be unlinked by a parent or by the car itself', async () => {
    const a = await newFamily(c, 'a');
    const one = await pairedCar(a), two = await pairedCar(a);
    await rpc(c, a.parent, 'pair_unlink', { p_device: one.device });
    await denied(rpc(c, anon, 'device_call', { p_token: one.token, p_op: 'sync_pull', p_args: {} }));
    expect((await rpc(c, anon, 'pair_status', { p_token: one.token })).status).toBe('unlinked');
    await rpc(c, anon, 'device_unlink', { p_token: two.token });
    await denied(rpc(c, anon, 'device_call', { p_token: two.token, p_op: 'sync_pull', p_args: {} }));
    expect((await rows(c, a.parent, 'select count(*)::int as n from public.paired_devices where revoked_at is not null'))[0].n).toBe(2);
  });

  it('refuses expired codes, families that turned pairing off, and people who keep guessing', async () => {
    const a = await newFamily(c, 'a');
    const old = await rpc(c, anon, 'pair_start', {});
    await sudo(c, "update public.pairing_codes set expires_at = now() - interval '1 minute' where code = $1", [old.code]);
    expect(await rpc(c, a.parent, 'pair_approve', { p_code: old.code, p_family: a.familyId })).toBeNull();
    expect((await rpc(c, anon, 'pair_status', { p_token: old.token })).status).toBe('expired');

    await rpc(c, a.parent, 'set_family_settings', { p_family: a.familyId, p_sync: null, p_pairing: false, p_children: null });
    await denied(rpc(c, a.parent, 'pair_approve', { p_code: (await rpc(c, anon, 'pair_start', {})).code, p_family: a.familyId }));
    await rpc(c, a.parent, 'set_family_settings', { p_family: a.familyId, p_sync: null, p_pairing: true, p_children: null });

    for (let i = 0; i < 9; i++) expect(await rpc(c, a.parent, 'pair_approve', { p_code: 'ZZZZZZ', p_family: a.familyId })).toBeNull();
    const good = await rpc(c, anon, 'pair_start', {});
    await denied(rpc(c, a.parent, 'pair_approve', { p_code: good.code, p_family: a.familyId }), '54000');   // 10 wrong codes this hour
  });
});

describe('cloud sync end to end (the device code against the database)', () => {
  it('brings two linked cars of one family to the same book, through device_call only', async () => {
    const { createSaved } = await import('../../src/engine/saved');
    const { CloudSync } = await import('../../src/backend/cloud/provider');
    const a = await newFamily(c, 'a');
    const mem = () => { let m: any = null; return { load: () => m ?? { versions: {}, dirty: ['collection', 'found', 'asked', 'disc', 'score', 'ride', 'used'] }, save: (x: any) => { m = JSON.parse(JSON.stringify(x)); } }; };
    const carCall = (token: string) => async (op: string, args: Record<string, unknown>) => {
      try { return { kind: 'ok' as const, data: await rpc(c, anon, 'device_call', { p_token: token, p_op: op, p_args: args }) }; }
      catch (e: any) { return { kind: e.code === '42501' ? 'auth' as const : 'error' as const, error: e.message }; }
    };
    const one = await pairedCar(a), two = await pairedCar(a);
    const car1 = createSaved({ idb: null, local: null }), car2 = createSaved({ idb: null, local: null });
    car1.set('collection', { owned: { owl: { first: '2026-12-01', finds: 1 } }, keys: ['card:owl:1'] });
    car1.set('family', { riders: [{ name: 'Kit', age: '4-6' }] });   // names stay on the car
    car2.set('collection', { owned: { fox: { first: '2026-12-02', finds: 2 } }, keys: ['card:fox:1'] });
    const s1 = new CloudSync(car1, carCall(one.token), mem()), s2 = new CloudSync(car2, carCall(two.token), mem());
    expect((await s1.sync()).state).toBe('idle');
    expect((await s2.sync()).state).toBe('idle');
    expect((await s1.sync()).state).toBe('idle');
    expect(Object.keys(car1.get('collection').owned).sort()).toEqual(['fox', 'owl']);
    expect(Object.keys(car2.get('collection').owned).sort()).toEqual(['fox', 'owl']);
    const stored = JSON.stringify(await sudo(c, 'select * from public.profile_progress where profile_id = $1', [await shared(a.familyId)]));
    expect(stored).toContain('owl');
    expect(stored).not.toContain('Kit');
    // Unlinked: the car stops and keeps its own copy.
    await rpc(c, a.parent, 'pair_unlink', { p_device: one.device });
    car1.set('found', [5]);
    expect((await s1.sync()).state).toBe('stopped');
    expect(car1.get('found')).toEqual([5]);
  });
});

describe('voice lines (catalog content for the voice chat)', () => {
  it('are drafts until reviewed and published; AI lines need a human review; the public sees only published ones', async () => {
    const { newStaff } = await import('./helpers');
    const cm = await newStaff(c, 'content_manager');
    const designer = await newStaff(c, 'game_designer');
    await rows(c, designer, "insert into public.voice_lines (id, item_type, item_id, kind, ages, text, origin) values ('vl-owl-hint', 'question', 't-bdb59f23', 'hint', '4-6', 'It says it on a farm!', 'ai')");
    await denied(rows(c, designer, "update public.voice_lines set status = 'published' where id = 'vl-owl-hint'"));             // publishing needs content.publish
    await denied(rows(c, cm, "update public.voice_lines set status = 'published', reviewed = '{ai 2026-12-08}' where id = 'vl-owl-hint'"), '23514');
    await rows(c, cm, "update public.voice_lines set status = 'published', reviewed = '{ai 2026-12-08,human 2026-12-08}' where id = 'vl-owl-hint'");
    expect(await rows(c, anon, 'select id from public.voice_lines')).toEqual([{ id: 'vl-owl-hint' }]);
    await rows(c, designer, "insert into public.voice_lines (id, item_type, item_id, kind, text) values ('vl-draft', 'question', 't-bdb59f23', 'more', 'Draft')");
    expect((await rows(c, anon, 'select id from public.voice_lines')).length).toBe(1);
    await denied(rows(c, await newUser(c), "insert into public.voice_lines (id, item_type, item_id, kind, text) values ('vl-x', 'question', 'q', 'hint', 'x')"));
    await rows(c, cm, "delete from public.voice_lines where id = 'vl-draft'");   // no delete policy: nothing happens
    expect((await sudo(c, "select count(*)::int as n from public.voice_lines where id = 'vl-draft'"))[0].n).toBe(1);
  });
});
