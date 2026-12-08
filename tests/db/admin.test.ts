// Administrator roles, the second-factor requirement, the audit log, configuration and catalog publishing rules.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, as, connect, denied, newStaff, newUser, rows, rpc, sudo, allowAdmin } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

describe('privilege escalation', () => {
  it('does not let a user grant themselves a role, directly or through the function', async () => {
    const u = await newUser(c);
    await denied(as(c, u, () => c.query("insert into public.admin_role_assignments (user_id, role_id) values ($1, 'super_admin')", [u.id])));
    await denied(rpc(c, u, 'admin_grant_role', { p_user: u.id, p_role: 'super_admin' }));
    await denied(as(c, u, () => c.query("insert into public.admin_role_permissions values ('analyst', '*')")));
    expect(await rpc(c, u, 'my_admin_permissions')).toEqual([]);
  });

  it('does not let staff grant super admin unless they are one', async () => {
    const boss = await newStaff(c, 'super_admin');
    const designer = await newStaff(c, 'game_designer');
    const u = await newUser(c);
    await allowAdmin(c, u);
    await denied(rpc(c, designer, 'admin_grant_role', { p_user: u.id, p_role: 'analyst' }));   // no admin.roles.manage
    await rpc(c, boss, 'admin_grant_role', { p_user: u.id, p_role: 'analyst' });
    const [log] = await sudo(c, "select actor_id, details from public.admin_audit_logs where action = 'admin.role.grant' and target_id = $1", [u.id]);
    expect(log).toEqual({ actor_id: boss.id, details: { role: 'analyst' } });
  });

  it('never removes the last super admin', async () => {
    const supers = await sudo(c, "select user_id from public.admin_role_assignments where role_id = 'super_admin'");
    const boss = await newStaff(c, 'super_admin');
    await c.query('begin');
    try {
      await c.query("delete from public.admin_role_assignments where role_id = 'super_admin' and user_id <> $1", [boss.id]);
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: boss.id, aal: 'aal2' })]);
      await c.query('set local role authenticated');
      await expect(c.query("select public.admin_revoke_role($1, 'super_admin')", [boss.id])).rejects.toThrow(/last super admin/);
    } finally {
      await c.query('rollback');
    }
    expect((await sudo(c, "select count(*)::int as n from public.admin_role_assignments where role_id = 'super_admin'"))[0].n).toBe(supers.length + 1);
  });

  it('requires a second factor for every admin permission while admin.require_mfa is on', async () => {
    const boss = await newStaff(c, 'super_admin');
    const noMfa = { id: boss.id, aal: 'aal1' as const };
    // The owner turned it off (password sign-in); turning it back on must still lock everything to aal2.
    expect(await rpc(c, noMfa, 'my_admin_permissions')).toContain('*');
    const mfa = (on: boolean) => sudo(c, "insert into public.game_config_versions (key, version, value) select 'admin.require_mfa', max(version) + 1, $1::jsonb from public.game_config_versions where key = 'admin.require_mfa'", [String(on)]);
    await mfa(true);
    try {
      expect(await rpc(c, noMfa, 'my_admin_permissions')).toEqual([]);
      expect((await rpc(c, noMfa, 'admin_access')).mfa_required).toBe(true);
      await denied(rpc(c, noMfa, 'admin_set_config', { p_key: 'economy.daily_earn_cap', p_value: '200', p_note: 'lower it' }));
      expect(await rows(c, noMfa, "select id from public.expeditions")).toEqual([]);   // drafts hidden without aal2
      expect((await rows(c, boss, "select id from public.expeditions")).length).toBe(6);
    } finally {
      await mfa(false);
    }
  });

  it('lets only allow-listed, confirmed emails hold or use an admin role', async () => {
    const stranger = await newUser(c, 'stranger');
    await expect(sudo(c, "insert into public.admin_role_assignments (user_id, role_id) values ($1, 'super_admin')", [stranger.id])).rejects.toThrow(/allow-list/);
    const boss = await newStaff(c, 'super_admin');
    await denied(rpc(c, boss, 'admin_grant_role', { p_user: stranger.id, p_role: 'analyst' }));
    expect(await rpc(c, { ...stranger, aal: 'aal2' }, 'admin_access')).toEqual({ allowed: false, mfa_required: false, has_role: false });
    expect(await rpc(c, boss, 'admin_access')).toEqual({ allowed: true, mfa_required: false, has_role: true });
    // Taken off the list, a role already held stops working at once.
    const email = (await sudo(c, 'select email from auth.users where id = $1', [boss.id]))[0].email;
    await sudo(c, 'delete from private.admin_allowed_emails where email = $1', [email]);
    try {
      expect(await rpc(c, boss, 'my_admin_permissions')).toEqual([]);
      await denied(rpc(c, boss, 'admin_overview'));
    } finally {
      await sudo(c, 'insert into private.admin_allowed_emails (email) values ($1)', [email]);
    }
    // An email that was never confirmed counts as not allowed.
    await sudo(c, 'update auth.users set email_confirmed_at = null where id = $1', [boss.id]);
    try {
      expect(await rpc(c, boss, 'my_admin_permissions')).toEqual([]);
    } finally {
      await sudo(c, 'update auth.users set email_confirmed_at = now() where id = $1', [boss.id]);
    }
    expect(await rpc(c, boss, 'my_admin_permissions')).toContain('*');
    // Nobody signed in can read the list.
    await denied(rows(c, boss, 'select * from private.admin_allowed_emails'));
  });

  it('only lets the service role bootstrap the first super admin', async () => {
    const u = await newUser(c);
    await denied(rpc(c, u, 'bootstrap_super_admin', { p_email: 'x@example.test' }));
    await denied(rpc(c, anon, 'bootstrap_super_admin', { p_email: 'x@example.test' }));
    // With a super admin already present, even the owner cannot bootstrap again.
    await newStaff(c, 'super_admin');
    await expect(sudo(c, "select public.bootstrap_super_admin('x@example.test')")).rejects.toThrow(/already exists/);
  });
});

