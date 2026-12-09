// Chest mini-games (docs/MINIGAMES.md), Studio stage 3: the Library holds each game's content with the usual rules,
// the seed puts the AI-written test content in review, and minigames.config is checked in the database.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newStaff, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

describe('chest mini-games', () => {
  it('seeds the test content in review, where the public can\'t see it', async () => {
    const types = await sudo(c, "select type, status::text, origin, count(*)::int as n from public.content_items where type in ('riddle', 'soundpack', 'egg', 'tune') group by 1, 2, 3 order by 1");
    expect(types.map(r => [r.type, r.status, r.origin, r.n])).toEqual([['egg', 'review', 'ai', 3], ['riddle', 'review', 'ai', 30], ['soundpack', 'review', 'ai', 4], ['tune', 'review', 'ai', 25]]);
    expect(await rows(c, anon, "select id from public.content_items where type = 'riddle'")).toEqual([]);
  });

  it('lets editors add a riddle; an AI one is published only after the AI review', async () => {
    const cm = await newStaff(c, 'content_manager');
    const data = JSON.stringify({ card: 'What has a face but no eyes?', say: 'What has a face but no eyes?', answer: 'a clock', hints: ['a', 'b', 'c'] });
    await rows(c, cm, "insert into public.content_items (id, type, level, data, origin) values ('rd-db-test', 'riddle', 'easy', $1::jsonb, 'ai')", [data]);
    await denied(rows(c, cm, "update public.content_items set status = 'published' where id = 'rd-db-test'"), '23514');
    await rows(c, cm, "update public.content_items set status = 'published', reviewed = array['ai 2026-12-09'] where id = 'rd-db-test'");
    expect((await rows(c, anon, "select id from public.content_items where id = 'rd-db-test'")).length).toBe(1);
    await denied(rows(c, cm, "insert into public.content_items (id, type, data) values ('tn-no-say', 'tune', '{\"card\": \"A tune\"}')"), '23514');
  });

  it('keeps minigames.config public and checked: weights 0 to 10, a miss always gets a gem', async () => {
    const pub = await rpc(c, anon, 'get_public_config', {}) as Record<string, any>;
    expect(pub['minigames.config'].loot.common.dice).toBe(3);
    const designer = await newStaff(c, 'game_designer');
    const ok = { ...pub['minigames.config'], setBonus: 12 };
    await rpc(c, designer, 'admin_set_config', { p_key: 'minigames.config', p_value: JSON.stringify(ok), p_note: 'bigger set bonus' });
    expect(((await rpc(c, anon, 'get_public_config', {})) as any)['minigames.config'].setBonus).toBe(12);
    const bad = (v: unknown) => denied(rpc(c, designer, 'admin_set_config', { p_key: 'minigames.config', p_value: JSON.stringify(v), p_note: 'a bad change' }), '22023');
    await bad({ ...ok, loot: { ...ok.loot, common: { dice: 11 } } });
    await bad({ ...ok, gems: { ...ok.gems, common: { all: 4, none: 0 } } });
    await bad({ ...ok, gems: { ...ok.gems, rare: { all: 2, none: 5 } } });
    await bad({ ...ok, speedBonus: 5 });
    await bad({ ...ok, enabled: { dice: 'yes' } });
    await denied(rpc(c, anon, 'admin_set_config', { p_key: 'minigames.config', p_value: JSON.stringify(ok), p_note: 'not staff' }));
  });
});
