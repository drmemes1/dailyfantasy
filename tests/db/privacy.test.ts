// Storage permissions, data export, account deletion and audited support access.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, as, connect, denied, key, newFamily, newStaff, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

const upload = (who: any, bucket: string, name: string) =>
  as(c, who, () => c.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]));

describe('storage', () => {
  it('keeps public assets public to read and staff-only to write', async () => {
    const u = await newUser(c);
    await denied(upload(u, 'public-assets', 'vehicles/fake.png'));
    await denied(upload(anon, 'public-assets', 'vehicles/fake.png'));
    const cm = await newStaff(c, 'content_manager');
    await upload(cm, 'public-assets', 'vehicles/rocket-side.webp');
    expect(await rows(c, anon, "select name from storage.objects where name = 'vehicles/rocket-side.webp'")).toHaveLength(1);
  });

  it('keeps family drawings to that family, and needs image consent to upload', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    const path = `${a.familyId}/drawings/rocket.png`;
    await denied(upload(a.parent, 'private-uploads', path));                     // no consent yet
    await rpc(c, a.parent, 'record_consent', { p_family: a.familyId, p_purpose: 'image_upload', p_notice_version: 'v1' });
    await upload(a.parent, 'private-uploads', path);
    expect(await rows(c, a.parent, 'select name from storage.objects where name = $1', [path])).toHaveLength(1);
    expect(await rows(c, b.parent, 'select name from storage.objects where name = $1', [path])).toEqual([]);
    expect(await rows(c, anon, 'select name from storage.objects where name = $1', [path])).toEqual([]);
    await denied(upload(b.parent, 'private-uploads', `${a.familyId}/drawings/planted.png`));
    await denied(upload(a.parent, 'private-uploads', 'not-a-family/x.png'));
    const del = await as(c, b.parent, () => c.query('delete from storage.objects where name = $1', [path]));
    expect(del.rowCount).toBe(0);
  });

  it('refuses SVG and other file types in every bucket', async () => {
    const buckets = await sudo(c, "select id, allowed_mime_types from storage.buckets where id in ('public-assets', 'private-uploads', 'generated-temp')");
    expect(buckets).toHaveLength(3);
    for (const b of buckets) expect(b.allowed_mime_types).not.toContain('image/svg+xml');
  });
});

describe('export', () => {
  it('returns everything about the caller and nothing about other families', async () => {
    const a = await newFamily(c, 'a');
    const b = await newFamily(c, 'b');
    await sudo(c, "insert into public.collectibles (id, name, category_id, status) values ('owl', 'Owl', 'wildlife', 'published') on conflict do nothing");
    await rpc(c, a.parent, 'discover_collectible', { p_profile: a.profileId, p_collectible: 'owl', p_key: key() });
    const data = await rpc(c, a.parent, 'export_my_data');
    expect(data.account.id).toBe(a.parent.id);
    expect(data.families).toHaveLength(1);
    const pat = data.families[0].players.find((p: any) => p.profile.id === a.profileId);
    expect(pat.collectibles[0].collectible_id).toBe('owl');
    expect(pat.wallet).toBe(10);
    expect(data.families[0].players.map((p: any) => p.profile.kind).sort()).toEqual(['adult', 'shared']);
    expect(data.families[0].settings).toMatchObject({ sync_enabled: true, child_cloud_sync: false });
    expect(JSON.stringify(data)).not.toContain(b.familyId);
  });
});

describe('account deletion', () => {
  it('deletes the account and families it alone belonged to; shared families stay with a new owner', async () => {
    const solo = await newFamily(c, 'solo');
    const shared = await newFamily(c, 'shared');
    const partner = await newUser(c, 'partner');
    await sudo(c, "insert into public.family_memberships (family_id, user_id, role) values ($1, $2, 'member')", [shared.familyId, partner.id]);
    await sudo(c, "insert into public.family_memberships (family_id, user_id, role) values ($1, $2, 'owner')", [shared.familyId, solo.parent.id]);
    await sudo(c, "delete from public.family_memberships where family_id = $1 and user_id = $2", [shared.familyId, shared.parent.id]);
    // solo.parent: only adult of solo family, co-owner of shared family with partner.
    const req = await rpc(c, solo.parent, 'request_account_deletion');
    expect(await rpc(c, solo.parent, 'request_account_deletion')).toBe(req);       // one pending request at a time
    await denied(rpc(c, solo.parent, 'admin_process_account_deletion', { p_request: req }));
    const support = await newStaff(c, 'support_admin');
    await rpc(c, support, 'admin_process_account_deletion', { p_request: req });
    expect(await sudo(c, 'select id from auth.users where id = $1', [solo.parent.id])).toEqual([]);
    expect(await sudo(c, 'select id from public.families where id = $1', [solo.familyId])).toEqual([]);
    expect(await sudo(c, 'select id from public.player_profiles where id = $1', [solo.profileId])).toEqual([]);
    expect(await sudo(c, 'select role from public.family_memberships where family_id = $1', [shared.familyId])).toEqual([{ role: 'owner' }]);
    const [r] = await sudo(c, 'select status, user_id from public.account_deletion_requests where id = $1', [req]);
    expect(r).toEqual({ status: 'completed', user_id: null });
  });
});

describe('support access', () => {
  it('is audited, needs a reason, and shows no nicknames', async () => {
    const a = await newFamily(c, 'a');
    const analyst = await newStaff(c, 'analyst');
    const support = await newStaff(c, 'support_admin');
    await denied(rpc(c, analyst, 'admin_family_summary', { p_family: a.familyId, p_reason: 'curious about it' }));
    await denied(rpc(c, support, 'admin_family_summary', { p_family: a.familyId, p_reason: 'why' }), '22023');
    const s = await rpc(c, support, 'admin_family_summary', { p_family: a.familyId, p_reason: 'Ticket 42: missing gems' });
    expect(s.players.map((p: any) => p.kind).sort()).toEqual(['adult', 'shared']);
    expect(JSON.stringify(s)).not.toContain('Pat');
    const [log] = await sudo(c, "select actor_id, details->>'reason' as reason from public.admin_audit_logs where action = 'support.family_viewed' and target_id = $1", [a.familyId]);
    expect(log).toEqual({ actor_id: support.id, reason: 'Ticket 42: missing gems' });
    // Staff have no blanket access to family tables.
    expect(await rows(c, support, 'select id from public.player_profiles where id = $1', [a.profileId])).toEqual([]);
  });
});
