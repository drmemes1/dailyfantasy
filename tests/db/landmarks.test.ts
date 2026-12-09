// Landmark art (Stage 2): only staff with the right permission load, draft and decide; a rejection needs a reason
// and is kept; only published landmarks with approved art are readable by the build.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newStaff, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

let n = 0;
const place = () => { n++; const id = `test-tower-${n}-${Date.now() % 100000}`;
  return { id, qid: `Q${900000000 + n * 7 + (Date.now() % 1000)}`, name: 'Test Tower', kind: 'skyscraper', lat: 40.75, lon: -73.98, rot: null, notability: 0.5, facts: { height: 300 } }; };
const draft = (id: string, tag = 'a') => ({ p_id: id, p_brief: 'A tall stepped tower.', p_provider: 'test',
  p_day: `landmarks/${id}/${tag}-day.png`, p_day_bytes: 1000, p_night: `landmarks/${id}/${tag}-night.png`, p_night_bytes: 900 });

describe('landmarks', () => {
  it('loads places, drafts, rejects with a reason, approves and publishes, logging each step', async () => {
    const cm = await newStaff(c, 'content_manager'), p = place();
    expect(await rpc(c, cm, 'admin_landmarks_load', { p_places: JSON.stringify([p]) })).toBe(1);
    expect((await rows(c, cm, 'select status from public.landmarks where id = $1', [p.id]))[0].status).toBe('found');

    await rpc(c, cm, 'admin_landmark_drafted', draft(p.id));
    expect((await rows(c, cm, 'select status, brief from public.landmarks where id = $1', [p.id]))[0]).toEqual({ status: 'review', brief: 'A tall stepped tower.' });

    await denied(rpc(c, cm, 'admin_landmark_decide', { p_id: p.id, p_action: 'reject', p_reason: '  ' }), '22023');
    await rpc(c, cm, 'admin_landmark_decide', { p_id: p.id, p_action: 'reject', p_reason: 'Looks like a different building' });
    expect((await rows(c, cm, 'select status, draft_day from public.landmarks where id = $1', [p.id]))[0]).toEqual({ status: 'rejected', draft_day: null });

    await rpc(c, cm, 'admin_landmark_drafted', draft(p.id, 'b'));
    await denied(rpc(c, cm, 'admin_landmark_decide', { p_id: p.id, p_action: 'approve', p_reason: '', p_day: 'elsewhere/x.png', p_night: 'elsewhere/y.png' }), '22023');
    await rpc(c, cm, 'admin_landmark_decide', { p_id: p.id, p_action: 'approve', p_reason: '', p_day: `landmarks/${p.id}/b-day.png`, p_night: `landmarks/${p.id}/b-night.png` });
    expect((await rows(c, cm, 'select status from public.landmarks where id = $1', [p.id]))[0].status).toBe('approved');
    expect((await rpc(c, anon, 'current_landmarks')).some((l: { id: string }) => l.id === p.id)).toBe(false);

    await rpc(c, cm, 'admin_landmark_publish', { p_id: p.id, p_publish: true });
    const pub = (await rpc(c, anon, 'current_landmarks')).find((l: { id: string }) => l.id === p.id);
    expect(pub).toMatchObject({ name: 'Test Tower', day: `landmarks/${p.id}/b-day.png`, night: `landmarks/${p.id}/b-night.png`, anchor: [0.5, 0.86] });
    const [art] = await sudo(c, 'select a.bucket from public.landmarks l join public.asset_library a on a.id = l.art_day where l.id = $1', [p.id]);
    expect(art.bucket).toBe('public-assets');

    const log = await rows(c, cm, 'select action, reason from public.landmark_art_log where landmark_id = $1 order by id', [p.id]);
    expect(log.map(l => l.action)).toEqual(['drafted', 'rejected', 'drafted', 'approved', 'published']);
    expect(log[1].reason).toBe('Looks like a different building');
  });

  it('a reload keeps the brief, art and status', async () => {
    const cm = await newStaff(c, 'content_manager'), p = place();
    await rpc(c, cm, 'admin_landmarks_load', { p_places: JSON.stringify([p]) });
    await rpc(c, cm, 'admin_landmark_drafted', draft(p.id));
    await rpc(c, cm, 'admin_landmarks_load', { p_places: JSON.stringify([{ ...p, notability: 0.9 }]) });
    expect((await rows(c, cm, 'select status, brief, notability from public.landmarks where id = $1', [p.id]))[0])
      .toEqual({ status: 'review', brief: 'A tall stepped tower.', notability: 0.9 });
  });

  it('refuses people without the permission, and nobody writes the tables directly', async () => {
    const cm = await newStaff(c, 'content_manager'), p = place();
    await rpc(c, cm, 'admin_landmarks_load', { p_places: JSON.stringify([p]) });
    for (const who of [await newUser(c), await newStaff(c, 'support_admin'), await newStaff(c, 'analyst'), anon]) {
      await denied(rpc(c, who, 'admin_landmarks_load', { p_places: JSON.stringify([place()]) }));
      await denied(rpc(c, who, 'admin_landmark_drafted', draft(p.id)));
      await denied(rpc(c, who, 'admin_landmark_decide', { p_id: p.id, p_action: 'reject', p_reason: 'no' }));
      await denied(rpc(c, who, 'admin_landmark_publish', { p_id: p.id, p_publish: true }));
    }
    expect(await rows(c, await newUser(c), 'select * from public.landmarks')).toEqual([]);
    await denied(rows(c, cm, "update public.landmarks set status = 'published' where id = $1", [p.id]));
    await denied(rows(c, cm, 'delete from public.landmark_art_log'));
  });

  it('draft pictures must sit under the landmark, and nothing is approved without art', async () => {
    const cm = await newStaff(c, 'content_manager'), p = place();
    await rpc(c, cm, 'admin_landmarks_load', { p_places: JSON.stringify([p]) });
    await denied(rpc(c, cm, 'admin_landmark_drafted', { ...draft(p.id), p_day: 'landmarks/other/x.png' }), '22023');
    await denied(rpc(c, cm, 'admin_landmark_decide', { p_id: p.id, p_action: 'approve', p_reason: '', p_day: `landmarks/${p.id}/a.png`, p_night: `landmarks/${p.id}/b.png` }), '22023');
    await denied(rpc(c, cm, 'admin_landmark_publish', { p_id: p.id, p_publish: true }), 'P0002');
  });
});
