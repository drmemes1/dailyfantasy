// The read functions behind the GROO ADMIN dashboard: each needs its permission (with a second factor), returns no
// player nicknames or child data, and the lookups by email are audited with a reason.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newFamily, newStaff, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

describe('admin dashboard functions', () => {
  it('shows the overview to analysts only, as totals without nicknames', async () => {
    await newFamily(c);
    const analyst = await newStaff(c, 'analyst');
    const o = await rpc(c, analyst, 'admin_overview');
    expect(o.catalog.questions.published).toBeGreaterThanOrEqual(194);
    expect(o.catalog.vehicles.published).toBeGreaterThanOrEqual(8);
    expect(o.families).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(o)).not.toContain('Pat');
    await denied(rpc(c, await newStaff(c, 'support_admin'), 'admin_overview'));
    await denied(rpc(c, { id: analyst.id, aal: 'aal1' }, 'admin_overview'));
    await denied(rpc(c, await newUser(c), 'admin_overview'));
    await denied(rpc(c, anon, 'admin_overview'));
  });

  it('lists staff with their emails for role managers only', async () => {
    const boss = await newStaff(c, 'super_admin');
    const designer = await newStaff(c, 'game_designer');
    const list = await rows(c, boss, 'select user_id, email, roles from public.admin_list_staff()');
    expect(list).toContainEqual(expect.objectContaining({ user_id: designer.id, roles: ['game_designer'] }));
    expect(list.every(r => /@example\.test$/.test(r.email))).toBe(true);
    const parent = (await newFamily(c, 'notstaff')).parent;
    expect(list.some(r => r.user_id === parent.id)).toBe(false);   // players are never listed
    await denied(rows(c, await newStaff(c, 'content_manager'), 'select * from public.admin_list_staff()'));
  });

  it('grants a role by email, audited, and only for role managers', async () => {
    const boss = await newStaff(c, 'super_admin');
    const u = await newUser(c, 'newhire');
    const [{ email }] = await sudo(c, 'select email from auth.users where id = $1', [u.id]);
    expect(await rpc(c, boss, 'admin_grant_role_by_email', { p_email: email.toUpperCase(), p_role: 'analyst' })).toBe(u.id);
    const [log] = await sudo(c, "select actor_id from public.admin_audit_logs where action = 'admin.role.grant' and target_id = $1", [u.id]);
    expect(log.actor_id).toBe(boss.id);
    await denied(rpc(c, boss, 'admin_grant_role_by_email', { p_email: 'nobody@example.test', p_role: 'analyst' }), 'P0002');
    await denied(rpc(c, await newStaff(c, 'game_designer'), 'admin_grant_role_by_email', { p_email: email, p_role: 'super_admin' }));
  });

  it('finds a parent\'s families for support with a reason, and logs the lookup', async () => {
    const { parent, familyId } = await newFamily(c, 'helpme');
    const [{ email }] = await sudo(c, 'select email from auth.users where id = $1', [parent.id]);
    const support = await newStaff(c, 'support_admin');
    await denied(rpc(c, support, 'admin_find_families', { p_email: email, p_reason: 'short' }), '22023');
    const found = await rpc(c, support, 'admin_find_families', { p_email: email, p_reason: 'parent emailed about missing gems' });
    expect(found).toEqual([expect.objectContaining({ family_id: familyId, role: 'owner' })]);
    expect(Object.keys(found[0]).sort()).toEqual(['family_id', 'joined_at', 'role']);   // no family names
    const [log] = await sudo(c, "select details from public.admin_audit_logs where action = 'support.families_found' and target_id = $1", [parent.id]);
    expect(log.details).toEqual({ reason: 'parent emailed about missing gems', found: 1 });
    await denied(rpc(c, await newStaff(c, 'analyst'), 'admin_find_families', { p_email: email, p_reason: 'just curious about this' }));
  });

  it('shows the deletion queue to privacy managers only', async () => {
    const u = await newUser(c);
    const req = await rpc(c, u, 'request_account_deletion');
    const support = await newStaff(c, 'support_admin');
    const queue = await rows(c, support, 'select id, user_id, status from public.admin_list_deletion_requests()');
    expect(queue).toContainEqual({ id: req, user_id: u.id, status: 'pending' });
    await denied(rows(c, await newStaff(c, 'analyst'), 'select * from public.admin_list_deletion_requests()'));
  });
});