describe('audit log', () => {
  it('is append-only, even for the database owner', async () => {
    await sudo(c, "insert into public.admin_audit_logs (action) values ('test')");
    await expect(sudo(c, "update public.admin_audit_logs set action = 'changed' where action = 'test'")).rejects.toThrow(/append-only/);
    await expect(sudo(c, "delete from public.admin_audit_logs where action = 'test'")).rejects.toThrow(/append-only/);
  });

  it('is readable by auditors only', async () => {
    const u = await newUser(c);
    expect(await rows(c, u, 'select * from public.admin_audit_logs')).toEqual([]);
    const support = await newStaff(c, 'support_admin');
    expect((await rows(c, support, 'select * from public.admin_audit_logs')).length).toBeGreaterThan(0);
  });
});

describe('configuration', () => {
  it('validates type and range, keeps every version and rolls back', async () => {
    const designer = await newStaff(c, 'game_designer');
    await denied(rpc(c, designer, 'admin_set_config', { p_key: 'economy.daily_earn_cap', p_value: '"lots"', p_note: 'wrong type' }), '22023');
    await denied(rpc(c, designer, 'admin_set_config', { p_key: 'economy.daily_earn_cap', p_value: '999999', p_note: 'too many' }), '22023');
    await denied(rpc(c, designer, 'admin_set_config', { p_key: 'economy.daily_earn_cap', p_value: '250', p_note: '' }), '22023');
    const v1 = await rpc(c, designer, 'admin_set_config', { p_key: 'economy.daily_earn_cap', p_value: '250', p_note: 'calmer economy' });
    await rpc(c, designer, 'admin_set_config', { p_key: 'economy.daily_earn_cap', p_value: '200', p_note: 'calmer still' });
    expect((await rpc(c, anon, 'get_public_config'))['economy.daily_earn_cap']).toBe(200);
    await rpc(c, designer, 'admin_rollback_config', { p_key: 'economy.daily_earn_cap', p_version: v1 });
    expect((await rpc(c, anon, 'get_public_config'))['economy.daily_earn_cap']).toBe(250);
    // Put the default back for the other tests.
    await rpc(c, designer, 'admin_set_config', { p_key: 'economy.daily_earn_cap', p_value: '300', p_note: 'back to default' });
  });

  it('lets only config managers change flags, and audits it', async () => {
    const u = await newUser(c);
    const upd = await as(c, u, () => c.query("update public.feature_flags set enabled = true where key = 'economy'"));
    expect(upd.rowCount).toBe(0);
    const designer = await newStaff(c, 'game_designer');
    await as(c, designer, () => c.query("update public.feature_flags set enabled = true, rollout_percent = 10 where key = 'economy'"));
    const [log] = await sudo(c, "select actor_id from public.admin_audit_logs where action = 'feature_flag.update' and target_id = 'economy' order by id desc limit 1");
    expect(log.actor_id).toBe(designer.id);
    await sudo(c, "update public.feature_flags set enabled = false, rollout_percent = 100 where key = 'economy'");
  });
});

