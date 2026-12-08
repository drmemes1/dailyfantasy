// Publishing in Phase 4: a preview that says what a publish would change, warnings for questions the game can't
// voice, and rolling back by publishing an earlier version again.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newStaff, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

const change = (p: any, id: string) => p.changes.entries.find((e: any) => e.id === id)?.change;

describe('publishing preview and rollback', () => {
  it('previews exactly what changed since the live version', async () => {
    const cm = await newStaff(c, 'content_manager');
    await rpc(c, cm, 'publish_content_manifest', { p_note: 'baseline' });
    let p = await rpc(c, cm, 'admin_preview_manifest');
    expect(p.changes).toMatchObject({ added: 0, removed: 0, changed: 0 });

    await rows(c, cm, "update public.questions set explanation = 'Moo! Cows moo to say hello.' where id = 't-bdb59f23'");
    await rows(c, cm, `insert into public.questions (id, prompt, answer, explanation, status) values
      ('t-pub-new', 'What colour is a school bus?', 'Yellow', 'Yellow! So everyone can see it.', 'published'),
      ('t-pub-mute', 'What do owls say?', 'Hoot', '', 'published')`);
    p = await rpc(c, cm, 'admin_preview_manifest');
    expect(change(p, 't-bdb59f23')).toBe('changed');
    expect(change(p, 't-pub-new')).toBe('added');
    expect(p.changes.changed).toBe(1);
    expect(p.warnings).toContainEqual({ entity: 'question', id: 't-pub-mute', problem: expect.stringMatching(/left out of the build/) });
    expect(p.warnings.some((w: any) => w.id === 't-pub-new')).toBe(false);

    await rows(c, cm, "update public.questions set status = 'archived' where id = 't-pub-mute'");
    p = await rpc(c, cm, 'admin_preview_manifest');
    expect(change(p, 't-pub-mute')).toBeUndefined();   // never published and now archived: nothing changes
  });

  it('needs content.read to preview', async () => {
    await denied(rpc(c, await newUser(c), 'admin_preview_manifest'));
    await denied(rpc(c, await newStaff(c, 'support_admin'), 'admin_preview_manifest'));
    await denied(rpc(c, anon, 'admin_preview_manifest'));
    expect((await rpc(c, await newStaff(c, 'analyst'), 'admin_preview_manifest')).counts.questions).toBeGreaterThanOrEqual(194);
  });

  it('rolls back by publishing an earlier version again, as a new version with a newer build time', async () => {
    const cm = await newStaff(c, 'content_manager');
    const first = await rpc(c, cm, 'publish_content_manifest', { p_note: 'before the mistake' });
    await rows(c, cm, "update public.questions set status = 'archived' where id = 't-07b204e7'");
    const second = await rpc(c, cm, 'publish_content_manifest', { p_note: 'oops' });
    expect(second.counts.questions).toBe(first.counts.questions - 1);

    await denied(rpc(c, await newStaff(c, 'game_designer'), 'admin_republish', { p_version: first.version, p_note: '' }));
    const back = await rpc(c, cm, 'admin_republish', { p_version: first.version, p_note: '' });
    expect(back.from).toBe(first.version);
    const live = await rpc(c, anon, 'current_content_manifest');
    expect(live.version).toBe(back.version);
    expect(live.republished_from).toBe(first.version);
    expect(live.items.some((i: any) => i.id === 't-07b204e7')).toBe(true);
    const [firstRow] = await sudo(c, 'select manifest ->> \'built\' as built from public.content_publications where version = $1', [first.version]);
    expect(live.built >= firstRow.built).toBe(true);
    const [log] = await sudo(c, "select details from public.admin_audit_logs where action = 'content.republished' and target_id = $1", [back.version]);
    expect(log.details).toEqual({ from: first.version });
    await denied(rpc(c, cm, 'admin_republish', { p_version: 'no-such-version', p_note: '' }), 'P0002');
    // The earlier versions are all still there: history is never rewritten.
    const n = await sudo(c, 'select count(*)::int as n from public.content_publications where version = any($1)', [[first.version, second.version, back.version]]);
    expect(n[0].n).toBe(3);
  });
});
