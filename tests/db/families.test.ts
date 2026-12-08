// Families, profiles and consent: who can see and change what, and the decision D2 gate on child profiles.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, as, connect, denied, newFamily, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

describe('registration', () => {
  it('gives every new account a user profile and lets it create a family it owns', async () => {
    const u = await newUser(c);
    expect(await rows(c, u, 'select id, account_status from public.user_profiles')).toEqual([{ id: u.id, account_status: 'active' }]);
    const fid = await rpc(c, u, 'create_family', { p_name: 'The Rivers' });
    expect(await rows(c, u, 'select family_id, role from public.family_memberships')).toEqual([{ family_id: fid, role: 'owner' }]);
  });

  it('does not let anyone create a family without signing in', async () => {
    await denied(rpc(c, anon, 'create_family', { p_name: 'x' }));
  });

  it('does not let a user make themselves a member of another family', async () => {
    const a = await newFamily(c, 'a');
    const intruder = await newUser(c, 'intruder');
    await denied(as(c, intruder, () => c.query("insert into public.family_memberships (family_id, user_id, role) values ($1, $2, 'owner')", [a.familyId, intruder.id])));
    await denied(as(c, intruder, () => c.query('insert into public.families (name) values ($1)', ['sneaky'])));
  });

  it('does not let a user change their own account status', async () => {
    const u = await newUser(c);
    await denied(as(c, u, () => c.query("update public.user_profiles set account_status = 'suspended'")));
  });
});

describe('cross-family access', () => {
  it('hides one family from another', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    for (const table of ['families', 'family_memberships', 'player_profiles', 'consent_records']) {
      const seen = await rows(c, b.parent, `select * from public.${table}`);
      expect(seen.some(r => JSON.stringify(r).includes(a.familyId) || JSON.stringify(r).includes(a.profileId)), table).toBe(false);
    }
  });

  it('refuses writes into another family', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    await denied(as(c, b.parent, () => c.query("insert into public.player_profiles (family_id, kind) values ($1, 'adult')", [a.familyId])));
    const upd = await as(c, b.parent, () => c.query("update public.player_profiles set avatar_id = 'hacked' where id = $1", [a.profileId]));
    expect(upd.rowCount).toBe(0);
    const del = await as(c, b.parent, () => c.query('delete from public.player_profiles where id = $1', [a.profileId]));
    expect(del.rowCount).toBe(0);
    await denied(as(c, b.parent, () => c.query('insert into public.player_preferences (profile_id) values ($1)', [a.profileId])));
    await denied(rpc(c, b.parent, 'record_consent', { p_family: a.familyId, p_purpose: 'image_upload', p_notice_version: 'v1' }));
    const [still] = await sudo(c, 'select avatar_id from public.player_profiles where id = $1', [a.profileId]);
    expect(still.avatar_id).toBe('fox');
  });

  it('does not let a profile move to another family', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    await sudo(c, "insert into public.family_memberships (family_id, user_id, role) values ($1, $2, 'owner')", [b.familyId, a.parent.id]);
    await denied(as(c, a.parent, () => c.query('update public.player_profiles set family_id = $1 where id = $2', [b.familyId, a.profileId])));
  });

  it('lets a plain member see the family but not change profiles', async () => {
    const a = await newFamily(c, 'a');
    const grandpa = await newUser(c, 'grandpa');
    await sudo(c, "insert into public.family_memberships (family_id, user_id, role) values ($1, $2, 'member')", [a.familyId, grandpa.id]);
    expect((await rows(c, grandpa, "select id from public.player_profiles where kind = 'adult'"))).toEqual([{ id: a.profileId }]);
    const upd = await as(c, grandpa, () => c.query("update public.player_profiles set avatar_id = 'owl' where id = $1", [a.profileId]));
    expect(upd.rowCount).toBe(0);
  });

  it('bumps the profile version on every change, for sync conflicts', async () => {
    const a = await newFamily(c, 'a');
    await as(c, a.parent, () => c.query("update public.player_profiles set avatar_id = 'fox' where id = $1", [a.profileId]));
    const [p] = await rows(c, a.parent, 'select version from public.player_profiles where id = $1', [a.profileId]);
    expect(p.version).toBe(2);
  });

  it('keeps no names or age bands in the cloud: profiles have no columns for them', async () => {
    const cols = (await sudo(c, "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'player_profiles'")).map(r => r.column_name);
    expect(cols).not.toContain('nickname');
    expect(cols).not.toContain('age_bracket');
    expect(cols.filter(n => /name|birth|email|age/.test(n))).toEqual([]);
  });
});

describe('decision D2: child profiles stay on the device', () => {
  const addChild = (who: any, fid: string) =>
    as(c, who, () => c.query("insert into public.player_profiles (family_id, kind) values ($1, 'child')", [fid]));

  it('refuses a child profile while the setting is off, even with consent', async () => {
    const a = await newFamily(c, 'a');
    await rpc(c, a.parent, 'record_consent', { p_family: a.familyId, p_purpose: 'child_cloud_sync', p_notice_version: 'v1' });
    const msg = await denied(addChild(a.parent, a.familyId));
    expect(msg).toMatch(/D2/);
  });

  it('cannot be switched on from the dashboard, even by a super admin', async () => {
    const [boss] = await sudo(c, "select gen_random_uuid() as id");
    await sudo(c, 'insert into auth.users (id, email) values ($1, $2)', [boss.id, `boss-${boss.id}@example.test`]);
    await sudo(c, 'insert into private.admin_allowed_emails (email) values ($1)', [`boss-${boss.id}@example.test`]);
    await sudo(c, "insert into public.admin_role_assignments (user_id, role_id) values ($1, 'super_admin')", [boss.id]);
    await denied(rpc(c, { id: boss.id, aal: 'aal2' }, 'admin_set_config', { p_key: 'privacy.child_cloud_sync', p_value: 'true', p_note: 'turn it on' }));
  });

  it('when the owner turns it on, still needs consent, and revoking consent removes child data', async () => {
    const a = await newFamily(c, 'a');
    // Configuration history is append-only, so this runs in one transaction that is rolled back at the end.
    await c.query('begin');
    try {
      await c.query("insert into public.game_config_versions (key, version, value, note) values ('privacy.child_cloud_sync', 999, 'true', 'test only')");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: a.parent.id, role: 'authenticated' })]);
      await c.query('set local role authenticated');
      const child = "insert into public.player_profiles (family_id, kind) values ($1, 'child') returning id";
      await c.query('savepoint before_consent');
      await expect(c.query(child, [a.familyId])).rejects.toThrow(/consent/);
      await c.query('rollback to savepoint before_consent');
      const { rows: [consent] } = await c.query("select public.record_consent($1, 'child_cloud_sync', 'notice-2026-12') as id", [a.familyId]);
      await c.query('savepoint before_setting');
      await expect(c.query(child, [a.familyId])).rejects.toThrow(/has not turned on/);   // consent alone is not enough
      await c.query('rollback to savepoint before_setting');
      await c.query('select public.set_family_settings($1, null, null, true)', [a.familyId]);
      const { rows: [kid] } = await c.query(child, [a.familyId]);
      expect(kid.id).toBeTruthy();
      await c.query('select public.revoke_consent($1)', [consent.id]);
      const { rows: left } = await c.query("select id from public.player_profiles where family_id = $1 and kind = 'child'", [a.familyId]);
      expect(left).toEqual([]);
      const { rows: [rec] } = await c.query('select revoked_at from public.consent_records where id = $1', [consent.id]);
      expect(rec.revoked_at).not.toBeNull();
    } finally {
      await c.query('rollback');
    }
  });
});