describe('catalog', () => {
  const insertQ = (who: any, id: string, origin: string, reviewed: string[], status = 'draft') =>
    as(c, who, () => c.query('insert into public.questions (id, prompt, answer, origin, reviewed, status) values ($1, $2, $3, $4, $5, $6)',
      [id, `Test prompt ${id}?`, 'Yes', origin, reviewed, status]));

  it('stops players and anonymous visitors from writing content', async () => {
    const u = await newUser(c);
    await denied(insertQ(u, 'q-player', 'team', []));
    await denied(insertQ(anon, 'q-anon', 'team', []));
    const upd = await as(c, u, () => c.query("update public.vehicles set price_gems = 0, name = 'Hacked' where id = 'sedan'"));
    expect(upd.rowCount).toBe(0);
  });

  it('lets designers write drafts but not publish', async () => {
    const designer = await newStaff(c, 'game_designer');
    await insertQ(designer, 'q-draft', 'team', []);
    await denied(as(c, designer, () => c.query("update public.questions set status = 'published' where id = 'q-draft'")));
    expect(await rows(c, anon, "select id from public.questions where id = 'q-draft'")).toEqual([]);
  });

  it('enforces the review rules when publishing', async () => {
    const cm = await newStaff(c, 'content_manager');
    await expect(insertQ(cm, 'q-ai', 'ai', [], 'published')).rejects.toThrow(/AI review/);
    await expect(insertQ(cm, 'q-comm', 'community', ['ai 2026-12-08'], 'published')).rejects.toThrow(/human review/);
    await insertQ(cm, 'q-comm', 'community', ['ai 2026-12-08', 'human 2026-12-09'], 'published');
    expect(await rows(c, anon, "select id from public.questions where id = 'q-comm'")).toEqual([{ id: 'q-comm' }]);
  });

  it('refuses duplicate questions', async () => {
    const cm = await newStaff(c, 'content_manager');
    await as(c, cm, () => c.query("insert into public.questions (id, prompt) values ('q-dup1', 'Why is the sky blue?')"));
    await denied(as(c, cm, () => c.query("insert into public.questions (id, prompt) values ('q-dup2', 'why is the SKY blue')")), '23505');
  });

  it('needs economy.manage to change a price, and keeps every version', async () => {
    const cm = await newStaff(c, 'content_manager');
    await denied(as(c, cm, () => c.query("update public.vehicles set price_gems = 50 where id = 'plane'")));
    const designer = await newStaff(c, 'game_designer');
    await as(c, designer, () => c.query("insert into public.vehicles (id, name, category, price_gems) values ('sub', 'Bubbles', 'submarine', 120)"));
    await as(c, designer, () => c.query("update public.vehicles set price_gems = 150 where id = 'sub'"));
    const history = await sudo(c, "select version, data->>'price_gems' as price from public.content_revisions where entity = 'vehicles' and entity_id = 'sub' order by version");
    expect(history).toEqual([{ version: 1, price: '120' }, { version: 2, price: '150' }]);
  });

  it('archives instead of deleting', async () => {
    const boss = await newStaff(c, 'super_admin');
    // No delete policy exists, so RLS filters the row out of the delete and nothing is removed.
    const del = await as(c, boss, () => c.query("delete from public.vehicles where id = 'van'"));
    expect(del.rowCount).toBe(0);
    const [n] = await sudo(c, "select count(*)::int as n from public.vehicles where id = 'van'");
    expect(n.n).toBe(1);
  });
});

describe('publishing', () => {
  it('publishes a manifest in the content bundle format that anyone can read', async () => {
    const u = await newUser(c);
    await denied(rpc(c, u, 'publish_content_manifest', { p_note: 'nope' }));
    const cm = await newStaff(c, 'content_manager');
    const pub = await rpc(c, cm, 'publish_content_manifest', { p_note: 'first' });
    expect(pub.counts.vehicles).toBeGreaterThanOrEqual(8);
    const m = await rpc(c, anon, 'current_content_manifest');
    expect(m.schema).toBe(1);
    expect(m.version).toBe(pub.version);
    expect(m.items.length).toBeGreaterThanOrEqual(194);
    expect(m.items.every((i: any) => i.type === 'trivia' && i.status === 'published' && typeof i.text === 'string')).toBe(true);
    expect(m.items.find((i: any) => i.id === 'q-draft')).toBeUndefined();
    expect(JSON.stringify(m)).not.toMatch(/updated_by/);
  });
});
