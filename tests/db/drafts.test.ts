// Draft requests (Studio B3): written only through the two functions, by content editors, audited, and never a way
// to publish anything.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newStaff, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

const ask = (over: Record<string, unknown> = {}) => ({ p_kind: 'trivia', p_difficulty: 'easy', p_place_kind: 'bridge', p_category: '',
  p_wanted: 4, p_note: 'Bridges for little ones', ...over });

describe('draft requests', () => {
  it('lets editors request drafts and close them, with an audit entry each time', async () => {
    const cm = await newStaff(c, 'content_manager');
    const id = await rpc(c, cm, 'admin_request_drafts', ask());
    const [r] = await rows(c, cm, 'select * from public.draft_requests where id = $1', [id]);
    expect(r).toMatchObject({ kind: 'trivia', difficulty: 'easy', place_kind: 'bridge', category_id: null, wanted: 4, status: 'open', requested_by: cm.id });
    const [log] = await sudo(c, "select actor_id, details from public.admin_audit_logs where action = 'drafts.requested' and target_id = $1", [id]);
    expect(log).toMatchObject({ actor_id: cm.id, details: { difficulty: 'easy', place: 'bridge', wanted: 4 } });

    await rpc(c, cm, 'admin_close_draft_request', { p_id: id });
    const [closed] = await rows(c, cm, 'select status, closed_by from public.draft_requests where id = $1', [id]);
    expect(closed).toEqual({ status: 'closed', closed_by: cm.id });
    await denied(rpc(c, cm, 'admin_close_draft_request', { p_id: id }), 'P0002');   // already closed
    expect((await sudo(c, "select count(*)::int as n from public.admin_audit_logs where action = 'drafts.closed' and target_id = $1", [id]))[0].n).toBe(1);
  });

  it('refuses bad requests', async () => {
    const cm = await newStaff(c, 'content_manager');
    await denied(rpc(c, cm, 'admin_request_drafts', ask({ p_difficulty: 'impossible' })), '23514');
    await denied(rpc(c, cm, 'admin_request_drafts', ask({ p_wanted: 500 })), '23514');
    await denied(rpc(c, cm, 'admin_request_drafts', ask({ p_category: 'no-such-category' })), '23503');
    await denied(rpc(c, cm, 'admin_request_drafts', ask({ p_kind: 'essay' })), '23514');
  });

  it('needs content.edit to write and content.read to see; nobody writes the table directly', async () => {
    const cm = await newStaff(c, 'content_manager');
    const id = await rpc(c, cm, 'admin_request_drafts', ask());
    for (const who of [await newUser(c), await newStaff(c, 'support_admin'), await newStaff(c, 'analyst'), anon]) {
      await denied(rpc(c, who, 'admin_request_drafts', ask()));
      await denied(rpc(c, who, 'admin_close_draft_request', { p_id: id }));
    }
    expect(await rows(c, await newUser(c), 'select * from public.draft_requests')).toEqual([]);
    expect((await rows(c, await newStaff(c, 'analyst'), 'select id from public.draft_requests where id = $1', [id])).length).toBe(1);
    await denied(rows(c, cm, "insert into public.draft_requests (difficulty) values ('easy')"));
    await denied(rows(c, cm, "update public.draft_requests set status = 'closed' where id = $1", [id]));
    await denied(rows(c, cm, 'delete from public.draft_requests where id = $1', [id]));
  });

  it('publishes nothing: a request leaves the catalog and the live version alone', async () => {
    const cm = await newStaff(c, 'content_manager');
    const before = await sudo(c, "select count(*)::int as n from public.questions where status = 'published'");
    const pubs = await sudo(c, 'select count(*)::int as n from public.content_publications');
    await rpc(c, cm, 'admin_request_drafts', ask({ p_wanted: 20 }));
    expect(await sudo(c, "select count(*)::int as n from public.questions where status = 'published'")).toEqual(before);
    expect(await sudo(c, 'select count(*)::int as n from public.content_publications')).toEqual(pubs);
  });
});
