// B4, the Collection Studio: the cards the game uses live in the collectibles table, with what the card needs,
// and the database refuses what the game couldn't use (a hint that says where to drive, an unknown unlock).
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newStaff, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

describe('collectible cards', () => {
  it('seeds the game cards with their icon, question, answer, hint and unlock', async () => {
    const [n] = await sudo(c, `select count(*)::int as cards, count(*) filter (where icon <> '' and question <> '' and answer <> '' and hint <> '')::int as complete
                                 from public.collectibles where id like 'c-%'`);
    expect(n.cards).toBe(30);
    expect(n.complete).toBe(30);
    const [owl] = await rows(c, anon, "select category_id, rarity, unlock_conditions, icon from public.collectibles where id = 'c-owl'");
    expect(owl).toMatchObject({ category_id: 'wildlife', rarity: 'rare', unlock_conditions: { night: true } });
    const cats = (await rows(c, anon, 'select id from public.collectible_categories order by id')).map((r: any) => r.id);
    expect(cats).toEqual(expect.arrayContaining(['wildlife', 'fossil', 'landmark']));
    expect(cats).not.toContain('dinosaurs');
  });

  it('refuses a hint that says where to drive, and an unlock the game does not know', async () => {
    const ed = await newStaff(c, 'content_manager');
    await rows(c, ed, `insert into public.collectibles (id, name, category_id, duplicate_reward, status) values ('c-test-fox', 'Fox', 'wildlife', 0, 'draft')`);
    await denied(rows(c, ed, "update public.collectibles set hint = 'Drive to the woods to find it' where id = 'c-test-fox'"), '23514');
    await denied(rows(c, ed, `update public.collectibles set unlock_conditions = '{"speed": 60}' where id = 'c-test-fox'`), '23514');
    await denied(rows(c, ed, `update public.collectibles set unlock_conditions = '{"found": 0}' where id = 'c-test-fox'`), '23514');
    await rows(c, ed, `update public.collectibles set hint = 'Lives in the woods', unlock_conditions = '{"found": 3}', icon = '🦊' where id = 'c-test-fox'`);
  });

  it('warns before publishing a card the game would leave out', async () => {
    const cm = await newStaff(c, 'content_manager');
    await rows(c, cm, `insert into public.collectibles (id, name, category_id, fact, duplicate_reward, origin, status) values ('c-test-bare', 'Bare', 'wildlife', 'A fact.', 0, 'team', 'published')`);
    const p = await rpc(c, cm, 'admin_preview_manifest');
    expect(p.warnings).toContainEqual({ entity: 'collectible', id: 'c-test-bare', problem: expect.stringMatching(/left out of the build/) });
    expect(p.warnings.some((w: any) => w.id === 'c-owl')).toBe(false);
    await sudo(c, "update public.collectibles set status = 'archived' where id = 'c-test-bare'");
  });
});
